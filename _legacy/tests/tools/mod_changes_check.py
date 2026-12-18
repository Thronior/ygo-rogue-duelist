"""Runs the real campaign on campaign files a mod changed (tools/tests/test_mod_changes.mjs): game duelists' loadouts and
signature cards, and code added to game relics. Prints JSON."""

import json
import os
import sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import campaign as g  # noqa: E402
import content
import mod_hooks
import passives

yugi = content.CHARACTERS[0]
out = dict(
    problems=mod_hooks.problems,
    main=dict(name=yugi["loadout_name"], cards=yugi["cards"]),
    alternate={
        k: yugi["alternate"].get(k)
        for k in ("name", "cards", "starting_relic", "starting_packs")
    },
    effects={k: content.ART_INFO[k]["effect"] for k in ("seal", "mage", "urn")},
)
run = dict(artifacts=["seal", "mage", "urn"], challenge_level=0, curses=[], round=0)
out["script"] = passives.script(run)
out["deck"] = content.opponent_record(0, 0)["main"]  # Yami Yugi, Tier 1: the mod's deck
out["other"] = content.opponent_record(3, 0)[
    "main"
]  # Yami Yugi, Tier 2: still the game's
# More starting relics: the main loadout starts with Dragon, Ankh and a random relic (campaign_expansion new_run).
import random  # noqa: E402

import character_variants

out["more"] = yugi.get("more_starting_relics")
out["alternate"]["more_starting_relics"] = character_variants.own_more(
    yugi, yugi["alternate"]
)
started = g.new_run(0, random.Random(3), 0, 0)
out["run"] = {k: started[k] for k in ("artifacts", "starting_relic", "lp")}
yugi["more_starting_relics"], yugi["starting_relic"] = [], "dragon"
out["plainLp"] = g.new_run(0, random.Random(3), 0, 0)["lp"]
print(json.dumps(out))
