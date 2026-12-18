"""Silver Chalice with Glass Shard or Sudden Death (Discord, Dec 13): those relics start every Duel at 2,000 LP, so the
Chalice's +600 and the LP carried over the limit never reached the next Duel and were simply lost. Healing past the
fixed starting LP now counts as past the limit: 3 coins per 100 LP. Blood Toll (LP is the shop's currency) keeps the
usual limit. Fails on the old code."""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import content as c
import storage

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="chalice-fixed-"))
g.SAVE = storage.ROOT / "run.json"
profile = storage.profile()
profile["unlocked"] = list(c.PLAYABLE_IDS)
storage.write(storage.ROOT / "profile.json", profile)


def win(lp_end, artifacts, lp=5000):
    r = g.new_run(1, random.Random(1))
    g.auto_deck(r)
    r.update(stage="shop", round=1, lp=lp, challenge_level=0)
    r["artifacts"] = list(artifacts)
    g.routes(r)
    r["opponent"] = (
        r["routes"][0] if isinstance(r["routes"][0], int) else r["routes"][0]["id"]
    )
    g.prepare_duel(r, random.Random(2))
    start = r["duel"]["lp"]
    g.finish_duel(
        r,
        dict(protocol=1, id=r["duel"]["id"], winner=0, lp=lp_end, events=[]),
        random.Random(3),
    )
    return r, start


# Glass Shard: the Duel starts at 2,000 whatever the run's LP; a win at 2,000 heals 600 that the next Duel never sees.
r, start = win(2000, ["chalice", "glass_shard"], lp=6000)
assert start == 2000, start
assert r["last_rewards"].get("Silver Chalice") == 18, r["last_rewards"]
assert g.fixed_start_lp(r) == 2000
# LP over 2,000 carried out of the Duel (here 9,000) is past the limit too: the whole +600 becomes coins.
r, _ = win(9000, ["chalice", "glass_shard"])
assert r["last_rewards"].get("Silver Chalice") == 18, r["last_rewards"]
# Below 2,000: the part up to 2,000 fits, the rest (1,500 + 600 = 2,100: 100 over) becomes 3 coins.
r, _ = win(1500, ["chalice", "glass_shard"])
assert r["lp"] == 2000 and r["last_rewards"].get("Silver Chalice") == 3, (
    r["lp"],
    r["last_rewards"],
)
# Sudden Death fixes the starting LP the same way.
r, start = win(2000, ["chalice", "sudden_death"])
assert start == 2000 and r["last_rewards"].get("Silver Chalice") == 18, (
    start,
    r["last_rewards"],
)
# Without either relic nothing changes: 5,000 + 600 fits under 8,000.
r, _ = win(5000, ["chalice"])
assert r["lp"] == 5600 and "Silver Chalice" not in r["last_rewards"], (
    r["lp"],
    r["last_rewards"],
)
assert g.fixed_start_lp(r) is None
# Without the Chalice the run's LP heals as before (a Glass Shard sold later keeps it).
r, _ = win(1500, ["glass_shard", "scarab"])
assert r["lp"] > 2000, r["lp"]
# Blood Toll pays the shop in LP, so the healed LP is still worth something: the usual 8,000 limit.
r, _ = win(2000, ["chalice", "glass_shard", "cursed_blood_toll"])
assert r["lp"] == 2600 and "Silver Chalice" not in r["last_rewards"], (
    r["lp"],
    r["last_rewards"],
)
# A Magic Mirror copy of Glass Shard lasts one Duel: it does not fix the next Duel's LP.
r = {"artifacts": ["magic_mirror"], "mirror_copy": "glass_shard", "challenge_level": 0}
assert g.fixed_start_lp(r) is None
print(
    "PASS Silver Chalice: healing past a fixed 2,000 starting LP (Glass Shard, Sudden Death) becomes coins"
)
