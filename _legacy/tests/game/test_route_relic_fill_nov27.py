"""Every opponent shows a guaranteed shop relic: an encounter screen saved without some gets them on load, with no
duplicates (Nori, Discord 2026-11-27: two of five rows showed no relic)."""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import shop_rewards
import storage

(ROOT / "temp").mkdir(exist_ok=True)
base = Path(tempfile.mkdtemp(prefix="route-relic-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"
g.RUNTIME = base / "runtime"
g.RUNTIME.mkdir()
for seed in range(10):
    r = g.new_run(seed % 2, random.Random(seed))
    r["_save_slot"] = 1
    g.auto_deck(r)
    r["round"] = 1
    r["stage"] = "shop"
    g.routes(r, random.Random(seed))
    rewards = r["route_rewards"]
    keys = [str(k) for k in r["routes"]]
    assert all(rewards[k].get("relic") for k in keys)
    for k in keys[1:3]:
        rewards[k].pop("relic")
    assert shop_rewards.fill_route_relics(r, random.Random(seed))
    relics = [rewards[k].get("relic") for k in keys]
    assert all(relics) and len(set(relics)) == len(relics), relics
    assert not shop_rewards.fill_route_relics(r, random.Random(seed)), (
        "nothing left to fill"
    )
    # And on load.
    for k in keys[:2]:
        rewards[k].pop("relic")
    g.save(r)
    loaded = g.load_run(1)
    assert all(loaded["route_rewards"][k].get("relic") for k in keys), (
        "filled when the run loads"
    )
print(
    "PASS route relic fill: missing guaranteed relics are added on load, no duplicates"
)
