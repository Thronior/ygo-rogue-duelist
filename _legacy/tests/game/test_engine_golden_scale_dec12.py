"""The Dueling Engine's default loadout (Robotic Precision) starts with Golden Scale (Discord 2026-12-12: "why not give
jinzo a relic that is for money?"; the user: "give him the golden scale on his default loadout"). Deck Assembler, its
second loadout, still starts with none, and Challenge Level -1 still starts every duelist without a relic.
"""

import random
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "game"))
import campaign as g
import content
import storage

engine = next(i for i, c in enumerate(content.CHARACTERS) if c.get("engine_deck"))
assert content.CHARACTERS[engine]["name"] == "Dueling Engine"
assert content.CHARACTERS[engine]["starting_relic"] == "interest"
assert content.ARTIFACTS["interest"][0] == "Golden Scale"
# A profile where the Engine, its second loadout and Challenge Level -1 are open; storage.read is patched, no save is touched.
PROFILE = {
    "unlocked": list(content.PLAYABLE_IDS),
    "character_levels": {str(engine): 5},
    "variants_unlocked": True,
    "relicless_unlocked": True,
}
with (
    patch.object(storage, "read", return_value=PROFILE),
    patch.object(storage, "write"),
):
    for seed in range(4):
        r = g.new_run(engine, random.Random(seed))
        assert r["artifacts"] == ["interest"] and r["starting_relic"] == "interest", r[
            "artifacts"
        ]
        r = g.new_run(engine, random.Random(seed), variant=1)
        assert r["artifacts"] == [] and r["starting_relic"] == "none", r["artifacts"]
        r = g.new_run(engine, random.Random(seed), level=-1)
        assert r["artifacts"] == [], r["artifacts"]
print(
    "PASS: Dueling Engine starts with Golden Scale; Deck Assembler and Challenge Level -1 start without a relic"
)
