"""Writes android/web/public/i18n/<lang>.json, the file the client loads for a language (android/web/src/core/i18n.js).

{ui: {English text or {n} pattern: translation}, cards: {id: [name, text, [effect labels]]}, setnames: {setcode: name}}
Sources: data/i18n/ui/<lang>.json (translations), data/i18n/cards/<lang>.json and data/i18n/system/<lang>.json.
Run directly, or through tools/build_android.py.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# zh-tw: Traditional Chinese (Taiwan), from 冷到零度 C's language pack (Discord, 2026-12-11).
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar", "tr")


def build():
    out_dir = ROOT / "android/web/public/i18n"
    out_dir.mkdir(exist_ok=True)
    notes = json.loads((ROOT / "data/card-dev-notes.json").read_text(encoding="utf8"))[
        "cards"
    ]
    archetype_rules = json.loads(
        (ROOT / "data/card-archetype-rules.json").read_text(encoding="utf8")
    )["cards"]
    for lang in LANGS:
        ui_file = ROOT / f"data/i18n/ui/{lang}.json"
        ui = json.loads(ui_file.read_text(encoding="utf8")) if ui_file.exists() else {}
        cards = json.loads(
            (ROOT / f"data/i18n/cards/{lang}.json").read_text(encoding="utf8")
        )
        system = json.loads(
            (ROOT / f"data/i18n/system/{lang}.json").read_text(encoding="utf8")
        )
        # Dev notes for confusing old rulings, after the translated card text (data/card-dev-notes.json).
        for cid, row in notes.items():
            if cid in cards and row.get(lang) and row[lang] not in cards[cid][1]:
                cards[cid] = [
                    cards[cid][0],
                    cards[cid][1]
                    + ("" if lang in ("ja", "zh", "zh-tw") else " ")
                    + row[lang],
                    *cards[cid][2:],
                ]
        # Cards always treated as an archetype's card, the line after the text (data/card-archetype-rules.json).
        for cid, row in archetype_rules.items():
            if cid in cards and row.get(lang) and row[lang] not in cards[cid][1]:
                cards[cid] = [
                    cards[cid][0],
                    cards[cid][1] + "\n\n" + row[lang],
                    *cards[cid][2:],
                ]
        # Keep identity values too: the locale bundle must contain every catalog key,
        # even when a translator intentionally leaves a technical term in English.
        bundle = {"ui": ui, "cards": cards, "setnames": system.get("setnames", {})}
        (out_dir / f"{lang}.json").write_text(
            json.dumps(bundle, ensure_ascii=False, separators=(",", ":")),
            encoding="utf8",
        )
    # Randomized cards' clause tables (android/web/public/i18n/random/<lang>.json), loaded only when such a card is shown.
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from add_nov29_randomizer_terms import build as build_random_tables

    build_random_tables(out_dir / "random")
    return out_dir


if __name__ == "__main__":
    print("Wrote", build())
