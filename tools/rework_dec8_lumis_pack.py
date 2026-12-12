"""Lumis and Umbra's pack (DRAFT-LUMIS-AND-UMBRA) reworked (user, 2026-12-08): players called the pack "a bunch of
unplayable junk" and the Masks that take a monster too slow (Discord #general and itch, Dec 7). Pack only: no new relics,
starting relic, signature cards or loadout changes (the user turned down the relic proposal).

The pack is now built around Masked Beast Des Gardius and the Masks: take your opponent's monsters (Brain Control, Snatch
Steal, Creature Swap, Enemy Controller) and use them as Tributes, send Des Gardius to the GY yourself so The Mask of
Remnants takes a monster (Mystik Wok, Cannon Soldier, Curse of the Masked Beast), bring it back (Premature
Burial, Call of the Haunted), find Grand Tiki Elder / Melchid (Witch of the Black Forest, Sangan, Mystic Tomato), plus
generic removal staples so the pack has 70 cards (the user wants at least 60), and three weaker DARK Ritual pairs (Fiend's
Mirror, Garma Sword, Hungry Burger; user: "not relinquished but rather less powerful ones"), which Contract with the Abyss,
Senju, Manju and Sonic Bird also serve, and six average Fiend monsters so the pack has enough monsters (user): then the two strongest and two weakest Spells/Traps
left (Dark Hole, Mirror Force, Swords of Concealing Light, Mass Driver): 78 cards. Dec 9 (user): 15 more Fiend monsters
and Fiend support cards, and the generic staples a bit rarer to pull: the five strongest (Bottomless Trap Hole, Nobleman
of Crossout, Mystical Space Typhoon, Magic Cylinder, Graceful Charity) move to the rare slot (one card per pack); the rest
stay commons, diluted by the bigger common pool. 93 cards, 71 commons and 22 rares. Filler, the Archfiend cards (PaniK's Archfiend
Dominion keeps them in his pack), the Chakra Ritual, Ritual Weapon and Owner's Seal (it undoes the Masks) leave.

These stay: the Masked Ritual loadout's cards (The Masked Beast, Curse of the Masked Beast, Manju, Senju, Sonic Bird,
Contract with the Abyss, Fulfillment of the Contract), Zorc with Contract with the Dark Master, and the second-source cards
of data/character-pack-second-sources.json (Hidden Soldiers, The Selection).

Re-running changes nothing. Afterwards run tools/build_android.py --sync-only (it also regenerates the Draft catalog,
which means a rooms Worker deploy at release).
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = 'DRAFT-LUMIS-AND-UMBRA'
# Card names (as in the card data) that leave every slot of the pack.
REMOVE = [
    # Weak or off-plan Fiends and filler
    'Castle of Dark Illusions',
    'Big Eye',
    'Skull Knight #2',
    'Tainted Wisdom',
    'Gemini Imps',
    'Guardian Baou',
    'The Bistro Butcher',
    'Dark Artist',
    'Malice Doll of Demise',
    'Kryuel',
    'Shining Abyss',
    'Rogue Doll',
    'Needle Ball',
    'Aswan Apparition',
    'Twin-Headed Wolf',
    'Possessed Dark Soul',
    'Emissary of the Afterlife',
    'Versago the Destroyer',
    'Wall of Illusion',
    'Winged Minion',
    'Bite Shoes',
    "Hiro's Shadow Scout",
    'Nuvia the Wicked',
    'Flash Assailant',
    # Weak Spells and Traps
    'Exchange',
    'Chosen One',
    'Mind Haxorz',
    'Wicked-Breaking Flamberge - Baou',
    'The Shallow Grave',
    "Owner's Seal",
    # Archfiends (PaniK's Archfiend Dominion)
    'Pandemonium',
    'Archfiend General',
    'Cyber Archfiend',
    'Terrorking Archfiend',
    # Rituals with no support here
    'Resurrection of Chakra',
    'Chakra',
    'Ritual Weapon',
    # Two strongest and two weakest Spells/Traps out (user, 2026-12-08): Dark Hole and Mirror Force; Swords of Concealing
    # Light and Mass Driver.
    'Dark Hole',
    'Mirror Force',
    'Swords of Concealing Light',
    'Mass Driver',
]
# Card names put in the common slot, then ADD_RARE in the rare slot (also shown as the pack's rares), each with that
# rarity label.
ADD_COMMON = [
    'Creature Swap',
    'Enemy Controller',
    'Mystik Wok',
    'Cannon Soldier',
    'Scapegoat',
    'Witch of the Black Forest',
    'Shadow Spell',
    'Sakuretsu Armor',
    'Smashing Ground',
    'Gil Garth',
    'Premature Burial',
    # Generic removal and staples: the user wants the pack at 70 cards (2026-12-08, "at least 60 cards").
    'Trap Hole',
    'Fissure',
    'Hammer Shot',
    'Tribute to the Doomed',
    'Dust Tornado',
    # Three weaker DARK Ritual Monsters with their Ritual Spells (user, 2026-12-08).
    "Fiend's Mirror",
    'Beastly Mirror Ritual',
    'Garma Sword',
    'Garma Sword Oath',
    'Hungry Burger',
    'Hamburger Recipe',
    # Six average Fiend monsters: the pack was short on monsters (user, 2026-12-08).
    'Archfiend Soldier',
    'Ryu-Kishin Powered',
    'Whiptail Crow',
    'Mefist the Infernal General',
    'Summoned Skull',
    'Beast of Talwar',
    # Dec 9 (user): 15 more Fiend monsters and Fiend support cards.
    'Man-Eating Treasure Chest',
    'Mystic Clown',
    'Element Doom',
    'Theban Nightmare',
    'Gren Maju Da Eiza',
    'King of Yamimakai',
    'The Earl of Demise',
    'Helpoemer',
    'Inferno Hammer',
    'Dark Energy',
    'Yami',
    "Fiend's Sanctuary",
    'Bark of Dark Ruler',
    'Soul Demolition',
    'The Puppet Magic of Dark Ruler',
]
ADD_RARE = [
    'Brain Control',
    'Snatch Steal',
    'Archfiend of Gilfer',
    'Call of the Haunted',
    'Ring of Destruction',
    'Torrential Tribute',
    # Dec 9 (user): staples a bit rarer to pull, so the strongest five move to the rare slot.
    'Bottomless Trap Hole',
    'Nobleman of Crossout',
    'Mystical Space Typhoon',
    'Magic Cylinder',
    'Graceful Charity',
]


def main():
    """Applies REMOVE, ADD_COMMON and ADD_RARE to the pack in data/packs.json (a card moves between slots when needed)
    and drops Ritual Weapon from a loadout's pack additions; writes only what changed."""
    by_name = {
        card['name']: card['id'] for card in json.loads((ROOT / 'data/era-cards.json').read_text(encoding='utf8'))
    }
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    pack = next(entry for entry in packs if entry['id'] == PACK)
    before = json.dumps(pack, sort_keys=True)
    for name in REMOVE:
        card_id = by_name[name]
        for key in ('common', 'rare', 'rare_display'):
            if card_id in pack.get(key, []):
                pack[key] = [held_id for held_id in pack[key] if held_id != card_id]
        pack.get('rarities', {}).pop(str(card_id), None)
    for names, key, rarity in ((ADD_COMMON, 'common', 'Common'), (ADD_RARE, 'rare', 'Rare')):
        for name in names:
            card_id = by_name[name]
            other = 'rare' if key == 'common' else 'common'
            if card_id in pack[other]:
                pack[other] = [held_id for held_id in pack[other] if held_id != card_id]
            if key == 'common' and card_id in pack.get('rare_display', []):
                pack['rare_display'] = [held_id for held_id in pack['rare_display'] if held_id != card_id]
            if card_id not in pack[key]:
                pack[key].append(card_id)
            if key == 'rare' and card_id not in pack['rare_display']:
                pack['rare_display'].append(card_id)
            pack['rarities'][str(card_id)] = [rarity]
    changed = json.dumps(pack, sort_keys=True) != before
    if changed:
        path.write_text(json.dumps(packs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    # The Masked Ritual loadout no longer adds Ritual Weapon to this pack.
    variants_path = ROOT / 'data/character-variants.json'
    variants = json.loads(variants_path.read_text(encoding='utf8'))
    row = variants['variants']['5']
    if 'Ritual Weapon' in row.get('pack_additions', []):
        row['pack_additions'] = [addition for addition in row['pack_additions'] if addition != 'Ritual Weapon']
        variants_path.write_text(json.dumps(variants, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        changed = True
    print(f"{PACK}: {len(pack['common'])} commons, {len(pack['rare'])} rares" if changed else 'unchanged')


if __name__ == '__main__':
    main()
