"""Debug-menu codes that mark one duelist as having beaten one Challenge Level (user, 2026-11-11).

A code is three digits, the duelist's short name, "lvl" and the level 0-6: 521joeylvl6 gives Joey Wheeler a Level 6
clear. The digits are fixed for each duelist and level and look random, so knowing one code does not give the others.
`python -B debug_codes.py` prints the whole list.

android/mobile_backend.py runs the debug-code box: parse() and apply() for level codes, give_relic() for "relic:" codes
and cheat_run() for the cheat menu.
"""

import hashlib, re

# Duelist id -> the short name used inside the codes (a duelist missing here has no code).
NAMES = {
    0: 'yamiyugi',
    1: 'kaiba',
    2: 'joey',
    3: 'mai',
    4: 'keith',
    5: 'lumisumbra',
    6: 'yamibakura',
    7: 'pegasus',
    8: 'rex',
    9: 'bonz',
    10: 'weevil',
    11: 'yamimarik',
    12: 'tristan',
    13: 'yugi',
    14: 'ishizu',
    15: 'odion',
    16: 'espa',
    17: 'arkana',
    18: 'mako',
    19: 'duke',
    20: 'noah',
    21: 'paradox',
    22: 'tea',
    23: 'solomon',
    24: 'mokuba',
    28: 'rebecca',
    29: 'serenity',
    30: 'marik',
    31: 'anubis',
    32: 'shadi',
    33: 'panik',
    34: 'dartz',
    35: 'rafael',
    36: 'bakura',
    37: 'copycat',
    38: 'engine',
}
BY_NAME = {name: character for character, name in NAMES.items()}
# Chosen so that Joey's Level 6 code is the user's example, 521joeylvl6.
SALT = 'bae3997ce73adf8a'
# <3 digits><name>lvl<0-6>, e.g. 521joeylvl6.
PATTERN = re.compile(r'(\d{3})([a-z]+)lvl([0-6])')


def digits(name, level):
    """The three digits of a code: a salted hash of the duelist's name and the level."""
    return '%03d' % (int(hashlib.sha256(f'{SALT}:{name}:{level}'.encode()).hexdigest(), 16) % 1000)


def code(character, level):
    """The full code for a duelist id and a level 0-6."""
    return digits(NAMES[character], level) + NAMES[character] + 'lvl' + str(level)


def parse(value):
    """(character, level) for a valid code, else None. Spaces and capitals are ignored."""
    match = PATTERN.fullmatch(re.sub(r'\s+', '', str(value or '')).lower())
    if not match or match[2] not in BY_NAME or match[1] != digits(match[2], int(match[3])):
        return None
    return BY_NAME[match[2]], int(match[3])


def apply(profile, character, level):
    """The duelist is unlocked and has beaten that level; a higher clear already there is kept."""
    import challenge_levels

    levels = profile.setdefault('character_levels', {})
    levels[str(character)] = max(int(levels.get(str(character), -1)), level)
    profile['unlocked'] = sorted(set(profile.get('unlocked', [0, 1])) | {character})
    challenge_levels.sync_engine_unlock(profile)
    return levels[str(character)]


RELIC_PREFIX = 'relic:'  # a debug code that starts like this is a give_relic request


def give_relic(run, wanted):
    """Debug (user, 2026-11-19): the debug code "relic:<key or name>" gives the current solo run that relic, as if it had
    been bought or chosen: shadow relics are marked as cursed and fusions happen as usual. Keys (cursed_spell_sanctuary)
    and names (Spell Sanctuary) both work, ignoring case and spaces at the ends."""
    import content, approved_relics as ar, relic_fusions

    if not run:
        raise ValueError('Start a run first.')
    wanted = str(wanted or '').strip()
    fold = wanted.casefold()
    key = (
        wanted
        if wanted in content.ARTIFACTS
        else next(
            (k for k, row in content.ARTIFACTS.items() if k.casefold() == fold or str(row[0]).casefold() == fold), None
        )
    )
    if not key or key in ar.REMOVED:
        raise ValueError(f'Unknown relic: {wanted}')
    if key in run.get('artifacts', []):
        raise ValueError('The run already has that relic.')
    run.setdefault('artifacts', []).append(key)
    if key in ar.CURSED_IDS:
        run.setdefault('cursed_artifacts', []).append(key)
    if key == 'cursed_singleton_pact':
        ar.trim_to_copy_limit(run)
    relic_fusions.fuse(run)
    ar.reconcile_turn_order(run)
    return dict(relic=content.ARTIFACTS[key][0], key=key)


def cheat_run(run, action):
    """Cheat mode (testing code "wieniehutjunior", user 2026-11-28): the room tool's run actions (room-admin.js kinds) on the
    current solo run: coins, run LP, relics, curses and cards for the pool. The Tag host uses TagCampaign.admin instead."""
    import content, approved_relics as ar
    import campaign as game

    if not run:
        raise ValueError('Start a run first.')
    kind = (action or {}).get('kind')
    if kind == 'mark':
        pass  # a duel-side cheat (life points, hand, field) changed this run's duel: only the mark below
    elif kind == 'coins':
        run['gold'] = max(0, int(run.get('gold', 0)) + int(action['amount']))
    elif kind == 'run-lp':
        run['lp'] = max(1, int(run.get('lp', 0)) + int(action['amount']))
    elif kind == 'relic-add':
        give_relic(run, action.get('key'))
    elif kind == 'relic-remove':
        key = action.get('key')
        if key not in run.get('artifacts', []):
            raise ValueError('The run does not have that relic.')
        run['artifacts'].remove(key)
        if key in run.get('cursed_artifacts', []):
            run['cursed_artifacts'].remove(key)
        ar.reconcile_turn_order(run)
    elif kind in ('curse-add', 'curse-remove'):
        key = action.get('key')
        if key not in content.CURSES:
            raise ValueError('Unknown curse.')
        curses = run.setdefault('curses', [])
        if kind == 'curse-add':
            curses.append(key)
        elif key in curses:
            curses.remove(key)
        else:
            raise ValueError('The run does not have that curse.')
    elif kind == 'pool':
        cid, count = action.get('code'), action.get('count', 1)
        if cid not in game.BY_ID:
            raise ValueError('Unknown card.')
        if type(count) != int or not 1 <= count <= 3:
            raise ValueError('Copies must be 1-3.')
        run.setdefault('pool', []).extend([cid] * count)
    else:
        raise ValueError('Unknown cheat action.')
    # Runs changed with the cheat menu can never enter Ultimate Collector (user, 2026-11-29; collector.py checks it).
    run['cheated'] = True
    return dict(
        coins=run.get('gold', 0),
        lp=run.get('lp'),
        relics=list(run.get('artifacts', [])),
        curses=list(run.get('curses', [])),
    )


if __name__ == '__main__':
    import content

    for character in content.PLAYABLE_IDS:
        print(content.CHARACTERS[character]['name'].ljust(22), '  '.join(code(character, level) for level in range(7)))
