"""Dec 11 evening (dec11c, rules2): Thousand-Hand Rite's Extra Deck pile says how its Ritual Monsters are summoned and
lists the Ritual Spells you can activate (ITranscendencEI, Discord Dec 11: "how do you special summon ritual monsters
from your extra deck ... on mobile?"; android/web/mobile.js riteSpellsMarkup), in every language.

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
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    "Ritual Summon these with a Ritual Spell from your hand.": (
        "Beschwöre diese per Ritualbeschwörung mit einem Ritualzauber aus deiner Hand.",
        "Invócalos por Ritual con una Mágica de Ritual de tu mano.",
        "Invoquez-les par Invocation Rituelle avec une Magie Rituelle de votre main.",
        "Evocali tramite Rituale con una Magia Rituale dalla tua mano.",
        "Faça a Invocação-Ritual deles com uma Magia de Ritual da sua mão.",
        "手札の儀式魔法でこれらを儀式召喚します。",
        "패의 의식 마법으로 이 몬스터들을 의식 소환합니다.",
        "使用手牌中的仪式魔法对这些怪兽进行仪式召唤。",
        "使用手牌中的儀式魔法對這些怪獸進行儀式召喚。",
        "استدعِ هذه الوحوش استدعاءً طقسيًا بسحر طقسي من يدك.",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "Dec 11 evening (dec11c): Thousand-Hand Rite, Extra Deck pile note on how its Ritual Monsters are summoned"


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
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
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
