"""Adds the opponent the user placed on 2026-11-29: The Vagabond (Tier 1, deck by Nazz). Its theme text goes in every
language, with each language's official card names from data/i18n/cards (Japanese, Korean and Chinese use the OCG
names of Gradius and Gradius' Option). The name itself is the English one everywhere: the Tag Force player character
has no official name in any language. Ethan Shark's added Tier 1 deck uses his existing theme. Existing translations
are never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
PATTERN = "pattern"
TERMS = {
    "A space shooter deck that sends Gradius into battle with Gradius' Option, equip Spells and battle Traps.": (
        "Ein Weltraum-Shooter-Deck, das Gradius mit Gradius' Option, Ausrüstungszaubern und Kampffallen in die Schlacht schickt.",
        "Un deck de naves espaciales que manda a Gradius a la batalla con Opción de Gradius, Cartas Mágicas de Equipo y Trampas de batalla.",
        "Un deck de shoot'em up spatial qui envoie Gradius au combat avec Option de Gradius, des Cartes Magie d'Équipement et des Pièges de combat.",
        "Un Deck da sparatutto spaziale che manda Gradius in battaglia con Opzione di Gradius, Carte Magia Equipaggiamento e Trappole da battaglia.",
        "Um deck de nave espacial que manda Gradius para a batalha com Opção de Gradius, Cards de Magia de Equipamento e Armadilhas de batalha.",
        "「超時空戦闘機ビック・バイパー」を「オプション」、装備魔法、戦闘用の罠で支えて出撃させる、宇宙シューティングのデッキ。",
        '"초시공 전투기 빅 바이퍼"를 "옵션", 장착 마법, 전투용 함정으로 지원하며 출격시키는 우주 슈팅 덱입니다.',
        "用「子机」、装备魔法和战斗用陷阱支援「超时空战斗机 V形蛇」出击的太空射击卡组。",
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
                "ctx": "opponent theme added 2026-11-29 (The Vagabond)",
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
