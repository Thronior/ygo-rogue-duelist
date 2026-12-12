"""Archetypes by name (user, Dec 11: "archetypes should work with names only", after OCTO on Discord asked to put a mod's
"Red-Eyes" Fusion in the "Red-Eyes" archetype; "it should also work with new archetypes").

Real cards are in an archetype when their name holds its name; EDOPro instead gives every card set codes. Every EDOPro
archetype (strings.conf "!setname") is listed here with a flag: 1 when the name says it (at least 2 real cards have the
name in theirs, and 60% or more of them carry the set code), so a mod card named "Red-Eyes Inferno Dragon" joins
"Red-Eyes" by its name alone. Names that say little ("King", "Knight", "Angel", "C") get 0: a card joins those only when
the mod picks them.

Writes data/archetype-names.json (Python: mod_relic_blocks knows every archetype by name) and android/web/archetype-names.js
(mod-merge.js normalizeCard). tools/export_mod_maker_data.py gives the Mod Maker the same rows. Run it after an EDOPro
update:  python/python.exe -B tools/archetype_names.py
"""

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STRINGS = (ROOT / 'runtime/config/strings.conf', ROOT / 'runtime/repositories/delta-bagooska/strings.conf')
DATABASES = (ROOT / 'runtime/expansions/cards.cdb', ROOT / 'runtime/repositories/delta-bagooska/cards.delta.cdb')
# An EDOPro set code is 16 bits; a card's setcode column packs up to 4 of them.
SETCODE_MASK = 0xFFFF
SETCODE_BITS = 16
SETCODES_PER_CARD = 4
# The low 12 bits of a set code name the base archetype; the high bits a sub-archetype.
BASE_ARCHETYPE_BITS = 0xFFF
# A name says its archetype when at least this many real cards hold it and this share of them carry the set code.
MIN_NAMED_CARDS = 2
MIN_MEMBER_SHARE = 0.6


def edopro_names():
    """{set code: name} from EDOPro's strings.conf, the delta's after the base's."""
    names = {}
    for path in STRINGS:
        if not path.exists():
            continue
        for line in path.read_text(encoding='utf8', errors='replace').splitlines():
            parts = line.strip().split(None, 2)
            if len(parts) == 3 and parts[0] == '!setname':
                try:
                    code = int(parts[1], 16)
                except ValueError:
                    continue
                name = parts[2].split('|')[0].strip()
                if 0 < code <= SETCODE_MASK and name:
                    names[code] = name
    return names


def name_has(card_name, arch):
    """True when the card name holds the archetype name as whole words: "Red-Eyes" is in "Red-Eyes Black Dragon" and
    "Harpie" in "Harpie's Brother", "Cat" is not in "Catapult Turtle". Same rule as mod-merge.js nameHas."""
    position = card_name.find(arch)
    while position >= 0:
        before = card_name[position - 1] if position > 0 else ''
        after = card_name[position + len(arch)] if position + len(arch) < len(card_name) else ''
        if (not before or not before.isalnum() or not arch[0].isalnum()) and (
            not after or not after.isalnum() or not arch[-1].isalnum()
        ):
            return True
        position = card_name.find(arch, position + 1)
    return False


def in_set(code, setcode):
    """EDOPro's IsSetCard: setcode belongs to archetype code (a sub-archetype belongs to its base)."""
    return (setcode & BASE_ARCHETYPE_BITS) == (code & BASE_ARCHETYPE_BITS) and (setcode & code) == code


def real_cards():
    """[(name, [set codes])] of every real card (no alternate artworks, no tokens)."""
    out = {}
    for path in DATABASES:
        if not path.exists():
            continue
        db = sqlite3.connect(path)
        try:
            for card_id, name, setcode in db.execute(
                'select d.id,t.name,d.setcode from datas d join texts t on t.id=d.id where d.alias=0 and d.type&0x4000=0'
            ):
                out[card_id] = (
                    name,
                    [
                        (setcode >> (SETCODE_BITS * slot)) & SETCODE_MASK
                        for slot in range(SETCODES_PER_CARD)
                        if (setcode >> (SETCODE_BITS * slot)) & SETCODE_MASK
                    ],
                )
        finally:
            db.close()
    return list(out.values())


def rows():
    """[[set code, name, 1 if the name alone says the archetype else 0]], by name."""
    names, cards = edopro_names(), real_cards()
    out = []
    for code, name in names.items():
        named = [sets for card_name, sets in cards if name_has(card_name, name)]
        members = sum(1 for sets in named if any(in_set(code, setcode) for setcode in sets))
        out.append([code, name, int(len(named) >= MIN_NAMED_CARDS and members / len(named) >= MIN_MEMBER_SHARE)])
    return sorted(out, key=lambda r: (r[1].lower(), r[0]))


def main():
    data = rows()
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    (ROOT / 'data/archetype-names.json').write_text('{"archetypes":' + text + '}\n', encoding='utf8')
    (ROOT / 'android/web/archetype-names.js').write_text(
        '// Generated by tools/archetype_names.py from EDOPro: [set code, name, 1 when a card joins it by its name alone].\n'
        f'export const ARCHETYPES={text};\n',
        encoding='utf8',
    )
    print(f'{len(data)} archetypes, {sum(row[2] for row in data)} by name')


if __name__ == '__main__':
    main()
