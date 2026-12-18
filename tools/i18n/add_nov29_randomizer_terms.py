"""Randomized cards in every language (2026-11-29): the clause table that android/web/src/cards/random-text.js translates a
randomized card's text with.

Sources (kept in the repo):
  data/i18n/random/units.json    every clause randomized texts are made of, most used first (tools/i18n/random_units.mjs
                                 from a corpus of tools/i18n/random_corpus.py)
  data/i18n/random/<lang>.json   {"units": {English clause: translation}} per language
Writes android/web/public/i18n/random/<lang>.json, the file i18n.js loads once a randomized card is shown:
  {"join": "" or " ", "digits": "fullwidth" (Japanese), "types": {...}, "attributes": {...}, "units": {...}}
Types and Attributes come from each language's own UI dictionary (data/i18n/ui/<lang>.json), so card text and the rest
of the game name them alike. A translation whose placeholders differ from its clause is left out (and reported).

  python/python.exe -B tools/i18n/add_nov29_randomizer_terms.py                 build the client files
  python/python.exe -B tools/i18n/add_nov29_randomizer_terms.py --merge <dir>   first add <dir>/<lang>/*.json
                                                                                 (translated chunks; never overwrites)
tools/i18n/build_bundles.py calls build(), so tools/build_android.py refreshes these files too.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import write_bytes

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar", "tr")
SOURCE = ROOT / "data/i18n/random"
RACES = [
    "Beast-Warrior",
    "Winged Beast",
    "Sea Serpent",
    "Spellcaster",
    "Warrior",
    "Fairy",
    "Fiend",
    "Zombie",
    "Machine",
    "Aqua",
    "Pyro",
    "Rock",
    "Plant",
    "Insect",
    "Thunder",
    "Dragon",
    "Beast",
    "Dinosaur",
    "Fish",
    "Reptile",
]  # random-text.js RACES
ATTRIBUTES = ["EARTH", "WATER", "FIRE", "WIND", "LIGHT", "DARK"]
PLACEHOLDER = re.compile(r"\{[nqra]\d+\}")


def placeholders(s):
    return sorted(PLACEHOLDER.findall(s))


def _read(path, default):
    return (
        json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else default
    )


def _dump(path, data, compact=False):
    text = (
        json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if compact
        else json.dumps(data, ensure_ascii=False, indent=1)
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    write_bytes(path, (text + ("" if compact else "\n")).encode("utf8"))


def merge(folder):
    """Adds translated chunks (<folder>/<lang>/*.json, {clause: translation}) to the sources; existing ones stay."""
    for lang in LANGS:
        files = sorted(Path(folder, lang).glob("*.json"))
        if not files:
            continue
        path = SOURCE / f"{lang}.json"
        source = _read(path, {"units": {}})
        added = 0
        for f in files:
            for en, local in json.loads(f.read_text(encoding="utf-8-sig")).items():
                if (
                    isinstance(local, str)
                    and local.strip()
                    and en not in source["units"]
                ):
                    source["units"][en] = local.strip()
                    added += 1
        source["units"] = dict(sorted(source["units"].items()))
        _dump(path, source)
        print(f"{lang}: +{added} ({len(source['units'])} clauses)")


def build(out_dir=None):
    out_dir = Path(out_dir or ROOT / "android/web/public/i18n/random")
    keys = [u["key"] for u in _read(SOURCE / "units.json", [])]
    report = {}
    for lang in LANGS:
        ui = _read(ROOT / f"data/i18n/ui/{lang}.json", {})
        units = _read(SOURCE / f"{lang}.json", {"units": {}})["units"]
        good, bad = {}, []
        known = set(keys)
        for en, local in units.items():
            if en not in known:
                continue  # a clause the texts no longer have (the generator's wording changed): not shipped
            (
                good.__setitem__(en, local)
                if placeholders(en) == placeholders(local)
                else bad.append(en)
            )
        bundle = {
            "join": "" if lang in ("ja", "zh") else " ",
            "types": {r: ui.get(r, r) for r in RACES},
            "attributes": {a: ui.get(a, a) for a in ATTRIBUTES},
            "units": good,
        }
        if lang == "ja":
            bundle["digits"] = "fullwidth"
        _dump(out_dir / f"{lang}.json", bundle, compact=True)
        report[lang] = {
            "clauses": len(good),
            "missing": sum(k not in good for k in keys),
            "bad placeholders": bad,
        }
    return report


if __name__ == "__main__":
    if "--merge" in sys.argv:
        merge(sys.argv[sys.argv.index("--merge") + 1])
    for lang, r in build().items():
        print(
            lang,
            r["clauses"],
            "clauses,",
            r["missing"],
            "missing",
            (
                ("BAD: " + "; ".join(r["bad placeholders"][:5]))
                if r["bad placeholders"]
                else ""
            ),
        )
