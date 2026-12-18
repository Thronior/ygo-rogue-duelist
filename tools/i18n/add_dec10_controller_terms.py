"""Dec 10, controller pass (user: "improve the controller support and navigation"). The controller legend's two new
hints (android/web/mobile.js, the `legend` hook of installGamepad): RB / LB switch tabs, the triggers turn pages.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
CTX = "Controller button legend (a short label next to the button icons)"
# English: (de, es, fr, it, pt, ja, ko, zh, ar)
TERMS = {
    "Tabs": (
        "Reiter",
        "Pestañas",
        "Onglets",
        "Schede",
        "Abas",
        "タブ",
        "탭",
        "标签页",
        "التبويبات",
    ),
    "Page": (
        "Seite",
        "Página",
        "Page",
        "Pagina",
        "Página",
        "ページ",
        "페이지",
        "页",
        "الصفحة",
    ),
}


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
