"""Necrovalley Throne's new text (user, 2026-12-13: it also adds "Necrovalley" to the starting hand) in de, es, fr, it, ja,
ko, pt, zh, zh-tw and ar, plus its catalog row. The English key is read from relic_fusions.py; the old text keeps its
translations, the new first sentence follows Metal Coating's wording with each language's official card name
(data/i18n/cards). Never overwrites an existing translation. Pass a folder to write into another copy of data/i18n.
"""

import json
import re
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
import relic_fusions

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"]
OLD = "Your Gravekeeper's monsters gain 800 ATK/DEF. Your Field Spell cannot be destroyed."
TEXT = next(t for k, _, t, *_ in relic_fusions.FUSED if k == "necrovalley_throne")
START = {
    "de": "Füge deiner Starthand 1 „{}“ hinzu. ",
    "es": 'Añade 1 "{}" a tu mano inicial. ',
    "fr": 'Ajoutez 1 "{}" à votre main de départ. ',
    "it": 'Aggiungi 1 "{}" alla tua mano iniziale. ',
    "ja": "「{}」1枚を初期手札に加える。",
    "ko": "「{}」 1장을 자신의 첫 패에 넣는다. ",
    "pt": 'Adicione 1 "{}" à sua mão inicial. ',
    "zh": "把1张「{}」加入自己的起手手卡。",
    "zh-tw": "把1張「{}」加入自己的起手手牌。",
    "ar": 'أضف 1 "{}" إلى يدك التي تبدأ بها. ',
}


def main(base=ROOT / "data/i18n"):
    base = Path(base)
    assert TEXT.endswith(OLD), TEXT
    for lang in LANGS:
        name = json.loads(
            (ROOT / f"data/i18n/cards/{lang}.json").read_text(encoding="utf-8-sig")
        )[str(relic_fusions.NECROVALLEY)][0]
        path = base / f"ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        if TEXT not in table:
            table[TEXT] = START[lang].format(name) + table[OLD]
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
    path = base / "catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    en = re.sub(r"\s+", " ", TEXT).strip()
    if ("relic", en) not in {(r["group"], r["en"]) for r in rows}:
        rows.append(
            {
                "group": "relic",
                "en": en,
                "kind": "exact",
                "ctx": "relic effect (necrovalley_throne)",
            }
        )
        path.write_text(
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )


if __name__ == "__main__":
    main(*sys.argv[1:])
