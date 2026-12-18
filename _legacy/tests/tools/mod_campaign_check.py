"""Runs the real campaign on campaign files a mod changed (tools/tests/test_mod_cards.mjs writes them to a folder).

  python tools/tests/mod_campaign_check.py <folder> <card ids...>
Prints JSON: what the campaign sees of the mod (packs, cards, decks, starting packs, block-card scripts, problems).
"""

import json
import os
import random
import sys

folder = sys.argv[1]
ids = [int(x) for x in sys.argv[2:]]
os.chdir(folder)
sys.path.insert(0, folder)
sys.path.insert(0, folder + "/game")
import campaign as g  # noqa: E402
import content
import deck_files
import mod_hooks

result = dict(problems=mod_hooks.problems)
result["cards"] = {
    str(i): dict(
        name=g.BY_ID[i]["name"],
        desc=g.BY_ID[i]["desc"],
        type=g.BY_ID[i]["data"]["type"],
    )
    for i in ids
    if i in g.BY_ID
}
result["kuriboh_atk"] = g.BY_ID[40640057]["atk"]
result["packs"] = {
    p["id"]: dict(
        common=p["common"],
        rare=p["rare"],
        rarities={k: v for k, v in p["rarities"].items() if int(k) in ids},
    )
    for p in content.PACKS
    if p["id"] in ("MOD-SKY", "EN-LOB")
}
result["packs"]["EN-LOB"]["common"] = [
    c for c in result["packs"]["EN-LOB"]["common"] if c in ids
]
result["packs"]["EN-LOB"]["rare"] = [
    c for c in result["packs"]["EN-LOB"]["rare"] if c in ids
]
result["starting_packs"] = content.CHARACTERS[0]["starting_packs"]
deck = deck_files.read("opponent-22-tier-1", {})
result["deck_copies"] = {str(i): deck["main"].count(i) for i in ids}
rng = random.Random(7)
opened = [g.open_pack("MOD-SKY", rng) for _ in range(30)]
result["opened_ids"] = sorted(
    {
        c
        for pack in opened
        for c in (pack if isinstance(pack, list) else pack.get("cards", []))
        if isinstance(c, int) and c in ids
    }
)
result["block_scripts"] = {k: v["script"] for k, v in mod_hooks.block_results.items()}
print(json.dumps(result))
