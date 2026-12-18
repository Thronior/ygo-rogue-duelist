"""Bandit Keith's Fiendish Engine loadout (user, 2026-12-13): it replaces the Metalmorph loadout. Its name follows each
language's official name of "Fiendish Engine Ω" (data/i18n/cards), without the Ω, in all 10 languages, plus the catalog
row. It starts with Machine Duplication, which is already translated (the user: no new starting relic). Never overwrites
an existing translation. Each file is read right before it is written, and only if it round-trips unchanged, because
other sessions edit these files too."""

import json
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"]
LOADOUT = "Fiendish Engine"
LOADOUTS = (
    "Teuflische Maschine",
    "Motor Demoníaco",
    "Moteur Démoniaque",
    "Motore Demoniaco",
    "デモニック・モーター",
    "데모닉 모터",
    "Motor Demoníaco",
    "魔机马达",
    "魔鬼馬達",
    "المحرك الوحشي",
)


def rewrite(path, change):
    raw = path.read_text(encoding="utf-8-sig")
    value = json.loads(raw)
    assert json.dumps(value, ensure_ascii=False, indent=1) + "\n" == raw, (
        f"{path} does not round-trip; edit it by hand"
    )
    change(value)
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


def bundle(path, lang):
    """android/web/public/i18n/<lang>.json (tools/i18n/build_bundles.py format): the name goes in its ui table."""
    raw = path.read_bytes().decode("utf8")
    value = json.loads(raw)
    assert json.dumps(value, ensure_ascii=False, separators=(",", ":")) == raw, (
        f"{path} does not round-trip"
    )
    value["ui"].setdefault(LOADOUT, LOADOUTS[LANGS.index(lang)])
    new = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if new != raw:
        path.write_bytes(new.encode("utf8"))


def main():
    for i, lang in enumerate(LANGS):
        rewrite(
            ROOT / f"data/i18n/ui/{lang}.json",
            lambda table: table.setdefault(LOADOUT, LOADOUTS[i]),
        )
        bundle(ROOT / f"android/web/public/i18n/{lang}.json", lang)

    def catalog(rows):
        if ("character", LOADOUT) not in {(r["group"], r["en"]) for r in rows}:
            rows.append(
                {
                    "group": "character",
                    "en": LOADOUT,
                    "kind": "exact",
                    "ctx": "variant title of Bandit Keith",
                }
            )

    rewrite(ROOT / "data/i18n/catalog.json", catalog)


if __name__ == "__main__":
    main()
