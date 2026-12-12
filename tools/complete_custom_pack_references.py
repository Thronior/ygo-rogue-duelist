"""Audit or complete custom packs: named-card references and whole archetypes.

Usage: python tools/complete_custom_pack_references.py [--apply]
Prints what each CUSTOM- pack lacks: every member of the archetypes listed in PACK_ARCHETYPES, then every card named
by a card in the pack. --apply writes them into data/packs.json (CRLF line ends).
"""

import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'tools'))
import campaign as g, card_rarity
from complete_character_pack_references import references

ANCIENT_TREASURE = 190000050  # Stays exclusive to the All Spells pack.
# TYPE_FUSION (0x40) | TYPE_RITUAL (0x80).
FUSION_OR_RITUAL = 0xC0
# The low 12 bits of a set code name the base archetype; the high bits a sub-archetype.
BASE_ARCHETYPE_BITS = 0xFFF
# Added cards of this Level or higher go in the Rare slot.
RARE_MIN_LEVEL = 7
ARCHETYPES = json.loads((ROOT / 'data/archetypes.json').read_text(encoding='utf8'))['archetypes']
# Archetypes each pack really plays. Engine set codes also tag cards by name alone (Goblin Zombie as
# Goblin, Morphing Jar #2 as Chaos, Metal Guardian as Guardian), so those overlaps are left out.
PACK_ARCHETYPES = {
    'CUSTOM-NIGHTMARE-LEGION': ('Archfiend', 'Vampire'),
    'CUSTOM-KNIGHTS-AND-MAGI': ('Amazoness', 'Mystic Swordsman', 'Silent Swordsman', 'Toon'),
    'CUSTOM-HEAVENS-WRATH': ('Black Luster Soldier', 'Blue-Eyes', 'Harpie', 'The Agent'),
    'CUSTOM-SAVAGE-WILDS': ('Worm',),
    'CUSTOM-STONE-AND-STEEL': ('Millennium', 'Sphinx'),
    'CUSTOM-STORM-TIDE': ('Penguin', 'Thunder Dragon'),
}


def member(c, code):
    # A sub-archetype code carries its parent's low 12 bits, so match the full code it names.
    return any(
        int(setcode) & BASE_ARCHETYPE_BITS == code & BASE_ARCHETYPE_BITS and int(setcode) & code == code
        for setcode in c.get('data', {}).get('setcodes', [])
    )


def members(code):
    """Ids of every card of an archetype set code."""
    return {card['id'] for card in g.CARDS if member(card, code) and card['id'] != ANCIENT_TREASURE}


def pool_for(c):
    """The slot an added card gets: Rare for Fusion/Ritual monsters (type & 0xC0), Level 7 or more, or card_rarity.ULTRA
    cards (drawn less often); else Common."""
    return (
        'rare'
        if c['data']['type'] & FUSION_OR_RITUAL or c.get('level', 0) >= RARE_MIN_LEVEL or c['id'] in card_rarity.ULTRA
        else 'common'
    )


def complete(packs):
    """Adds the missing cards to the custom packs and returns the additions. A card already present in any art
    (same card_identity) is not added again."""
    changes = []
    for pack in packs:
        if not pack['id'].startswith('CUSTOM-'):
            continue
        present = set(pack['common'] + pack['rare'])
        queue = sorted(present)
        identities = {g.card_identity(card_id) for card_id in present}

        def add(cid, why):
            if g.card_identity(cid) in identities or cid == ANCIENT_TREASURE:
                return
            card = g.BY_ID[cid]
            pool = pool_for(card)
            pack[pool].append(cid)
            pack['rarities'][str(cid)] = ['Rare' if pool == 'rare' else 'Common']
            if pool == 'rare':
                pack['rare_display'].append(cid)
            present.add(cid)
            identities.add(g.card_identity(cid))
            queue.append(cid)
            changes.append(dict(pack=pack['name'], card=card['name'], pool=pool, requiredBy=why))

        for name in PACK_ARCHETYPES.get(pack['id'], ()):
            code = next(archetype['setcode'] for archetype in ARCHETYPES if archetype['name'] == name)
            for card_id in sorted(members(code)):
                add(card_id, 'archetype: ' + name)
        # Named references last, and recursively, so archetype additions bring their own.
        while queue:
            card = g.BY_ID[queue.pop(0)]
            for ref in sorted(references(card)):
                add(ref, card['name'])
    return changes


if __name__ == '__main__':
    path = ROOT / 'data/packs.json'
    raw = path.read_bytes().decode('utf8')
    packs = json.loads(raw)
    changes = complete(packs)
    if '--apply' in sys.argv:
        path.write_bytes((json.dumps(packs, indent=2) + '\n').replace('\n', '\r\n').encode('utf8'))
    sys.stdout.reconfigure(encoding='utf8')
    by = {}
    for row in changes:
        by.setdefault(row['pack'], []).append(row)
    for pack, rows in by.items():
        p = next(x for x in packs if x['name'] == pack and x['id'].startswith('CUSTOM-'))
        print(f"\n{pack}: +{len(rows)} -> {len(set(p['common'] + p['rare']))}")
        print('; '.join(f"{r['card']}{'*' if r['pool'] == 'rare' else ''} <{r['requiredBy']}>" for r in rows))
    print(len(changes), 'additions')
