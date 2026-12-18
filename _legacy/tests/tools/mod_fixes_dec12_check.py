"""Runs the real campaign on campaign files a small rules mod changed (tools/tests/test_mod_fixes_dec12.mjs).

  python tools/tests/mod_fixes_dec12_check.py <folder> <mod id>
Prints JSON: what a bought pack's moments did, and what mod rewards, conditions and trades do with card ids that are
names or nonsense, and a duelist whose starting relics do not exist.
"""

import json
import os
import random
import sys

folder, MOD = sys.argv[1], sys.argv[2]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import campaign as g  # noqa: E402
import mod_events
import mod_hooks

g.RUNTIME.mkdir(parents=True, exist_ok=True)

out = dict()
rng = random.Random(3)
run = g.new_run(0, random.Random(1), 0, 0)

# A bought pack: pack_bought, then pack_opened once; the pack a pack_opened rule gives does not open packs again.
pool = len(run["pool"])
mod_hooks.item_bought(run, {"kind": "pack", "id": "EN-LOB"}, rng)
out["bought"] = dict(
    counts=dict(run.get("mod_counts") or {}),
    added=len(run["pool"]) - pool,
    depth=mod_events._depth,
)
# A relic or a single is no pack: no pack_opened.
mod_hooks.item_bought(run, {"kind": "single", "id": 46986414}, rng)
out["single"] = dict(run.get("mod_counts") or {})


def attempt(fn):
    try:
        return dict(ok=fn())
    except Exception as error:  # the point: nothing reaches the player as a raw error
        return dict(error=f"{type(error).__name__}: {error}")


# Card ids from mods: ids, digits, exact names; anything else is a Mods-window problem, not an exception.
mod_hooks.problems.clear()
pool = len(run["pool"])
out["reward"] = attempt(
    lambda: mod_events.apply_rewards(
        run,
        {"cards": [46986414, "89631139", "Dark Magician", "Not A Card", None, True]},
        rng,
        mod=MOD,
    )
)
out["reward_added"] = run["pool"][pool:]
out["random"] = attempt(
    lambda: len(
        mod_events.apply_rewards(
            run, {"random_cards": {"n": 2, "from": ["oops", 46986414]}}, rng, mod=MOD
        ).get("cards", [])
    )
)
out["remove"] = attempt(
    lambda: mod_events.apply_rewards(
        run, {"remove_card": ["nope", "Dark Magician"]}, rng, mod=MOD
    )
)
out["holds_bad"] = attempt(lambda: mod_events.holds({"card": ["nope"]}, run, MOD))
out["holds_name"] = attempt(
    lambda: mod_events.holds({"card": "Dark Magician"}, run, MOD)
)
out["trade_bad"] = attempt(lambda: mod_events.trade_allowed(run, {"from": ["nope"]}, 0))
out["trade_ok"] = attempt(
    lambda: mod_events.trade_allowed(
        run, {"from": [run["pool"][0]], "from_deck": True}, 0
    )
)
out["problems"] = [p for p in mod_hooks.problems if "is not a card id or name" in p]

# A duelist whose starting relics come from a mod that is off keeps its place (saves keep duelists by number): a missing
# starting relic becomes a random one, missing extra relics are left out, and the Mods window says why.
import content  # noqa: E402

mod_hooks.problems.clear()
row = dict(starting_relic="rder_gx_09", more_starting_relics=["nope_relic", "random"])
mod_hooks._starting_relics(content, row, "Era Jaden")
out["relic_row"] = row
out["relic_problems"] = list(mod_hooks.problems)
print(json.dumps(out))
