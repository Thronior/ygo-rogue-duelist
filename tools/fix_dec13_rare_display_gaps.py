"""Rare-slot cards of character Draft packs that showed no "RARE" shine, Dec 13.

android/web/src/packs/ultra-rarity.js shineOf() shines a pulled card as RARE only when it is in the pack's rare_display (or
super_rare_display). tools/complete_character_pack_references.py and data/character-pack-coverage-additions.json put
these cards in the rare slot (rare pull odds) without rare_display, so they looked Common when pulled (a player thought
Victory Dragon was Common in Rebecca's pack; Rebecca was fixed in tools/rework_dec13_rebecca_pack.py).
The user agreed to add them all except the champion/limited cards that already shine as ULTRA RARE (Pot of Greed,
Sangan, Witch of the Black Forest, Swords of Revealing Light, Vampire Lord, Card Destruction, Fiber Jar).
Pull odds do not read rare_display: this only changes the shine.

Each card is added only if it is still in that pack's rare slot. Re-running changes nothing.
Usage: python tools/fix_dec13_rare_display_gaps.py [path/to/packs.json]
Pack changes alter the online Draft catalog: rooms Worker deploy at the next release.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHOW_RARE = {
    "DRAFT-YAMI-YUGI": [
        (55948544, "Judgment of the Pharaoh"),
        (35563539, "Mystical Refpanel"),
        (55761792, "Black Luster Ritual"),
        (45231177, "Flame Swordsman"),
        (30208479, "Magician of Black Chaos"),
        (66889139, "Gaia the Dragon Champion"),
        (50725996, "Dark Magician Knight"),
        (87210505, "Knight's Title"),
        (13604200, "Sage's Stone"),
        (90960358, "Toon Dark Magician Girl"),
        (15259703, "Toon World"),
    ],
    "DRAFT-ANUBIS": [
        (88989706, "Great Dezard"),
    ],
    "DRAFT-ARKANA": [
        (15259703, "Toon World"),
        (47355498, "Necrovalley"),
        (30208479, "Magician of Black Chaos"),
        (76792184, "Black Magic Ritual"),
        (37120512, "Sword of Dark Destruction"),
        (88619463, "Sorcerer of Dark Magic"),
        (35563539, "Mystical Refpanel"),
    ],
    "DRAFT-BANDIT-KEITH": [
        (58199906, "Cybernetic Fusion Support"),
        (47295267, "Cybernetic Zone"),
        (49511705, "Proton Blast"),
        (15259703, "Toon World"),
        (43580269, "Emes the Infinity"),
        (82556058, "Fiendish Engine Ω"),
        (50400231, "Satellite Cannon"),
    ],
    "DRAFT-ESPA-ROBA": [
        (43580269, "Emes the Infinity"),
        (82556058, "Fiendish Engine Ω"),
        (50400231, "Satellite Cannon"),
        (15259703, "Toon World"),
        (7914843, "Electromagnetic Bagworm"),
        (58199906, "Cybernetic Fusion Support"),
        (47295267, "Cybernetic Zone"),
        (50705071, "Metalzoa"),
        (49511705, "Proton Blast"),
    ],
    "DRAFT-ISHIZU-ISHTAR": [
        (54447022, "Soul Charge"),
        (15013468, "Andro Sphinx"),
        (51402177, "Sphinx Teleia"),
    ],
    "DRAFT-JOEY-WHEELER": [
        (30707994, "Maximum Six"),
        (3280747, "Sixth Sense"),
        (62873545, "Dragon Master Knight"),
        (5405694, "Black Luster Soldier"),
        (23995346, "Blue-Eyes Ultimate Dragon"),
        (55761792, "Black Luster Ritual"),
        (89631139, "Blue-Eyes White Dragon"),
        (12206212, "Harpie Lady Sisters"),
    ],
    "DRAFT-LUMIS-AND-UMBRA": [
        (30888983, "The Selection"),
        (97642679, "Dark Master - Zorc"),
    ],
    "DRAFT-MAKO-TSUNAMI": [
        (32703716, "Fish and Kicks"),
        (15259703, "Toon World"),
        (7935043, "Aegis of the Ocean Dragon Lord"),
        (58873391, "Fish Depth Charge"),
        (97240270, "Mad Lobster"),
        (33057951, "Surface"),
        (85448931, "Sentinel of the Seas"),
    ],
    "DRAFT-MARIK-ISHTAR": [
        (1224927, "Malevolent Catastrophe"),
    ],
    "DRAFT-MAXIMILLION-PEGASUS": [
        (47355498, "Necrovalley"),
        (78193831, "Buster Blader"),
        (46986414, "Dark Magician"),
        (30208479, "Magician of Black Chaos"),
        (76792184, "Black Magic Ritual"),
        (59750328, "Card of Demise"),
    ],
    "DRAFT-MOKUBA-KAIBA": [
        (23995346, "Blue-Eyes Ultimate Dragon"),
        (89631139, "Blue-Eyes White Dragon"),
        (48229808, "Horus the Black Flame Dragon LV8"),
    ],
    "DRAFT-NOAH-KAIBA": [
        (1200843, "Mirror of Yata"),
        (74115234, "Orb of Yasaka"),
    ],
    "DRAFT-PANIK": [
        (11761845, "Beast of Talwar"),
        (97642679, "Dark Master - Zorc"),
    ],
    "DRAFT-RAFAEL": [
        (13839120, "Yellow Gadget"),
        (41172955, "Green Gadget"),
        (86445415, "Red Gadget"),
        (15259703, "Toon World"),
        (78193831, "Buster Blader"),
    ],
    "DRAFT-REX-RAPTOR": [
        (32703716, "Fish and Kicks"),
        (10485110, "Ocean Dragon Lord - Neo-Daedalus"),
        (96561011, "Red-Eyes Darkness Dragon"),
        (37721209, "Levia-Dragon - Daedalus"),
    ],
    "DRAFT-SETO-KAIBA": [
        (5405694, "Black Luster Soldier"),
        (24874630, "Fiend's Sanctuary"),
        (55761792, "Black Luster Ritual"),
        (62873545, "Dragon Master Knight"),
        (99267150, "Five-Headed Dragon"),
        (93260132, "Spell Shattering Arrow"),
        (64335804, "Red-Eyes Black Metal Dragon"),
        (24857466, "Van'Dalgyon the Dark Dragon Lord"),
    ],
    "DRAFT-SHADI": [
        (47355498, "Necrovalley"),
        (78193831, "Buster Blader"),
        (72443568, "Silent Magician LV8"),
        (79106360, "Morphing Jar #2"),
        (33508719, "Morphing Jar"),
        (62633180, "Assault on GHQ"),
        (76922029, "Don Zaloog"),
        (54591086, "Virus Cannon"),
    ],
    "DRAFT-SOLOMON-MUTO": [
        (15259703, "Toon World"),
        (19877898, "Ultimate Insect LV7"),
        (34830502, "Ultimate Insect LV5"),
        (34088136, "Ultimate Insect LV3"),
        (49441499, "Ultimate Insect LV1"),
    ],
    "DRAFT-TEA-GARDNER": [
        (30208479, "Magician of Black Chaos"),
        (78193831, "Buster Blader"),
        (72443568, "Silent Magician LV8"),
        (76792184, "Black Magic Ritual"),
        (12206212, "Harpie Lady Sisters"),
    ],
    "DRAFT-TRISTAN-TAYLOR": [
        (15259703, "Toon World"),
        (36354007, "Gilford the Lightning"),
    ],
    "DRAFT-WEEVIL-UNDERWOOD": [
        (19877898, "Ultimate Insect LV7"),
    ],
    "DRAFT-YAMI-BAKURA": [
        (57793869, "The Wicked Eraser"),
        (62180201, "The Wicked Dreadroot"),
        (65743242, "Call of the Earthbound"),
        (78700060, "Doomcaliber Knight"),
        (97642679, "Dark Master - Zorc"),
        (21208154, "The Wicked Avatar"),
    ],
    "DRAFT-YAMI-MARIK": [
        (22056710, "Vampire Genesis"),
        (57793869, "The Wicked Eraser"),
        (62180201, "The Wicked Dreadroot"),
        (97642679, "Dark Master - Zorc"),
        (21208154, "The Wicked Avatar"),
    ],
}


def main(path):
    text = path.read_text(
        encoding="utf8"
    )  # read right before writing: other sessions edit this file too
    packs = json.loads(text)
    by_id = {p["id"]: p for p in packs}
    added = 0
    for pid, cards in SHOW_RARE.items():
        pack = by_id.get(pid)
        if pack is None:
            print("missing pack", pid)
            continue
        shown = pack.setdefault("rare_display", [])
        for cid, name in cards:
            if cid in pack["rare"] and cid not in shown:
                shown.append(cid)
                added += 1
    if added:
        path.write_text(
            json.dumps(packs, ensure_ascii=False, indent=2) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print(f"{added} cards added to rare_display")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/packs.json")
