"""Wins the first duel of runs against every opponent a big mod adds, on campaign files it changed
(tools/tests/test_mod_post_duel_dec13.mjs writes them), and says what fails between the win and the shop.

  python tools/tests/mod_post_duel_check.py <folder>
Prints JSON: {opponent: "ok" or the error}, the problems mod_hooks found, and the stages reached.
"""

import json
import os
import random
import sys
import traceback

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import campaign as g  # noqa: E402
import content
import mod_hooks

g.RUNTIME.mkdir(parents=True, exist_ok=True)

out = dict(problems=mod_hooks.problems, results={})
mod_ids = sorted(set(mod_hooks.CHARACTER_KEYS.values()))
for opponent in mod_ids + [0]:
    key = str(opponent)
    try:
        run = g.new_run(0, random.Random(opponent), 0, 0)
        run["routes"] = [opponent]
        run["opponent"] = opponent
        g.auto_deck(run)
        g.prepare_duel(run, random.Random(1))
        result = dict(
            protocol=1,
            id=run["duel"]["id"],
            winner=0,
            lp=run["lp"],
            reason=0,
            events=[],
        )
        g.finish_duel(run, result, random.Random(2))
        out["results"][key] = dict(
            stage=run["stage"],
            routes=run.get("routes"),
            shop=len(run.get("shop") or []),
        )
    except Exception as error:  # noqa: BLE001
        out["results"][key] = dict(
            error=f"{type(error).__name__}: {error}",
            where=traceback.format_exc().strip().splitlines()[-3:],
        )
print(json.dumps(out, default=str))
