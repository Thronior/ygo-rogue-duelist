"""Cheat mode (user, 2026-11-29): runs changed with the cheat menu cannot enter Ultimate Collector. The import refusal
and the save list's note go in every language. Existing translations are never overwritten. Run once; running it again
changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
PATTERN = "pattern"
TERMS = {
    "Runs changed with the cheat menu cannot enter Ultimate Collector.": (
        "Mit dem Cheat-Menü veränderte Runs können nicht in den Ultimate Collector.",
        "Las partidas modificadas con el menú de trucos no pueden entrar en Ultimate Collector.",
        "Les parties modifiées avec le menu de triche ne peuvent pas entrer dans Ultimate Collector.",
        "Le partite modificate con il menu dei trucchi non possono entrare in Ultimate Collector.",
        "Partidas alteradas com o menu de trapaças não podem entrar no Ultimate Collector.",
        "チートメニューで変更したランはアルティメット・コレクターに入れません。",
        "치트 메뉴로 변경한 런은 얼티밋 컬렉터에 들어갈 수 없습니다.",
        "用作弊菜单修改过的流程无法进入终极收藏家。",
    ),
    "Changed with cheats: cannot be imported": (
        "Mit Cheats verändert: kann nicht importiert werden",
        "Modificada con trucos: no se puede importar",
        "Modifiée avec des triches : importation impossible",
        "Modificata con i trucchi: non si può importare",
        "Alterada com trapaças: não pode ser importada",
        "チートで変更済み：インポートできません",
        "치트로 변경됨: 가져올 수 없음",
        "已用作弊修改：无法导入",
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
                "ctx": "Ultimate Collector import: cheated runs (collector.py, collector-ui.js, 2026-11-29)",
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
