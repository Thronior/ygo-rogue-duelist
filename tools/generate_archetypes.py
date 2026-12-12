"""Write data/archetypes.json: archetypes with at least two monsters in the card pool, and which of them Name Changer offers.

Names come from EDOPro's runtime/config/strings.conf. Set codes are the card pool's (campaign data) together with the
duel engine's (android/web/engine-data.json), which the duel actually reads: Red-Eyes Black Dragon is "Red-Eyes" there.
Rerun after the card pool, card scripts or relic scripts change.

Name Changer (Voidmaster94 on itch, user 2026-12-07: "no benefit to choosing an archetype with no support"): an archetype
is offered only when something in the game checks for it by archetype, which is the only thing Name Changer's added set
code changes. That is a card in the card pool whose shipped duel script checks the set code (IsSetCard and its variants;
the listed_series / material_setcode metadata does not count), or a relic, loadout or fused relic whose Lua does. A check
for a parent archetype counts for its sub-archetypes (a "Guardian" check also sees "Gate Guardian"), as in the core.
Name Changer's Toon also makes monsters Toon monsters, which the Toon cards check as well. Since 2026-12-07 a relic whose
text asks for the archetype as one ('"X" monsters', '"X" cards', "X monsters") counts as well (relic_mentions).

Usage: python tools/generate_archetypes.py [-v]   (-v lists every archetype with what checks it)
"""

import json, re, sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import campaign as g

FUSION = 0x46  # The Polymerization/Fusion set names spells, not a monster family.
TYPE_MONSTER = 1  # EDOPro TYPE_MONSTER bit of a card's type
SET_CODE_LIMIT = 0x10000  # set codes are 16 bits; a larger number in a check is something else
ARCHETYPE_BITS = 0xFFF  # the low 12 bits of a set code are the archetype, the high 4 bits a sub-archetype
MIN_MONSTERS = 2  # an archetype needs at least this many monsters in the card pool
# Game modules that build relic, loadout and fused-relic Lua (scanned for IsSetCard checks).
RELIC_MODULES = (
    'approved_relic_effects',
    'artifact_effects',
    'passives',
    'relic_fusions',
    'variant_relics',
    'feedback_update',
    'artifact_expansion',
    'approved_relics',
    'choice_relics',
)
# CHECK finds the argument of an IsSetCard-style call (a {list} or the rest of the line); TOKEN splits it into hex
# numbers and names (SET_* constants or module variables).
CHECK = re.compile(r'Is\w*SetCard\w*\s*(?:\(|,)\s*(\{[^}]*\}|[^\n)]*)')
TOKEN = re.compile(r'\b0x[0-9a-fA-F]+\b|\b[A-Za-z_][A-Za-z0-9_]*\b')


def set_names():
    """Set code -> archetype name, from the !setname lines of strings.conf (the first name when several are given)."""
    names = {}
    for line in (ROOT / 'runtime/config/strings.conf').read_text(encoding='utf8').splitlines():
        match = re.match(r'!setname 0x([0-9a-fA-F]+) (.+)', line.strip())
        if match:
            names[int(match.group(1), 16)] = match.group(2).split('\t')[0].split('|')[0].strip()
    return names


def lua_constants():
    """SET_* constant name -> set code, from the engine's archetype_setcode_constants.lua."""
    text = (ROOT / 'runtime/script/archetype_setcode_constants.lua').read_text(encoding='utf8')
    return {
        match.group(1): int(match.group(2), 16)
        for match in re.finditer(r'^(SET_[A-Z0-9_]+)\s*=\s*(0x[0-9a-fA-F]+)', text, re.M)
    }


def checked_codes(text, resolve):
    """Set codes a script's IsSetCard-style checks name."""
    codes = set()
    for match in CHECK.finditer(text):
        for token in TOKEN.findall(match.group(1)):
            value = resolve(token)
            if value and 0 < value < SET_CODE_LIMIT:
                codes.add(value)
    return codes


def card_checks(consts):
    """{set code: card names} for the card pool's scripts (the shipped scripts.json, else runtime/script)."""
    try:
        scripts = json.loads((ROOT / 'android/web/scripts.json').read_text(encoding='utf8'))
    except (OSError, ValueError):
        scripts = {}
    resolve = lambda t: int(t, 16) if t.startswith('0x') else consts.get(t)
    names_by_code = defaultdict(set)
    for card in g.CARDS:
        text = scripts.get(f"c{card['id']}.lua")
        if text is None:
            path = next(
                (
                    candidate
                    for candidate in (
                        ROOT / 'runtime/script/official' / f"c{card['id']}.lua",
                        ROOT / 'runtime/script/custom' / f"c{card['id']}.lua",
                    )
                    if candidate.exists()
                ),
                None,
            )
            text = path.read_text(encoding='utf8') if path else ''
        for code in checked_codes(text, resolve):
            names_by_code[code].add(card['name'])
    return names_by_code


def relic_checks(consts):
    """{set code: relic modules} for the relic Lua the game builds; archetype_atk relics name theirs in their filter."""
    import importlib
    from content import ART_INFO

    modules_by_code = defaultdict(set)
    for name in RELIC_MODULES:
        module = importlib.import_module(name)

        def resolve(t, module=module):
            if t.startswith('0x'):
                return int(t, 16)
            if t in consts:
                return consts[t]
            value = getattr(module, t, None)
            if isinstance(value, int) and not isinstance(value, bool):
                return value
            if isinstance(value, str):
                return int(value, 16) if re.fullmatch(r'0x[0-9a-fA-F]+', value) else consts.get(value)
            return None

        for code in checked_codes(Path(module.__file__).read_text(encoding='utf8'), resolve):
            modules_by_code[code].add(name)
    for key, info in ART_INFO.items():
        if info.get('effect') == 'archetype_atk' and re.fullmatch(r'0x[0-9a-fA-F]+', str(info.get('filter') or '')):
            modules_by_code[int(info['filter'], 16)].add(key)
    return modules_by_code


# Relic wording (user, 2026-12-07): a relic, shadow relic, fused relic or loadout relic whose text asks for the archetype
# as one ('"Sphinx" monster', '"Blue-Eyes" or "Red-Eyes" monster', "Harpie monsters", "Archfiend card") counts too. A
# relic naming one specific card ("Blue-Eyes White Dragon", "Harpie Lady") does not, nor an archetype name that is also a
# monster Type ("Aqua, Fish and Sea Serpent monsters" are Types).
NOUN = r'(?:monsters?|cards?|Spells?|Traps?|Spell Cards?|Trap Cards?)\b'
QUOTED = re.compile(r'((?:["“][^"”]+["”](?:,\s*|\s+or\s+|\s+and\s+|\s+and/or\s+))*["“][^"”]+["”])\s+' + NOUN)


def relic_mentions(archetypes):
    """{archetype name: relic keys whose text asks for it as an archetype}."""
    from content import ARTIFACTS

    races = {card.get('race') for card in g.CARDS if card['data']['type'] & TYPE_MONSTER}
    wanted = {archetype for archetype in archetypes if archetype not in races}
    keys_by_name = defaultdict(set)
    for key, row in ARTIFACTS.items():
        if key == 'name_changer':
            continue  # its own text ("Choosing Toon also makes them Toon monsters")
        text = row[2]
        for match in QUOTED.finditer(text):
            for name in re.findall(r'["“]([^"”]+)["”]', match.group(1)):
                if name in wanted:
                    keys_by_name[name].add(key)
        for name in wanted:
            if re.search(r'(?<![\w"“])' + re.escape(name) + r'\s+' + NOUN, text):
                keys_by_name[name].add(key)
    return keys_by_name


def in_set(check, code):
    """Whether a check for set code `check` matches a card of set `code`, as the core does: the low 12 bits are the
    archetype, the high 4 bits a sub-archetype (a check for 0x52 "Guardian" also matches 0x1052 "Gate Guardian")."""
    return (code & ARCHETYPE_BITS) == (check & ARCHETYPE_BITS) and (code & check) == check


def generate():
    """Writes data/archetypes.json; returns what build() returns."""
    rows, checks = build()
    (ROOT / 'data/archetypes.json').write_text(
        json.dumps({'archetypes': rows}, indent=1, ensure_ascii=False) + '\n', encoding='utf8'
    )
    return rows, checks


def build():
    """(rows for data/archetypes.json, {set code: what checks it}) from the current card pool and scripts."""
    names = set_names()
    consts = lua_constants()
    try:
        engine = json.loads((ROOT / 'android/web/engine-data.json').read_text(encoding='utf8'))
    except (OSError, ValueError):
        engine = {}

    def setcodes(c):
        return set(c['data'].get('setcodes') or []) | set((engine.get(str(c['id'])) or {}).get('setcodes') or [])

    used = Counter(setcode for card in g.CARDS if card['data']['type'] & TYPE_MONSTER for setcode in setcodes(card))
    checks = defaultdict(set)
    mentions = relic_mentions([names[code] for code in used if code in names])
    for source in (card_checks(consts), relic_checks(consts)):
        for code, who in source.items():
            checks[code] |= who
    rows = []
    for setcode, monsters in used.items():
        if setcode not in names or monsters < MIN_MONSTERS or setcode == FUSION:
            continue
        support = sorted(
            {checker for check, who in checks.items() if in_set(check, setcode) for checker in who}
            | mentions.get(names[setcode], set())
        )
        rows.append({'setcode': setcode, 'name': names[setcode], 'monsters': monsters, 'name_changer': bool(support)})
    rows.sort(key=lambda r: r['name'].casefold())
    return rows, checks


if __name__ == '__main__':
    rows, checks = generate()
    print(len(rows), 'archetypes,', sum(r['name_changer'] for r in rows), 'for Name Changer')
    if '-v' in sys.argv:
        for r in rows:
            print(
                ('+' if r['name_changer'] else '-'),
                r['name'],
                hex(r['setcode']),
                '|',
                ', '.join(
                    sorted({checker for check, who in checks.items() if in_set(check, r['setcode']) for checker in who})
                ),
            )
