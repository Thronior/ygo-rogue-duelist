"""Runs the real campaign on campaign files a roster mod changed (tools/tests/test_mod_roster.mjs writes them).

  python tools/tests/mod_roster_check.py <folder>
Prints JSON: the new duelist, loadouts, starting relics, unlocks and runs started with them.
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
import character_variants
import content
import mod_hooks
import storage

out = dict(problems=mod_hooks.problems, keys=mod_hooks.CHARACTER_KEYS)
aria = mod_hooks.CHARACTER_KEYS.get("aria")
out["aria"] = content.CHARACTERS[aria] if aria is not None else None
out["playable_has_aria"] = aria in content.PLAYABLE_IDS
out["display_order_first"] = json.loads(mod_hooks.ui_content_json())["playable"][0]
out["playable_count"] = len(json.loads(mod_hooks.ui_content_json())["playable"])
out["unlocked_has_aria"] = aria in storage.profile()["unlocked"]
out["kaiba_relic"] = content.CHARACTERS[1]["starting_relic"]
out["joey_loadouts"] = [
    character_variants.loadout_name(content.CHARACTERS[2], v)
    for v in range(character_variants.loadout_count(content.CHARACTERS[2]))
]


profile = (
    storage.profile()
)  # Joey Wheeler is unlocked by winning with Yami Yugi; this save has him.
profile["unlocked"] = sorted(set(profile["unlocked"]) | {2})
storage.write(storage.ROOT / "profile.json", profile)


def start(character, variant):
    try:
        run = g.new_run(character, random.Random(5), 0, variant)
        return dict(
            ok=True,
            variant=run["variant"],
            name=run["variant_name"],
            relics=run.get("artifacts", []),
            packs=run.get("pack_ids"),
            guaranteed=[g.BY_ID[cid]["name"] for cid in run["guaranteed"]],
        )
    except ValueError as error:
        return dict(ok=False, error=str(error))


out["runs"] = {
    "aria": start(aria, 0),
    "aria-2": start(aria, 2),
    "joey-2": start(2, 2),
    "joey-3": start(2, 3),
    "joey-4": start(2, 4),
    "kaiba": start(1, 0),
}
# A mod duelist as an opponent (step 5): its decks per tier, and it can come in ordinary duels.
extra = mod_hooks.CHARACTER_KEYS["extra0"]
import deck_files

out["opponent"] = dict(
    in_decks=extra in content.GAME_DECKS,
    eligible=extra in content.eligible_opponents(4),
    tier2=content.opponent_record(4, extra)["main"][:5]
    == deck_files.read("opponent-2-tier-2", {})["main"][:5],
)
print(json.dumps(out))
