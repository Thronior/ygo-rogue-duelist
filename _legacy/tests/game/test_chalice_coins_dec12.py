"""Silver Chalice coins count once in the run's coins_earned stat (bug found by the readable-code pass, Dec 12).

finish_duel added the Chalice's coins to stats['coins_earned'] and to last_gold, and at its end adds last_gold to
coins_earned again, so every Chalice coin was counted twice."""

import copy
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import storage

base = Path(tempfile.mkdtemp(prefix="chalice-coins-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"


def finish(artifacts):
    run = g.new_run(0, random.Random(7))
    run["artifacts"] = list(artifacts)
    # At full LP every LP the Chalice heals is past the limit: 600 LP -> 18 coins.
    run.update(
        stage="duel",
        duel={"id": "chalice-test", "enemy_deck": [13039848] * 20, "lp": 8000},
        gold=100,
    )
    run["lp"] = run.get("max_lp", 8000)
    run.setdefault("stats", {})["coins_earned"] = 0
    g.finish_duel(
        run,
        {"protocol": 1, "id": "chalice-test", "winner": 0, "lp": 8000, "events": []},
        random.Random(12),
    )
    return run


with_chalice = finish(["chalice"])
coins = with_chalice["last_rewards"].get("Silver Chalice", 0)
assert coins > 0, (
    "the Chalice turned no overflow into coins",
    with_chalice["last_rewards"],
    with_chalice["lp"],
)
assert with_chalice["stats"]["coins_earned"] == with_chalice["last_gold"], (
    with_chalice["stats"]["coins_earned"],
    with_chalice["last_gold"],
)
without = finish([])
assert (
    with_chalice["stats"]["coins_earned"] - without["stats"]["coins_earned"] == coins
), "each Chalice coin counts once"
print("Silver Chalice coins counted once:", coins)
