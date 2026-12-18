"""Runs the real campaign on campaign files a relic mod changed (tools/tests/test_mod_relics.mjs writes them).

  python tools/tests/mod_relic_check.py <folder>
Prints JSON: relic texts and prices, shop eligibility, weight factors, a duel script with the relics, the interface data.
"""

import json
import os
import random
import sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import archetype_relics
import campaign as g  # noqa: E402
import content
import mod_hooks
import passives
from campaign_expansion import shop_relic_eligible  # noqa: E402

out = dict(problems=mod_hooks.problems)
out["relics"] = {
    k: list(content.ARTIFACTS[k])
    for k in (
        "storm_charm",
        "gale_ward",
        "storm_purse",
        "storm_tithe",
        "thunder_toll",
        "seal",
    )
    if k in content.ARTIFACTS
}
out["order_tail"] = list(content.ART_INFO)[-5:]
content.reload_tuning(force=True)  # a reload keeps the mod relics and changes
out["after_reload"] = (
    "storm_charm" in content.ARTIFACTS and content.ARTIFACTS["seal"][1] == 70
)
run = g.new_run(0, random.Random(3), 0, 0)
out["eligible"] = {
    k: bool(shop_relic_eligible(run, k)) is not False
    for k in ("storm_charm", "rulebook", "seal")
}
out["eligible"]["rulebook"] = shop_relic_eligible(run, "rulebook")


def base(run, keys):
    return {k: v[0] for k, v in archetype_relics.offer_weights(keys, run).items()}


keys = ["storm_charm", "gale_ward", "storm_purse", "urn", "wing"]
run["pool"] = [c for c in run["pool"] if c != 76812113]
plain = base(run, keys)
run["pool"] = run["pool"] + [76812113] * 2
harpies = base(run, keys)
run["character"] = 2
joey = base(run, keys)
out["weights"] = dict(
    plain=plain,
    harpies=harpies,
    joey=joey,
    factor=mod_hooks.relic_factor("storm_charm", run),
    wing=archetype_relics.offer_weights(["wing"], run)["wing"],
)
run["character"] = 0
run["artifacts"] = ["storm_charm", "thunder_toll"]
out["script_plain"] = passives.script(run)
run["artifacts"] = ["storm_tithe"]
out["tithe_script"] = passives.script(run)
run["artifacts"] = ["storm_charm", "thunder_toll"]
out["script"] = passives.script(run)
import shop_rewards  # noqa: E402

harpie, ladybug = g.BY_ID[76812113], g.BY_ID[83994646]
out["shop"] = dict(
    label=shop_rewards.LABELS["Winged Beast"],
    new_label=shop_rewards.LABELS.get("storm_cards"),
    harpie_sky=shop_rewards.matches(harpie, "Winged Beast"),
    harpie_storm=shop_rewards.matches(harpie, "storm_cards"),
    ladybug_storm=shop_rewards.matches(ladybug, "storm_cards"),
    sky_relics=sorted(shop_rewards.category_relics("Winged Beast")),
    storm_relics=sorted(shop_rewards.category_relics("storm_cards")),
    boost=shop_rewards.CATEGORY_RELIC_BOOST,
    offered="storm_cards" in shop_rewards.reward_keys(),
)
out["ui"] = json.loads(mod_hooks.ui_content_json())["relicUi"]
print(json.dumps(out))
