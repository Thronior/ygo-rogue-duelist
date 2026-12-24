"""Dec 24: the 150K player + Christmas poll (android/web/src/survey/survey-150k.js; user, 2026-12-24) in the 12 game
languages: its banner, intro, the four new questions (loadout, curse, card sleeve, booster pack), the Christmas wish
shadow relic step and the thanks. Strings it shares with the 50K survey are translated already. Translations in
dec24_christmas_poll_terms.json ({lang: {English: text}}).

After this, run tools/i18n/build_bundles.py (the release build does). Existing translations are never overwritten.
Re-running changes nothing. Pass a folder to write into another copy of assets/data/i18n.
"""

import json
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# A plain write fails while a scanner maps the file (Errno 22); install() makes Path.write_text safe.
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ["ar", "de", "es", "fr", "id", "it", "ja", "ko", "pt", "tr", "zh", "zh-tw"]
TERMS = json.loads(
    Path(__file__)
    .with_name("dec24_christmas_poll_terms.json")
    .read_text(encoding="utf-8")
)
CTX = "150K player Christmas poll (survey-150k.js, Dec 24): banner, questions and the Christmas wish shadow relic step"


def save(path, data):
    """Writes one JSON file the way the i18n tools do (one-space indent, LF)."""
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


def main(base=ROOT / "assets/data/i18n"):
    """Adds the missing translations to ui/<lang>.json and the new English strings to catalog.json."""
    base = Path(base)
    keys = list(TERMS["de"])
    added = {}
    for lang in LANGS:
        assert set(TERMS[lang]) == set(keys), lang
        path = base / f"ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        fresh = {en: text for en, text in TERMS[lang].items() if en not in table}
        if fresh:
            table.update(fresh)
            save(path, table)
        added[lang] = len(fresh)
    path = base / "catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    known = {(row["group"], row["en"]) for row in rows}
    new = [
        {
            "group": "ui",
            "en": en,
            "kind": "pattern" if "{0}" in en else "exact",
            "ctx": CTX,
        }
        for en in keys
        if ("ui", en) not in known
    ]
    if new:
        save(path, rows + new)
    print("added", added, "catalog", len(new))


if __name__ == "__main__":
    main(*sys.argv[1:])
