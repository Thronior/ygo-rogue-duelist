"""Runs the real campaign on campaign files a run-timeline mod changed (tools/tests/test_mod_timeline.mjs writes them).

  python tools/tests/timeline_check.py <folder>
Prints JSON: the run's shape, its screens, tiers, decks, curses, closed shop, stop rewards, rules and the mode's own timeline.
"""

import copy
import json
import os
import random
import sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import boss_preview
import campaign as g  # noqa: E402
import campaign_expansion  # noqa: E402,F401
import content
import encounters
import mod_events
import mod_hooks
import mod_modes
import run_timeline
import storage

out = dict(problems=mod_hooks.problems)
profile = storage.profile()
profile["unlocked"] = sorted(set(profile["unlocked"]) | {2})
storage.write(storage.ROOT / "profile.json", profile)

run = g.new_run(0, random.Random(1), 0, 0)
j = run.get("journey") or {}
out["journey"] = dict(
    src=j.get("src"),
    name=j.get("name"),
    length=run_timeline.length(run),
    bosses=[run_timeline.is_boss(run, i) for i in range(run_timeline.length(run))],
    tiers=[run_timeline.tier(run, i) for i in range(run_timeline.length(run))],
    stops=[d["stops"] for d in j.get("duels", [])],
    end=j.get("end"),
    endless=mod_modes.endless_allowed(run),
    no_progress=mod_modes.no_progress(run),
)
out["duel1"] = dict(
    routes=list(run["routes"]),
    tutorial=sorted(content.TUTORIAL_OPPONENTS),
    plan=(run.get("next_boss") or {}).get("round"),
)
out["holds"] = dict(
    timeline=mod_hooks._holds({"if": {"timeline": "gauntlet"}}, run, {}, random),
    other=mod_hooks._holds({"if": {"timeline": "short"}}, run, {}, random),
)

# Duel 2: Tier 2, only Seto Kaiba and Joey, no shop before it, 500 more LP for the opponent.
run.update(round=1, stage="shop", defeated_opponents=[])
g.routes(run, random.Random(2))
out["duel2"] = dict(
    routes=sorted(run["routes"]),
    deck_round=content.deck_round(run),
    shop_open=run_timeline.shop_open(run),
    lp=encounters.LP[run_timeline.tier_round(run)],
)
try:
    g.reroll_shop(run, random.Random(1))
    out["duel2"]["reroll"] = "allowed"
except ValueError as error:
    out["duel2"]["reroll"] = str(error)
out["duel2"]["setup"] = list(
    mod_hooks.duel_setup(dict(run, opponent=run["routes"][0]), 8000, 6000, 5, 5)
)

# The event stop before Duel 2 gives its coins once; a stop the run has not reached gives nothing.
gold = run["gold"]
mod_events.reward(run, {"ref": "stop:1", "action": 1})
out["stop_reward"] = run["gold"] - gold
for name, ref, action in (
    ("again", "stop:1", 1),
    ("menu", "stop:3", 0),
    ("end", "stop:7", 0),
    ("duel", "stop:5", 0),
):
    try:
        mod_events.reward(run, {"ref": ref, "action": action})
        out["stop_" + name] = "given"
    except ValueError as error:
        out["stop_" + name] = str(error)

# Duel 3: a boss at Tier 1 with 2 curses and its own deck for Seto Kaiba.
run.update(round=2, stage="shop")
g.routes(run, random.Random(3))
out["duel3"] = dict(
    routes=list(run["routes"]),
    curses=[len(c) for c in run["route_curses"].values()],
    boss=run_timeline.is_boss(run),
)
deck_run = dict(run, opponent=1)
record = content.opponent_record(content.deck_round(deck_run), 1, 0)
out["duel3"]["kaiba_deck"] = sorted(record["main"]) == sorted(
    content.opponent_record(8, 2, 0)["main"]
)
run_timeline.note(
    {}
)  # the game's own decks: no run noted (content.deck_round notes the run before decks are read)
out["duel3"]["plain_kaiba_deck"] = sorted(
    content.opponent_record(2, 1, 0)["main"]
) == sorted(content.opponent_record(8, 2, 0)["main"])

# Duel 4: heal 1000 before it, 3 opponents, all revealed.
run.update(round=3, stage="shop", lp=5000)
out["duel4_heal"] = run_timeline.stop_heal(run)
g.routes(run, random.Random(4))
out["duel4"] = dict(
    count=len(run["routes"]),
    revealed=sorted(run["revealed_opponents"]) == sorted(run["routes"]),
    lp=run["lp"],
    plan=(run.get("next_boss") or {}).get("round"),
)

# Duel 5: the last boss; its "won" rule gives 100 coins; winning it ends the run.
run.update(round=4, stage="shop")
g.routes(run, random.Random(5))
gold = run["gold"]
mod_hooks.duel_ended(run, True, True, 5, run["routes"][0], random.Random(1))
out["won_rule"] = run["gold"] - gold
out["last"] = dict(
    routes=len(run["routes"]),
    boss=run_timeline.is_boss(run),
    length_check=run_timeline.length(run),
)
run.update(round=5, stage="complete")
gold = run["gold"]
mod_events.reward(run, {"ref": "stop:7", "action": 0})
out["end_reward"] = run["gold"] - gold

# A mode with its own timeline: one boss duel at Tier 3, no unlocks.
quick = g.new_run(0, random.Random(6), 0, 0, mode="quick")
out["quick"] = dict(
    src=(quick.get("journey") or {}).get("src"),
    length=run_timeline.length(quick),
    boss=run_timeline.is_boss(quick, 0),
    routes=len(quick["routes"]),
    no_progress=mod_modes.no_progress(quick),
    deck_round=content.deck_round(quick),
    endless=mod_modes.endless_allowed(quick),
)

# Screen by screen (the trusted mod's "screens" timeline, through its mode).
s = g.new_run(0, random.Random(7), 0, 0, mode="screens")
sj = s.get("journey") or {}
out["screens"] = dict(
    src=sj.get("src"),
    length=run_timeline.length(s),
    shop=[d["shop"] for d in sj["duels"]],
    choose=[d["choose"] for d in sj["duels"]],
    shop_stop=[d.get("shop_stop") for d in sj["duels"]],
    stops=[d["stops"] for d in sj["duels"]],
    end=sj["end"],
)
sc = out["screens"]
s.update(round=1, stage="shop", defeated_opponents=[])
g.routes(s, random.Random(8))
sc.update(routes2=len(s["routes"]), shop2=run_timeline.shop_open(s))
s.update(round=2, stage="shop")
g.routes(s, random.Random(9))
sc["shop3"] = run_timeline.shop_open(s)
gold = s["gold"]
run_timeline.reach(s, {"stop": 4})
sc.update(python_gold=s["gold"] - gold, stop_info=s.get("stop_info"))
gold = s["gold"]
run_timeline.reach(s, {"stop": 4})
sc["python_again"] = s["gold"] - gold
try:
    run_timeline.reach(s, {"stop": 7})
    sc["not_reached"] = "ran"
except ValueError as error:
    sc["not_reached"] = str(error)
pool = len(s["pool"])
mod_events.reward(s, {"ref": "stop:5", "action": 0})
sc["pack_cards"] = len(s["pool"]) - pool
try:
    mod_events.reward(s, {"ref": "stop:5", "action": 0})
    sc["pack_again"] = "given"
except ValueError as error:
    sc["pack_again"] = str(error)
mine = [
    r for r in run_timeline.rules() if r["if"]["timeline"] == "timeline-code:screens"
]
sc["rules"] = [
    [r["when"], r["if"]["duel"], r["do"].get("lua"), r["do"].get("python")]
    for r in mine
]
sc["lua_text"] = all(r["lua_text"] or r["py_text"] for r in mine)

# Without the timeline (a Tag-like run), the game's own shape.
plain = dict(run)
plain.pop("journey")
out["plain"] = dict(
    length=run_timeline.length(plain),
    bosses=[run_timeline.is_boss(plain, i) for i in range(9)],
    tier_rounds=[run_timeline.tier_round(plain, i) for i in range(9)],
    next_boss=[run_timeline.next_boss_round(plain, i) for i in range(9)],
)
# The save slot window shows "Duel n/<length>": the slot summary carries the timeline's length (storage.run_slots).
storage.write(storage.run_path(1), dict(run, stage="shop"))
storage.write(storage.run_path(2), dict(plain, stage="shop"))
slots = storage.run_slots()
out["slots"] = [(s["run"] or {}).get("length") for s in slots[:2]]
print(json.dumps(out))
