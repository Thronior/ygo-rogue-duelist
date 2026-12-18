"""Runs the real campaign on campaign files a run-rules mod changed (tools/tests/test_mod_rules.mjs writes them).

  python tools/tests/mod_rules_check.py <folder>
Prints JSON: run start, duel setup and its Lua, routes, decks, duel and run end, achievements and level texts.
"""

import json
import os
import random
import sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import achievement_model
import campaign as g  # noqa: E402
import campaign_expansion  # noqa: E402
import challenge_levels
import content
import mod_hooks
import passives
import storage

out = dict(problems=mod_hooks.problems)
profile = storage.profile()
profile["unlocked"] = sorted(set(profile["unlocked"]) | {2})
storage.write(storage.ROOT / "profile.json", profile)

joey = g.new_run(2, random.Random(1), 0, 0)
yugi = g.new_run(0, random.Random(1), 0, 0)
out["coins"] = dict(joey=joey["gold"], yugi=yugi["gold"])

# Duel setup: duel 1 (hand +1), duel 3 against Seto Kaiba as a boss (boss rules), Challenge Level 2 (extra ATK).
run = dict(yugi)
run.update(round=0, opponent=5)
out["duel1"] = mod_hooks.duel_setup(run, 8000, 4000, 5, 5)
run.update(round=2, opponent=1, challenge_level=2)
out["duel3"] = mod_hooks.duel_setup(run, 8000, 8000, 5, 5)
out["duel3_script"] = passives.script(run)

# Routes and decks.
run.update(round=0, challenge_level=0, loop=0, defeated_opponents=[])
out["duel1_routes"] = sorted(
    set(sum((g.route_choices(run, random.Random(s)) for s in range(30)), []))
)
out["duel3_joey_deck"] = content.opponent_record(2, 2).get("main", [])[:5]
out["duel3_joey_deck_plain"] = content.opponent_record(5, 2).get("main", [])[:5]
import deck_files

out["joey_t3"] = deck_files.read("opponent-2-tier-3", {})["main"][:5]

# Duel and run end, achievements, level texts.
run.update(gold=100)
for _ in range(3):
    mod_hooks.duel_ended(run, True, True, 3, 1)
out["after_bosses"] = dict(gold=run["gold"], counts=dict(run.get("mod_counts") or {}))
p = storage.profile()
# run_won / run_lost fire once per loop, when the run is over (mod_hooks.run_over): not while it is still going (every
# won duel and every purchase update the profile), and not twice for the same loop (GitHub PR #8 review, 2026-12-14).
live = dict(run, stage="shop", mod_counts=None)
mod_hooks.run_ended(live, p, False)
out["live_counters"] = {k: v for k, v in p.items() if k.startswith("mod:")}
run["stage"] = "complete"
mod_hooks.run_ended(run, p, True)
mod_hooks.run_ended(
    run, p, False
)  # accepting the last reward updates the profile again
out["profile_counters"] = {k: v for k, v in p.items() if k.startswith("mod:")}
out["achievement"] = [
    r for r in achievement_model.entries(p) if r["id"].startswith("mod:")
]
out["level2"] = challenge_levels.DESCRIPTIONS[2]
out["ui_levels"] = json.loads(mod_hooks.ui_content_json())["levelTexts"]
# Master Rule 2 in Duel 9 (do.master_rule), Master Rule 1 (None) elsewhere.
run.update(round=8, challenge_level=0)
mod_hooks.duel_setup(run, 8000, 8000, 5, 5)
out["rule9"] = mod_hooks.master_rule(run)
run.update(round=4)
mod_hooks.duel_setup(run, 8000, 8000, 5, 5)
out["rule5"] = mod_hooks.master_rule(run)
# A Challenge Level's own shop blocks (levels past 6, user 2026-12-07): a lasting discount and coins on shop visits.
run.update(challenge_level=7, gold=100)
out["level7"] = dict(
    discount=g.amount(run, "discount"), descriptions=len(challenge_levels.DESCRIPTIONS)
)
mod_hooks.relic_moment(run, "shop_opened", random.Random(1))
out["level7"]["gold"] = run["gold"]
run.update(challenge_level=6, gold=100)
out["level6_discount"] = g.amount(run, "discount")
print(json.dumps(out))
