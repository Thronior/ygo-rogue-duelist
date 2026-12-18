"""Runs the real campaign on campaign files with mod shadow relics, fused relics, curses, a replaced game relic and relic
Python (tools/tests/test_mod_relic_kinds.mjs). Prints JSON."""

import json
import os
import random
import sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import approved_relics as ar
import campaign as g  # noqa: E402
import content
import cursed_relics
import feedback_update
import mod_hooks
import passives
import relic_fusions

out = dict(problems=mod_hooks.problems)
out["shadow_offered"] = "cursed_mod_shadow" in cursed_relics.approved()
stock = g.shop_relic_pool(g.new_run(0, random.Random(3), 0))
out["shadow_in_shop"] = "cursed_mod_shadow" in stock
out["fused_in_shop"] = (
    "mod_fused" in stock or "mod_fused" not in relic_fusions.KEYS or len(stock) < 50
)
run = dict(artifacts=["ember", "tide"], cursed_artifacts=[])
made = relic_fusions.fuse(run)
out["fused"] = dict(
    made=[m["relic"] for m in made],
    artifacts_has="mod_fused" in run["artifacts"],
    pieces_gone=not ({"ember", "tide"} & set(run["artifacts"])),
)
out["fused_price"] = content.ARTIFACTS["mod_fused"][1]
out["pieces_price"] = content.ARTIFACTS["ember"][1] + content.ARTIFACTS["tide"][1]
out["curse_in_pool"] = "mod_curse" in content.CURSES and any(
    "mod_curse" in feedback_update.draw_curses(random.Random(s), 3) for s in range(200)
)
duel = dict(
    artifacts=[], curses=["mod_curse", "tax"], challenge_level=0, round=2, loop=0
)
out["curse_lua"] = passives.script(duel)
out["curse_name"] = content.CURSES["tax"][0]
shop = dict(
    artifacts=["bargain"], curses=[], challenge_level=0, round=0, gold=0, lp=8000
)
out["replaced"] = dict(
    has=ar.has(shop, "bargain"),
    discount=g.amount(shop, "discount"),
    lua=passives.script(shop),
)
py = dict(artifacts=["mod_py"], challenge_level=0, gold=0, lp=8000)
mod_hooks.relic_moment(py, "shop_opened")
out["py"] = dict(gold=py["gold"], amount=g.amount(dict(py, gold=0), "gold"))
urn = dict(
    artifacts=["urn"],
    curses=["frailty"],
    challenge_level=0,
    round=2,
    loop=0,
    gold=0,
    lp=8000,
)
out["code_only"] = dict(discount=g.amount(urn, "discount"), curse=passives.script(urn))
ui = json.loads(mod_hooks.ui_content_json())
out["ui"] = dict(
    fusions=ui["relicUi"]["fusions"],
    curses=ui["modCurses"],
    curseIcons=ui["curseIcons"],
)
print(json.dumps(out))
