"""Runs the real campaign on campaign files a rewards/events mod changed (tools/tests/test_mod_events_rewards.mjs).

  python tools/tests/mod_events_rewards_check.py <folder> <mod id>
Prints JSON: rewards of events and menu buttons, shop and route moments, conditions, options, boss and level curses,
in-duel event Lua, duel feats and the parts of content.json the interface reads.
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
import campaign_expansion  # noqa: E402
import choice_relics
import content
import duel_rewards
import mod_events  # noqa: E402
import mod_feats
import mod_hooks
import passives
import storage
from feedback_update import draw_curses  # noqa: E402

g.RUNTIME.mkdir(parents=True, exist_ok=True)

out = dict()
rng = random.Random(3)


def attempt(fn):
    try:
        return dict(ok=fn())
    except ValueError as error:
        return dict(error=str(error))


run = g.new_run(0, random.Random(1), 0, 0)
start_gold = run["gold"]
out["run_start"] = dict(
    relics="mage" in run["artifacts"],
    offer=(run.get("relic_offer") or {}).get("options"),
)
choice_relics.choose_relic(run, run["relic_offer"]["options"][0])
out["picked"] = [k for k in ("eye", "scarab") if k in run["artifacts"]]

# Shop moments (run.json rules): shop_opened +7 coins while the option "hard" is on; item_bought counts; a pack adds a card.
run["gold"] = 100
mod_hooks.relic_moment(run, "shop_opened", rng)
out["shop_opened_gold"] = run["gold"]
pool = len(run["pool"])
mod_hooks.item_bought(run, {"kind": "pack", "id": "EN-LOB"}, rng)
out["bought"] = dict(counts=dict(run.get("mod_counts") or {}), added=run["pool"][pool:])

# Event and menu rewards, looked up by reference.
run["gold"] = 50
out["event_coins"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"event:{MOD}:0", "action": 0})
)
out["event_gold"] = run["gold"]
out["once_1"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"event:{MOD}:1", "action": 0})
)
out["once_2"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"event:{MOD}:1", "action": 0})
)
out["bad_ref"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"event:{MOD}:99", "action": 0})
)
out["forged"] = attempt(
    lambda: mod_events.reward(
        run, {"ref": f"event:{MOD}:0", "action": 0, "coins": 99999, "relic": "eye"}
    )
)
pool = len(run["pool"])
menu = attempt(
    lambda: mod_events.reward(run, {"ref": f"menu:{MOD}:gifts:0", "action": 0})
)
out["menu"] = dict(result=menu, added=len(run["pool"]) - pool)
out["choice"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"menu:{MOD}:gifts:1", "action": 0})
)
out["choice_offer"] = run.get("relic_offer")
choice_relics.choose_relic(run, "dragon")
out["after_choice"] = "dragon" in run["artifacts"]
run["pool"].append(89631139)
run["artifacts"].append("feather")
out["remove"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"menu:{MOD}:gifts:2", "action": 0})
)
out["removed"] = dict(
    feather="feather" in run["artifacts"], card=run["pool"].count(89631139)
)
out["condition_blocked"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"event:{MOD}:2", "action": 0})
)
run["gold"] = 500
out["condition_ok"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"event:{MOD}:2", "action": 0})
)

# Conditions on their own.
run["gold"] = 40
h = mod_events.holds
out["holds"] = dict(
    card_yes=h({"card": run["pool"][0]}, run),
    card_no=h({"card": 1}, run),
    coins=h({"coins": {"max": 50}}, run),
    coins_no=h({"coins": {"min": 50}}, run),
    deck=h({"deck_size": {"min": 1}}, run),
    easy=h({"easy": False}, run),
    counter=h({"counter": {"name": "bought", "min": 1}}, run),
    counter_no=h({"counter": {"name": "bought", "min": 5}}, run),
    option=h({"option": {"id": "hard", "is": True}}, run, MOD),
    option_mode=h({"option": {"id": "mode", "is": "wild"}}, run, MOD),
    achievement=h({"achievement": "never_done"}, run),
)

# shop_left and opponent_chosen once per encounter, through the real prepare_duel; a curse for the next boss.
run.update(
    stage="shop", round=1, gold=100, selected=list(range(min(40, len(run["pool"]))))
)
campaign_expansion_run = run
g.routes(run, rng) if not run.get("routes") else None
run["opponent"] = run["routes"][0]
out["curse_reward"] = attempt(
    lambda: mod_events.reward(run, {"ref": f"event:{MOD}:3", "action": 0})
)
gold = run["gold"]
try:
    g.prepare_duel(run, rng)
    out["prepare"] = "ok"
except ValueError as error:
    out["prepare"] = str(error)
out["route_moments"] = dict(
    gold=run["gold"] - gold, counts=dict(run.get("mod_counts") or {})
)
run["stage"] = "shop"
try:
    g.prepare_duel(run, rng)
except ValueError:
    pass
out["route_moments_again"] = dict(run.get("mod_counts") or {})

# Boss curses: forced from Challenge Level 2, Seto Kaiba's own, the reward curse; level pools.
boss = dict(
    run,
    stage="shop",
    round=2,
    challenge_level=2,
    opponent=1,
    routes=[1],
    route_curses={},
    curses=[],
)
boss["mod_moment_marks"] = {}
try:
    g.prepare_duel(boss, rng)
    out["boss_curses"] = boss["curses"]
except ValueError as error:
    out["boss_curses"] = str(error)
out["curse_block"] = {lv: sorted(mod_events.curse_block(lv)) for lv in (0, 2, 4)}
out["drawn_level0"] = sorted(
    {k for s in range(40) for k in draw_curses(random.Random(s), 3, 0, [])}
)

# In-duel events: their Lua, for the engine (the JS test runs it).
duel = dict(run, round=0, opponent=5, challenge_level=0)
out["duel_lua"] = mod_events.duel_lua(duel)
out["script"] = passives.script(duel)

# Duel feats: paid beside the game's, hidden ones listed once found.
events = [
    {"kind": "attack"},
    {"kind": "attack"},
    {"kind": "summon", "card": 76812113, "method": "normal"},
]
by_id = g.BY_ID
tally = duel_rewards.score(run, events, by_id)[0]
out["feats"] = {k: v for k, v in tally.items() if k.startswith("Mod ")}
out["feats_progress"] = {
    k: v
    for k, v in duel_rewards.progress(run, events, by_id, True).items()
    if k.startswith("Mod ")
}
out["ui_before"] = [r["label"] for r in mod_feats.ui()]
p = storage.profile()
mod_feats.found(p, tally)
storage.write(storage.ROOT / "profile.json", p)
out["ui_after"] = [r["label"] for r in mod_feats.ui()]
ui = json.loads(mod_hooks.ui_content_json())
out["ui"] = dict(
    intros=ui["modBossIntros"], coin_rules=[r["label"] for r in ui["modCoinRules"]]
)
out["problems"] = mod_hooks.problems
print(json.dumps(out))
