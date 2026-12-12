"""Rebuild offline pack data from YGOJSON's public, versioned data export.

Usage: python tools/build_content.py   (a script: everything runs at import)
Reads data/cards.json (cards released up to 2004-03-31), dependencies/ygojson (cards and sets),
runtime/expansions/cards.cdb (the engine's card database) and data/opponent-card-exceptions.json; writes
data/packs.json (the English and Japanese boosters below, then update_pack_rarities and pack_merges),
data/era-cards.json (the card pool) and data/card-aliases.json (alternate-art id -> the id it is an alias of).
"""

import json, sys, urllib.request, concurrent.futures, re, sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.stdout.reconfigure(encoding='utf8')
# EDOPro TYPE_* bits of a card's type.
TYPE_MONSTER = 1
TYPE_SPELL = 2
TYPE_EFFECT = 32
TYPE_FUSION = 64
LEVEL_MASK = 255  # the low byte of the engine's level field is the Level
SET_CODE_MASK = 65535  # one 16-bit set code; the setcode field packs up to four
old = json.loads((ROOT / 'data/cards.json').read_text(encoding='utf-8-sig'))
# The era cutoff: cards released up to 2004-03-31.
cards = {c['id']: c for c in old if c['date'] <= '2004-03-31'}
allcards = json.loads((ROOT / 'dependencies/ygojson/cards.json').read_text(encoding='utf8'))
byuuid = {c['id']: c for c in allcards}
sets = json.loads((ROOT / 'dependencies/ygojson/sets.json').read_text(encoding='utf8'))
db = sqlite3.connect(ROOT / 'runtime/expansions/cards.cdb')
# A card whose database alias has the same name is an alternate art: it is stored under the original id.
aliases = {}
for cid, c in list(cards.items()):
    alias = c['data'].get('alias', 0)
    if alias:
        row = db.execute('select name from texts where id=?', (alias,)).fetchone()
        if row and row[0] == c['name']:
            aliases[str(cid)] = alias
            canonical = json.loads(json.dumps(c))
            canonical['id'] = alias
            canonical['data']['code'] = alias
            canonical['data']['alias'] = 0
            canonical['image'] = f'https://images.ygoprodeck.com/images/cards/{alias}.jpg'
            cards.pop(cid)
            cards[alias] = canonical


def import_card(c, date):
    """The id of a YGOJSON card in the pool, adding it from the engine database when missing (None if unknown)."""
    name = c.get('text', {}).get('en', {}).get('name')
    existing = next((card['id'] for card in cards.values() if card['name'] == name), None)
    if existing:
        return existing
    for password in c.get('passwords', []):
        cid = int(password)
        if cid in cards:
            return cid
        row = db.execute('select * from datas where id=?', (cid,)).fetchone()
        text_row = db.execute('select * from texts where id=?', (cid,)).fetchone()
        if not row or not text_row:
            continue
        _, ot, alias, setcode, card_type, atk, defense, level, race, attribute_bits, cat = row
        # EDOPro RACE_* and ATTRIBUTE_* bits -> names.
        types = {
            1: 'Warrior',
            2: 'Spellcaster',
            4: 'Fairy',
            8: 'Fiend',
            16: 'Zombie',
            32: 'Machine',
            64: 'Aqua',
            128: 'Pyro',
            256: 'Rock',
            512: 'Winged Beast',
            1024: 'Plant',
            2048: 'Insect',
            4096: 'Thunder',
            8192: 'Dragon',
            16384: 'Beast',
            32768: 'Beast-Warrior',
            65536: 'Dinosaur',
            131072: 'Fish',
            262144: 'Sea Serpent',
            524288: 'Reptile',
        }
        attributes = {1: 'EARTH', 2: 'WATER', 4: 'FIRE', 8: 'WIND', 16: 'LIGHT', 32: 'DARK', 64: 'DIVINE'}
        text = c.get('text', {}).get('en', {})
        cards[cid] = dict(
            id=cid,
            name=text_row[1],
            desc=text_row[2],
            type='Fusion Monster'
            if card_type & TYPE_FUSION
            else 'Effect Monster'
            if card_type & TYPE_EFFECT
            else 'Normal Monster'
            if card_type & TYPE_MONSTER
            else 'Spell Card'
            if card_type & TYPE_SPELL
            else 'Trap Card',
            race=types.get(race, 'Normal'),
            attribute=attributes.get(attribute_bits, ''),
            level=level & LEVEL_MASK,
            atk=atk,
            defense=defense,
            date=date,
            sets=[],
            image=f'https://images.ygoprodeck.com/images/cards/{cid}.jpg',
            data=dict(
                code=cid,
                alias=alias,
                setcodes=[
                    (setcode >> shift) & SET_CODE_MASK
                    for shift in (0, 16, 32, 48)
                    if (setcode >> shift) & SET_CODE_MASK
                ],
                type=card_type,
                level=level & LEVEL_MASK,
                attribute=attribute_bits,
                race=str(race),
                attack=atk,
                defense=defense,
                lscale=0,
                rscale=0,
                link_marker=0,
            ),
            strings=list(text_row[3:]),
        )
        return cid


# The boosters by YGOJSON set name, per region (EN packs hold 9 cards, JP packs 5).
english = [
    'Legend of Blue Eyes White Dragon',
    'Metal Raiders',
    'Spell Ruler',
    "Pharaoh's Servant",
    'Labyrinth of Nightmare',
    'Legacy of Darkness',
    'Pharaonic Guardian',
    "Magician's Force",
    'Dark Crisis',
    'Invasion of Chaos',
]
english += [
    'Tournament Pack: 1st Season',
    'Tournament Pack: 2nd Season',
    'Tournament Pack: 3rd Season',
    'Tournament Pack 4',
]
japanese = [
    'Spell of Mask',
    'Labyrinth of Nightmare',
    'Struggle of Chaos',
    'Mythological Age',
    'Pharaonic Guardian',
    'The New Ruler',
    'Advent of Union',
    'Champion of Black Magic',
    'Power of the Guardian',
    'Threat of the Dark Demon World',
    'Controller of Chaos',
    'Invader of Darkness (set)',
    'The Sanctuary in the Sky (set)',
    "Pharaoh's Inheritance",
]
japanese += [
    'Booster Chronicle',
    'Duelist Legacy Volume.1',
    'Duelist Legacy Volume.2',
    'Duelist Legacy Volume.3',
    'Duelist Legacy Volume.4',
    'Duelist Legacy Volume.5',
    'Premium Pack 5',
    'Premium Pack 6',
]
packs = []
for region, names, locale in [('EN', english, 'na'), ('JP', japanese, 'jp')]:
    for name in names:
        s = next(s for s in sets if s['name'].get('en') == name and locale in s.get('locales', {}))
        l = s['locales'][locale]
        code = l.get('prefix', '').strip('-')
        date = l['date']
        if not code:
            code = {
                'Labyrinth of Nightmare': 'LN',
                'Pharaonic Guardian': 'PH',
                'Invader of Darkness (set)': '307',
                'The Sanctuary in the Sky (set)': '308',
            }[name]
        common, rare = set(), set()
        for content in s['contents']:
            if locale not in content.get('locales', []):
                continue
            for printing in content['cards']:
                c = byuuid[printing['card']]
                cid = import_card(c, date)
                if cid:
                    (common if printing.get('rarity') == 'common' else rare).add(cid)
        if not common and not rare:
            # Four incomplete YGOJSON tables are restored from published set checklists.
            text = json.loads((ROOT / f'temp/pack-{code}.json').read_text(encoding='utf8'))
            rows = list(re.finditer(code + r'-(\d+) - \$[\d.]+ (.*?)(?=' + code + r'-\d+|\n|$)', text))
            for m in rows:
                namecard = m.group(2).strip()
                raw = next((x for x in allcards if x.get('text', {}).get('en', {}).get('name') == namecard), None)
                assert raw, namecard
                cid = import_card(raw, date)
                if cid:
                    before = text[: m.start()]
                    iscommon = before.rfind('## Common') > max(
                        before.rfind('## ' + x) for x in ['Rare', 'Ultra', 'Super', 'Secret', 'Normal']
                    )
                    (common if iscommon else rare).add(cid)
        rare -= common
        if not common and rare:
            common = set(rare)
        assert common and rare, (name, len(common), len(rare))
        packs.append(
            dict(
                id=region + '-' + code,
                name=name.replace(' (set)', ''),
                region=region,
                code=code,
                date=date,
                image=l.get('image', ''),
                common=sorted(common),
                rare=sorted(rare),
                size=9 if region == 'EN' else 5,
            )
        )
# Explicit user-requested opponent cards outside the standard pack cutoff.
for card in json.loads((ROOT / 'data/opponent-card-exceptions.json').read_text(encoding='utf8')):
    cards[card['id']] = card


# A Spell/Trap's race is its kind (Quick-Play, Field, Counter...), which draws its icon and badge; some imports said Normal
# (flag 4c884cbf, 2026-11-26: Roulette Spider). Trap monsters such as Stronghold keep their monster Type.
def _spell_trap_race(t):
    # Bits: SPELL 2, RITUAL 0x80, FIELD 0x80000, EQUIP 0x40000, CONTINUOUS 0x20000, QUICKPLAY 0x10000, COUNTER 0x100000.
    if t & TYPE_SPELL:
        return (
            'Ritual'
            if t & 0x80
            else 'Field'
            if t & 0x80000
            else 'Equip'
            if t & 0x40000
            else 'Continuous'
            if t & 0x20000
            else 'Quick-Play'
            if t & 0x10000
            else 'Normal'
        )
    return 'Counter' if t & 0x100000 else 'Continuous' if t & 0x20000 else 'Normal'


for card in cards.values():
    t = card['data']['type']
    if (
        t & 6
        and not t & TYPE_MONSTER
        and card.get('race') in ('Normal', '0', 'Quick-Play', 'Continuous', 'Equip', 'Field', 'Ritual', 'Counter')
    ):
        card['race'] = _spell_trap_race(t)
from update_pack_rarities import annotate

annotate(packs)
from pack_merges import merge_pack_catalog

packs, _ = merge_pack_catalog(packs, allow_missing=True)
(ROOT / 'data/packs.json').write_text(json.dumps(packs, indent=2), encoding='utf8')
(ROOT / 'data/era-cards.json').write_text(json.dumps(list(cards.values()), ensure_ascii=False), encoding='utf8')
(ROOT / 'data/card-aliases.json').write_text(json.dumps(aliases), encoding='utf8')
print('Built', len(packs), 'main booster releases;', len(cards), 'era cards')
for p in packs:
    print(p['id'], p['name'], len(p['common']) + len(p['rare']))
