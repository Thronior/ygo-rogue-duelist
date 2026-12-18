"""Relic renames (user, Dec 10, with Deds' relic cutouts): Amber Fossil is now "Scales and Claws" and Underdog's Banner
is now "Underdog's Emblem" (its banner picture moved to the Rallying Banner fused relic). Each language renames its own
relic name: the new English key gets the translation and the old key goes. The catalog row keeps its context.

After this, run tools/i18n/build_bundles.py. Re-running changes nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

RENAMES = {
    "Amber Fossil": (
        "Scales and Claws",
        {
            "de": "Schuppen und Klauen",
            "es": "Escamas y Garras",
            "fr": "Écailles et Griffes",
            "it": "Squame e Artigli",
            "pt": "Escamas e Garras",
            "ja": "鱗と爪",
            "ko": "비늘과 발톱",
            "zh": "鳞与爪",
            "ar": "حراشف ومخالب",
        },
    ),
    "Underdog's Banner": (
        "Underdog's Emblem",
        {
            "de": "Emblem des Außenseiters",
            "es": "Emblema del Desvalido",
            "fr": "Emblème de l'Outsider",
            "it": "Emblema dello Sfavorito",
            "pt": "Emblema do Azarão",
            "ja": "弱者の紋章",
            "ko": "약자의 문장",
            "zh": "弱者的徽章",
            "ar": "شعار المستضعف",
        },
    ),
}
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")


def main():
    changed = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for old, (new, names) in RENAMES.items():
            if table.get(new) != names[lang]:
                table[new] = names[lang]
                count += 1
            if old in table:
                del table[old]
                count += 1
        if count:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        changed[lang] = count
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    renamed = 0
    for row in rows:
        if row.get("group") == "relic" and row["en"] in RENAMES:
            row["en"] = RENAMES[row["en"]][0]
            renamed += 1
    if renamed:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("changed", changed, "catalog rows", renamed)


if __name__ == "__main__":
    main()
