"""itch.io request (2026-11-30): Settings -> Effects gets "Legendary Monster Music", which turns off the theme a
legendary monster's summon starts. Wording follows the existing "Summon Cut-ins" / "legendary monsters" translations.
Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Legendary Monster Music": (
        "Musik legendärer Monster",
        "Música de monstruos legendarios",
        "Musique des monstres légendaires",
        "Musica dei mostri leggendari",
        "Música de monstros lendários",
        "伝説のモンスターの音楽",
        "전설의 몬스터 음악",
        "传说怪兽音乐",
    ),
    "Their summon theme takes over the duel music.": (
        "Ihr Beschwörungsthema ersetzt die Duellmusik.",
        "Su tema de Invocación sustituye a la música del duelo.",
        "Leur thème d'Invocation remplace la musique du duel.",
        "Il loro tema di Evocazione sostituisce la musica del duello.",
        "O tema de Invocação deles substitui a música do duelo.",
        "召喚時のテーマがデュエルの音楽に代わって流れます。",
        "소환 테마가 듀얼 음악을 대신합니다.",
        "召唤时的主题曲会取代决斗音乐。",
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
                "kind": "exact",
                "ctx": "effect-options.js Legendary Monster Music (itch Nov 30b)",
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
