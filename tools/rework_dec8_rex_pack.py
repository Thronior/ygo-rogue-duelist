"""Rex Raptor's pack (DRAFT-REX-RAPTOR) reworked around Dinosaurs AND Reptiles (user, 2026-12-08): Dinosaurs for the
Standard loadout "Jurassic Stampede", Reptiles for the new second loadout (Mimicry, see tools/add_dec8_rex_reptiles.py).
Both loadouts draft from this pack, so it holds both Types. Every Reptile in the card pool joins except the weakest vanilla ones, plus six light removal cards; the Dragons and other
off-theme cards leave (Creature Swap, Soul Exchange and Giant Trunade stay, user's pick). Red-Eyes Black Dragon stays as the one Rare outside the two Types (user's pick).

These stay: every Dinosaur; Fusion parts (Polymerization, Fusion Sage, Flame Viper for Pragtical); the former Fossil
Graveyard loadout's cards (Normal Monster support); beatdown support (Stop Defense, Fairy Meteor Crush, Big Bang Shot,
Enraged Battle Ox gives Dinosaurs piercing, Invigoration, Giant Rat recruits EARTH); the coverage additions of
data/character-pack-coverage-additions.json (Big-Tusked Mammoth, The Trojan Horse); and the second-source cards of
data/character-pack-second-sources.json (Twinheaded Beast, Fish and Kicks, Ocean Dragon Lord - Neo-Daedalus with
Levia-Dragon - Daedalus and Umi, Red-Eyes Darkness Dragon). Those four Rares already have no rare flash.

Re-running changes nothing. Afterwards run tools/build_android.py --sync-only (it also regenerates the Draft catalog,
which means a rooms Worker deploy at release).
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = 'DRAFT-REX-RAPTOR'
# Card names (as in the card data) that leave every slot of the pack.
REMOVE = [
    # Dragons
    'Serpent Night Dragon',
    'Tyrant Dragon',
    'Cave Dragon',
    'Spear Dragon',
    'Luster Dragon',
    'Blackland Fire Dragon',
    'Dragon Treasure',
    'Dragon Zombie',
    'Baby Dragon',
    "Dragon's Rage",
    'A Wingbeat of Giant Dragon',
    'Spirit Ryu',
    'Gray Wing',
    'The Dragon Dwelling in the Cave',
    'Twin-Headed Behemoth',
    # Other off-theme cards
    'Yaranzo',
    'Archfiend Marmot of Nefariousness',
    'Goddess with the Third Eye',
    'Earthquake',
    # The weakest Reptiles (user, 2026-12-08: "remove some of the very weak reptiles ... including the level 5 with 1800")
    'Emperor of the Land and Sea',
    'Gigobyte',
    'Serpent Marauder',
    'Beaked Snake',
    'Drooling Lizard',
    'Toon Alligator',
    'Krokodilus',
]
# Card names put in the common slot, then ADD_RARE in the rare slot (also shown as the pack's rares), each with that
# rarity label.
ADD_COMMON = [
    # Reptiles
    'Cobra Jar',
    'Mechaleon',
    'Cobraman Sakuzy',
    'Don Turtle',
    'Yormungarde',
    'Ancient Lizard Warrior',
    'Armored Lizard',
    'Balloon Lizard',
    'Des Feral Imp',
    'Gale Lizard',
    'Grappler',
    'Serpentine Princess',
    'Worm Drake',
    # Support: Giant Rex's Soul Release, and Field Spells for the Reptile relics
    'Soul Release',
    'A Legendary Ocean',
    'Gaia Power',
    # Kept from the old pack (user, 2026-12-08)
    'Creature Swap',
    'Soul Exchange',
    # Light removal (user, 2026-12-08: "weaker things like de spell, fissure", 6 cards; Fissure was already here)
    'De-Spell',
    'Trap Hole',
    'Dust Tornado',
    'Smashing Ground',
    'Tribute to the Doomed',
    'Sakuretsu Armor',
]
ADD_RARE = ['Sinister Serpent', 'Gogiga Gagagigo', 'Granadora', 'Embodiment of Apophis', 'Giant Trunade']


def main():
    """Applies REMOVE, ADD_COMMON and ADD_RARE to the pack in data/packs.json; writes only when something changed."""
    by_name = {c['name']: c['id'] for c in json.loads((ROOT / 'data/era-cards.json').read_text(encoding='utf8'))}
    path = ROOT / 'data/packs.json'
    packs = json.loads(path.read_text(encoding='utf8'))
    pack = next(p for p in packs if p['id'] == PACK)
    before = json.dumps(pack, sort_keys=True)
    for name in REMOVE:
        cid = by_name[name]
        for key in ('common', 'rare', 'rare_display'):
            if cid in pack.get(key, []):
                pack[key] = [x for x in pack[key] if x != cid]
        pack.get('rarities', {}).pop(str(cid), None)
    for names, key, rarity in ((ADD_COMMON, 'common', 'Common'), (ADD_RARE, 'rare', 'Rare')):
        for name in names:
            cid = by_name[name]
            other = 'rare' if key == 'common' else 'common'
            pack[other] = [x for x in pack[other] if x != cid]
            if cid not in pack[key]:
                pack[key].append(cid)
            if key == 'rare' and cid not in pack['rare_display']:
                pack['rare_display'].append(cid)
            pack['rarities'][str(cid)] = [rarity]
    if json.dumps(pack, sort_keys=True) != before:
        path.write_text(json.dumps(packs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        print(f"{PACK}: {len(pack['common'])} commons, {len(pack['rare'])} rares")
    else:
        print('unchanged')


if __name__ == '__main__':
    main()
