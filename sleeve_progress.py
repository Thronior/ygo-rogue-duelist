"""Card-art sleeves (2026-11-12): unlock rules for data/card-sleeves.json.

A duel's 'sleeve_metrics' event (android/web/sleeve-metrics.js) gives one-duel feats and per-duel counts. duel() keeps
them on the run; observe() credits the run's counts to the profile with a watermark, so repeated profile updates never
count twice, then adds every sleeve whose rule is met to profile['sleeves_earned']. Sleeves never lock again.

Callers: character_progression (duel after each duel, observe when the profile is updated from a run) and
android/mobile_backend.py (evaluate on load, mark, shadow_betting). achievement_model lists the sleeves as achievements.
Rule kinds in data/card-sleeves.json: default, duel / win / win_control / streak (one-duel feats, kept in
run['sleeve_feats']), lifetime / lifetime_all (profile['sleeve_stats'] totals), duelists, duelists_level, level6_all,
run, mark, shadow_betting, and the mod kinds (mod, profile, achievement).
"""

import json
from pathlib import Path

KEY_PREFIX_LENGTH = 5  # len('wins:'), len('beat:'), len('race:') and len('name:'): the part after it is the value
NAME_HAS_PREFIX_LENGTH = 8  # len('nameHas:')
SLEEVE_PREFIX_LENGTH = 7  # len('sleeve:'), cut off a synced achievement id to get the sleeve id
ASSETS_PREFIX_LENGTH = 7  # len('assets/'), cut off an image path to make it relative to the assets folder
TYPE_MONSTER = 0x1  # EDOPro card type bits
TYPE_NORMAL = 0x10
ROUNDS_PER_BOSS = 3  # bosses are rounds 2, 5 and 8 of a loop: round // 3 is the boss's index
FIRST_BOSS_ROUND = 2  # a loss on this round or before is a run lost before its first boss was beaten
WEAK_ATK = 1000  # the most original ATK a summon may have for 'onlyWeakSummons' (Cute sleeves)
LOW_LEVEL_MAX = 3  # 'lowLevelDeck': every monster in the Deck is Level 1 to 3
SLEEVE_LEVEL = 6  # a run won on this Challenge Level unlocks the duelist's own sleeve (and counts for Rainbow)
LIFETIME_LIMIT = 1e300  # a reported Shadow Betting total at or above this (or infinity) is ignored

# Each sleeve: {'id', 'art' (name), 'text' (how to earn it), 'image', 'rule': {'kind': ..., ...}}.
SLEEVES = json.loads((Path(__file__).parent / 'data/card-sleeves.json').read_text(encoding='utf8'))['sleeves']
# Per-duel counts from the duel event that add up across runs.
DUEL_TOTALS = (
    'graveSpecials',
    'dragonsByBattle',
    'timeWizardWins',
    'lightBanished',
    'darkBanished',
    'coinsTossed',
    'diceRolled',
    'bounced',
    'flipSummons',
    'directAttacks',
    'spellsRecovered',
    'faceDownDestroyed',
    # Deds' sleeves (2026-11-20).
    'draws',
    'effectDamage',
    'dmSummons',
    'tributeSummons',
    'toExtra',
    'lpPaid',
    'coinKills',
    'flippedDown',
    'oppDiscards',
    'trapsActivated',
    'handLooks',
)
# Profile marks for wins outside a run; 'tutorial' and 'draft' are reported by the client through mark().
MARKS = ('tutorial', 'draft', 'solomon')
# "Win N duels while you control a <Type> monster" (lifetime key 'wins:race:<Type>'): the core's race bits.
RACES = {'Warrior': 0x1, 'Zombie': 0x10, 'Machine': 0x20, 'Thunder': 0x1000, 'Reptile': 0x80000}
# "Win/Lose N duels against <duelist>" (Deds' second batch, 2026-12-07): the lifetime keys the sleeves ask for.
OPPONENT_KEYS = frozenset(
    s['rule']['key']
    for s in SLEEVES
    if s['rule']['kind'] == 'lifetime' and s['rule']['key'].startswith(('oppWin:', 'oppLoss:'))
)


def _met(rule, value):
    # A one-duel value passes the rule's 'equals', or its 'min' and/or 'max' bounds (a missing value never passes).
    if value is None:
        return False
    if 'equals' in rule:
        return value == rule['equals']
    if 'min' in rule and not value >= rule['min']:
        return False
    if 'max' in rule and not value <= rule['max']:
        return False
    return True


def _won_counter(key, m, opponent):
    """Lifetime keys counted once per won duel: 'wins:<what>' (what the winning board or finish was) and
    'beat:<opponent name>' (Deds' sleeves, 2026-11-20)."""
    if key.startswith('beat:'):
        return key[KEY_PREFIX_LENGTH:] == opponent
    what = key[KEY_PREFIX_LENGTH:]
    field = m.get('field', [])
    if what.startswith('race:'):
        return bool(int(m.get('fieldRaces', 0) or 0) & RACES.get(what[KEY_PREFIX_LENGTH:], 0))
    if what.startswith('name:'):
        return what[KEY_PREFIX_LENGTH:] in field
    if what.startswith('nameHas:'):
        return any(what[NAME_HAS_PREFIX_LENGTH:] in name for name in field)
    return {
        'emptyGrave': m.get('grave') == 0,
        'weakFinish': bool(m.get('weakFinish')),
        'lowFinish': bool(m.get('lowFinish')),
        'bigFinish': bool(m.get('bigFinish')),
        'turns20': int(m.get('turn') or 0) >= 20,
    }.get(what, False)


def _run_counters(run, won, boss, opponent):
    """Deds' second batch (2026-12-07), new keys that start at that update: a duel won or lost against an opponent
    ('oppWin:' / 'oppLoss:' + name, only names a sleeve asks for), a boss beaten ('boss1'..'boss3': rounds 2, 5 and 8 of
    every loop) and a run lost before its first boss was beaten ('lostEarly'). The World Champion encore is none of
    them. A lost duel always ends the run (campaign_expansion.finish_duel), so each early loss is one lost run."""
    if run.get('encore_active'):
        return
    totals = run.setdefault('sleeve_totals', {})
    key = ('oppWin:' if won else 'oppLoss:') + str(opponent)
    if opponent and key in OPPONENT_KEYS:
        totals[key] = totals.get(key, 0) + 1
    run_round = int(run.get('round', 0) or 0)
    if won and boss:
        key = f'boss{min(2, run_round // ROUNDS_PER_BOSS) + 1}'
        totals[key] = totals.get(key, 0) + 1
    if not won and not int(run.get('loop', 0) or 0) and run_round <= FIRST_BOSS_ROUND:
        totals['lostEarly'] = totals.get('lostEarly', 0) + 1


def duel(run, result, won, metrics, cards=(), boss=False, opponent=None):
    """Called after every duel: records the sleeve feats met this duel in run['sleeve_feats'] and adds the duel's counts to
    run['sleeve_totals'] (observe() later moves those totals into the profile). `m` below is the duel's 'sleeve_metrics'
    event; `metrics` holds the run's fusion and ritual counts for this duel."""
    _run_counters(run, won, boss, opponent)
    events = result.get('events', [])
    m = next((event for event in events if event.get('kind') == 'sleeve_metrics'), None)
    if m is None:
        return
    values = dict(
        m,
        lp=int(result.get('lp', 0)),
        overkill=max([event.get('amount', 0) for event in events if event.get('kind') == 'overkill'] or [0]),
    )
    # values: the duel's numbers by the keys the sleeve rules ask for ('duel' and 'win' rules read them).
    values['stolenFinish'] = int(bool(m.get('stolenFinish')))
    values['tribute3'] = int(bool(m.get('tribute3')))
    # Cute sleeves (2026-11-15). Original ATK only, so boosted monsters never count as weak.
    values['onlyWeakSummons'] = int(m.get('summons', 0) > 0 and m.get('maxSummonAtk', 99999) <= WEAK_ATK)
    monsters = [card for card in cards if card['data']['type'] & TYPE_MONSTER]
    values['lowLevelDeck'] = int(bool(monsters) and all(0 < card.get('level', 0) <= LOW_LEVEL_MAX for card in monsters))
    values['weakFinish'] = int(bool(m.get('weakFinish')))
    values['bossNoBattleLoss'] = int(bool(boss) and not m.get('ownBattleDestroyed'))
    values['spellActivated'] = int(bool(m.get('spellActivated')))
    values['zeroAtk'] = int(bool(m.get('zeroAtk')))
    values['dmgFinish'] = int(bool(m.get('dmgFinish')))
    values['fusionDuel'] = int(metrics.get('fusion', 0) or 0)
    values['normalDeck'] = int(bool(monsters) and all(card['data']['type'] & TYPE_NORMAL for card in monsters))
    # Consecutive duels won without taking damage (the 'streak' rule).
    run['sleeve_no_damage_streak'] = (
        run.get('sleeve_no_damage_streak', 0) + 1 if won and not m.get('damageTaken') else 0
    )
    feats = set(run.get('sleeve_feats', []))
    for sleeve in SLEEVES:
        rule = sleeve['rule']
        kind = rule['kind']
        if kind == 'duel' and _met(rule, values.get(rule['key'], 0)):
            feats.add(sleeve['id'])
        elif kind == 'win' and won and _met(rule, values.get(rule['key'])):
            feats.add(sleeve['id'])
        elif kind == 'win_control' and won and all(name in m.get('field', []) for name in rule['cards']):
            feats.add(sleeve['id'])
        elif kind == 'streak' and run['sleeve_no_damage_streak'] >= rule['min']:
            feats.add(sleeve['id'])
    run['sleeve_feats'] = sorted(feats)
    totals = run.setdefault('sleeve_totals', {})
    for key in DUEL_TOTALS:
        totals[key] = totals.get(key, 0) + max(0, int(m.get(key, 0) or 0))
    for key in ('fusion', 'ritual'):
        totals[key] = totals.get(key, 0) + int(metrics.get(key, 0) or 0)
    if m.get('trapActivated'):
        run['sleeve_trap_activated'] = True
    if m.get('equipActivated'):
        run['sleeve_equip_activated'] = True
    # Lifetime counters that go up once per won duel ('wins:' and 'beat:' keys).
    if won:
        lifetime_keys = {sleeve['rule'].get('key', '') for sleeve in SLEEVES if sleeve['rule']['kind'] == 'lifetime'}
        for key in sorted(
            lifetime_key for lifetime_key in lifetime_keys if lifetime_key.startswith(('wins:', 'beat:'))
        ):
            if _won_counter(key, m, opponent):
                totals[key] = totals.get(key, 0) + 1


def evaluate(profile, run=None):
    """Adds every sleeve whose rule this profile (and run) meets; returns the ids added now."""
    before = set(profile.get('sleeves_earned', []))
    earned = before | set((run or {}).get('sleeve_feats', []))
    # Linked devices share done achievements (progress_sync.py); a card sleeve earned elsewhere counts here too.
    known = {sleeve['id'] for sleeve in SLEEVES}
    earned |= {
        achievement[SLEEVE_PREFIX_LENGTH:]
        for achievement in profile.get('synced_achievements', [])
        if str(achievement).startswith('sleeve:') and achievement[SLEEVE_PREFIX_LENGTH:] in known
    }
    stats = profile.get('sleeve_stats', {})
    marks = set(profile.get('sleeve_marks', []))
    # The "Annoy Grandpa" mark is set when the shopkeeper's secret starts (v0.2.35+). Players who found him before
    # that, or whose mark was lost, still have LVL -1 unlocked or his duel in their history (bug report, 2026-11-24).
    if profile.get('relicless_unlocked') or any(
        isinstance(row, dict) and row.get('secret_challenge') == 'relicless' for row in profile.get('run_history', [])
    ):
        marks.add('solomon')
    complete = bool(run) and run.get('stage') == 'complete' and not run.get('secret_challenge')
    run_flags = {
        'no_traps': complete and not run.get('sleeve_trap_activated'),
        'no_equips': complete and not run.get('sleeve_equip_activated'),
        'tag': complete and run.get('history_mode') == 'tag',
        'level_minus_one': complete and run.get('challenge_level') == -1,
        'loop3': bool(run) and int(run.get('loop', 0) or 0) >= 2,  # loop counts from 0: this is the third loop
    }
    duelists = len(set(profile.get('won_as', [])))
    level_six = _level_six(profile)
    found = {}
    for sleeve in SLEEVES:
        rule = sleeve['rule']
        kind = rule['kind']
        # 'default': unlocked for everyone from the start (Rogue Duelist and Millennium Trials sleeves, user, 2026-11-30).
        if (
            kind == 'default'
            or kind == 'level6_all'
            and level_six[0] >= level_six[1]
            or kind == 'lifetime'
            and stats.get(rule['key'], 0) >= rule['min']
            or kind == 'lifetime_all'
            and all(stats.get(key, 0) >= need for key, need in rule['keys'].items())
            or kind == 'duelists'
            and duelists >= rule['min']
            or kind == 'duelists_level'
            and _duelists_at(profile, rule['level']) >= rule['min']
            or kind == 'mark'
            and rule['key'] in marks
            or kind == 'shadow_betting'
            and (profile.get('shadow_betting_stats') or {}).get(rule['key'], 0) >= rule['min']
            or kind == 'run'
            and run_flags.get(rule['key'])
            # Mods' sleeves (sleeves.json, 2026-12-09): a mod counter, a number the game keeps, or any achievement.
            or kind == 'mod'
            and _number(profile.get('mod:' + rule['key'])) >= rule['min']
            or kind == 'profile'
            and _number(profile.get(rule['key'])) >= rule['min']
            or kind == 'achievement'
            and _achievement_done(profile, rule['id'], found)
        ):
            earned.add(sleeve['id'])
    profile['sleeves_earned'] = sorted(earned)
    return sorted(earned - before)


def observe(profile, run):
    """Credits what this run has counted so far to profile['sleeve_stats'] (only the part not yet credited) and then
    evaluates the sleeves; newly earned ones go to run['sleeves_new'] for the end-of-run screen."""
    stats = profile.setdefault('sleeve_stats', {})
    credited = run.setdefault('sleeve_credited', {})
    totals = dict(run.get('sleeve_totals', {}))
    totals['coins'] = int(run.get('stats', {}).get('coins_earned', 0) or 0)
    totals['rerolls'] = int(run.get('sleeve_rerolls', 0) or 0)
    totals['relicFusions'] = int(run.get('sleeve_relic_fusions', 0) or 0)
    # Run-level counts that are only known at the end: a won Tag run, a won run on Challenge Level -1.
    totals['tagWins'] = int(
        run.get('stage') == 'complete' and not run.get('secret_challenge') and run.get('history_mode') == 'tag'
    )
    totals['levelMinusOneWins'] = int(
        run.get('stage') == 'complete' and not run.get('secret_challenge') and run.get('challenge_level') == -1
    )
    # credited is the watermark: what of each total is already in the profile, so repeat calls never double count.
    for key, value in totals.items():
        delta = value - credited.get(key, 0)
        if delta > 0:
            stats[key] = stats.get(key, 0) + delta
            credited[key] = value
    added = evaluate(profile, run)
    if added:
        run['sleeves_new'] = sorted(set(run.get('sleeves_new', [])) | set(added))


def mark(profile, key):
    """The tutorial and Draft Duel wins happen outside a run; the client reports them."""
    if key not in MARKS:
        raise ValueError('Unknown sleeve mark.')
    profile['sleeve_marks'] = sorted(set(profile.get('sleeve_marks', [])) | {key})
    return evaluate(profile)


def shadow_betting(profile, stats):
    """Shadow Betting's own save lives on the client (idle-bets-model.js); it reports its totals here. 'lifetime' is the
    money earned across every Shadow Betting run, regresses included (the Solid Gold sleeve, user, 2026-12-01: "making
    100T"). A save that used the debug Infinite money option never reports. Totals only ever rise, so a reset or an
    older linked save never takes a sleeve back."""
    if not isinstance(stats, dict):
        raise ValueError('Bad Shadow Betting stats.')
    kept = profile.setdefault('shadow_betting_stats', {})
    for key in ('lifetime',):
        value = stats.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value < LIFETIME_LIMIT:
            kept[key] = max(kept.get(key, 0), value)
    return evaluate(profile)


def _level_six(profile):
    """(duelists with a Challenge Level 6 win, playable duelists): the Rainbow sleeve needs every one."""
    from content import PLAYABLE_IDS

    levels = profile.get('character_levels', {})
    return sum(int(levels.get(str(i), -1)) >= SLEEVE_LEVEL for i in PLAYABLE_IDS), len(PLAYABLE_IDS)


def _duelists_at(profile, level):
    """Playable duelists with a run won on this Challenge Level or higher (the second Dark Paladin sleeve)."""
    from content import PLAYABLE_IDS

    levels = profile.get('character_levels', {})
    return sum(int(levels.get(str(i), -1)) >= level for i in PLAYABLE_IDS)


def _slug(name):
    # File name of a duelist's sleeve image: lowercase letters and digits joined by '-' (accents removed).
    import re, unicodedata

    return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', str(name).lower())).strip('-')


def _number(value):
    """A profile value as a number: lists (won_as...) count their entries."""
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, (list, tuple, set, dict)):
        return len(value)
    return 0


def _achievement_done(profile, aid, found):
    """A mod sleeve's "achievement" rule: a mod achievement (its own id, or mod:<mod>:<id>) or one of the game's
    (character:<i>, sleeve:<id>...). found caches the rows for one evaluate()."""
    if 'mod' not in found:
        import mod_hooks

        found['mod'] = {entry['id']: entry for entry in mod_hooks.achievements(profile)}
    rows = found['mod']
    row = rows.get(aid) or next((entry for row_id, entry in rows.items() if row_id.endswith(':' + aid)), None)
    if row is None and ':' in aid:
        if 'game' not in found:
            import achievement_model

            found['game'] = {entry['id']: entry for entry in achievement_model.entries(profile)}
        row = found['game'].get(aid)
    return bool(row and row.get('done'))


# Rule kinds whose progress adds up over runs; the achievements screen shows them as "Across all runs".
CUMULATIVE = ('lifetime', 'lifetime_all', 'duelists', 'duelists_level', 'level6_all', 'mod', 'profile')


def achievements(profile):
    """Every sleeve as an Achievements row (Collection › Achievements): duelist sleeves, then the card-art ones."""
    from content import CHARACTERS, PLAYABLE_IDS

    earned = set(profile.get('sleeves_earned', []))
    stats = profile.get('sleeve_stats', {})
    levels = profile.get('character_levels', {})
    rows = []
    for character_id in PLAYABLE_IDS:
        name = CHARACTERS[character_id]['name']
        done = int(levels.get(str(character_id), -1)) >= SLEEVE_LEVEL
        rows.append(
            dict(
                id=f'sleeve:{character_id}',
                name=name,
                reward='Card sleeve',
                description=f'Win a run on Challenge Level 6 with {name} to unlock this sleeve.',
                value=int(done),
                target=1,
                done=done,
                cumulative=False,
                image=f'sleeves/{_slug(name)}.jpg',
            )
        )
    duelists = len(set(profile.get('won_as', [])))
    for sleeve in SLEEVES:
        rule = sleeve['rule']
        kind = rule['kind']
        # A sleeve everyone starts with is not an achievement.
        if kind == 'default':
            continue
        if kind == 'lifetime':
            value, target = stats.get(rule['key'], 0), rule['min']
        elif kind == 'lifetime_all':
            value, target = (
                sum(min(stats.get(key, 0), need) for key, need in rule['keys'].items()),
                sum(rule['keys'].values()),
            )
        elif kind == 'duelists':
            value, target = duelists, rule['min']
        elif kind == 'level6_all':
            value, target = _level_six(profile)
        elif kind == 'duelists_level':
            value, target = _duelists_at(profile, rule['level']), rule['min']
        elif kind == 'mod':
            value, target = _number(profile.get('mod:' + rule['key'])), rule['min']
        elif kind == 'profile':
            value, target = _number(profile.get(rule['key'])), rule['min']
        else:
            value, target = int(sleeve['id'] in earned), 1
        done = sleeve['id'] in earned or kind in CUMULATIVE and value >= target
        rows.append(
            dict(
                id='sleeve:' + sleeve['id'],
                name=sleeve['art'],
                reward='Card sleeve',
                description=sleeve['text'],
                value=target if done else min(value, target),
                target=target,
                done=done,
                cumulative=kind in CUMULATIVE,
                image=str(sleeve['image'])[ASSETS_PREFIX_LENGTH:]
                if str(sleeve.get('image', '')).startswith('assets/')
                else f"sleeves/cards/{sleeve['id']}.jpg",
            )
        )
    return rows
