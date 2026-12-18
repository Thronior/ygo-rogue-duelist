"""Necrovalley Throne (user, 2026-12-13): its text starts with 'Add 1 "Necrovalley" to your starting hand.' in all 10
languages, and the duel Deck gets a Necrovalley when it has none (as Metal Coating's Metalmorph). The opening hand:
android/test_necrovalley_throne_dec13.mjs."""

import json
import random
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import relic_fusions as rf
import storage
from content import ARTIFACTS, PLAYABLE_IDS

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


text = ARTIFACTS["necrovalley_throne"][2]
ok(
    text.startswith('Add 1 "Necrovalley" to your starting hand.')
    and g.BY_NAME["Necrovalley"]["id"] == rf.NECROVALLEY,
    text,
)
ok(
    "NECROVALLEY" in rf.effect("fused_necrovalley_throne")
    or str(rf.NECROVALLEY) in rf.effect("fused_necrovalley_throne"),
    "script",
)
for lang in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"):
    table = json.loads(
        (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf-8-sig")
    )
    name = json.loads(
        (ROOT / f"data/i18n/cards/{lang}.json").read_text(encoding="utf-8-sig")
    )[str(rf.NECROVALLEY)][0]
    ok(text in table and name in table[text], (lang, "text"))
(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="necro-throne-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)

    def deck(artifacts):
        run = g.new_run(0, random.Random(18))
        g.auto_deck(run)
        run["stage"] = "shop"
        run["artifacts"] = artifacts
        g.routes(run, random.Random(2))
        run["opponent"] = run["routes"][0]
        g.prepare_duel(run, random.Random(3))
        lua = max(
            (g.RUNTIME / "puzzles").glob("*.lua"), key=lambda f: f.stat().st_mtime
        ).read_text(encoding="utf-8")
        return [
            int(x) for x in re.findall(r"Debug\.AddCard\((\d+),0,0,LOCATION_DECK", lua)
        ]

    ok(
        rf.NECROVALLEY in deck(["necrovalley_throne"]),
        "the duel Deck holds a Necrovalley",
    )
    ok(rf.NECROVALLEY not in deck([]), "without the relic the starter Deck has none")
print(
    f"PASS Necrovalley Throne Dec 13: starting Necrovalley in the text (10 languages) and in the duel Deck ({checks} checks)"
)
