"""One-time authored NPC deck revision. Original lists are retained in a D: backup.

Rebuilds every tiered opponent deck (data/opponent-tiers.json) around its THEMES cards: Tiers 1 and 2 from the theme
and the base deck (Tier 1 mostly weaker monsters; see GENERIC and POWER), Tier 3 from its old list. Writes the .ydk
files in data/decks and data/opponent-tiers.json, after copying the old .ydk files to temp/decks-before-theme-revision
once; reports to temp/deck-theme-report.json and temp/new-npc-cards.json.
"""

from pathlib import Path
import sys, json, re, shutil
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import campaign as g, content

# EDOPro TYPE_* bits of a card's type, and the sums used below.
TYPE_MONSTER = 1
TYPE_SPELL = 2
TYPE_SPELL_OR_TRAP = 6  # TYPE_SPELL | TYPE_TRAP
TYPE_RITUAL = 128
TYPE_RITUAL_MONSTER = 129  # TYPE_RITUAL | TYPE_MONSTER
TYPE_RITUAL_SPELL = 130  # TYPE_RITUAL | TYPE_SPELL
TYPE_TOON = 0x400000
# Deck building limits of the revision.
TIER1_MAX_LEVEL = 4  # Tier 1 keeps the theme's weak monsters: Level 4 or lower,
TIER1_MAX_ATK = 1700  # at most 1700 ATK
TIER1_MAX_DEF = 1900  # and at most 1900 DEF,
TIER1_STRONG_MONSTERS = 3  # plus this many of the others
TIER12_MONSTERS = 18  # monsters and Spells/Traps a Tier 1 or 2 deck starts from
TIER12_SPELLS = 12
FILL_FROM_BASE = 28  # base deck cards are added until the deck has this many
FILL_WITH_COPIES = 24  # then second copies until this many
MIN_DECK = 20  # Main Deck size limits
MAX_DECK = 60

# Theme cards attributed in the original anime and its NPC recipes; original WCT
# lists remain each deck's base. Do not use tournament/player deck lists here.
THEMES = {
    0: [
        'Thousand Knives',
        'Dark Magic Attack',
        'Diffusion Wave-Motion',
        'Spellbinding Circle',
        'Lightforce Sword',
        'Magical Hats',
        'Kuriboh',
        'Big Shield Gardna',
        'Dark Magician Girl',
    ],
    1: [
        'Dragon Treasure',
        'The Flute of Summoning Dragon',
        'Lord of D.',
        'Stamping Destruction',
        'Burst Stream of Destruction',
        'Enemy Controller',
        'Interdimensional Matter Transporter',
        'Different Dimension Dragon',
        'Spear Dragon',
    ],
    2: [
        'Graceful Dice',
        'Skull Dice',
        'Salamandra',
        'Shield & Sword',
        'Legendary Sword',
        'Metalmorph',
        'Time Wizard',
        'Little-Winguard',
        'Rocket Warrior',
        'Baby Dragon',
    ],
    3: [
        'Cyber Shield',
        'Follow Wind',
        'Shadow of Eyes',
        'Mirror Wall',
        'Elegant Egotist',
        'Harpie Lady',
        'Harpie Lady Sisters',
        'Birdface',
    ],
    4: [
        '7 Completed',
        'Machine Conversion Factory',
        'Metalmorph',
        'Limiter Removal',
        'Gamble',
        'Time Machine',
        'Blast Sphere',
        'Mechanicalchaser',
        'Barrel Dragon',
    ],
    5: [
        'Mask of Weakness',
        'Mask of the Accursed',
        'Mask of Dispel',
        'Mask of Brutality',
        'The Mask of Remnants',
        'Curse of the Masked Beast',
        'The Masked Beast',
        'Melchid the Four-Face Beast',
        'Grand Tiki Elder',
    ],
    6: [
        'Dark Spirit of the Silent',
        'The Dark Door',
        "Gravekeeper's Servant",
        'Spiritualism',
        'Destiny Board',
        'Dark Necrofear',
        'Goblin Zombie',
        'Dark Ruler Ha Des',
    ],
    7: [
        'Toon World',
        'Toon Table of Contents',
        'Black Illusion Ritual',
        'Relinquished',
        'Mimicat',
        'Dragon Capture Jar',
        'Spellbinding Circle',
        'Ryu-Ran',
        'Toon Mermaid',
        'Toon Summoned Skull',
    ],
    8: [
        'Raise Body Heat',
        'Dragon Treasure',
        'Wasteland',
        "Sword of Dragon's Soul",
        'Two-Headed King Rex',
        'Crawling Dragon #2',
        'Gilasaurus',
        'Dark Driceratops',
        'Hyper Hammerhead',
    ],
    9: [
        'Violet Crystal',
        'Wasteland',
        'Call of the Haunted',
        'Stop Defense',
        'Pumpking the King of Ghosts',
        'Dragon Zombie',
        'Armored Zombie',
        'Castle of Dark Illusions',
        'Clown Zombie',
    ],
    10: [
        'Insect Armor with Laser Cannon',
        'Forest',
        'Insect Barrier',
        'DNA Surgery',
        'Multiplication of Ants',
        'Eradicating Aerosol',
        'Parasite Paracide',
        'Pinch Hopper',
        'Swarm of Scarabs',
        'Swarm of Locusts',
    ],
    11: [
        'Nightmare Wheel',
        'Metal Reflect Slime',
        'Jam Breeding Machine',
        'Card of Safe Return',
        'Coffin Seller',
        "Nightmare's Steelcage",
        'Lava Golem',
        'Revival Jam',
        'Drillago',
        'Byser Shock',
    ],
    12: [
        'Legendary Sword',
        'Sword of Deep-Seated',
        'Black Pendant',
        'Horn of the Unicorn',
        'Cyber Commander',
        'The Wicked Worm Beast',
        'Goblin Attack Force',
    ],
    13: [
        'Shield & Sword',
        'Book of Moon',
        'Spellbinding Circle',
        'Magical Hats',
        'Mystical Box',
        'Penguin Soldier',
        'Morphing Jar',
        'Giant Soldier of Stone',
        'Guardian Sphinx',
    ],
    14: [
        'Blast Held by a Tribute',
        'Exchange of the Spirit',
        'Luminous Spark',
        'Shine Palace',
        'Agido',
        'Keldo',
        'Kelbek',
        'Mudora',
        'Zolga',
    ],
    15: [
        'Embodiment of Apophis',
        'Statue of the Wicked',
        'Judgment of Anubis',
        'Fake Trap',
        'Acid Trap Hole',
        'Temple of the Kings',
        'Mystical Beast of Serket',
    ],
    16: [
        'Amplifier',
        'Brain Control',
        'The Fiend Megacyber',
        'Jinzo',
        'Cyber Raider',
        'Reflect Bounder',
        'Psychic Kappa',
        'Mind Control',
    ],
    17: [
        'Dark Magic Curtain',
        'Thousand Knives',
        'Dark Magic Attack',
        'Mystic Plasma Zone',
        'Mystic Tomato',
        'Dark Magician',
        'Mystic Clown',
        'Rogue Doll',
        'Legion the Fiend Jester',
    ],
    18: [
        'Umi',
        'A Legendary Ocean',
        'Tornado Wall',
        'Torrential Tribute',
        'The Legendary Fisherman',
        'Amphibian Beast',
        'Fortress Whale',
        "Fortress Whale's Oath",
        'Levia-Dragon - Daedalus',
    ],
    22: [
        'Gift of The Mystical Elf',
        'Numinous Healer',
        'Solemn Wishes',
        'Enchanted Javelin',
        'Silver Bow and Arrow',
        'Waboku',
        'Fire Princess',
        'Nimble Momonga',
        'Shining Angel',
        'The Forgiving Maiden',
        'Darklord Marie',
    ],
    27: [
        'Mask of the Accursed',
        "Nightmare's Steelcage",
        'Coffin Seller',
        'Jam Breeding Machine',
        'Card of Safe Return',
        'Revival Jam',
        'Newdoria',
        'Viser Des',
        'Worm Drake',
    ],
}
# Tiers 1 and 2 take no GENERIC or POWER card from the base deck; a theme Spell/Trap in POWER stays only in Tier 2.
GENERIC = {
    'Fissure',
    'Raigeki Break',
    'The Shallow Grave',
    'Monster Recovery',
    'Block Attack',
    'Reinforcements',
    'Red Medicine',
    "Goblin's Secret Remedy",
    'Mooyan Curry',
    'Remove Trap',
    'De-Spell',
    'Jar of Greed',
    'Reckless Greed',
}
POWER = set(__import__('encounters').REPLACEMENTS) | {
    'Ring of Destruction',
    'Magic Cylinder',
    'Torrential Tribute',
    'Mirror Force',
    'Solemn Judgment',
}
index = json.loads((ROOT / 'data/decks/index.json').read_text(encoding='utf8'))
meta = json.loads((ROOT / 'data/opponent-tiers.json').read_text(encoding='utf8'))
backup = ROOT / 'temp/decks-before-theme-revision'
backup.mkdir(exist_ok=True)
for f in (ROOT / 'data/decks').glob('*.ydk'):
    if not (backup / f.name).exists():
        shutil.copy2(f, backup / f.name)
added = set()
report = []


def unique(seq):
    """The items in order, without repeats."""
    return list(dict.fromkeys(seq))


def card(cid):
    return g.BY_ID[cid]


def maximum(k, cid):
    """Copies a deck may hold of a card: 2, or 3 Blue-Eyes White Dragon for opponent 1."""
    return 3 if k == 1 and card(cid)['name'] == 'Blue-Eyes White Dragon' else 2


def repair(k, main, extra):
    """(main, extra) made playable: Ritual Monsters with their Ritual Spell, Toon World for Toons, at most two Fusions
    whose materials can be in the deck (with Polymerization), Destiny Board's Spirit Messages, Serket's Temple, and
    copy limits."""
    # Ritual pairs are one-for-one, including the monster's corresponding spell.
    for cid in list(unique(main)):
        info = card(cid)
        if info['data']['type'] & TYPE_RITUAL:
            if info['data']['type'] & TYPE_SPELL:
                matches = [
                    candidate
                    for candidate in g.CARDS
                    if candidate['data']['type'] & TYPE_RITUAL_MONSTER == TYPE_RITUAL_MONSTER
                    and candidate['name'] in info['desc']
                ]
            else:
                matches = [
                    candidate
                    for candidate in g.CARDS
                    if candidate['data']['type'] & TYPE_RITUAL_SPELL == TYPE_RITUAL_SPELL
                    and info['name'] in candidate['desc']
                ]
            if not matches:
                main = [i for i in main if i != cid]
                continue
            other = matches[0]['id']
            copies = min(2, max(main.count(cid), main.count(other)))
            main = [i for i in main if i not in (cid, other)] + [cid] * copies + [other] * copies
    if any(card(i)['data']['type'] & TYPE_TOON for i in main) and g.BY_NAME['Toon World']['id'] not in main:
        main.append(g.BY_NAME['Toon World']['id'])
    valid = []
    for cid in unique(extra)[:2]:
        info = card(cid)
        line = info['desc'].split('\n')[0]
        names = re.findall(r'"([^"]+)"', line)
        if not names or any(material not in g.BY_NAME for material in names):
            continue
        if info['name'] == 'Blue-Eyes Ultimate Dragon':
            names = ['Blue-Eyes White Dragon'] * 3
        if any(copies > maximum(k, g.BY_NAME[material]['id']) for material, copies in Counter(names).items()):
            continue
        for name, copies in Counter(names).items():
            material_id = g.BY_NAME[name]['id']
            main += [material_id] * max(0, copies - main.count(material_id))
        valid.append(cid)
    if valid and g.BY_NAME['Polymerization']['id'] not in main:
        main.append(g.BY_NAME['Polymerization']['id'])
    if not valid:
        main = [i for i in main if card(i)['name'] not in ('Polymerization', 'Fusion Sage')]
    if g.BY_NAME['Destiny Board']['id'] in main:
        for letter in 'INAL':
            cid = g.BY_NAME['Spirit Message "' + letter + '"']['id']
            if cid not in main:
                main.append(cid)
    if g.BY_NAME['Mystical Beast of Serket']['id'] in main and g.BY_NAME['Temple of the Kings']['id'] not in main:
        main.append(g.BY_NAME['Temple of the Kings']['id'])
    counts = Counter()
    limited = []
    for cid in main:
        if counts[cid] < maximum(k, cid):
            limited.append(cid)
            counts[cid] += 1
    return limited, valid


for key, rows in meta['opponents'].items():
    k = int(key)
    base = content.GAME_DECKS[k]
    theme = [g.BY_NAME[n]['id'] for n in THEMES[k] if n in g.BY_NAME]
    for row in rows:
        tier = row['tier']
        record = content.opponent_record((tier - 1) * 3 + 1, k)
        old = record['main']
        main = []
        if tier < 3:
            spells = unique(
                theme
                + [
                    i
                    for i in base['main']
                    if card(i)['data']['type'] & TYPE_SPELL_OR_TRAP and card(i)['name'] not in GENERIC | POWER
                ]
            )
            spells = [
                i
                for i in spells
                if card(i)['data']['type'] & TYPE_SPELL_OR_TRAP and (tier == 2 or card(i)['name'] not in POWER)
            ]
            monsters = unique(
                [i for i in theme if card(i)['data']['type'] & TYPE_MONSTER]
                + [i for i in old if card(i)['data']['type'] & TYPE_MONSTER]
                + [i for i in base['main'] if card(i)['data']['type'] & TYPE_MONSTER]
            )
            if tier == 1:
                low = [
                    i
                    for i in monsters
                    if card(i)['level'] <= TIER1_MAX_LEVEL
                    and card(i)['atk'] <= TIER1_MAX_ATK
                    and card(i)['defense'] <= TIER1_MAX_DEF
                ]
                high = [i for i in monsters if i not in low]
                monsters = low + high[:TIER1_STRONG_MONSTERS]
            main = monsters[:TIER12_MONSTERS] + spells[:TIER12_SPELLS]
            for cid in unique(base['main']):
                if len(main) >= FILL_FROM_BASE:
                    break
                if cid not in main and card(cid)['name'] not in GENERIC | POWER:
                    main.append(cid)
            for cid in monsters + spells:
                if len(main) >= FILL_WITH_COPIES:
                    break
                if main.count(cid) < 2:
                    main.append(cid)
        else:
            main = unique(old)
            if k == 1:
                main += [g.BY_NAME['Blue-Eyes White Dragon']['id']] * max(
                    0, 3 - main.count(g.BY_NAME['Blue-Eyes White Dragon']['id'])
                )
            for cid in unique(base['main']):
                if len(main) >= FILL_FROM_BASE:
                    break
                if cid not in main:
                    main.append(cid)
        main, extra = repair(k, main, record['extra'])
        assert MIN_DECK <= len(main) <= MAX_DECK, (k, tier, len(main))
        assert sum(n == 1 for n in Counter(main).values()) > sum(n > 1 for n in Counter(main).values()), (
            k,
            tier,
            Counter(main),
        )
        row['main'] = main
        row['extra'] = extra
        row['theme_revision'] = 1
        name = index[f'opponent-{k}-tier-{tier}']
        p = ROOT / 'data/decks' / f'{name}.ydk'
        p.write_text(
            '# Shadow Run NPC theme revision; base: '
            + row['source']
            + '\n#main\n'
            + '\n'.join(map(str, main))
            + '\n#extra\n'
            + '\n'.join(map(str, extra))
            + '\n!side\n',
            encoding='utf8',
        )
        added.update(set(main) - set(old))
        report.append(
            dict(
                name=row['name'],
                tier=tier,
                size=len(main),
                singletons=sum(n == 1 for n in Counter(main).values()),
                fissure=main.count(g.BY_NAME['Fissure']['id']),
            )
        )
(ROOT / 'data/opponent-tiers.json').write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding='utf8')
(ROOT / 'temp/deck-theme-report.json').write_text(json.dumps(report, indent=2), encoding='utf8')
(ROOT / 'temp/new-npc-cards.json').write_text(
    json.dumps([card(i)['name'] for i in sorted(added)], indent=2), encoding='utf8'
)
print(
    'Revised',
    len(report),
    'decks; new cards:',
    len(added),
    'T1/T2 Fissure:',
    sum(r['fissure'] for r in report if r['tier'] < 3),
)
