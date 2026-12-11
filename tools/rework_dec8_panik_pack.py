"""PaniK's pack (DRAFT-PANIK) streamlined for his Standard loadout "Dark Illusions" (user, 2026-12-08): darkness
Field Spells (Yami, Mystic Plasma Zone and Terraforming as commons) with strong Fiend and DARK monsters. Weak vanilla
filler and off-theme cards leave; the Archfiend Dominion loadout's cards stay, because both loadouts draft from this pack.
The Barox Fusion parts (Ryu-Kishin, Frenzied Panda, Polymerization, Versago), Contract with the Dark Master for Zorc,
Sword of Dark Destruction (coverage addition) and Beast of Talwar (second source) stay too.

Re-running changes nothing. Afterwards run tools/build_android.py --sync-only (it also regenerates the Draft catalog,
which means a rooms Worker deploy at release).
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = 'DRAFT-PANIK'
# Card names (as in the card data) that leave every slot of the pack.
REMOVE = [
    # Off-theme (EARTH, not Fiend)
    'Mountain Warrior',
    'Darkworld Thorns',
    'B. Dragon Jungle King',
    # Weak vanilla filler
    "Fiend's Hand",
    'Claw Reacher',
    'Horn Imp',
    'Feral Imp',
    'Metal Guardian',
    # Weak or off-plan effects
    'Tainted Wisdom',
    'Needle Ball',
    'Skull Knight #2',
    'Possessed Dark Soul',
    'Guardian Baou',
    'Wicked-Breaking Flamberge - Baou',
    'Darkness Approaches',
    'Fusion Sage',
    'The Dark Door',
    'Big Eye',
    'Kryuel',
    'Gemini Imps',
]
# Card names put in the common slot, then ADD_RARE in the rare slot (also shown as the pack's rares), each with that
# rarity label.
ADD_COMMON = [
    # Kept by the user (2026-12-08); re-added for a pack where an earlier run of this tool removed them.
    'Mystic Clown',
    'Crass Clown',
    'Ryu-Kishin Clown',
    'Giant Germ',
    'Mask of Darkness',
    'Terraforming',
    'Dark Assailant',  # PaniK's anime card
    'Gil Garth',
    'Mad Dog of Darkness',
    'Vorse Raider',
    'Zombyra the Dark',
    'Dark Blade',
    'Kycoo the Ghost Destroyer',
    'Dark Elf',
    'Mefist the Infernal General',
    'Night Assailant',
    'Legendary Fiend',
]
ADD_RARE = ['Lesser Fiend', 'Archfiend of Gilfer', 'Ryu Kokki', 'Vampire Lord']


def main():
    """Applies REMOVE, ADD_COMMON and ADD_RARE to the pack in data/packs.json; writes only when something changed."""
    by_name = {c['name']: c['id'] for c in json.loads((ROOT / 'data/cards.json').read_text(encoding='utf8'))}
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
