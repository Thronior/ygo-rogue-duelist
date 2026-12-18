"""Runs the real campaign on campaign files a modes mod changed (tools/tests/test_mod_modes.mjs writes them).

  python tools/tests/test_mod_modes.py <folder>
Prints JSON: Easy and Endless tuning, an Easy run, a new mode's run (start values, level, rules, blocks, routes, curses,
healing, coins, counters and achievements), the interface data and a Tag run in the mode.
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
import achievement_model  # noqa: E402
import boss_preview
import campaign as g  # noqa: E402
import challenge_levels
import content
import cursed_relics
import easy_mode
import endless
import mod_hooks
import mod_modes
import storage

out = dict(problems=mod_hooks.problems)
profile = storage.profile()
profile["unlocked"] = sorted(set(profile["unlocked"]) | {2})
storage.write(storage.ROOT / "profile.json", profile)

# Easy and Endless tuning.
out["easy"] = dict(
    heal=easy_mode.HEAL,
    coin_bonus=easy_mode.COIN_BONUS,
    removal=list(easy_mode.REMOVAL),
    description=easy_mode.DESCRIPTION,
)
out["endless"] = dict(
    final_loop=endless.FINAL_LOOP,
    loop={k: v for k, v in endless.LOOP.items() if not k.startswith("_")},
    curses_per_loop=endless.CURSES_PER_LOOP,
)

# An Easy run: the tuned removal cards, a run_start rule for {"mode": "easy"}, healing and the coin bonus.
easy = g.new_run(0, random.Random(4), 0, 0, easy=True)
plain = g.new_run(0, random.Random(4), 0, 0)
removal = [g.BY_NAME[n]["id"] for n in easy_mode.REMOVAL]
out["easy_run"] = dict(
    gold=easy["gold"],
    plain_gold=plain["gold"],
    removal_in_pool=sum(easy["pool"].count(c) for c in removal)
    - sum(plain["pool"].count(c) for c in removal),
    heal=mod_modes.after_duel_heal(easy, False),
    boss_heal=mod_modes.after_duel_heal(easy, True),
    mode=mod_modes.mode_of(easy),
    curses=mod_modes.curse_count(easy, 3, 2),
    skip=mod_modes.skip_shadow(easy),
)
tally, total = g.rewards(copy.deepcopy(easy), [])
plain_tally, plain_total = g.rewards(dict(copy.deepcopy(easy), easy=False), [])
out["easy_coins"] = dict(
    line=tally.get(easy_mode.BONUS_LINE), plain=plain_total, total=total
)

# A new mode: Gauntlet.
run = g.new_run(0, random.Random(5), 0, 0, mode="gauntlet")
out["gauntlet"] = dict(
    mode=run.get("mode"),
    level=run["challenge_level"],
    lp=run["lp"],
    gold=run["gold"],
    urn="urn" in run["artifacts"],
    fissure=g.BY_NAME["Fissure"]["id"] in run["pool"],
    no_progress=mod_modes.no_progress(run),
    skip=mod_modes.skip_shadow(run),
    heal=mod_modes.after_duel_heal(run, False),
    boss_heal=mod_modes.after_duel_heal(run, True),
    curses=[mod_modes.curse_count(dict(run, round=r), 3) for r in (2, 5, 8)],
    loop_curses=mod_modes.curse_count(dict(run, round=5, loop=1), 3),
    preview_curses=boss_preview.curse_count(dict(run, round=6), 8),
)
try:
    g.new_run(0, random.Random(5), 0, 0, mode="missing-mode")
    out["missing_mode"] = "started"
except ValueError as error:
    out["missing_mode"] = str(error)

# Rules and blocks of the mode: +500 opponent LP at duel start, a 10% shop discount, opponent blocks in the duel's Lua.
setup = dict(run, round=1, opponent=5)
out["duel_setup"] = list(mod_hooks.duel_setup(setup, 8000, 4000, 5, 5))
out["plain_setup"] = list(
    mod_hooks.duel_setup(dict(plain, round=1, opponent=5), 8000, 4000, 5, 5)
)
out["lua"] = "\n".join(mod_hooks.duel_lua(setup))
out["discount"] = dict(
    mode=g.amount(run, "discount"), plain=g.amount(plain, "discount")
)

# Fixed order: duel 2 offers only the opponent the mode names (one the tier allows).
eligible = [
    i
    for i in content.eligible_opponents(content.deck_round(dict(run, round=1)))
    if i != run["character"]
]
pick = eligible[-1]
mod_modes.data()["modes"]["gauntlet"]["order"] = [None, pick]
order_run = dict(run, round=1, defeated_opponents=[])
out["order"] = dict(
    pick=pick,
    choices=[
        sorted(set(g.route_choices(order_run, random.Random(s)))) for s in range(5)
    ],
    normal=len(
        g.route_choices(dict(plain, round=1, defeated_opponents=[]), random.Random(1))
    ),
)

# Coins: the mode's own payout line.
tally, total = g.rewards(copy.deepcopy(run), [])
out["mode_coins"] = dict(line=tally.get("Gauntlet"), total=total)

# Interface rows and data.
out["modifiers"] = [
    r for r in challenge_levels.active_modifiers(run) if r["kind"] == "mode"
]
out["ui"] = json.loads(mod_hooks.ui_content_json())["modModes"]

# Endless off for this mode.
try:
    endless.challenge(g, dict(run, stage="complete"))
    out["endless_off"] = "started"
except ValueError as error:
    out["endless_off"] = str(error)

# Counters and the mode's own achievement, though the mode earns no unlocks.
mod_modes.counters_only(
    dict(run, stage="shop"), True
)  # a run still going counts nothing (mod_hooks.run_over)
run["stage"] = "complete"
mod_modes.counters_only(run, True)
mod_modes.counters_only(run, False)  # once per loop
p = storage.profile()
out["counters"] = {k: v for k, v in p.items() if k.startswith("mod:mode_")}
out["achievement"] = [
    dict(id=r["id"], done=r["done"])
    for r in achievement_model.entries(p)
    if r["id"].startswith("mod:")
]

# Tag in the mode: both seats play it at its level; the team starts with the host's coins.
from tag_campaign import TagCampaign  # noqa: E402

p = storage.profile()
p["unlocked"] = sorted(set(p.get("unlocked", [0, 1])) | {2})
tag = TagCampaign([0, 2], [p, p], level=0, seed=3, mode="gauntlet")
out["tag"] = dict(
    modes=[r.get("mode") for r in tag.players],
    levels=[r["challenge_level"] for r in tag.players],
    gold=tag.shared["gold"],
)
print(json.dumps(out))
