"""Dec 15 (ShepShaoShep, Discord Dec 14: "the art for Hundred Dragon is also listed under Thousand Dragon"): the first
Thousand Dragon sleeve shows Deds' Hundred Dragon picture, so it is named Hundred Dragon now (data/card-sleeves.json).
The name in every language, following each language's Thousand Dragon name.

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

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar).
TERMS = {
    "Hundred Dragon": (
        "Hundertdrache",
        "Dragón Centenario",
        "Dragon Centenaire",
        "Drago Centenario",
        "Dragão Centenário",
        "百年竜",
        "헌드레드 드래곤",
        "百年龙",
        "百年龍",
        "تنين المئة",
    ),
}
CTX = "Dec 15: card sleeve name (Deds' Hundred Dragon picture, the first Thousand Dragon sleeve)"


def add(lang, table):
    index = LANGS.index(lang)
    fresh = {key: values[index] for key, values in TERMS.items() if key not in table}
    table.update(fresh)
    return len(fresh)


def main():
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        added[lang] = add(lang, table)
        if added[lang]:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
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
