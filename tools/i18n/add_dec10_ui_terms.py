"""Dec 10 player review, UI area. Discord Dec 10 (Nori): the Toon shop boost is called "Toon cards" (it holds Toon World
and the other Toon Spells and Traps, so "Toon monsters" was wrong). Each language follows its own "Harpie cards" label.
The card type filter of the card search (Sigma) only uses terms every language already has.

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

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Toon cards": (
        "„Toon“-Karten",
        'Cartas "Toon"',
        "Cartes Toon",
        "Carte Toon",
        "Cards Toon",
        "「トゥーン」カード",
        "툰 카드",
        "卡通卡",
    ),
}
AR = {
    "Toon cards": "بطاقات تون",
}
assert set(AR) == set(TERMS) and all(len(v) == len(LANGS) for v in TERMS.values())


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
    path = ROOT / "data/i18n/ui/ar.json"
    table = json.loads(path.read_text(encoding="utf8"))
    fresh_ar = {key: text for key, text in AR.items() if key not in table}
    if fresh_ar:
        table.update(fresh_ar)
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    added["ar"] = len(fresh_ar)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": 'Dec 10 review: Toon shop boost label (was "Toon monsters")',
            }
        )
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
