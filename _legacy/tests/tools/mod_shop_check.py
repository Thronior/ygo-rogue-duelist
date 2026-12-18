"""Runs the real campaign's shop on campaign files a shop.json mod changed (tools/tests/test_mod_shop.mjs writes them).

python tools/tests/mod_shop_check.py <folder>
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
import mod_hooks

json.dump(
    [{"id": "shopmod", "name": "Shop Mod", "package": "m_shopmod", "trusted": True}],
    open("mods/enabled.json", "w"),
)
mod_hooks._enabled = None
mod_hooks._modules = None
out = dict(problems=mod_hooks.problems)


def stocked(character, seed):
    run = g.new_run(character, random.Random(seed), 0, 0)
    run.update(stage="shop", gold=500)
    g.restock(run, random.Random(seed))
    return run


run = stocked(0, 4)
out["yugi_items"] = [x["id"] for x in run["shop"] if x["kind"] == "mod"]
out["kaiba_items"] = [x["id"] for x in stocked(1, 4)["shop"] if x["kind"] == "mod"]
pack = next(x for x in run["shop"] if x["kind"] == "pack")
out["pack_price"] = pack["price"]
mod_hooks._enabled = []
plain = stocked(0, 4)
out["plain_pack_price"] = next(
    x for x in plain["shop"] if x["kind"] == "pack" and x["id"] == pack["id"]
)["price"]
mod_hooks._enabled = None
out["reroll_price"] = g.reroll_price(run)
out["reroll_factor"] = run.get("mod_reroll_factor")
index = lambda key: next(i for i, x in enumerate(run["shop"]) if x["id"] == key)
lp, gold = run["lp"], run["gold"]
g.buy(run, index("shopmod:tent"), random.Random(1))
out["tent"] = dict(lp=run["lp"] - lp, gold=run["gold"] - gold)
pool = len(run["pool"])
g.buy(run, index("shopmod:crate"), random.Random(1))
out["crate"] = dict(cards=run["pool"][pool:])
run["stage"] = "shop"
gold = run["gold"]
g.buy(run, index("code:free"), random.Random(1))
out["code_gift_gold"] = run["gold"] - gold
run["stage"] = "shop"
g.restock(run, random.Random(5))
out["crate_again"] = any(x["id"] == "shopmod:crate" for x in run["shop"])
print(json.dumps(out))
