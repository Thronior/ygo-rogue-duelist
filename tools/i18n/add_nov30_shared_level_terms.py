"""Shared Challenge Level starts (user, 2026-11-30): 3 duelists beating Level X now let everyone start at the next level,
so the level menu's note names both levels. Existing translations are never overwritten. Running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Three of your duelists have beaten Level {0}, so every duelist can start at Level {1}.": (
        "Drei deiner Duellanten haben Stufe {0} geschafft, daher kann jeder Duellant auf Stufe {1} beginnen.",
        "Tres de tus duelistas han superado el Nivel {0}, así que todos pueden empezar en el Nivel {1}.",
        "Trois de vos duellistes ont battu le Niveau {0} : tous peuvent commencer au Niveau {1}.",
        "Tre dei tuoi duellanti hanno superato il Livello {0}, quindi tutti possono iniziare dal Livello {1}.",
        "Três dos seus duelistas venceram o Nível {0}, então todos podem começar no Nível {1}.",
        "3人のデュエリストがレベル{0}をクリアしたので、全員がレベル{1}から始められる。",
        "듀얼리스트 3명이 레벨 {0}을 클리어해서 모든 듀얼리스트가 레벨 {1}부터 시작할 수 있습니다.",
        "你已有三名决斗者通关等级{0}，所有决斗者都可以从等级{1}开始。",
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
    old = "Three of your duelists have beaten Level {0}, so every duelist can start there."
    kind = next((r.get("kind") for r in rows if r["en"] == old), "pattern")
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
                "kind": kind,
                "ctx": "mobile.js level menu: shared Challenge Level start note (2026-11-30)",
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh), "kind", kind)


if __name__ == "__main__":
    main()
