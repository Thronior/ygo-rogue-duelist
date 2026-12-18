"""Dec 9 player review, UI area (Discord Dec 9): the amplified Time Limit text now says "after 15 turns ... (counting that
turn as the 1st turn)" instead of "20 turns (counting that turn as the 6th turn)" (Nori) (the Junk duel-start hint
was dropped on the user's call, Dec 9). Every language, Arabic included.

The 15-turn text is the 1st-turn text of add_dec8_curse_terms.py with 20 turned into 15, so "Final Countdown" keeps each
language's card name. After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running
changes nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "tools/i18n"))
from add_dec8_curse_terms import AR as AR8
from add_dec8_curse_terms import FC, FC_TEXT, LANGS
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

FC15_TEXT = FC_TEXT.format("1st").replace("after 20 turns", "after 15 turns")
assert FC15_TEXT != FC_TEXT.format("1st")
FC15 = tuple(text.replace("20", "15") for text in FC["1st"])
assert all(a != b and b.count("15") == 1 for a, b in zip(FC["1st"], FC15))
TERMS = {
    FC15_TEXT: FC15,
}
AR = {
    FC15_TEXT: AR8[FC_TEXT.format("1st")].replace("20", "15"),
}
assert AR[FC15_TEXT] != AR8[FC_TEXT.format("1st")] and set(AR) == set(TERMS)


def main():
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
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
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
                "group": "curse",
                "en": key,
                "kind": "exact",
                "ctx": "Dec 9 review: amplified Time Limit text and Junk duel-start hint",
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
