"""Dec 16: The Seal of Orichalcos sleeve asked for "Defeat Dartz as an opponent 5 times", but Dartz is never an opponent.
It now asks for 3 runs won with Dartz (data/card-sleeves.json, sleeve_progress.py). The old text is renamed in place in
every ui file and in the catalog; the new wording follows each language's "Win 5 Tag runs." and its name for Dartz.

After this, run tools/i18n/build_bundles.py (the release build does). Re-running changes nothing.
usage: add_dec16_dartz_sleeve_terms.py [root]   (root defaults to the repository)"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
OLD = "Defeat Dartz as an opponent 5 times (across runs)."
NEW = "Win 3 runs with Dartz."
# (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
VALUES = (
    "Gewinne 3 Durchläufe mit Dartz.",
    "Gana 3 partidas con Dartz.",
    "Gagnez 3 parties avec Dartz.",
    "Vinci 3 partite con Dartz.",
    "Vença 3 Jornadas com Dartz.",
    "ダーツで3回ランに勝利する。",
    "다츠로 런에서 3번 승리한다.",
    "使用达兹赢得3次冒险。",
    "使用達茲贏得3次冒險。",
    "اربح 3 جولات مع Dartz.",
)
CTX = "Deds' card sleeve unlock condition (Cosmetics, Achievements): The Seal of Orichalcos, runs won with Dartz, 2026-12-16"


def renamed(table, value):
    """The table with OLD replaced by NEW at the same place (NEW appended if OLD is gone)."""
    if NEW in table and OLD not in table:
        return None
    out = {}
    for key, old_value in table.items():
        if key == OLD:
            out[NEW] = value
        elif key != NEW:
            out[key] = old_value
    out.setdefault(NEW, value)
    return out


def main(root=ROOT):
    root = Path(root)
    changed = []
    for lang, value in zip(LANGS, VALUES):
        path = root / f"data/i18n/ui/{lang}.json"
        table = renamed(json.loads(path.read_text(encoding="utf8")), value)
        if table is not None:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
            changed.append(lang)
    catalog_path = root / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    if not any(r.get("en") == NEW for r in rows):
        row = next((r for r in rows if r.get("en") == OLD), None)
        if row:
            row.update(en=NEW, ctx=CTX)
        else:
            rows.append({"group": "ui", "en": NEW, "kind": "exact", "ctx": CTX})
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
        changed.append("catalog")
    print("changed", changed)


if __name__ == "__main__":
    main(*sys.argv[1:2])
