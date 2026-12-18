"""Amplified Ojamagic summons 2 Ojama Tokens instead of 3 (user, 2026-12-12: "nerf the amplified ojama token curse to
summon 2 instead of 3 tokens"). The new English text gets each language's earlier translation with the count changed;
the catalog row of the old text now holds the new one. Existing translations are never overwritten; re-running changes
nothing. After this, run tools/i18n/build_bundles.py (tools/build_android.py does it at release).
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

TAIL = " (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. They cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 1000 damage."
OLD = 'At the start of the Duel: Special Summon 3 "Ojama Tokens"' + TAIL
NEW = 'At the start of the Duel: Special Summon 2 "Ojama Tokens"' + TAIL
# The count in each language's old translation.
COUNT = {
    "ar": ('خاصًا 3 "', 'خاصًا 2 "'),
    "de": ("Beschwöre 3 „", "Beschwöre 2 „"),
    "es": ('Especial 3 "', 'Especial 2 "'),
    "fr": ('Spécialement 3 "', 'Spécialement 2 "'),
    "it": ('Specialmente 3 "', 'Specialmente 2 "'),
    "ja": ("３体", "２体"),
    "ko": ("3장", "2장"),
    "pt": ('Especial 3 "', 'Especial 2 "'),
    "zh-tw": ("召喚3隻", "召喚2隻"),
    "zh": ("把3只", "把2只"),
}


def main():
    added = {}
    for lang, (before, after) in COUNT.items():
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        if NEW in table or OLD not in table:
            added[lang] = 0
            continue
        old = table[OLD]
        assert old.count(before) == 1, (lang, old)
        table[NEW] = old.replace(before, after)
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
        added[lang] = 1
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    changed = 0
    if not any(r.get("en") == NEW for r in rows):
        for row in rows:
            if row.get("en") == OLD:
                row["en"] = NEW
                row["ctx"] = (
                    "Ojamagic amplified text: 2 Tokens once at the start of the Duel (3 until Dec 12)"
                )
                changed += 1
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", changed)


if __name__ == "__main__":
    main()
