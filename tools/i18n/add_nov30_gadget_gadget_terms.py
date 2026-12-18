"""Gadget Gadget (fused relic) also adds 1 "Stronghold the Moving Fortress" to the starting hand (user, 2026-11-30).
Its new text is the old starting-hand sentence (2026-11-13) followed by its existing text, so each language reuses both
translations already in data/i18n/ui (French uses the fused text's « » quotes for the whole text). Existing translations
are never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
HAND = 'Add 1 "Stronghold the Moving Fortress" to your starting hand.'
OLD = '"Gadget" monsters you control gain 500 ATK. Each time you Normal Summon a "Gadget" monster, Special Summon 2 "Gadget" monsters with different names from your Deck, then add 1 "Stronghold the Moving Fortress" from your Deck to your hand.'
NEW = HAND + " " + OLD
# The starting-hand sentence per language, with the quotes the fused text uses in that language.
HAND_TEXT = {
    "de": "Füge deiner Starthand 1 „Stronghold, die mobile Festung“ hinzu.",
    "es": 'Añade 1 "Bastión, la Fortaleza Móvil" a tu mano inicial.',
    "fr": "Ajoutez 1 « Fortin, la Forteresse Ambulante » à votre main de départ.",
    "it": 'Aggiungi 1 "Roccaforte della Fortezza Movente" alla tua mano iniziale.',
    "pt": 'Adicione 1 "Bastião, a Fortaleza Móvel" à sua mão inicial.',
    "ja": "「機動砦 ストロング・ホールド」1枚を初期手札に加える。",
    "ko": "「기동요새 스트롱 홀드」 1장을 자신의 첫 패에 넣는다.",
    "zh": "把1张「机动城 堡垒」加入自己的起手手卡。",
}


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        if NEW in table:
            added[lang] = 0
            continue
        old = table[OLD]  # the fused relic's existing translation
        table[NEW] = HAND_TEXT[lang] + ("" if lang in ("ja", "zh") else " ") + old
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
        added[lang] = 1
    fresh = NEW not in {r["en"] for r in rows}
    if fresh:
        rows.append(
            {
                "group": "relic",
                "en": NEW,
                "kind": "exact",
                "ctx": "relic_fusions.py Gadget Gadget text (starting hand, 2026-11-30)",
            }
        )
        catalog_path.write_text(
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", int(fresh))


if __name__ == "__main__":
    main()
