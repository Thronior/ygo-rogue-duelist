"""Runs the real campaign on campaign files a deck-rules / packs / relics / unlocks mod changed
(tools/tests/test_mod_deck_shop.mjs writes them).

  python tools/tests/mod_deck_shop_check.py <folder>
Prints JSON with what the test checks.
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
import approved_relics as ar  # noqa: E402
import archetype_relics
import campaign as g  # noqa: E402
import campaign_expansion
import character_variants
import content
import mod_deck_rules  # noqa: E402
import mod_hooks
import mod_shop
import mod_unlocks
import pack_odds
import storage
import unlocks

out = dict(problems=mod_hooks.problems)
POT = 55144522

# ---- Deck rules -------------------------------------------------------------------------------------------------------
run = g.new_run(0, random.Random(3), 0, 0)
run["pool"] = run["pool"] + [POT, POT, POT]
deck = {}
for rnd in (0, 1, 3, 8):
    run.update(round=rnd)
    deck[rnd] = dict(
        minimum=ar.minimum(run),
        maximum=mod_deck_rules.main_max(run),
        extra=mod_deck_rules.extra_max(run),
        copies=ar.copy_limit(run),
        pot=ar.card_limit(run, POT),
        view=mod_deck_rules.client(run),
    )
out["deck"] = deck
# Relics on top: Collector's Burden +10, Singleton Pact 1 copy, Broken Limiter no general limit (the list stays).
run.update(round=1, artifacts=["cursed_collectors_burden"])
out["burden"] = ar.minimum(run)
run.update(artifacts=["broken_limiter"])
out["limiter"] = [ar.copy_limit(run), ar.card_limit(run, POT)]
run.update(artifacts=[])
# Validation: three Pots in duel 1 (Limited) and duel 4 (Forbidden).
pots = [i for i, c in enumerate(run["pool"]) if c == POT]
run.update(round=0)
g.auto_deck(run)
out["auto_ok"] = g.validate(run)
out["auto_pots"] = sum(run["pool"][i] == POT for i in run["selected"])
run["selected"] = sorted(set(run["selected"]) | set(pots))
out["validate_duel1"] = g.validate(run)
run.update(round=3)
out["validate_duel4"] = g.validate(run)
removed = ar.trim_to_copy_limit(run)
out["trimmed"] = [
    removed,
    sum(run["pool"][i] == POT for i in run["selected"]),
    g.validate(run),
]
mod_deck_rules.attach(run)
out["attached"] = run.get("deck_rules")

# ---- Packs ------------------------------------------------------------------------------------------------------------
slot_pack = content.PACK_BY_ID["MOD-SLOTS"]
opened = [g.open_pack("MOD-SLOTS", random.Random(s)) for s in range(40)]
out["slots"] = dict(
    sizes=sorted({len(x) for x in opened}),
    rare_first=all(x[0] in slot_pack["rare"] for x in opened),
    ultra=all(slot_pack["rarities"][str(x[0])][0] == "Ultra Rare" for x in opened),
    unique=all(len({g.print_identity(c) for c in x}) == len(x) for x in opened),
)
odds = pack_odds.inspect_pack("MOD-SLOTS", storage.profile())
out["odds_total"] = round(sum(r["chance"] for r in odds), 2)
yugi, kaiba = dict(run, character=0), dict(run, character=1)
out["pack_for"] = [
    mod_shop.pack_for(yugi, "MOD-SLOTS"),
    mod_shop.pack_for(kaiba, "MOD-SLOTS"),
    mod_shop.pack_for(None, "MOD-SLOTS"),
]
shop = g.new_run(0, random.Random(4), 0, 0)
shop.update(
    stage="shop", shop_reward=dict(key="dragon", label="Dragon", pack="MOD-SLOTS")
)
g.restock(shop, random.Random(4))
out["price"] = sorted(
    {
        x["id"]: x["price"]
        for x in shop["shop"]
        if x["kind"] == "pack"
        and x["id"] in ("MOD-SLOTS", "EN-LOB", shop["shop"][-1]["id"])
    }.items()
)
out["price"] = [
    next(x["price"] for x in shop["shop"] if x["id"] == "MOD-SLOTS"),
    sorted(
        {
            x["price"]
            for x in shop["shop"]
            if x["kind"] == "pack" and x["id"] != "MOD-SLOTS"
        }
    ),
]

# ---- Unlocks ----------------------------------------------------------------------------------------------------------
p = storage.profile()
out["locked_before"] = dict(
    small=unlocks.available("pack", "MOD-SMALL", p),
    ach=unlocks.available("pack", "MOD-ACH", p),
    relic=mod_unlocks.available("relic", "locked_charm", p),
    loadout=character_variants.extra_unlocked(
        p, 0, content.CHARACTERS[0]["extra_loadouts"][0]
    ),
    relic_shop=campaign_expansion.shop_relic_eligible(
        g.new_run(0, random.Random(5), 0, 0), "locked_charm"
    ),
)
out["mod_locks"] = p.get("mod_locks")
p["mod:t_wins"] = 2
p["mod:bosses"] = 1
storage.write(storage.ROOT / "profile.json", p)
p = storage.profile()
out["locked_after"] = dict(
    small=unlocks.available("pack", "MOD-SMALL", p),
    ach=unlocks.available("pack", "MOD-ACH", p),
    relic=mod_unlocks.available("relic", "locked_charm", p),
    loadout=character_variants.extra_unlocked(
        p, 0, content.CHARACTERS[0]["extra_loadouts"][0]
    ),
)
out["small"] = sorted(
    {len(g.open_pack("MOD-SMALL", random.Random(s))) for s in range(20)}
)
rows = [
    r for r in achievement_model.entries(p) if r["id"].startswith(("mod:", "unlock:"))
]
out["rows"] = {
    r["id"]: dict(reward=r["reward"], done=r["done"], description=r["description"])
    for r in rows
}
tester = mod_hooks.CHARACTER_KEYS.get("tester")
out["tester"] = dict(
    rule=content.PROGRESSION["unlocks"].get(str(tester)),
    row=any(r["id"] == f"character:{tester}" for r in achievement_model.entries(p)),
)

# ---- Relics -----------------------------------------------------------------------------------------------------------
out["rarity"] = archetype_relics.RARITY.get("lvl_charm")
shop_run = g.new_run(0, random.Random(5), 0, 0)
out["never_for"] = [
    campaign_expansion.shop_relic_eligible(shop_run, "lvl_charm"),
    campaign_expansion.shop_relic_eligible(dict(shop_run, character=1), "lvl_charm"),
]
shop_run["artifacts"] = list(shop_run["artifacts"]) + ["lvl_charm"]
out["pool_owned"] = "lvl_charm" in g.shop_relic_pool(shop_run)
mod_hooks.duel_ended(shop_run, True, False, 1, 5)
mod_hooks.duel_ended(shop_run, True, False, 2, 6)
out["level_after_2_wins"] = mod_shop.level(shop_run, "lvl_charm")
shop_run["artifacts"].append("lvl_charm")
out["pool_max"] = "lvl_charm" in g.shop_relic_pool(shop_run)
out["text"] = content.ARTIFACTS["lvl_charm"][2]
out["info_levels"] = content.ART_INFO["lvl_charm"].get("levels")
out["locked_eligible"] = campaign_expansion.shop_relic_eligible(
    g.new_run(0, random.Random(5), 0, 0), "locked_charm"
)
print(json.dumps(out, default=list))
