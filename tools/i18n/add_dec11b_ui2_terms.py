"""Dec 11 evening (ui2), in every language:
- Endless "Buy all" also buys structure decks (Discord Dec 11, Qetali), so its tooltip (android/web/mobile.js
  buy-all-stock) names decks too. The old tooltip's translations stay.
- A lost run's card can show its final deck (Discord Dec 11, Iceberg; android/web/src/campaign/run-card.js runCardDeckButton): the
  button reads "Decklist" (already translated) and then "Cause of defeat".

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    "Buy every card, pack and deck you can afford": (
        "Kaufe alle Karten, Booster und Decks, die du dir leisten kannst",
        "Compra todas las cartas, sobres y decks que puedas pagar",
        "Achète toutes les cartes, tous les boosters et tous les decks que tu peux payer",
        "Compra tutte le carte, le buste e i Deck che puoi permetterti",
        "Compre todas as cartas, pacotes e decks que puder pagar",
        "買えるカード、パック、デッキをすべて購入",
        "살 수 있는 카드, 팩, 덱을 모두 구매",
        "购买所有买得起的卡片、补充包和卡组",
        "購買所有買得起的卡片、補充包和牌組",
        "اشترِ كل بطاقة وحزمة ومجموعة تستطيع تحمّل ثمنها",
    ),
    "Cause of defeat": (
        "Grund der Niederlage",
        "Causa de la derrota",
        "Cause de la défaite",
        "Causa della sconfitta",
        "Causa da derrota",
        "敗因",
        "패배 원인",
        "败北原因",
        "敗北原因",
        "سبب الهزيمة",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = {
    "Buy every card, pack and deck you can afford": "Dec 11 evening, Endless shop: tooltip of the Buy all button",
    "Cause of defeat": "Dec 11 evening, run end: button that swaps a lost run's deck back to its cause of defeat",
}


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX[key]})
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
