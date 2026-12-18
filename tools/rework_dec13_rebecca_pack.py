"""Rebecca Hawkins (character 28) clean-up, Dec 13 (user picked option B of the character rework round).

Players said her pack lacks synergy (Blue-Eyes, a Victory Dragon that looks Common) and her win rate was 12.9% (Dec 9-13,
average 23.9%). The Dec 8 design stays: Shadow Ghoul / Graveyard for Golden Grave, Dragons for Dragon Heiress, Grave
Lantern and the signature cards unchanged.

- DRAFT-REBECCA-HAWKINS loses the Blue-Eyes line (Blue-Eyes Shining Dragon, Blue-Eyes Ultimate Dragon, Blue-Eyes White
  Dragon), Millennium Shield, and six off-theme commons (Cannon Soldier, Electric Snake, Giant Soldier of Stone,
  Skelengel, Ring of Magnetism, Stop Defense).
- Six commons join, all already in the game: Chaos Necromancer, Pyramid Turtle, Book of Life, Dragged Down into the
  Grave, Magical Stone Excavation, Dragon Treasure.
- Rare-slot cards that showed no "RARE" shine (Victory Dragon, Des Volstgalph, Fiend's Sanctuary) join rare_display, and
  every card of the pack gets an explicit rarity.
- Blue-Eyes Shining Dragon's second source (data/character-pack-second-sources.json) moves to Seto Kaiba's pack, which
  already holds it with Blue-Eyes Ultimate Dragon and Blue-Eyes White Dragon.
- Golden Grave's starting boosters: Magician's Force (EN-MFC, left over from her old Spellcaster theme) becomes
  Pharaonic Guardian (EN-PGD, the Zombie set) in data/character-drafts.json, and so does the pack her opponent reward
  gives (reward_pack). Dragon Heiress keeps its own supporting packs.

Re-running changes nothing. Pass another checkout root as the first argument to apply the same change there.
Pack changes alter the online Draft catalog: rooms Worker deploy at the next release.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = "DRAFT-REBECCA-HAWKINS"
REMOVE = [
    "Blue-Eyes Shining Dragon",
    "Blue-Eyes Ultimate Dragon",
    "Blue-Eyes White Dragon",
    "Millennium Shield",
    "Cannon Soldier",
    "Electric Snake",
    "Giant Soldier of Stone",
    "Skelengel",
    "Ring of Magnetism",
    "Stop Defense",
]
ADD_COMMON = [
    "Chaos Necromancer",
    "Pyramid Turtle",
    "Book of Life",
    "Dragged Down into the Grave",
    "Magical Stone Excavation",
    "Dragon Treasure",
]
SHOW_RARE = ["Victory Dragon", "Des Volstgalph", "Fiend's Sanctuary"]
MOVED_SECOND_SOURCE = {
    "Blue-Eyes Shining Dragon",
    "Blue-Eyes Ultimate Dragon",
    "Blue-Eyes White Dragon",
}
OLD_BOOSTER, NEW_BOOSTER = "EN-MFC", "EN-PGD"


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


def save(path, data, ensure_ascii):
    path.write_text(
        json.dumps(data, ensure_ascii=ensure_ascii, indent=2) + "\n",
        encoding="utf8",
        newline="\n",
    )


def main(target):
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "game"))
    import game_path

    game_path.install()
    import campaign as g

    name_of = lambda cid: g.BY_ID.get(cid, {}).get("name")

    path = target / "data/packs.json"
    packs = load(path)
    pack = next(p for p in packs if p["id"] == PACK)
    before = json.dumps(pack, sort_keys=True)
    gone = set(REMOVE)
    for key in ("common", "rare", "rare_display"):
        drop = [x for x in pack.get(key, []) if name_of(x) in gone]
        pack[key] = [x for x in pack.get(key, []) if x not in drop]
        for x in drop:
            pack["rarities"].pop(str(x), None)
    for name in ADD_COMMON:
        cid = g.BY_NAME[name]["id"]
        if not any(name_of(x) == name for x in pack["common"] + pack["rare"]):
            pack["common"].append(cid)
    for name in SHOW_RARE:
        cid = next(x for x in pack["rare"] if name_of(x) == name)
        if cid not in pack["rare_display"]:
            pack["rare_display"].append(cid)
    for key, rarity in (("common", "Common"), ("rare", "Rare")):
        for cid in pack[key]:
            pack["rarities"].setdefault(str(cid), [rarity])
    if pack.get("reward_pack") == OLD_BOOSTER:
        pack["reward_pack"] = NEW_BOOSTER
    if json.dumps(pack, sort_keys=True) != before:
        save(path, packs, False)
        print(f"{PACK}: {len(pack['common'])} commons, {len(pack['rare'])} rares")

    path = target / "data/character-pack-second-sources.json"
    rows = load(path)
    changed = False
    for row in rows["additions"] + rows["dependencies"]:
        if row["pack"] == "Rebecca Hawkins" and row["card"] in MOVED_SECOND_SOURCE:
            row["pack"] = "Seto Kaiba"
            changed = True
    if changed:
        save(path, rows, False)
        print("second sources: Blue-Eyes line moved to Seto Kaiba")

    path = target / "data/character-drafts.json"
    drafts = load(path)
    if OLD_BOOSTER in drafts["28"]:
        drafts["28"] = [NEW_BOOSTER if p == OLD_BOOSTER else p for p in drafts["28"]]
        save(path, drafts, True)
        print("starting packs 28:", drafts["28"])


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
