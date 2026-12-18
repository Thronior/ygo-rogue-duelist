"""Machine-translate the randomized-card clause table into Arabic.

data/i18n/random/units.json is every clause a randomized card's text can be built from.
This writes data/i18n/random/ar.json ({units: {English clause: Arabic}}), which
tools/i18n/add_nov29_randomizer_terms.py turns into android/web/public/i18n/random/ar.json.
The cache lives under local/ (git-ignored), so a rerun resumes after an interruption.
"""

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
UNITS = ROOT / "data/i18n/random/units.json"
OUT = ROOT / "data/i18n/random/ar.json"
CACHE = ROOT / "local/i18n/ar-random-mt-cache.json"
BATCH_CHARS = 1400
PLACEHOLDER = re.compile(r"\{[a-z]?\d+\}")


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
        token = f"ZXQ{len(tokens)}ZXQ"
        tokens.append(match.group(0))
        return token

    return PLACEHOLDER.sub(repl, text), tokens


def restore(text, tokens):
    for index, original in enumerate(tokens):
        text = text.replace(f"ZXQ{index}ZXQ", original)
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


def main():
    limit = 0
    for index, arg in enumerate(sys.argv):
        if arg == "--limit" and index + 1 < len(sys.argv):
            limit = int(sys.argv[index + 1])
    units = load(UNITS, [])
    keys = [row["key"] for row in units if row.get("key")]
    current = load(OUT, {"units": {}})
    cache = load(CACHE, {})
    todo = [
        key for key in keys if key not in current["units"] and cache.get(key) is None
    ]
    if limit:
        todo = todo[:limit]
    print(
        f"{len(keys)} clauses, {len(todo)} to translate, {len(current['units'])} done, {len(cache)} cached",
        flush=True,
    )

    batches, batch, size = [], [], 0
    for key in todo:
        length = len(urllib.parse.quote(key)) + 8
        if batch and size + length > BATCH_CHARS:
            batches.append(batch)
            batch, size = [], 0
        batch.append(key)
        size += length
    if batch:
        batches.append(batch)

    for number, batch in enumerate(batches, 1):
        try:
            results = translate(batch)
        except SystemExit:
            save(CACHE, cache)
            raise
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
        if number % 10 == 0 or number == len(batches):
            done = sum(1 for value in cache.values() if value)
            print(f"{number}/{len(batches)} batches, {done} translated", flush=True)
        time.sleep(0.6)

    out = {"units": dict(current["units"])}
    for key in keys:
        value = cache.get(key)
        if value and placeholders(key) == placeholders(value):
            out["units"][key] = value
    out["units"] = dict(sorted(out["units"].items()))
    save(OUT, out)
    missing = len(keys) - len(out["units"])
    print(
        f"Wrote {OUT} with {len(out['units'])} clauses ({missing} missing)", flush=True
    )


if __name__ == "__main__":
    main()
