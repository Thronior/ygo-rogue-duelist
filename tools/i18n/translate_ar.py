"""Machine-translate the Arabic UI catalog, with manual overrides on top.

Card names and card text already come from Arab-Duelists (data/i18n/cards/ar.json).
This script fills the remaining interface strings: everything in
data/i18n/catalog.json plus booster names. Curated terms in
data/i18n/ui/ar.overrides.json always win over the machine output.

The translation cache lives in local/ (git-ignored), so a rerun resumes.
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
CATALOG = ROOT / "data/i18n/catalog.json"
UI = ROOT / "data/i18n/ui/ar.json"
OVERRIDES = ROOT / "data/i18n/ui/ar.overrides.json"
REPLACEMENTS = ROOT / "data/i18n/ui/ar.replacements.json"
CACHE = ROOT / "local/i18n/ar-mt-cache.json"
PACKS = [ROOT / "data/packs.json"]
BATCH_CHARS = 1400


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


def junk(text):
    if not re.search(r"[A-Za-z]", text):
        return True
    if any(ch in text for ch in "[]<>"):
        return True
    if "url(" in text or "::" in text or "&&" in text or "||" in text:
        return True
    if "sans-serif" in text or "serif" in text:
        return True
    if text.startswith((".", "#")) and ("{" in text or ":" in text):
        return True
    if "px" in text and ("{" in text or ";" in text):
        return True
    if re.fullmatch(r"[A-Za-z0-9_.:/\\-]+", text) and re.search(r"[./:\\_]", text):
        return True
    if len(text) > 700:
        return True
    return False


PLACEHOLDER = re.compile(r"\{\d+\}")


def latin_pattern(text):
    return re.compile(r"(?<![A-Za-z])" + re.escape(text) + r"(?![A-Za-z])")


def card_pairs():
    """English card and archetype names with their Arabic names, longest first."""
    content = load(ROOT / "android/web/public/content.json", {})
    cards = load(ROOT / "data/i18n/cards/ar.json", {})
    system = load(ROOT / "data/i18n/system/ar.json", {})
    pairs = []
    for card in list(content.get("cards") or []) + list(
        content.get("tokenCards") or []
    ):
        local = cards.get(str(card.get("id")))
        name = (card.get("name") or "").strip()
        if local and local[0] and name and len(name) > 3:
            pairs.append((name, local[0]))
    for archetype in content.get("archetypes") or []:
        name = (archetype.get("name") or "").strip()
        local = (system.get("setnames") or {}).get(str(archetype.get("setcode")))
        if name and local and len(name) > 3:
            pairs.append((name, local))
    pairs.sort(key=lambda pair: len(pair[0]), reverse=True)
    return pairs


def polish(text, replacements, names):
    for source, target in replacements:
        if re.search(r"[A-Za-z]", source):
            text = latin_pattern(source).sub(target, text)
        else:
            text = text.replace(source, target)
    for source, target in names:
        if source in text:
            text = latin_pattern(source).sub(target, text)
    return re.sub(r"[ \t]{2,}", " ", text).strip()


def placeholders(text):
    return sorted(PLACEHOLDER.findall(text))


def request(batch):
    params = [("client", "gtx"), ("sl", "en"), ("tl", "ar")] + [("q", s) for s in batch]
    url = "https://translate.googleapis.com/translate_a/t?" + urllib.parse.urlencode(
        params
    )
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=90) as response:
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


def translate_one(text):
    return translate([text])[0]


def main():
    catalog = load(CATALOG, [])
    overrides = load(OVERRIDES, {})
    current = load(UI, {})
    cache = load(CACHE, {})
    packs = []
    for path in PACKS:
        for pack in load(path, []):
            if pack.get("name"):
                packs.append(pack["name"])

    keys = []
    seen = set()
    for row in catalog:
        text = row.get("en")
        if text and text not in seen:
            seen.add(text)
            keys.append(text)
    for name in packs:
        if name not in seen:
            seen.add(name)
            keys.append(name)

    todo = [
        k for k in keys if k not in overrides and cache.get(k) is None and not junk(k)
    ]
    print(
        f"{len(keys)} strings, {len(todo)} to translate, {len(cache)} cached",
        flush=True,
    )

    batch, size = [], 0
    batches = []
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
        try:
            results = translate(batch)
        except SystemExit:
            save(CACHE, cache)
            raise
        for source, target in zip(batch, results):
            target = (target or "").strip()
            if not target or placeholders(source) != placeholders(target):
                if target and placeholders(source) != placeholders(target):
                    try:
                        masked = PLACEHOLDER.sub(
                            lambda m: "\ue000" + m.group(0)[1:-1] + "\ue001", source
                        )
                        retry = translate_one(masked)
                        retry = retry.replace("\ue000", "{").replace("\ue001", "}")
                        if placeholders(source) == placeholders(retry):
                            target = retry.strip()
                        else:
                            target = ""
                    except Exception:
                        target = ""
                else:
                    target = ""
            cache[source] = target or None
        save(CACHE, cache)
        if number % 10 == 0 or number == len(batches):
            done = sum(1 for v in cache.values() if v)
            print(f"{number}/{len(batches)} batches, {done} translated", flush=True)
        time.sleep(0.6)

    ui = {}
    replacements = load(REPLACEMENTS, [])
    names = card_pairs()
    for text in keys:
        if text in overrides:
            ui[text] = overrides[text]
        elif cache.get(text) and not junk(text):
            ui[text] = polish(cache[text], replacements, names)
        elif current.get(text) and current[text] != text and not junk(text):
            ui[text] = current[text]
        else:
            ui[text] = text
    # Keep hand-written entries that are no longer in the catalog (older screens, packs).
    for text, value in current.items():
        if value != text and text not in ui and not junk(text):
            ui[text] = value
    for text, value in overrides.items():
        if text not in ui:
            ui[text] = value
    save(UI, ui)
    translated = sum(1 for k, v in ui.items() if v != k)
    print(f"Wrote {UI} with {len(ui)} keys ({translated} translated)", flush=True)


if __name__ == "__main__":
    main()
