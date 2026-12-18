"""Translates the duel's effect chooser (Thronior on Discord, 2026-11-29: a card with several effects shows one Activate
that opens a window to choose the effect). "Choose effect", "Activate" and "Cancel" are already translated. An effect
with no name of its own is "Effect N" (exact entries, so no "Effect {0}" pattern catches other text); an effect another
card or a relic gave is "From <its name>" ({0} is looked up, so a relic's name is translated too).
Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "From {0}": (
        "Durch {0}",
        "Otorgado por {0}",
        "Accordé par {0}",
        "Concesso da {0}",
        "Concedido por {0}",
        "{0}による効果",
        "{0}의 효과",
        "来自{0}",
    ),
    # Summoning procedures (Dragon Lord's Decree on Discord): the card's own condition, or one another card or relic gives.
    "Its own condition": (
        "Eigene Bedingung",
        "Su propia condición",
        "Sa propre condition",
        "La sua condizione",
        "Condição própria",
        "このカード自身の条件",
        "이 카드 자신의 조건",
        "此卡自身的条件",
    ),
    "Granted by another card or relic": (
        "Von einer anderen Karte oder einem Relikt",
        "Otorgado por otra carta o reliquia",
        "Accordé par une autre carte ou une relique",
        "Concesso da un'altra carta o reliquia",
        "Concedido por outra carta ou relíquia",
        "他のカードかレリックによる効果",
        "다른 카드나 유물의 효과",
        "来自其他卡或遗物",
    ),
    # A Union monster's unequip (the Union rule's own string says "Special Summon").
    "Unequip": (
        "Ausrüstung lösen",
        "Desequipar",
        "Déséquiper",
        "Rimuovi equipaggiamento",
        "Desequipar",
        "装備解除",
        "장착 해제",
        "解除装备",
    ),
}
for n in range(1, 9):
    TERMS[f"Effect {n}"] = (
        f"Effekt {n}",
        f"Efecto {n}",
        f"Effet {n}",
        f"Effetto {n}",
        f"Efeito {n}",
        f"効果{n}",
        f"효과 {n}",
        f"效果{n}",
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
        count = 0
        for key, values in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": "Duel effect chooser, 2026-11-29",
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
