"""The Mod Maker's game data (tools/export_mod_maker_data.py): complete, and without what could hurt online play.
Game mechanics are not hidden from mod makers (user 2026-12-07: fused relics and the shop category relics are in it); cheat
and debug codes, the stats salt and the hidden coin feats are left out because the Maker has no use for them.

  python/python.exe tools/tests/test_mod_maker_data.py <game-data.json>
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import duel_rewards
import relic_fusions  # noqa: E402

text = Path(sys.argv[1]).read_text(encoding="utf8")
data = json.loads(text)
relic_keys = {r["key"] for r in data["relics"]}
assert relic_keys >= set(relic_fusions.KEYS) - set(
    __import__("content").RETIRED_ARTIFACTS
), "fused relics are listed"
assert data["shop"]["categories"] and all(
    "relics" in c and "cards" in c for c in data["shop"]["categories"]
)
# Category relic tiers (user 2026-12-07): every relic of a category has strong, medium or light, and the shares are listed.
assert set(data["shop"]["tier_shares"]) == {"strong", "medium", "light"}
assert all(
    set(c["tiers"]) == set(c["relics"])
    and set(c["tiers"].values()) <= {"strong", "medium", "light"}
    for c in data["shop"]["categories"]
)
for word in (
    "fusionMaterials",
    "secretCoinRules",
    "secret_coin",
    "cheat",
    "debug_codes",
    "SALT",
    "loadout-relics",
    "variants_unlocked",
    "time-wizard-growth",
):
    assert word not in text, f'"{word}" is in the Mod Maker data'
# The game's relic Lua beside it (relic-code.json): relic effects only, nothing secret.
code_file = Path(sys.argv[1]).with_name("relic-code.json")
if code_file.exists():
    code_text = code_file.read_text(encoding="utf8")
    assert json.loads(code_text).get("blade"), "relic-code.json has the relic Lua"
    for word in (
        "cheat",
        "debug",
        "SALT",
        "secret",
        "SHADOW_RUN_AI",
        "Time Wizard",
        "71625222",
    ):
        assert word not in code_text, f'"{word}" is in relic-code.json'
# Hidden coin feats: never their names or hints; their ids only where an effect block happens to share one
# ("no_monsters" is also the block "you control no monsters").
# The relic group "last_stand" (shop weights, relics that work at low LP) shares the id of a hidden feat too.
# The randomizer pages' block list (data['randomizer']['blocks']) holds the same block ids.
# So does the relic Maker's list of card blocks (data['relicBlocks'], 36bdbb00).
outside_blocks = json.dumps(
    {
        k: (
            {**v, "groups": None}
            if k == "weights"
            else {**v, "blocks": None}
            if k == "randomizer"
            else v
        )
        for k, v in data.items()
        if k not in ("blocks", "recreations", "relicBlocks")
    }
)
for metric, _, label, _ in duel_rewards.RULES:
    if metric in duel_rewards.SECRET:
        assert label not in text, (
            f'the hidden coin feat "{label}" is in the Mod Maker data'
        )
        assert f'"{metric}"' not in outside_blocks, (
            f"the hidden coin feat {metric} is in the Mod Maker data"
        )
for hint in duel_rewards.SECRET_HINTS.values():
    assert str(hint) not in text, "a hidden coin feat hint is in the Mod Maker data"
# All the relics of one archetype share one card list (user 2026-12-07).
cats, themes = data["weights"]["categories"], data["weights"]["relicThemes"]
assert (
    themes["harpies_call"]
    == themes["harpie_feather"]
    == [dict(categories=["relic:harpie_feather"], kind="set")]
), "Harpie relics share a list"
assert (
    len(cats["relic:black_chaos_rite"]["relics"]) == 3
    and "relic:magicians_bond" not in cats
), "one list per archetype"
assert {"shop_opened", "item_bought", "acquired"} <= {
    b["key"] for b in data["relicBlocks"]["when"]
}, "shop moments"
assert "shop_discount" in data["relicBlocks"]["passive"], "shop blocks"
for key in (
    "cards",
    "packs",
    "characters",
    "opponents",
    "decks",
    "relics",
    "effectKinds",
    "blocks",
    "recreations",
    "levels",
    "gameDecks",
):
    assert data[key], key
# Game decks a mod can replace: real files, each with a main deck the game accepts.
assert all(
    d["file"] and len(d["main"]) >= 20 and d["opponent"] for d in data["gameDecks"]
), "game decks"
assert len({d["file"] for d in data["gameDecks"]}) == len(data["gameDecks"]), (
    "game deck files are unique"
)
print(
    f"PASS Mod Maker data: {len(data['cards'])} cards, {len(relic_keys)} relics, fused relics, shop categories, no cheat codes or hidden feats, "
    f"loadout lists or debug data"
)
