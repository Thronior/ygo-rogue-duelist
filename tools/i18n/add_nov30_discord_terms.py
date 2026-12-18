"""Discord fixes (2026-11-30): Field of Attraction (Magnet Warriors loadout) can also search Valkyrion the Magna Warrior.
Each language uses its own existing "Magnet Warrior" wording and its existing Valkyrion card name. Existing translations
are never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
PATTERN = "pattern"
TERMS = {
    'Each time you Normal Summon a "Magnet Warrior" monster, add 1 "Magnet Warrior" monster with a different name, or 1 "Valkyrion the Magna Warrior", from your Deck to your hand.': (
        "Jedes Mal, wenn du ein „Magnetkrieger“-Monster als Normalbeschwörung beschwörst, füge deiner Hand 1 „Magnetkrieger“-Monster mit einem anderen Namen oder 1 „Valkyrion, Magnetkrieger“ von deinem Deck hinzu.",
        'Cada vez que Invoques de Modo Normal un monstruo "Guerrero Magnético", añade a tu mano, desde tu Deck, 1 monstruo "Guerrero Magnético" con un nombre diferente o 1 "Valkyrion el Guerrero Magno".',
        'Chaque fois que vous Invoquez Normalement un monstre "Guerrier Magnétique", ajoutez 1 monstre "Guerrier Magnétique" avec un nom différent, ou 1 "Valkyrion, le Guerrier Magnétique", depuis votre Deck à votre main.',
        'Ogni volta che Evochi Normalmente un mostro "Guerriero Magnetico", aggiungi dal tuo Deck alla tua mano 1 mostro "Guerriero Magnetico" con un nome diverso o 1 "Valkyrion Guerriero Magnetico".',
        'Sempre que você Invocar por Invocação-Normal um monstro "Guerreiro Ímã", adicione do seu Deck à sua mão 1 monstro "Guerreiro Ímã" com um nome diferente ou 1 "Valkyrion, o Guerreiro Ímã".',
        "「マグネット・ウォリアー」モンスターを通常召喚する度に、カード名が異なる「マグネット・ウォリアー」モンスター1体または「磁石の戦士マグネット・バルキリオン」1体をデッキから手札に加える。",
        "「마그넷 워리어」 몬스터를 일반 소환할 때마다, 덱에서 카드명이 다른 「마그넷 워리어」 몬스터 1장 또는 「자석의 전사 마그넷 발키리온」 1장을 패에 넣는다.",
        "每次自己把「磁石战士」怪兽通常召唤时，从自己卡组把1只卡名不同的「磁石战士」怪兽或1只「磁石战士 电磁武神」加入手卡。",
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
                "kind": PATTERN if "{0}" in key else "exact",
                "ctx": "variant_relics.py Field of Attraction text (Discord 2026-11-30)",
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
