"""Behaviour flag a0d7af0fd6 (2026-12-01): counters other than Spell Counters (Balloon Lizard's, A-Counters, Wedge
Counters...) now show on the card in the duel, with the hover text "{0} Counters". Its translations follow the existing
"{0} Spell Counters" pattern in the 8 game languages. Existing translations are never overwritten. Run once; running it
again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "{0} Counters": (
        "{0} Zählmarken",
        "{0} Contadores",
        "{0} Compteurs",
        "{0} Segnalini",
        "{0} Marcadores",
        "カウンター{0}個",
        "카운터 {0}개",
        "{0}个指示物",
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
                "kind": "pattern",
                "ctx": "hover text (title) of a card's non-Spell counters in the duel, 2026-12-01",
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
