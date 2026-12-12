"""Rebecca Hawkins' pack (DRAFT-REBECCA-HAWKINS) reworked around Shadow Ghoul AND Dragons (user, 2026-12-08):
her Duelist Kingdom Shadow Ghoul Graveyard deck (her grandfather Arthur's) for the Standard loadout "Golden Grave", and
her Gem Dragon decks (Waking the Dragons, Grand Championship) for Dragon Heiress. Discard cards, hand destruction and
deck destruction join as commons, with her canon Dragon support (Dragon's Gunfire, Dragon's Rage, Rope of Life, Mirror
Force) and Dragons that also fill the Graveyard. The Fairy/LP-gain, Gravekeeper's and extra Spellcaster cards leave, and
so do the anti-Graveyard cards (Necrovalley, Kycoo the Ghost Destroyer).

Dec 9 (user: "add a few healing cards back to rebecca's pack"): four healing commons come back, picked for her Graveyard
plan: Nimble Momonga (floats into more Momongas), Numinous Healer (counts the copies in her GY), Hysteric Fairy (sends 2
monsters to the GY) and Dian Keto the Cure Master, with the IDs the pack used before Dec 8.

These stay: the canon Shadow Ghoul cards; the Dragon Heiress loadout's cards (its pack_additions in
data/character-variants.json and their Fusion parts, because both loadouts draft from this pack); and the second-source
cards of data/character-pack-second-sources.json (Ancient Dragon, Blue-Eyes Shining Dragon with Blue-Eyes Ultimate and
Blue-Eyes White Dragon, Fiend's Sanctuary, Mesmeric Control, Silent Doom, Des Volstgalph, Victory Dragon).

Re-running changes nothing. Afterwards run tools/build_android.py --sync-only (it also regenerates the Draft catalog,
which means a rooms Worker deploy at release).
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = 'DRAFT-REBECCA-HAWKINS'
# Card names (as in the card data) that leave every slot of the pack.
REMOVE = [
    # Fairies and LP gain (her Grand Championship "Anti-Cure" deck, not this loadout)
    'Cure Mermaid',
    'Fire Princess',
    'Solemn Wishes',
    'Poison of the Old Man',
    'Shining Angel',
    'The Forgiving Maiden',
    'St. Joan',
    'Guardian Angel Joan',
    'Gravity Bind',
    # Gravekeeper's (Necrovalley also locks her own Graveyard) and the Ghost Destroyer
    "Gravekeeper's Assailant",
    "Gravekeeper's Spear Soldier",
    "Gravekeeper's Cannonholder",
    "Gravekeeper's Spy",
    'Necrovalley',
    'Kycoo the Ghost Destroyer',
    # Extra Spellcasters and other off-theme cards
    'Skilled White Magician',
    'A Man with Wdjat',
    "Magician's Valkyria",
    'Maha Vailo',
    'The Stern Mystic',
    'Hannibal Necromancer',
    'Pixie Knight',
    'White Magician Pikeru',
    'Dark Elf',
    'Skilled Dark Magician',
    'Breaker the Magical Warrior',
    'Buster Blader',
    'Dark Magician',
    'Good Goblin Housekeeping',
    'Rescue Cat',
    'Catnipped Kitty',
    'Book of Moon',
]
# Card names put in the common slot, then ADD_RARE in the rare slot (also shown as the pack's rares), each with that
# rarity label.
ADD_COMMON = [
    # Discard and self-mill: fill her own Graveyard for Shadow Ghoul
    'The Cheerful Coffin',
    'Lightning Vortex',
    'Painful Choice',
    'Phoenix Wing Wind Blast',
    'Morphing Jar',
    'Magical Merchant',
    'Reasoning',
    'Monster Gate',
    # Hand destruction
    'Delinquent Duo',
    'Confiscation',
    'Mind Crush',
    'Drop Off',
    "Robbin' Goblin",
    'Spirit Reaper',
    'Don Zaloog',
    # Deck destruction
    'Needle Worm',
    'Goblin Zombie',
    "Gravekeeper's Servant",
    # Dragons: her canon Gem Dragon support, and Dragons that fill or use the Graveyard
    "Dragon's Gunfire",
    "Dragon's Rage",
    'Rope of Life',
    'Return of the Doomed',
    'Spirit Ryu',
    'Troop Dragon',
    'Twin-Headed Behemoth',
    'Curse of Dragon',
]
ADD_RARE = ['Mirror Force', 'Kaiser Glider', 'Tyrant Dragon']
# Healing commons back on Dec 9, by the ID the pack held before Dec 8 (Dian Keto's is its alternate art).
HEALING_BACK = {
    'Nimble Momonga': 22567609,
    'Numinous Healer': 2130625,
    'Hysteric Fairy': 21297224,
    'Dian Keto the Cure Master': 84257639,
}


def main():
    """Applies REMOVE (by name, whatever art ID the pack holds), ADD_COMMON, ADD_RARE and HEALING_BACK to the pack in
    data/packs.json; writes only when something changed."""
    by_name = {card['name']: card['id'] for card in json.loads((ROOT / 'data/cards.json').read_text(encoding='utf8'))}
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    pack = next(entry for entry in packs if entry['id'] == PACK)
    before = json.dumps(pack, sort_keys=True)
    # Packs can hold an alternate-art ID (Dark Magician 46986414, Dian Keto 84257639, The Forgiving Maiden 84080938),
    # so cards leave by name, whatever ID the pack uses.
    import sys

    sys.path.insert(0, str(ROOT))
    import campaign as g

    gone = set(REMOVE)
    for key in ('common', 'rare', 'rare_display'):
        drop = [held_id for held_id in pack.get(key, []) if g.BY_ID.get(held_id, {}).get('name') in gone]
        pack[key] = [held_id for held_id in pack.get(key, []) if held_id not in drop]
        for held_id in drop:
            pack.get('rarities', {}).pop(str(held_id), None)
    for names, key, rarity in ((ADD_COMMON, 'common', 'Common'), (ADD_RARE, 'rare', 'Rare')):
        for name in names:
            card_id = by_name[name]
            if card_id not in pack[key]:
                pack[key].append(card_id)
            if key == 'rare' and card_id not in pack['rare_display']:
                pack['rare_display'].append(card_id)
            pack['rarities'][str(card_id)] = [rarity]
    for name, card_id in HEALING_BACK.items():
        assert g.BY_ID[card_id]['name'] == name, name
        if not any(g.BY_ID.get(held_id, {}).get('name') == name for held_id in pack['common'] + pack['rare']):
            pack['common'].append(card_id)
        pack['rarities'][str(card_id)] = ['Common']
    if json.dumps(pack, sort_keys=True) != before:
        path.write_text(json.dumps(packs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        print(f"{PACK}: {len(pack['common'])} commons, {len(pack['rare'])} rares")
    else:
        print('unchanged')


if __name__ == '__main__':
    main()
