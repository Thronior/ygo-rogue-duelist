"""Runs the real campaign on campaign files a weights mod changed (tools/tests/test_mod_weights.mjs writes them).

  python tools/tests/mod_weights_check.py <folder>
Prints JSON: card tags, singles' multipliers, relic details and themes, loadout relics, tuning, named cards, card rules.
"""

import json
import os
import random
import sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import archetype_relics as ar
import campaign as g  # noqa: E402
import card_rarity
import mod_hooks
import mod_weights
import relic_affinity as ra
import shop_rewards

out = dict(problems=mod_hooks.problems + mod_weights.problems)
B = g.BY_NAME
ookazi, bewd, harpie, kuriboh = (
    B["Ookazi"],
    B["Blue-Eyes White Dragon"],
    B["Harpie Lady"],
    B["Kuriboh"],
)
out["tags"] = dict(
    ookazi=sorted(ra.card_tags(ookazi)),
    bewd=sorted(ra.card_tags(bewd)),
    kuriboh=sorted(ra.card_tags(kuriboh)),
    harpie_weight=sorted(ra.card_weight_tags(harpie)),
    bewd_weight=sorted(ra.card_weight_tags(bewd)),
)
run = g.new_run(0, random.Random(3), 0, 0)
# A Deck of 10 Kuriboh-like cards: the new "fluffballs" category.
fluffy = [c["id"] for c in g.CARDS if "fluffballs" in ra.card_tags(c)]
out["fluffy_count"] = len(fluffy)
run["pool"] = [kuriboh["id"]] * 10
run["selected"] = list(range(10))
detail = ra.details(["static_coil", "eclipse", "harpie_feather"], run)
out["details"] = {k: list(v) for k, v in detail.items()}
out["rules"] = dict(
    static=ra.RULES.get("static_coil"),
    coil_extra=ra.EXTRA_RULES.get("static_coil"),
    eclipse=ra.RULES.get("eclipse"),
)
lists = ra.theme_card_lists()
out["lists"] = dict(
    harpie_feather=harpie["id"] in lists.get("harpie_feather", ()),
    harpie_size=len(lists.get("harpie_feather", ())),
    eclipse_kuriboh=kuriboh["id"] in lists.get("eclipse", ()),
    eclipse_size=len(lists.get("eclipse", ())),
)
out["member"] = dict(
    eclipse=ar.has_member("eclipse", run),
    harpie_feather=ar.has_member("harpie_feather", run),
)
mult = ra.card_multipliers([kuriboh, bewd, ookazi], run)
out["card_mult"] = {str(k): round(v, 3) for k, v in mult.items()}
out["ceiling"] = ra._card_ceilings.get("fluffballs")
out["tuning"] = dict(
    dead=ar.DEAD_RELIC,
    theme_top=ra.THEME_TOP,
    focus=shop_rewards.FOCUS_WEIGHT,
    skip=ar.SKIP_VISITS,
)
out["rarity"] = dict(
    dark_lotus=ar.RARITY.get("dark_lotus"),
    kuriboh_card=card_rarity.weight(kuriboh["id"]),
)
out["named"] = dict(
    coil=ar.SPECIFIC_CARDS.get("static_coil"),
    herald="herald_of_heaven" in ar.SPECIFIC_CARDS,
    owns=ar.owns_named_cards("static_coil", run),
)
out["groups"] = dict(
    shop="static_coil" in ar.SHOP_RELICS,
    bargain="bargain" in ar.SHOP_RELICS,
    lp="static_coil" in ar.LP_RECOVERY,
)
run["character"], run["variant"] = 0, 0
out["loadout"] = sorted(ar.loadout_relics(run))
run["character"] = 2
out["card_rules"] = {
    str(k): v for k, v in mod_hooks.card_factors([kuriboh, bewd, ookazi], run).items()
}
run["character"] = 0
out["card_rules_other"] = mod_hooks.card_factors([kuriboh, bewd], run)
print(json.dumps(out))
