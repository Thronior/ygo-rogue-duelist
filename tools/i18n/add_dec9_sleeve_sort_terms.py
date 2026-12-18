"""Cosmetics > Card Sleeve > Sort (user, 2026-12-09, android/web/src/cosmetics/sleeve-sort.js): the two new sort names, in the 8
languages plus Arabic. The other sort names ("Sort", "Default", "Monster", "Monster Type", "Color", "Name", "Newest",
"Duelist") already exist everywhere and are left as they are. After this, run tools/i18n/build_bundles.py.
Existing translations (Arabic included) are never overwritten; running it again changes nothing.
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
TERMS = {
    # The sleeve's kind of design: Rogue Duelist designs, duelist portraits, foil frames, card backs, card art.
    "Design": {
        "de": "Design",
        "es": "Diseño",
        "fr": "Style",
        "it": "Design",
        "pt": "Design",
        "ja": "デザイン",
        "ko": "디자인",
        "zh": "设计",
        "ar": "التصميم",
    },
    # Sorted by the kind of unlock condition (from the start, duel feats, opponents, bosses ...).
    "How to unlock": {
        "de": "Art der Freischaltung",
        "es": "Cómo desbloquear",
        "fr": "Comment débloquer",
        "it": "Come sbloccare",
        "pt": "Como desbloquear",
        "ja": "入手方法",
        "ko": "해금 방법",
        "zh": "解锁方式",
        "ar": "طريقة الفتح",
    },
}
CONTEXT = (
    "Cosmetics > Card Sleeve > Sort list: a sort name (sleeve-sort.js), 2026-12-09"
)


def main():
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        fresh = {en: values[lang] for en, values in TERMS.items() if en not in table}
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
    rows = json.loads(catalog_path.read_text(encoding="utf-8-sig"))
    known = {r["en"] for r in rows}
    fresh = [en for en in TERMS if en not in known]
    for en in fresh:
        rows.append({"group": "ui", "en": en, "kind": "exact", "ctx": CONTEXT})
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
