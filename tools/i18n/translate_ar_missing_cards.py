"""Translate the few cards Arab-Duelists has no page for.

The importer now finds pages by name, so these are cards the site does not list (old video-game
cards and this project's custom cards). Their names and text are machine-translated, then card
names inside the text are replaced with the Arabic names.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import translate_ar as tr

ROOT = tr.ROOT
CARDS = ROOT / "data/i18n/cards/ar.json"
CACHE = ROOT / "local/i18n/ar-card-text-cache.json"


def translate_all(texts, cache):
    missing = [
        t for t in dict.fromkeys(texts) if t and t not in cache and not tr.junk(t)
    ]
    print(f"{len(missing)} strings to translate", flush=True)
    batches, batch, size = [], [], 0
    for text in missing:
        length = len(text) + 8
        if batch and size + length > 1400:
            batches.append(batch)
            batch, size = [], 0
        batch.append(text)
        size += length
    if batch:
        batches.append(batch)
    for number, batch in enumerate(batches, 1):
        for source, target in zip(batch, tr.translate(batch)):
            target = (target or "").strip()
            cache[source] = (
                target
                if target and tr.placeholders(source) == tr.placeholders(target)
                else None
            )
        tr.save(CACHE, cache)
        if number % 5 == 0 or number == len(batches):
            print(f"{number}/{len(batches)} batches", flush=True)
        tr.time.sleep(0.6)


def main():
    content = tr.load(ROOT / "android/web/public/content.json", {})
    cards = tr.load(CARDS, {})
    cache = tr.load(CACHE, {})
    overrides = tr.load(tr.OVERRIDES, {})
    replacements = tr.load(tr.REPLACEMENTS, [])

    missing = [c for c in content.get("cards", []) if str(c.get("id")) not in cards]
    print(f"{len(missing)} cards have no Arabic entry", flush=True)

    # Names first, so the descriptions can use them.
    translate_all([c.get("name", "") for c in missing], cache)
    for card in missing:
        name = cache.get(card.get("name") or "")
        if name:
            cards[str(card["id"])] = [name, "", []]
    tr.save(CARDS, dict(sorted(cards.items(), key=lambda row: int(row[0]))))

    names = tr.card_pairs()
    translate_all([c.get("desc", "") for c in missing], cache)
    for card in missing:
        key = str(card["id"])
        desc = cache.get(card.get("desc") or "")
        entry = cards.get(key)
        if not entry:
            continue
        if desc:
            entry[1] = tr.polish(desc, replacements, names)
        entry[2] = entry[2] if len(entry) > 2 else []
    # Cards whose page exists keep their Arab-Duelists text; only the entries just created are touched.
    tr.save(CARDS, dict(sorted(cards.items(), key=lambda row: int(row[0]))))


if __name__ == "__main__":
    main()
