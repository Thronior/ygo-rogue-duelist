"""Alternate loadouts share character identity, progress, and booster pools.

A duelist has a main loadout (variant 0), an optional alternate (variant 1) and up to two mod loadouts
(variants 2 and 3). content.py installs them at start-up; campaign_expansion.py picks the loadout for a run."""

import json
from pathlib import Path

DATA = json.loads((Path(__file__).parent / 'data/character-variants.json').read_text(encoding='utf8'))
VARIANTS = DATA['variants']
# Main loadout names, shown instead of "Standard" (user, 2026-11-27).
MAIN_NAMES = json.loads((Path(__file__).parent / 'data/loadout-names.json').read_text(encoding='utf8'))['names']


def install(characters):
    """Apply loadout names and the alternate loadouts from data/character-variants.json to the characters list."""
    for index, name in MAIN_NAMES.items():
        characters[int(index)]['loadout_name'] = name
    # Pegasus's Ritual loadout is now standard; his alternate is the Toon build.
    characters[7].update(
        starting_relic='ten_thousand_hands',
        cards=['Relinquished', 'Black Illusion Ritual', 'Dark-Eyes Illusionist'],
        starting_packs=[characters[7]['pack']] * 2 + ['JP-DL1', 'EN-MFC'],
    )
    characters[30]['starting_relic'] = 'burn_proficiency'
    for index, row in VARIANTS.items():
        c = characters[int(index)]
        alternate = dict(row)
        # Copycat's Randomizer loadout opens its own four Random Packs (random_cards.py).
        if not c.get('random_packs') and not c.get('engine_deck') and not row.get('randomized'):
            alternate['starting_packs'] = [c['pack']] * 2 + row.get('supporting_packs', [])
        c['alternate'] = alternate
        c['alternate'].pop('pack_additions', None)


def unlocked(profile, index):
    """True when the alternate loadout (variant 1) of duelist `index` is open for this profile."""
    # Testing Code "alteregos" (debug): every alternate variant is unlocked.
    if profile.get('variants_unlocked'):
        return True
    if int(profile.get('character_levels', {}).get(str(index), -1)) >= DATA['unlock_level']:
        return True
    # Or: a finished (round 9 or later) Challenge Level -1 run with this duelist counts too.
    return any(
        row.get('character') == int(index)
        and row.get('challenge_level') == -1
        and not row.get('secret_challenge')
        and row.get('result') == 'complete'
        and (row.get('round') or 0) >= 9
        for row in profile.get('run_history', [])
    )


# Loadouts 3 and 4 (mods, 2026-12-07): c['extra_loadouts'] holds them as variants 2 and 3, after the main loadout (0) and
# the alternate (1). Each one unlocks at its own Challenge Level ("unlock_level", 0 = from the start).
MAX_LOADOUTS = 4


def loadout_count(c):
    """How many loadouts duelist record c has (main + alternate + mod loadouts)."""
    # Variant numbers stay fixed: extra loadouts are 2 and 3 even for a character without an alternate (variant 1).
    extra = len(c.get('extra_loadouts') or [])
    return (2 if c.get('alternate') or extra else 1) + extra


def extra_unlocked(profile, index, row):
    """True when a mod loadout (variant 2 or 3) is open for this profile."""
    # A mod loadout with "unlock" opens with an achievement instead of a Challenge Level (mod_unlocks.py).
    if row.get('unlock'):
        import mod_unlocks

        return bool(profile.get('variants_unlocked')) or mod_unlocks.available(
            'loadout', f"{index}:{row.get('name')}", profile
        )
    need = int(row.get('unlock_level', DATA['unlock_level']))
    return (
        bool(profile.get('variants_unlocked'))
        or need <= 0
        or int(profile.get('character_levels', {}).get(str(index), -1)) >= need
    )


def loadout_name(c, variant):
    """Display name of loadout `variant` of character c, or None when it does not exist."""
    if not variant:
        return c.get('loadout_name', 'Standard')
    if variant == 1:
        return (c.get('alternate') or {}).get('name')
    rows = c.get('extra_loadouts') or []
    return rows[variant - 2].get('name') if variant - 2 < len(rows) else None


# A mod's "more_starting_relics" (mod_hooks._starting_relics): a loadout that names its own starting relic keeps only its
# own extra relics, not the main loadout's.
def own_more(c, row):
    return list(row.get('more_starting_relics', [] if 'starting_relic' in row else c.get('more_starting_relics') or []))


def loadout(characters, index, variant, profile):
    """Return the character record to play for the chosen variant; raises ValueError if unknown or still locked."""
    c = characters[index]
    if not isinstance(variant, int) or isinstance(variant, bool) or not 0 <= variant < loadout_count(c):
        raise ValueError('Unknown character variant.')
    if not variant:
        return c
    if variant == 1:
        if not c.get('alternate'):
            raise ValueError('This character has no alternate variant.')
        if not unlocked(profile, index):
            raise ValueError('Beat Challenge LVL 2 or LVL -1 with this character to unlock the alternate variant.')
        return {**c, **c['alternate'], 'name': c['name'], 'more_starting_relics': own_more(c, c['alternate'])}
    row = c['extra_loadouts'][variant - 2]
    if not extra_unlocked(profile, index, row) and row.get('unlock'):
        raise ValueError('Locked: ' + __import__('mod_unlocks').lock_text('loadout', f"{index}:{row.get('name')}"))
    if not extra_unlocked(profile, index, row):
        raise ValueError(
            f"Beat Challenge LVL {row.get('unlock_level', DATA['unlock_level'])} with this character to unlock this loadout."
        )
    return {**c, **row, 'name': c['name'], 'more_starting_relics': own_more(c, row)}
