"""The beaten opponent's guaranteed shop relic takes a weighted relic slot, never the random one (CITYDRIVER, Discord
2026-11-27: since v0.2.47 every shop relic was weighted toward the Deck and the same ~10 relics kept coming back).

A 3-relic shop is 2 weighted slots + 1 random slot (archetype_relics.shop_sample). The guaranteed relic now counts as one
of the 2 weighted slots, so the two rolled relics are 1 weighted + 1 random; in Tag, two guaranteed relics leave the third
slot random. Rerolls (general stock) have no guaranteed relic and roll 2 weighted + 1 random as before.
Run: python -B tests/game/test_guaranteed_relic_random_slot_nov27.py"""

import random
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import archetype_relics
import relic_affinity

# 1. shop_sample: weighted_taken moves the slots on. Synthetic pool: 10 plain relics, 10 the category boosts x5, 10 Deck relics
# with no matching cards. In a weighted slot the boosted relics dominate; in the random slot they count a little less than plain.
plain = [f"o{i}" for i in range(10)]
boosted = [f"b{i}" for i in range(10)]
dead = [f"d{i}" for i in range(10)]
real_details = relic_affinity.details
relic_affinity.details = lambda keys, run: {
    k: (True, 5) if k[0] == "b" else (True, 0) if k[0] == "d" else (False, 0)
    for k in keys
}
try:

    def shares(count, taken, N=6000, seed=7):
        rng = random.Random(seed)
        slots = [Counter() for _ in range(count)]
        for _ in range(N):
            for s, k in enumerate(
                archetype_relics.shop_sample(
                    plain + boosted + dead,
                    count,
                    {},
                    rng,
                    set(boosted),
                    5,
                    weighted_taken=taken,
                )
            ):
                slots[s][k[0]] += 1
        return [c["b"] / N for c in slots]

    full = shares(3, 0)
    assert full[0] > 0.6 and full[1] > 0.6 and full[2] < 0.45, full
    after = shares(2, 1)
    assert after[0] > 0.6 and after[1] < 0.45, (
        f"guaranteed relic + 2 rolled: the second rolled slot must be random {after}"
    )
    tag = shares(1, 2)
    assert tag[0] < 0.45, (
        f"Tag, 2 guaranteed relics: the last slot must be random {tag}"
    )
    assert shares(2, 0)[1] > 0.6  # default unchanged: route_relics and older callers
finally:
    relic_affinity.details = real_details

# 2. restock passes the guaranteed relics as weighted slots taken (and none on a reroll).
import campaign as g
import content as c
import storage

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="guaranteed-relic-"))
g.SAVE = storage.ROOT / "run.json"
profile = storage.profile()
profile["unlocked"] = list(c.PLAYABLE_IDS)
storage.write(storage.ROOT / "profile.json", profile)
calls = []
real_sample = archetype_relics.shop_sample


def spy(options, count, run, rng, *args, **kwargs):
    calls.append((count, kwargs.get("weighted_taken", 0)))
    return real_sample(options, count, run, rng, *args, **kwargs)


archetype_relics.shop_sample = spy
try:
    run = g.new_run(0, random.Random(4))
    g.auto_deck(run)
    run.update(stage="shop", round=5, gold=500)
    relic = g.shop_relic_pool(run)[0]
    run["shop_reward"] = dict(
        key="Dragon", label="Dragon monsters", pack="EN-LOB", relic=relic
    )
    calls.clear()
    g.restock(run, random.Random(1))
    relics = [x["id"] for x in run["shop"] if x["kind"] == "artifact"]
    assert relic in relics and len(relics) == 3, relics
    assert calls[-1] == (
        2,
        1,
    ), (
        f"restock must tell shop_sample the guaranteed relic took a weighted slot: {calls}"
    )
    calls.clear()
    g.restock(run, random.Random(2), general_stock=True)
    assert calls[-1] == (3, 0), calls
    # A locked relic is the player's own pick and keeps its old behaviour (it is not a weighted slot).
    run["relic_locks"] = [g.shop_relic_pool(run)[1]]
    calls.clear()
    g.restock(run, random.Random(3))
    assert calls[-1] == (1, 1), calls
finally:
    archetype_relics.shop_sample = real_sample
print(
    "PASS guaranteed shop relic takes a weighted slot; the random relic slot stays random"
)
