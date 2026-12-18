"""Harpie Lady Sisters' Nest buff (user, 2026-12-01): every Harpie about to be destroyed together, by battle or card effect,
survives once per turn. New relic text in 8 languages (wording follows the old translations). Never overwrites; reruns
change nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
OLD = "Your Harpie monsters gain 800 ATK. The first time each turn that one of your Harpie monsters would be destroyed by battle, it is not."
TERMS = {
    "Your Harpie monsters gain 800 ATK. The first time each turn that one or more of your Harpie monsters would be destroyed by battle or card effect, they are not destroyed.": (
        "Deine „Harpyie“-Monster erhalten 800 ATK. Wenn zum ersten Mal in jedem Spielzug eines oder mehrere deiner „Harpyie“-Monster durch Kampf oder Karteneffekt zerstört würden, werden sie nicht zerstört.",
        'Tus monstruos "Arpía" ganan 800 ATK. La primera vez en cada turno que uno o más de tus monstruos "Arpía" fueran a ser destruidos en batalla o por un efecto de carta, no son destruidos.',
        'Vos monstres "Harpie" gagnent 800 ATK. La première fois à chaque tour qu\'un ou plusieurs de vos monstres "Harpie" devraient être détruits au combat ou par un effet de carte, ils ne sont pas détruits.',
        'I tuoi mostri "Arpia" guadagnano 800 ATK. La prima volta in ogni turno che uno o più dei tuoi mostri "Arpia" verrebbero distrutti in battaglia o da un effetto di una carta, non vengono distrutti.',
        'Seus monstros "Harpia" ganham 800 de ATK. Na primeira vez em cada turno que um ou mais dos seus monstros "Harpia" seriam destruídos em batalha ou por um efeito de card, eles não são destruídos.',
        "自分の「ハーピィ」モンスターの攻撃力は800アップする。各ターン、自分の「ハーピィ」モンスターが最初に戦闘またはカードの効果で破壊される場合、それらは破壊されない。",
        "자신의 「해피」 몬스터의 공격력은 800 올린다. 각 턴에 처음으로 자신의 「해피」 몬스터가 1장 이상 전투 또는 카드의 효과로 파괴될 경우, 그 몬스터는 파괴되지 않는다.",
        "①：自己的「鹰身」怪兽的攻击力上升800。②：每回合1次，自己的「鹰身」怪兽第一次要被战斗或卡的效果破坏的场合，那些怪兽不会被破坏。",
    ),
}


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    template = next((r for r in rows if r["en"] == OLD), None)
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
        row = {
            "group": (template or {}).get("group", "ui"),
            "en": key,
            "kind": (template or {}).get("kind", "exact"),
            "ctx": "relic_fusions.py Harpie Lady Sisters' Nest text (buffed 2026-12-01)",
        }
        rows.append(row)
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
