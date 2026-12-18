"""Arkana's default loadout (Crimson Magic) starts with This Life Is Mine instead of Bottomless Draw (Discord 2026-12-12,
Yoshi: Bottomless Draw "would hardly happen"; the user: "change it with the one that negates the first cost you pay per
duel"). Arcane Reservoir, the second loadout, keeps its own relic, and Challenge Level -1 still starts without one.
  python/python.exe -B tests/game/test_arkana_this_life_mine_dec12.py"""

import random
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "game"))
import campaign as g
import content
import storage

arkana = next(i for i, c in enumerate(content.CHARACTERS) if c["name"] == "Arkana")
assert content.CHARACTERS[arkana]["starting_relic"] == "this_life_mine"
assert content.ARTIFACTS["this_life_mine"][0] == "This Life Is Mine"
second = content.CHARACTERS[arkana]["alternate"]["starting_relic"]
assert second == "counterweight", second
# A profile where Arkana, the second loadout and Challenge Level -1 are open; storage.read is patched, no save is touched.
PROFILE = {
    "unlocked": list(content.PLAYABLE_IDS),
    "character_levels": {str(arkana): 5},
    "variants_unlocked": True,
    "relicless_unlocked": True,
}
with (
    patch.object(storage, "read", return_value=PROFILE),
    patch.object(storage, "write"),
):
    for seed in range(4):
        r = g.new_run(arkana, random.Random(seed))
        assert (
            r["artifacts"] == ["this_life_mine"]
            and r["starting_relic"] == "this_life_mine"
        ), r["artifacts"]
        r = g.new_run(arkana, random.Random(seed), variant=1)
        assert r["artifacts"] == [second], r["artifacts"]
        r = g.new_run(arkana, random.Random(seed), level=-1)
        assert r["artifacts"] == [], r["artifacts"]
print(
    "PASS: Arkana starts with This Life Is Mine; Arcane Reservoir keeps Counterweight; Challenge Level -1 starts without a relic"
)
