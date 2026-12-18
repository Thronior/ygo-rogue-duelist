"""Randomized cards at every challenge level (user, 2026-12-07; from 2026-11-18 to then they waited above Level 2 until the
character had beaten that level): the shop's Random Pack and the Absolute Random relic are offered whatever the character
has beaten."""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import campaign_expansion as ce
import random_cards
import storage
from content import PLAYABLE_IDS

(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="random-lock-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    profile["character_levels"] = {}
    storage.write(base / "profile.json", profile)
    run = g.new_run(0, random.Random(1))
    for level in range(0, 8):
        run["challenge_level"] = level
        assert random_cards.allowed(run), level
        assert random_cards.team_allowed(run), level
        assert ce.shop_relic_eligible(run, "absolute_random"), (level, "relic")
    # The shop rolls a Random Pack at a level nobody has beaten (SHOP_CHANCE forced to 1 to make it show up whenever it may).
    old = random_cards.SHOP_CHANCE
    random_cards.SHOP_CHANCE = 1.0
    try:
        r = dict(run, challenge_level=6, stage="shop", round=1, gold=0, artifacts=[])
        seen = set()
        for seed in range(6):
            (
                g.restock(r)
                if "rng" not in g.restock.__code__.co_varnames
                else g.restock(r, random.Random(seed))
            )
            seen |= {x["id"] for x in r["shop"] if x["kind"] == "pack"}
        assert random_cards.RANDOM_PACK in seen, (
            "unbeaten level 6: the Random Pack still shows up"
        )
    finally:
        random_cards.SHOP_CHANCE = old
print("PASS randomized cards at every challenge level (Random Pack, Absolute Random)")
