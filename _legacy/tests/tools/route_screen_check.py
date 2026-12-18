"""Runs the real campaign on campaign files a next-opponent-screen mod changed (tools/tests/test_mod_route_screen.mjs).

  python tools/tests/route_screen_check.py <folder>
Prints JSON: the screens of Duels 2, 4, 5 and 6, and the opponents a final blow put on the next screen.
"""

import json
import os
import random
import sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import campaign as g  # noqa: E402
import campaign_expansion  # noqa: E402,F401
import mod_hooks
import storage

out = dict(problems=mod_hooks.problems)
run = g.new_run(0, random.Random(1), 0, 0)
screen = lambda r: dict(
    routes=list(r["routes"]),
    revealed=list(r["revealed_opponents"]),
    rewards=r["route_rewards"],
)

# Duel 2: 7 opponents ("count"), all shown ("all": reveal).
run.update(round=1, defeated_opponents=[], stage="route")
g.routes(run, random.Random(2))
out["duel2"] = screen(run)
# Duel 4: only Seto Kaiba and Joey ("fill": false), Joey's rewards fixed.
run.update(round=3)
g.routes(run, random.Random(4))
out["duel4"] = screen(run)
# A Blue-Eyes final blow in Duel 4 puts Kisara alone on the Duel 5 screen; another card does not.
other = dict(run)
mod_hooks.duel_ended(
    other,
    True,
    False,
    4,
    1,
    random.Random(1),
    final_blow=dict(card=46986414, battle=True),
)
out["dark_magician_next"] = other.get("mod_next_opponents")
mod_hooks.duel_ended(
    run,
    True,
    False,
    4,
    1,
    random.Random(1),
    final_blow=dict(card=89631139, battle=True),
)
out["blue_eyes_next"] = run.get("mod_next_opponents")
run.update(round=4)
g.routes(run, random.Random(5))
out["duel5"] = screen(run)
out["left_after"] = run.get("mod_next_opponents")
# An effect final blow by Blue-Eyes does not count ("battle": true), so Duel 6's boss stays the planned one.
boss_run = dict(run, round=5)
mod_hooks.duel_ended(
    boss_run,
    True,
    False,
    5,
    1,
    random.Random(1),
    final_blow=dict(card=89631139, battle=False),
)
out["effect_next"] = boss_run.get("mod_next_opponents")
# A forced opponent replaces the planned boss.
run.update(round=5, mod_next_opponents=dict(opponents=[78], only=False))
g.routes(run, random.Random(6))
out["duel6"] = screen(run)
print(json.dumps(out))
