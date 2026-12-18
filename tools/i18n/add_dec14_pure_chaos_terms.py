"""Pure Chaos (pure_chaos.py; user, 2026-12-14) in de, es, fr, it, ja, ko, pt, zh, zh-tw and ar: its name, text, the
"Current effect" label and every rolled effect. The rolled texts are i18n.js patterns: a sentence per template with {0}
for its subject phrase (a Type, Attribute, archetype or card kind, in the form the sentence needs) or a card name, and
{1} for a number; the subject phrases have their own entries (archetypes: '"{0}" monsters' patterns, the archetype name
then comes from the card bundle's set names). Translations in dec14_pure_chaos_terms.json ({lang: {English: text}}).
_legacy/tests/game/test_pure_chaos_i18n.py checks that every rolled effect translates whole. Never overwrites an existing
translation. Pass a folder to write into another copy of data/i18n."""

import json
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"]
TERMS = json.loads(
    (Path(__file__).with_name("dec14_pure_chaos_terms.json")).read_text(
        encoding="utf-8"
    )
)


def main(base=ROOT / "data/i18n"):
    base = Path(base)
    keys = list(TERMS["de"])
    for lang in LANGS:
        assert set(TERMS[lang]) == set(keys), lang
        path = base / f"ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        added = {en: local for en, local in TERMS[lang].items() if en not in table}
        if added:
            table.update(added)
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
    path = base / "catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    have = {(r["group"], r["en"]) for r in rows}
    new = [
        {
            "group": "relic",
            "en": en,
            "kind": "pattern" if "{0}" in en else "exact",
            "ctx": "relic effect (pure_chaos)",
        }
        for en in keys
        if ("relic", en) not in have
    ]
    if new:
        path.write_text(
            json.dumps(rows + new, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )


if __name__ == "__main__":
    main(*sys.argv[1:])
