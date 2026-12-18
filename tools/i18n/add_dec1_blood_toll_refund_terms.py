"""Blood Toll (shadow relic) now says "after discounts and refunds" (Lawzt, Discord 2026-12-01; user: "yes discounts should
lower LP costs"): Golden Receipt and Cursed Refund take their booster pack refund off the LP price instead of paying coins.
The full text and the benefit half the shadow relic screen shows on its own (experience-ui.js cursedParts), in the 8 game
languages, worded like the relic's existing translations (pt says PV). Existing translations are never overwritten. Run once;
running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
OLD_PART = "You pay with LP instead of coins: 10 LP for every coin a purchase or reroll costs, after discounts."
OLD_FULL = OLD_PART + " You cannot pay if it would leave you below 1 LP."
NEW_PART = "You pay with LP instead of coins: 10 LP for every coin a purchase or reroll costs, after discounts and refunds."
NEW_FULL = NEW_PART + " You cannot pay if it would leave you below 1 LP."
NEW_TEXT = (
    "Du zahlst mit LP statt mit Münzen: 10 LP für jede Münze, die ein Kauf oder eine Aktualisierung nach Rabatten und Rückerstattungen kostet.",
    "Pagas con LP en vez de monedas: 10 LP por cada moneda que cueste una compra o renovación, después de descuentos y reembolsos.",
    "Vous payez avec des LP au lieu de pièces: 10 LP pour chaque pièce que coûte un achat ou une relance, après réductions et remboursements.",
    "Paghi con LP invece che con monete: 10 LP per ogni moneta che costa un acquisto o un cambio, dopo sconti e rimborsi.",
    "Você paga com PV em vez de moedas: 10 PV para cada moeda que uma compra ou atualização custa, após os descontos e reembolsos.",
    "自分はコインの代わりにLPで支払う：購入やリロールの費用（割引・返金後）1コインにつき10LP。",
    "코인 대신 LP로 지불한다: 할인과 환급을 적용한 뒤 구매나 리롤 비용 1코인당 10 LP.",
    "用基本分代替金币支付：购买或刷新所需的每1金币（折扣和返还后）需支付10基本分。",
)


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        terms = {NEW_PART: NEW_TEXT[index]}
        # The drawback sentence keeps its existing translation (and separator) from the old full text.
        if (
            OLD_FULL in table
            and OLD_PART in table
            and table[OLD_FULL].startswith(table[OLD_PART])
        ):
            terms[NEW_FULL] = NEW_TEXT[index] + table[OLD_FULL][len(table[OLD_PART]) :]
        count = 0
        for key, value in terms.items():
            if key not in table:
                table[key] = value
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in (NEW_FULL, NEW_PART) if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "relic",
                "en": key,
                "kind": "exact",
                "ctx": (
                    "relic effect (cursed_blood_toll), 2026-12-01"
                    if key == NEW_FULL
                    else "relic effect part (cursed_blood_toll), 2026-12-01"
                ),
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
