"""Fill data/i18n/system/ar.json: the engine's fixed strings and archetype (set) names.

The engine strings come from runtime/config/strings.conf and the randomized-card prompt
table. Interface translations that already exist in data/i18n/ui/ar.json win; anything
else is machine-translated and cached under local/ (git-ignored).
"""

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SYSTEM = ROOT / "data/i18n/system/ar.json"
UI = ROOT / "data/i18n/ui/ar.json"
ARCHETYPES = ROOT / "data/archetypes.json"
STRINGS = ROOT / "runtime/config/strings.conf"
PROMPTS = ROOT / "data/randomizer/prompt-strings.json"
CACHE = ROOT / "local/i18n/ar-system-mt-cache.json"
BATCH_CHARS = 1400
PLACEHOLDER = re.compile(r"%[a-zA-Z]|\{[^}]+\}")


def load(path, default):
    return json.loads(path.read_text(encoding="utf8")) if path.exists() else default


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(
        json.dumps(data, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )
    os.replace(tmp, path)


def placeholders(text):
    return sorted(PLACEHOLDER.findall(text))


def protect(text):
    tokens = []

    def repl(match):
        token = f"__PH{len(tokens)}__"
        tokens.append(match.group(0))
        return token

    return PLACEHOLDER.sub(repl, text), tokens


def restore(text, tokens):
    for index, original in enumerate(tokens):
        text = text.replace(f"__PH{index}__", original)
    return text


def request(batch):
    params = [("client", "gtx"), ("sl", "en"), ("tl", "ar")] + [("q", s) for s in batch]
    url = "https://translate.googleapis.com/translate_a/t?" + urllib.parse.urlencode(
        params
    )
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as response:
        data = json.loads(response.read().decode("utf-8"))
    if not isinstance(data, list) or len(data) != len(batch):
        raise ValueError(f"expected {len(batch)} translations, got {data!r:.200}")
    return data


def translate(batch):
    for attempt in range(6):
        try:
            return request(batch)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504):
                raise
            wait = min(60, 5 * (attempt + 1) ** 2)
            print(f"  HTTP {error.code}; waiting {wait}s", flush=True)
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            wait = min(30, 3 * (attempt + 1))
            print(f"  {type(error).__name__}: {error}; waiting {wait}s", flush=True)
            time.sleep(wait)
    raise SystemExit("translation service kept failing")


def engine_rows():
    rows = []
    for line in STRINGS.read_text(encoding="utf-8-sig").splitlines():
        if line.startswith("!system "):
            parts = line.split(maxsplit=2)
            rows.append((parts[1], parts[2] if len(parts) > 2 else ""))
    prompts = load(PROMPTS, {})
    rows += [(key, value) for key, value in prompts.items() if not key.startswith("_")]
    return rows


def main():
    ui = load(UI, {})
    current = load(SYSTEM, {"system": {}, "setnames": {}})
    cache = load(CACHE, {})
    rows = engine_rows()
    archetypes = load(ARCHETYPES, {"archetypes": []})["archetypes"]

    wanted = []
    for key, text in rows:
        if text and text not in wanted:
            wanted.append(text)
    for row in archetypes:
        if row.get("name") and row["name"] not in wanted:
            wanted.append(row["name"])

    current_by_text = {
        text: current.get("system", {}).get(key)
        for key, text in rows
        if current.get("system", {}).get(key)
    }
    todo = [
        text
        for text in wanted
        if text not in ui and not current_by_text.get(text) and cache.get(text) is None
    ]
    print(
        f"{len(wanted)} strings, {len(todo)} to translate, {len(cache)} cached",
        flush=True,
    )

    batches, batch, size = [], [], 0
    for text in todo:
        length = len(urllib.parse.quote(text)) + 8
        if batch and size + length > BATCH_CHARS:
            batches.append(batch)
            batch, size = [], 0
        batch.append(text)
        size += length
    if batch:
        batches.append(batch)

    for number, batch in enumerate(batches, 1):
        results = translate(batch)
        for source, result in zip(batch, results):
            target = (result or "").strip()
            if not target or placeholders(source) != placeholders(target):
                protected, tokens = protect(source)
                retry = translate([protected])[0]
                target = restore((retry or "").strip(), tokens)
                if placeholders(source) != placeholders(target):
                    target = ""
            cache[source] = target or None
        save(CACHE, cache)
        if number % 5 == 0 or number == len(batches):
            print(f"{number}/{len(batches)} batches", flush=True)
        time.sleep(0.6)

    system = {}
    for key, text in rows:
        value = ui.get(text) or cache.get(text) or current_by_text.get(text) or text
        system[key] = value

    setnames = {}
    for row in archetypes:
        name = row["name"]
        value = (
            ui.get(name)
            or cache.get(name)
            or current.get("setnames", {}).get(str(row["setcode"]))
            or name
        )
        setnames[str(row["setcode"])] = value

    save(
        SYSTEM,
        {
            "system": dict(
                sorted(
                    system.items(),
                    key=lambda item: int(item[0]) if item[0].isdigit() else item[0],
                )
            ),
            "setnames": dict(sorted(setnames.items(), key=lambda item: int(item[0]))),
        },
    )
    print(
        f"Wrote {SYSTEM}: {len(system)} system strings, {len(setnames)} set names",
        flush=True,
    )


if __name__ == "__main__":
    main()
