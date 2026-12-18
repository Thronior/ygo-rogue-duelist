"""Translate the duel option strings cards show ("Select 1 monster...", "Send to GY").

Card names and effect text come from Arab-Duelists; the engine option labels do not, so they are
machine-translated with the same cache, glossary and card-name substitution as the UI.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import translate_ar as tr

ROOT = tr.ROOT
CARDS = ROOT / "data/i18n/cards/ar.json"
CACHE = ROOT / "local/i18n/ar-card-strings-cache.json"
BATCH_CHARS = 1400


def arabic(text):
    return any("\u0600" <= ch <= "\u06ff" for ch in text)


def main():
    content = tr.load(ROOT / "android/web/public/content.json", {})
    cards = tr.load(CARDS, {})
    cache = tr.load(CACHE, {})
    overrides = tr.load(tr.OVERRIDES, {})
    replacements = tr.load(tr.REPLACEMENTS, [])
    names = tr.card_pairs()

    wanted = []
    seen = set()
    for card in content.get("cards", []):
        local = cards.get(str(card.get("id")))
        if not local:
            continue
        for text in card.get("strings") or []:
            text = (text or "").strip()
            if not text or text in seen or arabic(text):
                continue
            seen.add(text)
            if text not in overrides and text not in cache and not tr.junk(text):
                wanted.append(text)
    print(
        f"{len(seen)} option strings, {len(wanted)} to translate, {len(cache)} cached",
        flush=True,
    )

    batches, batch, size = [], [], 0
    for text in wanted:
        length = len(text) + 8
        if batch and size + length > BATCH_CHARS:
            batches.append(batch)
            batch, size = [], 0
        batch.append(text)
        size += length
    if batch:
        batches.append(batch)

    for number, batch in enumerate(batches, 1):
        results = tr.translate(batch)
        for source, target in zip(batch, results):
            target = (target or "").strip()
            if not target or tr.placeholders(source) != tr.placeholders(target):
                target = ""
            cache[source] = target or None
        tr.save(CACHE, cache)
        if number % 5 == 0 or number == len(batches):
            print(f"{number}/{len(batches)} batches", flush=True)
        tr.time.sleep(0.6)

    changed = 0
    for card in content.get("cards", []):
        local = cards.get(str(card.get("id")))
        if not local:
            continue
        strings = card.get("strings") or []
        if not strings:
            continue
        out = []
        for text in strings:
            text = (text or "").strip()
            if not text:
                out.append(text)
            elif arabic(text):
                out.append(text)
            elif text in overrides:
                out.append(overrides[text])
            elif cache.get(text):
                out.append(tr.polish(cache[text], replacements, names))
            else:
                out.append(text)
        if out != (local[2] if len(local) > 2 else []):
            local[2] = out
            changed += 1
    tr.save(CARDS, dict(sorted(cards.items(), key=lambda row: int(row[0]))))
    print(f"Wrote {CARDS}: {changed} cards with new option strings", flush=True)


if __name__ == "__main__":
    main()
