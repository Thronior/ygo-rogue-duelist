"""Dec 15 (fusion materials): a discovered fused relic's window marks the Fusion Materials this run owns "Owned"
(android/web/mobile.js fusionMaterialMarkup). Arabic also gets the fusion hint's older lines, which it never had.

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
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar). "Owned" agrees with "relic" (Relikt, reliquia, relique, reliquia,
# relíquia, أثر).
TERMS = {
    "Owned": (
        "Im Besitz",
        "En tu poder",
        "Possédée",
        "Posseduta",
        "Você tem",
        "所持",
        "보유",
        "已拥有",
        "已擁有",
        "مملوك",
    ),
}
# Arabic only: the hint's lines from Nov 22 (relic-inspect.js fusionHint).
ARABIC = {
    "Fusion Material for": "مادة انصهار لـ",
    "You own {0} of {1}": "تملك {0} من {1}",
    "Fused this run": "انصهر في هذه الجولة",
}
CTX = "Dec 15 (fusion materials): a Fusion Material this run owns, on a discovered fused relic's window"


def main(base=ROOT):
    added = {}
    for index, lang in enumerate(LANGS):
        path = base / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        wanted = {key: values[index] for key, values in TERMS.items()}
        if lang == "ar":
            wanted.update(ARABIC)
        fresh = {key: value for key, value in wanted.items() if key not in table}
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = base / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": CTX,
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
    # An optional folder holding a data/i18n copy (tests, or a clean checkout); the game's own by default.
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
