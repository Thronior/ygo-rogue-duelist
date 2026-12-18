"""Scorching Strikes (shadow relic) gets a third sentence (behaviour flag ad3082d1c7, 2026-12-01; the user's 2026-11-27
call): the effect damage it converts from battle damage is never turned into LP gain by Reversed Remedy or the Effect
Reverser curse. The full text and the new sentence in the 8 game languages, worded like the relic's existing
translations (pt says PV). Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
OLD = "Battle damage your opponent would take is inflicted as effect damage instead. Halve that damage (rounded down)."
NEW = "Effects that change damage into LP gain do not apply to that damage."
NEW_TEXT = (
    "Effekte, die Schaden in LP-Gewinn umwandeln, werden auf diesen Schaden nicht angewendet.",
    "Los efectos que convierten el daño en ganancia de LP no se aplican a ese daño.",
    "Les effets qui changent les dommages en gain de LP ne s'appliquent pas à ces dommages.",
    "Gli effetti che trasformano il danno in guadagno di LP non si applicano a quel danno.",
    "Efeitos que transformam dano em ganho de PV não se aplicam a esse dano.",
    "ダメージをLP回復に変える効果は、そのダメージには適用されない。",
    "데미지를 LP 회복으로 바꾸는 효과는, 그 데미지에는 적용되지 않는다.",
    "把伤害变成基本分回复的效果不适用于那个伤害。",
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
        terms = {NEW: NEW_TEXT[index]}
        sep = "" if lang in ("ja", "zh") else " "
        if OLD in table:
            terms[OLD + " " + NEW] = table[OLD] + sep + NEW_TEXT[index]
        # The shadow relic screen shows the drawback half on its own (cursedParts): "Halve ... Effects that ...".
        HALF = "Halve that damage (rounded down)."
        if HALF in table:
            terms[HALF + " " + NEW] = table[HALF] + sep + NEW_TEXT[index]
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
    fresh = [key for key in (OLD + " " + NEW, NEW) if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "relic",
                "en": key,
                "kind": "exact",
                "ctx": "shadow relic effect (cursed_scorching_strikes), 2026-12-01",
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
