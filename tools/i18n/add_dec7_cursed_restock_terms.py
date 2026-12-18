"""Cursed Restock's clearer drawback (crimsonvarkid on itch, 2026-12-07): "You can only buy one item per reroll." read as
"only after you reroll"; the rule is one purchase from each shop stock, the first stock included. The new drawback
sentence, the joined relic text (approved_relics.py, its upside unchanged) and the shop's refusal message, in the 8 game
languages. Wording follows the existing shop terms (reroll: Aktualisierung / renovación / relance / cambio / atualização /
リロール / 리롤 / 刷新). Existing translations are never overwritten; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
NAME = "Cursed Restock"
UPSIDE = "You get 2 free rerolls per shop."
DRAWBACK = "You can only buy 1 item from each shop stock: the first stock, and each new stock after a reroll."
TEXT = UPSIDE + " " + DRAWBACK
REFUSAL = "Cursed Restock: you can only buy 1 item from each shop stock."
DRAWBACKS = (
    "Du kannst aus jedem Shop-Angebot nur 1 Artikel kaufen: aus dem ersten Angebot und aus jedem neuen Angebot nach einer Aktualisierung.",
    "Solo puedes comprar 1 artículo de cada surtido de la tienda: el primer surtido y cada surtido nuevo tras una renovación.",
    "Vous ne pouvez acheter qu'un seul article par stock de la boutique : le premier stock, et chaque nouveau stock après une relance.",
    "Puoi comprare solo 1 articolo da ogni assortimento del negozio: il primo assortimento e ogni nuovo assortimento dopo un cambio.",
    "Você só pode comprar 1 item de cada estoque da loja: o primeiro estoque e cada estoque novo após uma atualização.",
    "ショップの品揃えごとに1つの商品しか購入できない（最初の品揃えと、リロール後の新しい品揃えごと）。",
    "상점 진열마다 상품을 1개만 구입할 수 있다(처음 진열과, 리롤 후의 새 진열마다).",
    "每批商店货品只能购买1件商品（包括第一批货品，以及每次刷新后的新一批货品）。",
)
REFUSALS = (
    "Du kannst aus jedem Shop-Angebot nur 1 Artikel kaufen.",
    "Solo puedes comprar 1 artículo de cada surtido de la tienda.",
    "Vous ne pouvez acheter qu'un seul article par stock de la boutique.",
    "Puoi comprare solo 1 articolo da ogni assortimento del negozio.",
    "Você só pode comprar 1 item de cada estoque da loja.",
    "ショップの品揃えごとに1つの商品しか購入できない。",
    "상점 진열마다 상품을 1개만 구입할 수 있다.",
    "每批商店货品只能购买1件商品。",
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
        assert table.get(UPSIDE) and table.get(NAME), (
            lang,
            "Cursed Restock has no translation to build on",
        )
        join = "" if lang in ("ja", "zh") else " "
        colon = "：" if lang in ("ja", "zh") else ": "
        terms = {
            DRAWBACK: DRAWBACKS[index],
            TEXT: table[UPSIDE] + join + DRAWBACKS[index],
            REFUSAL: table[NAME] + colon + REFUSALS[index],
        }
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
    ctx = {
        DRAWBACK: "Cursed Restock drawback (approved_relics.CURSED_PARTS), 2026-12-07",
        TEXT: "relic text (approved_relics.py cursed_restock), 2026-12-07",
        REFUSAL: "shop refusal (campaign_expansion.buy, mobile.js select-purchase), 2026-12-07",
    }
    fresh = [key for key in ctx if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui" if key == REFUSAL else "relic",
                "en": key,
                "kind": "exact",
                "ctx": ctx[key],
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
