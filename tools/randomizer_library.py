"""Adds the Card Injector's effect library (user, 2026-12-08: "Rogue Duelist randomizer effects library.zip") to the
game's randomizer and the Mod Maker: the blocks that are new and broken down into one piece each.

  python/python.exe tools/randomizer_library.py "<unzipped library folder>"

Writes
  data/randomizer/library-blocks.json  the blocks' randomizer side (cat, meta) and one deal piece per block (bags);
                                       randomizer.py loads it (_load_library) into its tables.
  data/randomizer/library-lua.json     each block's Lua, as its own script rlib_<key>.lua. A card that uses a library
                                       block loads only those scripts (randomizer._deal_script), so a duel without one
                                       never reads them; build_android.py copies the file to android/web as
                                       randomizer-library.json, fetched only when a duel needs it (random-cards.js).

Which blocks (user's choice, 2026-12-08: all 9,555 single-piece blocks, a small share of the deal):
  - new: not a game block's key, and not a game block's wording;
  - one piece: one clause (no ";", one sentence, at most 110 characters), no card named in quotes, not leaning on its
    own card ("that sent monster", "the appropriate effect"), not a library-only device (pools, Counter costs...);
  - not in SKIP (blocks the engine test found broken: tools/tests/test_randomizer_library.mjs).
"""

import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
OUT = ROOT / 'data/randomizer'
# Zone values the game's own blocks understand; a piece naming any other zone is not dealt (see plain()).
GAME_ZONES = {'deck', 'hand', 'gy', 'banished', 'deck_gy', 'deck_hand', 'deck_hand_gy'}
# randomizer.lua's local helpers the library's Lua uses: randomizer.lua exports them as Randomizer.L.
HELPERS = [
    'real_sel',
    'target',
    'forced',
    'real_locs',
    'field',
    'limit',
    'real_group',
    'real_ss_loc',
    'all',
    'fusion',
    'other',
    'relate',
    'real_ss_filter',
    'cost',
    'real_move',
    'zones',
    'real_can_move',
    'real_target_filter',
    'activated',
    'both',
]
# Randomizer tables a block's Lua can call another block through (R.<table>.<key>); those blocks load first.
TABLES = ('Act', 'Event', 'Cost', 'Aura', 'Rule', 'State', 'Limit', 'Other')
SKIP_FILE = OUT / 'library-skip.json'  # {key: why}, from the engine test
MAX_PIECE_LENGTH = 110  # characters: a longer block text is more than one piece


def lexed(text):
    """Lua text without comments (strings kept), blank lines dropped."""
    pieces, i, length = [], 0, len(text)
    while i < length:
        char = text[i]
        if text.startswith('--', i):
            match = re.match(r'--\[(=*)\[', text[i:])
            if match:
                end = text.find(']' + match.group(1) + ']', i)
                i = length if end < 0 else end + len(match.group(1)) + 2
            else:
                j = text.find('\n', i)
                i = length if j < 0 else j
            continue
        if char in '"\'':
            j = i + 1
            while j < length and text[j] != char:
                j += 2 if text[j] == '\\' else 1
            pieces.append(text[i : j + 1])
            i = j + 1
            continue
        match = re.match(r'\[(=*)\[', text[i:])
        if match:
            end = text.find(']' + match.group(1) + ']', i)
            j = length if end < 0 else end + len(match.group(1)) + 2
            pieces.append(text[i:j])
            i = j
            continue
        pieces.append(char)
        i += 1
    return '\n'.join(line.rstrip() for line in ''.join(pieces).splitlines() if line.strip())


def why_not(key, b, game_keys, game_texts):
    """Why a library block is left out (see the module docstring), or None to add it."""
    meta, text = b['meta'], b['meta'].get('text', '') or ''
    normalize = lambda s: re.sub(r'\s+', ' ', re.sub(r'\{\w+\}', '{}', str(s or '').lower())).strip(' .')
    if key in game_keys:
        return 'a game block has this key'
    if (b['cat'], normalize(meta.get('text', meta.get('tclause', '')))) in game_texts:
        return 'a game block has this wording'
    for flag in ('own_card', 'pool', 'counter', 'alone', 'gy_home', 'needed'):
        if meta.get(flag):
            return 'library-only device: ' + flag
    if re.search(r'"[^"{}]+"', text):
        return 'names a card'
    if ';' in text or re.search(r'[.!] [A-Z●]', text) or '●' in text:
        return 'more than one clause'
    if len(text) > MAX_PIECE_LENGTH:
        return 'longer than one piece'
    if re.search(r'\b(that sent|that destroyed|the sent|those cards|appropriate effect)\b', text):
        return 'leans on its own card'
    return None


def plain(p):
    """A piece the deal can put on any card: no nested pieces, named cards, archetype tags or links."""
    if any(
        key in p
        for key in (
            'codes',
            'names',
            'code',
            '_nk',
            '_ar',
            '_sid',
            'link',
            'setcode',
            'exclude_codes',
            'bands',
            'inner',
            'alt',
        )
    ):
        return False
    if isinstance(p.get('zone'), str) and p['zone'] not in GAME_ZONES:
        return False
    return all(
        not isinstance(value, dict)
        and not (isinstance(value, list) and any(isinstance(item, (dict, list)) for item in value))
        for value in p.values()
    )


def main(lib):
    """Reads the library's blocks/ and cards/ folders and writes the two data files."""
    import randomizer as R

    lib = Path(lib)
    skip = json.loads(SKIP_FILE.read_text(encoding='utf8')) if SKIP_FILE.exists() else {}
    # The game's own blocks (randomizer.py marks the library's own with "_lib" once it has loaded them).
    game_keys = {
        block_key
        for table in R.CATEGORIES.values()
        for block_key, block_meta in table.items()
        if not block_meta.get('_lib')
    }
    normalize = lambda s: re.sub(r'\s+', ' ', re.sub(r'\{\w+\}', '{}', str(s or '').lower())).strip(' .')
    game_texts = {
        (category, normalize(block_meta.get('text', block_meta.get('tclause', ''))))
        for category, table in R.CATEGORIES.items()
        for block_meta in table.values()
        if not block_meta.get('_lib')
    }
    blocks, why = {}, {}
    for path in sorted((lib / 'blocks').glob('*.json')):
        block = json.loads(path.read_text(encoding='utf8'))
        reason = why_not(block['key'], block, game_keys, game_texts) or skip.get(block['key'])
        if reason:
            why[block['key']] = reason
            continue
        meta = dict(block['meta'])
        meta['real_only'] = True  # only dealt from the bags, never rolled freely
        blocks[block['key']] = dict(cat=block['cat'], meta=meta)
    keys = set(blocks)
    # Lua: one script per block, with the helpers it uses and the library blocks it calls loaded first.
    lua = {}
    for key in sorted(keys):
        body = lexed((lib / 'blocks' / (key + '.lua')).read_text(encoding='utf8'))
        words = set(
            re.findall(r'(?<![.:\w])([A-Za-z_]\w*)', re.sub(r'"(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\'', '""', body))
        )
        helpers = [helper for helper in HELPERS if helper in words]
        deps = sorted(
            {dep for dep in re.findall(r'R\.(?:%s)\.(\w+)' % '|'.join(TABLES), body) if dep in keys and dep != key}
        )
        head = ['local R=Randomizer', 'if R.LibDone["%s"] then return end' % key, 'R.LibDone["%s"]=true' % key]
        head += ['Duel.LoadScript("rlib_%s.lua")' % dep for dep in deps]
        if helpers:
            head.append('local %s=%s' % (','.join(helpers), ','.join('R.L.' + helper for helper in helpers)))
        lua[key] = '\n'.join(head) + '\n' + body + '\n'
    # One deal piece per block, from the first library card that uses it plainly, with that card's slot and timing.
    bags, placed = {}, set()
    for path in sorted((lib / 'cards').glob('*.json'), key=lambda p: p.stem):
        card = json.loads(path.read_text(encoding='utf8'))
        slot = card.get('slot')
        for effect in card.get('effects', []):
            kind = effect.get('kind', 'activated')
            if kind not in ('activated', 'continuous') or effect.get('anchor'):
                continue
            conds = effect.get('conds', [])
            event = next(
                (
                    candidate
                    for candidate in conds
                    if (
                        R.CATEGORIES['conds'].get(candidate.get('k'))
                        or blocks.get(candidate.get('k'), {}).get('meta')
                        or {}
                    ).get('kind')
                    == 'event'
                ),
                None,
            )
            for cat in ('conds', 'costs', 'acts', 'limits'):
                for piece in effect.get(cat, []):
                    piece_key = piece.get('k')
                    if (
                        piece_key not in keys
                        or piece_key in placed
                        or not plain(piece)
                        or slot not in blocks[piece_key]['meta'].get('fits', [])
                    ):
                        continue
                    dealt = dict(piece, _s=slot)
                    if cat == 'acts':
                        dealt['_e'] = event['k'] if event else None
                        if event and plain(event) and (event['k'] in game_keys or event['k'] in keys):
                            dealt['_ev'] = {name: value for name, value in event.items()}
                        bag = kind + '|acts'
                    elif cat == 'conds':
                        bag = (
                            kind
                            + '|conds|'
                            + ('event' if blocks[piece_key]['meta'].get('kind') == 'event' else 'state')
                        )
                    else:
                        bag = kind + '|' + cat
                    bags.setdefault(bag, []).append(dealt)
                    placed.add(piece_key)
    data = dict(
        source='Card Injector randomizer library (Card Injector v1.0.1), added 2026-12-08', blocks=blocks, bags=bags
    )
    (OUT / 'library-blocks.json').write_text(
        json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf8'
    )
    (OUT / 'library-lua.json').write_text(json.dumps(lua, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    counts = {}
    for left_out in why.values():
        counts[left_out.split(':')[0]] = counts.get(left_out.split(':')[0], 0) + 1
    print(
        f'{len(blocks)} blocks added ({sum(len(pieces) for pieces in bags.values())} deal pieces), {len(why)} left out: {counts}'
    )
    print(
        f"library-blocks.json {(OUT / 'library-blocks.json').stat().st_size // 1024} KB, "
        f"library-lua.json {(OUT / 'library-lua.json').stat().st_size // 1024} KB"
    )


if __name__ == '__main__':
    main(sys.argv[1])
