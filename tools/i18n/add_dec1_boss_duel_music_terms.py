"""User, 2026-12-01: Settings -> Effects gets "Boss Duel Music"; off, boss duels play your chosen or the normal duel music.
Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Boss Duel Music": (
        "Bossduell-Musik",
        "Música de duelos contra jefes",
        "Musique des duels de boss",
        "Musica dei duelli contro i boss",
        "Música dos duelos contra chefes",
        "ボスデュエルの音楽",
        "보스 듀얼 음악",
        "首领决斗音乐",
    ),
    "Boss duels play the boss's own theme.": (
        "Bossduelle spielen das eigene Thema des Bosses.",
        "Los duelos contra jefes usan el tema propio del jefe.",
        "Les duels de boss jouent le thème propre au boss.",
        "I duelli contro i boss usano il tema del boss.",
        "Os duelos contra chefes tocam o tema do próprio chefe.",
        "ボスデュエルではボス専用のテーマが流れます。",
        "보스 듀얼에서는 보스 전용 테마가 흐릅니다.",
        "首领决斗会播放首领自己的主题曲。",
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
                "ctx": "effect-options.js Boss Duel Music (2026-12-01)",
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
