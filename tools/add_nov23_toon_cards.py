"""Adds four later Toon cards for Maximillion Pegasus' pack (user, 2026-11-23, from a Discord suggestion): Toon Dark
Magician, Toon Briefcase, Toon Mask and Comic Hand. They are outside the era cutoff, so like Mausoleum of the Emperor
they go into data/era-cards.json directly, and into data/opponent-card-exceptions.json so tools/build_content.py keeps
them on a rebuild. Card data and English text come from runtime/expansions/cards.cdb (the engine's own database), the
release date from YGOJSON, the official card text in the 8 languages from mycard's locale databases (the same source as
tools/i18n/build_catalog.py), the art from a folder of downloaded images/cards/<id>.jpg files.

Usage: python tools/add_nov23_toon_cards.py <mycard locales dir> <art dir>
Never overwrites an existing card, translation or picture; re-running changes nothing.
"""

import json, runpy, shutil, sqlite3, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT / 'tools/safe_write.py'))['install']()
# The four cards named above. add_nov24_plant_cards.py, add_nov25_survey_cards.py and add_dec9_wicked_avatar.py run
# main() with their own IDS swapped in.
IDS = (21296502, 5832914, 79447365, 33453260)
# Game language -> folder of mycard's locale databases. Arabic has no official text (see add_dec9_wicked_avatar.py).
LANGS = {
    'de': 'de-DE',
    'es': 'es-ES',
    'fr': 'fr-FR',
    'it': 'it-IT',
    'pt': 'pt-PT',
    'ja': 'ja-JP',
    'ko': 'ko-KR',
    'zh': 'zh-CN',
}
# EDOPro RACE_* bits -> Type names as data/era-cards.json writes them.
RACES = {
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
# EDOPro type bits read here.
TYPE_MONSTER = 1
TYPE_SPELL = 2
TYPE_EFFECT = 0x20
TYPE_TOON = 0x400000
# The database's level column: the low byte is the Level (higher bytes would hold Pendulum scales).
LEVEL_MASK = 255
# The setcode column packs up to four 16-bit archetype codes into one number.
SETCODE_MASK = 65535
# EDOPro ATTRIBUTE_* bits.
ATTRIBUTES = {1: 'EARTH', 2: 'WATER', 4: 'FIRE', 8: 'WIND', 16: 'LIGHT', 32: 'DARK', 64: 'DIVINE'}


def kind(typ):
    """Card frame name from EDOPro type bits: TYPE_MONSTER 1, TYPE_SPELL 2, TYPE_EFFECT 0x20, TYPE_TOON 0x400000."""
    if typ & TYPE_MONSTER:
        return 'Toon Monster' if typ & TYPE_TOON else 'Effect Monster' if typ & TYPE_EFFECT else 'Normal Monster'
    return 'Spell Card' if typ & TYPE_SPELL else 'Trap Card'


def spell_race(typ):
    """Spell/Trap icon from type bits (QUICKPLAY 0x10000, CONTINUOUS 0x20000, EQUIP 0x40000, FIELD 0x80000, RITUAL 0x80,
    COUNTER 0x100000)."""
    for bit, name in (
        (0x10000, 'Quick-Play'),
        (0x20000, 'Continuous'),
        (0x40000, 'Equip'),
        (0x80000, 'Field'),
        (0x80, 'Ritual'),
        (0x100000, 'Counter'),
    ):
        if typ & bit:
            return name
    return 'Normal'


def release_dates():
    """Card id -> earliest release date of any of its printings in YGOJSON ('' when unknown)."""
    cards = json.loads((ROOT / 'dependencies/ygojson/cards.json').read_text(encoding='utf8'))
    sets = {
        card_set['id']: card_set
        for card_set in json.loads((ROOT / 'dependencies/ygojson/sets.json').read_text(encoding='utf8'))
    }
    dates = {}
    for card in cards:
        for password in card.get('passwords', []):
            if password.isdigit() and int(password) in IDS:
                found = [
                    locale.get('date')
                    for card_set in card.get('sets', [])
                    for locale in (
                        sets.get(card_set.get('id') if isinstance(card_set, dict) else card_set, {}).get('locales')
                        or {}
                    ).values()
                    if locale.get('date')
                ]
                dates[int(password)] = min(found) if found else ''
    return dates


def main(locales, art):
    """Adds IDS to the card pool, copies their pictures, then writes their official text for every language."""
    db = sqlite3.connect(ROOT / 'runtime/expansions/cards.cdb')
    dates = release_dates()
    era_path, exc_path = ROOT / 'data/era-cards.json', ROOT / 'data/opponent-card-exceptions.json'
    era = json.loads(era_path.read_text(encoding='utf8'))
    exceptions = json.loads(exc_path.read_text(encoding='utf8'))
    have, have_exc = {entry['id'] for entry in era}, {entry['id'] for entry in exceptions}
    for card_id in IDS:
        _, ot, alias, setcode, typ, atk, defense, level, race, attr, cat = db.execute(
            'select * from datas where id=?', (card_id,)
        ).fetchone()
        text_row = db.execute('select * from texts where id=?', (card_id,)).fetchone()
        monster = typ & TYPE_MONSTER
        card = dict(
            id=card_id,
            name=text_row[1],
            desc=text_row[2].replace('\r\n', '\n'),
            type=kind(typ),
            race=RACES.get(race, 'Normal') if monster else spell_race(typ),
            attribute=ATTRIBUTES.get(attr, ''),
            level=level & LEVEL_MASK,
            atk=atk if monster else 0,
            defense=defense if monster else 0,
            date=dates.get(card_id, ''),
            sets=[],
            image=f'https://images.ygoprodeck.com/images/cards/{card_id}.jpg',
            data=dict(
                code=card_id,
                alias=alias,
                # The database packs up to four 16-bit archetype codes into one number.
                setcodes=[
                    (setcode >> shift) & SETCODE_MASK for shift in (0, 16, 32, 48) if (setcode >> shift) & SETCODE_MASK
                ],
                type=typ,
                level=level & LEVEL_MASK,
                attribute=attr,
                race=str(race),
                attack=atk if monster else 0,
                defense=defense if monster else 0,
                lscale=0,
                rscale=0,
                link_marker=0,
            ),
            # str1-str16: the effect hint texts.
            strings=[hint or '' for hint in text_row[3:19]],
        )
        if card_id not in have:
            era.append(card)
        if card_id not in have_exc:
            exceptions.append(card)
        for folder in ('assets/cards', 'runtime/pics'):
            target = ROOT / folder / f'{card_id}.jpg'
            if not target.exists():
                shutil.copyfile(Path(art) / f'{card_id}.jpg', target)
        print('card', card_id, card['name'], card['type'], card['race'], card['date'])
    era_path.write_text(json.dumps(era, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    exc_path.write_text(json.dumps(exceptions, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    for lang, folder in LANGS.items():
        path = ROOT / f'data/i18n/cards/{lang}.json'
        table = json.loads(path.read_text(encoding='utf8'))
        local = sqlite3.connect(Path(locales) / folder / 'cards.cdb')
        for card_id in IDS:
            row = local.execute(
                'select name,desc,' + ','.join(f'str{i}' for i in range(1, 17)) + ' from texts where id=?', (card_id,)
            ).fetchone()
            if not row or str(card_id) in table:
                continue
            hints = [hint or '' for hint in row[2:]]
            while hints and not hints[-1]:
                hints.pop()
            table[str(card_id)] = [row[0], (row[1] or '').replace('\r\n', '\n'), hints]
            print(lang, card_id, row[0])
        path.write_text(json.dumps(table, ensure_ascii=False, separators=(',', ':')), encoding='utf8')


if __name__ == '__main__':
    main(*sys.argv[1:3])
