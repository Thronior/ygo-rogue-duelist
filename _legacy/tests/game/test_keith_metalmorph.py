"""Loadouts from Discord feedback, 2026-11-08: Pegasus' standard loadout starts with Dark-Eyes Illusionist instead of
Thousand-Eyes Idol, and Bandit Keith's second loadout was the Zoa / Metalmorph / Metalzoa build with Metal Coating (the Fiendish
Engine build since 2026-12-13)."""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import archetype_relics
import campaign as g
import content
import storage

base = Path(tempfile.mkdtemp(prefix="keith-metalmorph-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"
profile = storage.profile()
profile["unlocked"] = sorted(set(profile["unlocked"]) | {4, 7})
profile["variants_unlocked"] = True
storage.write(base / "profile.json", profile)
name = lambda cid: g.BY_ID[cid]["name"]

pegasus = g.new_run(7, random.Random(1))
assert [name(cid) for cid in pegasus["guaranteed"]] == [
    "Relinquished",
    "Black Illusion Ritual",
    "Dark-Eyes Illusionist",
], pegasus["guaranteed"]

# Since 2026-12-13 (user) the second loadout is the Fiendish Engine build from DingoStarr's "Yu-Gi-Oh! R" thread, with
# Machine Duplication (an existing relic: the user wanted no new starting relic). The main loadout is unchanged. Metal
# Coating stays in the shop.
keith = g.new_run(4, random.Random(2), variant=1)
assert keith["variant_name"] == "Fiendish Engine"
assert [name(cid) for cid in keith["guaranteed"]] == [
    "Perfect Machine King",
    "Fiendish Engine Ω",
    "Waboku",
]  # user, Dec 13
assert keith["artifacts"] == ["machine_duplication"], keith["artifacts"]
assert keith["pack_ids"] == [
    "DRAFT-BANDIT-KEITH",
    "DRAFT-BANDIT-KEITH",
    "CUSTOM-STONE-AND-STEEL",
    "JP-302",
]
main = g.new_run(4, random.Random(2))
assert [name(cid) for cid in main["guaranteed"]] == [
    "Barrel Dragon",
    "7 Completed",
    "Slot Machine",
] and main["artifacts"] == ["gear"]

# His pack (2026-12-13): the Engine build's cards, token makers and a few staples in; the Red-Eyes pair (only there for the
# Metalmorph loadout) and the weakest off-theme cards out. Zoa, Metalmorph, Metalzoa and Rare Metalmorph stay.
pack = content.PACK_BY_ID["DRAFT-BANDIT-KEITH"]
ids = pack["common"] + pack["rare"]
for card in (
    "Zoa",
    "Metalmorph",
    "Metalzoa",
    "Rare Metalmorph",
    "Fiendish Engine Ω",
    "The Wicked Eraser",
    "The Wicked Avatar",
    "Robolady",
    "Super Roboyarou",
    "Stray Lambs",
    "Fiend's Sanctuary",
    "Statue of the Wicked",
    "Cloning",
    "Scapegoat",
    "Waboku",
    "Call of the Haunted",
    "Ring of Destruction",
    "Mystical Space Typhoon",
    "Roulette Barrel",
    "X-Head Cannon",
):
    assert g.BY_NAME[card]["id"] in ids, card
for card in (
    "Red-Eyes Black Dragon",
    "Red-Eyes Black Metal Dragon",
    "Electromagnetic Bagworm",
    "King of the Swamp",
    "Ground Attacker Bugroth",
    "Robotic Knight",
    "Mechanical Snail",
    "Mighty Guard",
    "Cyber Commander",
    "Seiyaryu",
    "Mysterious Puppeteer",
    "Tribute Doll",
):
    assert g.BY_NAME[card]["id"] not in ids, card
assert pack["rarities"][str(g.BY_NAME["The Wicked Eraser"]["id"])] == ["Ultra Rare"]

# Metal Coating, bought in the shop: like LEVEL UP, the Duel's Deck gains a Metalmorph when the player took it out.
keith["artifacts"] = ["metal_coating"]
morph = g.BY_NAME["Metalmorph"]["id"]
normals = [cid for cid, c in g.BY_ID.items() if c["data"]["type"] == 0x11][:20]
start = len(keith["pool"])
keith["pool"] += normals + normals
keith["selected"] = [
    i
    for i in range(len(keith["pool"]))
    if keith["pool"][i] != morph and (i >= start or i in keith["selected"])
]
keith.update(stage="draft")
g.routes(keith, random.Random(3))
keith["opponent"] = keith["routes"][0]
request = g.prepare_duel(keith, random.Random(4))
lua = (g.RUNTIME / "puzzles/shadow-run.lua").read_text(encoding="utf8")
assert f"Debug.AddCard({morph},0,0,LOCATION_DECK" in lua, (
    "Metal Coating keeps a Metalmorph in the Deck"
)

# The relic is only offered to pools that hold Metalmorph cards.
assert archetype_relics.has_member("metal_coating", {"pool": [morph]})
assert not archetype_relics.has_member(
    "metal_coating", {"pool": [g.BY_NAME["Blue-Eyes White Dragon"]["id"]]}
)
print(
    "PASS Pegasus starts with Dark-Eyes Illusionist; Keith Fiendish Engine loadout, pack, Metal Coating Deck copy and shop gating"
)
