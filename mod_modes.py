"""Modes (modes.json in a mod, user 2026-12-09: "Endless/Easy tuning AND creating new modes").

mod-merge.js writes mods/modes.json: [{"mod": name, "data": {...modes.json...}, "lua": {path: text}}] in load order
("lua" holds modes/*.lua and modes/*.py of trusted mods only). modes.json:

  {"easy":    {"name", "description", "heal", "boss_heal", "coin_bonus", "removal": [card names], "curses",
               "skip_shadow", "unlocks", "hidden"},
   "endless": {"final_loop", "attack", "defense", "lp", "curses_per_loop"},
   "modes":   [{"id", "name", "description", "challenge_level", "lp", "coins", "relics", "cards", "heal", "boss_heal",
                "coin_bonus", "curses", "skip_shadow", "unlocks", "endless", "order", "duels", "rules", "blocks",
                "opponent_blocks", "achievements"}]}

Easy and Endless keep their own modules (easy_mode.py, endless.py): their numbers are set from the tuning once content
is loaded, so every place that reads them follows. A new mode is picked beside Normal and Easy when a run starts and is
saved as run['mode'] (the game's Easy keeps run['easy']). mode_of(run) is "normal", "easy" or a mod mode's id; rules,
events and achievements read it with the condition {"mode": "..."}. With no mod on, every function here returns the
game's own behaviour.

Used by mod_hooks.py (loading, rules, routes, the interface), campaign_expansion.py and challenge_levels.py (a run's
heal, curses and coin bonus), and tools/export_mod_maker_data.py (the Mod Maker's Modes page).
"""

import json, re
from pathlib import Path

ROOT = Path(__file__).parent
# A mod mode's id: 2-40 characters, lowercase letters, digits, '-' or '_', starting with a letter or digit.
MODE_ID = re.compile(r'^[a-z0-9][a-z0-9_-]{1,39}$')
# Ids a mod mode may not use: they already mean one of the game's own modes or run types.
RESERVED = ('normal', 'easy', 'endless', 'tag', 'solo', 'draft', 'sandbox')
# The fields a mod may set in modes.json for "easy", "endless" and each entry of "modes" (anything else is refused,
# except keys starting with '_', which are free for notes).
EASY_KEYS = (
    'name',
    'description',
    'heal',
    'boss_heal',
    'coin_bonus',
    'removal',
    'curses',
    'skip_shadow',
    'unlocks',
    'hidden',
)
ENDLESS_KEYS = ('final_loop', 'attack', 'defense', 'lp', 'curses_per_loop')
MODE_KEYS = (
    'id',
    'name',
    'description',
    'challenge_level',
    'lp',
    'coins',
    'relics',
    'cards',
    'heal',
    'boss_heal',
    'coin_bonus',
    'curses',
    'skip_shadow',
    'unlocks',
    'endless',
    'order',
    'duels',
    'rules',
    'blocks',
    'opponent_blocks',
    'achievements',
)
BOSS_HEAL = 2000  # LP healed after beating a boss unless the mode says otherwise
# What a run without a mode does (the game's own rules); Easy's defaults come from easy_mode.py.
NORMAL = dict(heal=0, boss_heal=BOSS_HEAL, coin_bonus=0, curses=None, skip_shadow=False, unlocks=True, endless=True)
_data = None  # cache of data(): the checked modes.json of all enabled mods, filled on the first call
MAX_CURSES = 10  # most curses a mode's boss, or an Endless loop, may add
MAX_LP_AMOUNT = 100000  # largest LP number a mod may set: a mode's heals, Endless's "lp"
MIN_COIN_BONUS = -100  # coin bonus range of a mode, in percent
MAX_COIN_BONUS = 1000
MAX_NAME_LENGTH = 60  # characters kept of a mode's name
MAX_DESCRIPTION_LENGTH = 600  # characters kept of a mode's description
RUN_DUELS = 9  # duels in one run: "order" names one opponent for each at most
DUELS_PER_BOSS = 3  # every third duel is a boss
DEFAULT_LOOP_CURSES = 3  # curses each Endless loop adds to a boss, unless a mod changes endless.CURSES_PER_LOOP


def _problem(text):
    """Records a mod's mistake once; mod_hooks shows the list to the player instead of crashing the run."""
    import mod_hooks

    if text not in mod_hooks.problems:
        mod_hooks.problems.append(text)


def _int(value, where, lo=None, hi=None):
    """A whole number within lo..hi, else a ValueError naming `where`; true/false and fractions are refused."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise ValueError(f'{where} must be a whole number')
    value = int(value)
    if (lo is not None and value < lo) or (hi is not None and value > hi):
        raise ValueError(f'{where} must be between {lo} and {hi}')
    return value


def _number_spec(value, where):
    """A start value: a number (set to it) or {"add" | "set" | "multiply": n}."""
    if isinstance(value, dict):
        if (
            len(value) != 1
            or next(iter(value)) not in ('add', 'set', 'multiply')
            or not isinstance(next(iter(value.values())), (int, float))
        ):
            raise ValueError(f'{where} is a number or {{"add" | "set" | "multiply": n}}')
        return value
    _int(value, where)
    return {'set': int(value)}


def _curses(value, where):
    """A curse count (0-10) or a list of counts, one for each boss; None keeps the game's own count."""
    if value is None:
        return None
    if isinstance(value, list):
        if not value:
            raise ValueError(f'{where} needs at least one number')
        return [_int(count, where, 0, MAX_CURSES) for count in value]
    return _int(value, where, 0, MAX_CURSES)


def _check_common(spec, where, out):
    """Keys Easy and new modes share."""
    for key in ('heal', 'boss_heal'):
        if key in spec:
            out[key] = _int(spec[key], f'{where} "{key}"', 0, MAX_LP_AMOUNT)
    if 'coin_bonus' in spec:
        out['coin_bonus'] = _int(spec['coin_bonus'], f'{where} "coin_bonus"', MIN_COIN_BONUS, MAX_COIN_BONUS)
    if 'curses' in spec:
        out['curses'] = _curses(spec['curses'], f'{where} "curses"')
    for key in ('skip_shadow', 'unlocks', 'hidden', 'endless'):
        if key in spec:
            if not isinstance(spec[key], bool):
                raise ValueError(f'{where} "{key}" is true or false')
            out[key] = spec[key]
    for key in ('name', 'description'):
        if key in spec:
            if not isinstance(spec[key], str) or (key == 'name' and not spec[key].strip()):
                raise ValueError(f'{where} "{key}" is a text')
            out[key] = spec[key].strip()[: MAX_NAME_LENGTH if key == 'name' else MAX_DESCRIPTION_LENGTH]


def _check_mode(raw, mod, lua):
    """Checks one entry of "modes" and returns the cleaned mode; raises ValueError with a message for the mod author."""
    import mod_hooks, mod_relic_blocks

    mode_id = str(raw.get('id', ''))
    if not MODE_ID.match(mode_id) or mode_id in RESERVED:
        raise ValueError(
            f'a mode needs an "id" of 2-40 lowercase letters, digits, "-" or "_", not {", ".join(RESERVED)} (got "{mode_id}")'
        )
    where = f'the mode "{mode_id}"'
    unknown = [key for key in raw if key not in MODE_KEYS and not str(key).startswith('_')]
    if unknown:
        raise ValueError(f'{where} has unknown fields: {", ".join(map(str, unknown))}')
    if not str(raw.get('name') or '').strip():
        raise ValueError(f'{where} needs a "name"')
    out = dict(id=mode_id, mod=mod, name='', description='')
    _check_common(raw, where, out)
    if raw.get('challenge_level') is not None:
        out['challenge_level'] = _int(raw['challenge_level'], f'{where} "challenge_level"', -1, 99)
    for key in ('lp', 'coins'):
        if key in raw:
            out[key] = _number_spec(raw[key], f'{where} "{key}"')
    for key in ('relics', 'cards', 'order', 'rules', 'blocks', 'opponent_blocks', 'achievements'):
        if key in raw:
            if not isinstance(raw[key], list):
                raise ValueError(f'{where} "{key}" is a list')
            out[key] = list(raw[key])
    if 'duels' in raw:
        if not isinstance(raw['duels'], dict):
            raise ValueError(f'{where} "duels" is {{"<duel 1-9 or boss>": {{"opponents" | "add" | "remove"}}}}')
        out['duels'] = {
            str(duel): plan
            for duel, plan in raw['duels'].items()
            if not str(duel).startswith('_') and isinstance(plan, dict)
        }
    if len(out.get('order', [])) > RUN_DUELS:
        raise ValueError(f'{where} "order" names at most 9 opponents (one per duel)')
    for key in ('blocks', 'opponent_blocks'):
        if out.get(key):
            mod_relic_blocks.check(out[key])
    if out.get('opponent_blocks'):
        whens = {entry['when']['k'] for entry in mod_relic_blocks.normalize(out['opponent_blocks'])}
        if whens & mod_relic_blocks.CAMPAIGN_WHENS or mod_relic_blocks.passives(out['opponent_blocks']):
            raise ValueError(f'{where} "opponent_blocks" take duel blocks only')
    # Each rule only fires in this mode: its condition gets {"mode": id} added below.
    rules = []
    for rule in out.get('rules', []):
        if not isinstance(rule, dict) or rule.get('when') not in mod_hooks.WHENS:
            raise ValueError(
                f'{where} has a rule with the unknown "when" "{rule.get("when") if isinstance(rule, dict) else rule}"'
            )
        do = rule.get('do') if isinstance(rule.get('do'), dict) else {}
        rule = dict(rule, mod=mod, lua_text=lua.get(do.get('lua')), py_text=lua.get(do.get('python')))
        for key, text, name in (('lua', 'lua_text', 'Lua'), ('python', 'py_text', 'Python')):
            if do.get(key) and rule[text] is None:
                _problem(
                    f'{mod}: the rule {name} {do[key]} of the mode "{mode_id}" is missing, or the mod is not trusted'
                )
        rule['if'] = {**(rule.get('if') or {}), 'mode': mode_id}
        rules.append(rule)
    out['rules'] = rules
    for row in out.get('achievements', []):
        if not isinstance(row, dict) or not row.get('name'):
            raise ValueError(f'{where} has an achievement without a "name"')
    return out


def data():
    """The merged modes.json of every enabled mod (later mods win key by key; a mode with the same id is replaced)."""
    global _data
    if _data is not None:
        return _data
    _data = dict(easy={}, endless={}, modes={})
    import mod_hooks

    path = ROOT / 'mods/modes.json'
    if not mod_hooks.enabled() or not path.exists():
        return _data
    for entry in json.loads(path.read_text(encoding='utf8')):
        mod, raw, lua = entry.get('mod', 'A mod'), entry.get('data') or {}, entry.get('lua') or {}
        if not isinstance(raw, dict):
            _problem(f'{mod}: modes.json is not a JSON object')
            continue
        try:
            easy = raw.get('easy')
            if easy is not None:
                if not isinstance(easy, dict):
                    raise ValueError('"easy" is an object of Easy mode settings')
                unknown = [key for key in easy if key not in EASY_KEYS and not str(key).startswith('_')]
                if unknown:
                    raise ValueError(f'"easy" has unknown fields: {", ".join(map(str, unknown))}')
                out = {}
                _check_common(easy, 'Easy mode', out)
                if 'removal' in easy:
                    names = easy['removal']
                    if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
                        raise ValueError('Easy mode "removal" is a list of card names')
                    mod_hooks._check_cards(names, 'Easy mode "removal"')
                    out['removal'] = list(names)
                _data['easy'].update(out)
            endless = raw.get('endless')
            if endless is not None:
                if not isinstance(endless, dict):
                    raise ValueError('"endless" is an object of Endless Mode settings')
                unknown = [key for key in endless if key not in ENDLESS_KEYS and not str(key).startswith('_')]
                if unknown:
                    raise ValueError(f'"endless" has unknown fields: {", ".join(map(str, unknown))}')
                limits = dict(
                    final_loop=(1, 999),
                    attack=(0, 10000),
                    defense=(0, 10000),
                    lp=(0, MAX_LP_AMOUNT),
                    curses_per_loop=(0, MAX_CURSES),
                )
                _data['endless'].update(
                    {
                        key: _int(endless[key], f'Endless "{key}"', *limits[key])
                        for key in ENDLESS_KEYS
                        if key in endless
                    }
                )
        except (ValueError, TypeError) as error:
            _problem(f'{mod}: {error}')
        for item in raw.get('modes') or []:
            try:
                if not isinstance(item, dict):
                    raise ValueError('each entry of "modes" is an object')
                spec = _check_mode(item, mod, lua)
                _data['modes'][spec['id']] = spec
            except (ValueError, TypeError, KeyError) as error:
                _problem(f'{mod}: {error}')
    return _data


# ---- Tuning Easy and Endless (called from mod_hooks.content_loaded) -------------------------------------------------
_EASY_TEXT = None


def easy_description(t):
    """Easy's text from its numbers (easy_mode.DESCRIPTION's wording, so the unchanged text keeps its translations)."""
    parts = []
    curses = t.get('curses', 0)
    parts.append('No boss curses.' if curses in (0, None) or curses == [0] else 'Bosses bring fewer curses.')
    heal = t.get('heal', 2000)
    if heal:
        parts.append(f'Heal {heal:,} LP after every duel (up to 8,000 LP).')
    bonus = t.get('coin_bonus', 25)
    if bonus > 0:
        parts.append(f'{bonus}% more coins.')
    elif bonus < 0:
        parts.append(f'{-bonus}% fewer coins.')
    if t.get('skip_shadow', True):
        parts.append('Shadow relics can be skipped.')
    removal = len(t.get('removal', ()))
    if removal:
        parts.append(f'Starts with {removal} removal card{"s" if removal != 1 else ""}.')
    parts.append(
        'Easy runs earn no achievements or unlocks.'
        if not t.get('unlocks', False)
        else 'Easy runs count for achievements.'
    )
    return ' '.join(parts)


def content_loaded():
    """Sets easy_mode.py's and endless.py's numbers from the mods' tuning."""
    merged = data()
    import easy_mode, endless

    global _EASY_TEXT
    if _EASY_TEXT is None:
        _EASY_TEXT = easy_mode.DESCRIPTION
    easy = merged['easy']
    if easy:
        if 'heal' in easy:
            easy_mode.HEAL = easy['heal']
        if 'coin_bonus' in easy:
            easy_mode.COIN_BONUS = easy['coin_bonus']
        if 'removal' in easy:
            easy_mode.REMOVAL = tuple(easy['removal'])
        if 'name' in easy:
            easy_mode.NAME = easy['name']
        numbers = dict(
            heal=easy_mode.HEAL,
            coin_bonus=easy_mode.COIN_BONUS,
            removal=easy_mode.REMOVAL,
            curses=easy.get('curses', 0),
            skip_shadow=easy.get('skip_shadow', True),
            unlocks=easy.get('unlocks', False),
        )
        tuned = any(key in easy for key in ('heal', 'coin_bonus', 'removal', 'curses', 'skip_shadow', 'unlocks'))
        easy_mode.DESCRIPTION = easy.get('description') or (easy_description(numbers) if tuned else _EASY_TEXT)
    endless_tuning = merged['endless']
    if 'final_loop' in endless_tuning:
        endless.FINAL_LOOP = endless_tuning['final_loop']
    for key in ('attack', 'defense', 'lp'):
        if key in endless_tuning:
            endless.LOOP[key] = endless_tuning[key]  # the same dict passives.py imported
    if 'curses_per_loop' in endless_tuning:
        endless.CURSES_PER_LOOP = endless_tuning['curses_per_loop']


# ---- The run's mode ---------------------------------------------------------------------------------------------------
def mode_of(run):
    """ "normal", "easy" or a mod mode's id for this run (the game's Easy keeps run['easy'] instead of run['mode'])."""
    return (run or {}).get('mode') or ('easy' if (run or {}).get('easy') else 'normal')


def spec(run_or_id):
    """The checked spec of a mod mode given a run or a mode id; None for Normal, Easy or an unknown id."""
    mid = run_or_id if isinstance(run_or_id, str) else (run_or_id or {}).get('mode')
    return data()['modes'].get(mid) if mid else None


def modes():
    """All mod modes by id."""
    return data()['modes']


def setting(run, key):
    """One setting of the run's mode: a mod mode's own value, Easy's tuning, or the game's."""
    mode_spec = spec(run)
    if mode_spec:
        return mode_spec.get(key, NORMAL[key])
    if (run or {}).get('easy'):
        import easy_mode

        defaults = dict(
            heal=easy_mode.HEAL,
            boss_heal=BOSS_HEAL,
            coin_bonus=easy_mode.COIN_BONUS,
            curses=0,
            skip_shadow=True,
            unlocks=False,
            endless=True,
        )
        return data()['easy'].get(key, defaults[key])
    return NORMAL[key]


def matches(cond, run):
    """The rule condition {"mode": "id" | ["id", ...]}: "normal", "easy" or a mod mode's id."""
    wanted = cond if isinstance(cond, list) else [cond]
    return mode_of(run) in [str(mode_id) for mode_id in wanted]


def check_new(mode):
    """new_run: the mode the player picked (None, "normal", "easy" or a mod mode's id). Returns (easy, mode id or None)."""
    if mode in (None, '', 'normal'):
        return False, None
    if mode == 'easy':
        return True, None
    if mode not in modes():
        raise ValueError('This mode is not available. Turn its mod on again or start a normal run.')
    return False, mode


def fixed_level(mode, level):
    """The Challenge Level a mode forces ("challenge_level"), or `level` when it sets none."""
    mode_spec = spec(mode)
    return mode_spec['challenge_level'] if mode_spec and mode_spec.get('challenge_level') is not None else level


def _resolve_card(g, ref, where):
    """A card id from a mod's reference (id number or card name); ValueError if the card does not exist."""
    card = g.BY_ID.get(int(ref)) if isinstance(ref, int) or str(ref).isdigit() else g.BY_NAME.get(str(ref))
    if not card:
        raise ValueError(f'{where} names the card {ref}, which does not exist')
    return card['id']


def start(r, mode, g, fits=lambda run, cid: True, fixed=False):
    """new_run, before mod rules: a mod mode's starting LP, coins, relics and cards (cards join the pool, and the deck while
    it has room for another copy, like Easy's removal cards)."""
    mode_spec = spec(mode)
    if not mode_spec:
        return r
    r['mode'] = mode_spec['id']
    import mod_hooks, content

    if 'lp' in mode_spec:
        r['lp'] = max(1, int(mod_hooks._apply(r['lp'], mode_spec['lp'])))
    if 'coins' in mode_spec:
        r['gold'] = max(0, int(mod_hooks._apply(r['gold'], mode_spec['coins'])))
    for key in mode_spec.get('relics', []):
        if key in content.ARTIFACTS and key not in r['artifacts']:
            r['artifacts'].append(key)
        elif key not in content.ARTIFACTS:
            _problem(
                f'{mode_spec["mod"]}: the mode "{mode_spec["id"]}" starts with the relic "{key}", which does not exist'
            )
    # fixed: Copycat and the Dueling Engine rebuild their decks, so the cards only join the pool
    for ref in mode_spec.get('cards', []):
        try:
            cid = _resolve_card(g, ref, f'the mode "{mode_spec["id"]}"')
        except ValueError as error:
            _problem(f'{mode_spec["mod"]}: {error}')
            continue
        in_deck = not fixed and fits(r, cid)
        r['pool'].append(cid)
        if in_deck:
            r['selected'].append(len(r['pool']) - 1)
    return r


# ---- What the mode changes in a run ------------------------------------------------------------------------------------
def after_duel_heal(run, boss):
    """LP healed after a won duel before relics (campaign finish_duel): a boss's 2,000, or the mode's heal after every duel."""
    return max(int(setting(run, 'boss_heal')) if boss else 0, int(setting(run, 'heal') or 0))


def coin_bonus(run):
    """Payout lines of a mod mode's coin bonus (Easy has its own line: easy_mode.BONUS_LINE)."""
    mode_spec = spec(run)
    if not mode_spec or not mode_spec.get('coin_bonus'):
        return []
    return [(mode_spec['name'], int(mode_spec['coin_bonus']))]


def curse_count(run, default, rd=None):
    """How many curses a boss brings: the game's count, or the mode's ("curses": n, or a list for the 1st, 2nd and 3rd
    boss). Endless loops add their curses per loop to a mode's count above 0."""
    value = setting(run, 'curses')
    if value is None:
        return default
    rd = int(run.get('round', 0) if rd is None else rd)
    count = value[min(len(value) - 1, rd // DUELS_PER_BOSS)] if isinstance(value, list) else value
    if not count:
        return 0
    return int(count) + loop_curses(run)


def loop_curses(run):
    """The curses Endless loops add to each boss (3 per loop, or endless.curses_per_loop of a mod)."""
    import endless

    return getattr(endless, 'CURSES_PER_LOOP', DEFAULT_LOOP_CURSES) * int(run.get('loop', 0) or 0)


def suppress(run):
    """challenge_levels.suppress: a run whose mode brings no curses (Easy by default) has none, old saves too."""
    if not run or curse_count(run, 1) != 0:
        return run
    run.update(curses=[], boss_curse=None, route_curses={})
    plan = run.get('next_boss')
    if isinstance(plan, dict):
        plan['curses'] = []
        plan.pop('variants', None)
    return run


def skip_shadow(run):
    """Whether the player may skip the shadow relic offered after a boss."""
    return bool(setting(run, 'skip_shadow'))


def no_progress(run):
    """True when the run earns no achievements or unlocks (Easy unless tuned, a mod mode with "unlocks": false)."""
    return not setting(run, 'unlocks')


def endless_allowed(run):
    """Whether the run may start Endless Mode (endless.challenge refuses it otherwise)."""
    return bool(setting(run, 'endless'))


def count_run(run, won):
    """mod_hooks.run_ended: every mod mode counts its runs and wins (profile "mod:mode_<id>_runs" / "_wins")."""
    mode_spec = spec(run)
    if not mode_spec:
        return
    counts = run.setdefault('mod_counts', {})
    for name in [f'mode_{mode_spec["id"]}_runs'] + ([f'mode_{mode_spec["id"]}_wins'] if won else []):
        counts[name] = counts.get(name, 0) + 1


def counters_only(run, won):
    """update_profile of a run that earns no achievements: a mod mode's own counters (and its mods' run_won / run_lost
    counters) still go into the profile, so the mode's own achievements can count them. Easy runs touch nothing."""
    if not spec(run):
        return
    import storage, mod_hooks

    p = storage.profile()
    mod_hooks.run_ended(run, p, won)
    storage.write(storage.ROOT / 'profile.json', p)


def fixed_order(run):
    """True when the mode names this duel's opponent ("order"): route_choices then offers no others."""
    mode_spec = spec(run)
    if not mode_spec or not mode_spec.get('order'):
        return False
    rd = int(run.get('round', 0))
    return rd < len(mode_spec['order']) and mode_spec['order'][rd] is not None


def route_override(run, choices, boss):
    """mod_hooks.route_override: the mode's "duels" (run.json's format) and "order" (one opponent per duel)."""
    mode_spec = spec(run)
    if not mode_spec:
        return choices
    import mod_hooks

    duel = str(int(run.get('round', 0)) + 1)
    for key in (['boss'] if boss else []) + [duel]:
        if key in mode_spec.get('duels', {}):
            choices = mod_hooks._route_spec(mode_spec['duels'][key], choices)
    if fixed_order(run):
        ref = mode_spec['order'][int(run.get('round', 0))]
        refs = ref if isinstance(ref, list) else [ref]
        picked = [opponent for opponent in (mod_hooks._ref_id(item) for item in refs) if opponent is not None]
        if picked:
            choices = picked
    return choices


# ---- Rules, blocks and achievements (mod_hooks._rule_files, _level_blocks, duel_lua) --------------------------------
def add_rules(rules):
    """Called at the end of mod_hooks._rule_files: each mode's rules (with "if": {"mode": id}) and achievements join the
    mods' own; a mode's player blocks with shop or after-duel effects turn on mod_hooks.LEVEL_PASSIVES."""
    import mod_hooks, mod_relic_blocks

    for mode_spec in modes().values():
        rules['rules'].extend(mode_spec['rules'])
        for row in mode_spec.get('achievements', []):
            rules['achievements'].append(dict(row, mod=mode_spec['mod']))
        if any(
            entry['when']['k'] in mod_relic_blocks.CAMPAIGN_WHENS or mod_relic_blocks.passives([entry])
            for entry in mod_relic_blocks.normalize(mode_spec.get('blocks') or [])
        ):
            mod_hooks.LEVEL_PASSIVES = True


def player_blocks(run):
    """The mode's "blocks" (effect blocks for the player) as a list for the duel setup, empty without a mode."""
    mode_spec = spec(run)
    return [mode_spec['blocks']] if mode_spec and mode_spec.get('blocks') else []


def duel_lua(run):
    """Lua text for the mode's player and opponent blocks (owner 0 = player, 1 = opponent) added to the duel."""
    mode_spec = spec(run)
    if not mode_spec:
        return []
    import mod_relic_blocks

    return [
        f'-- mod mode {mode_spec["id"]} ({mode_spec["mod"]}), {who}\n' + mod_relic_blocks.lua(mode_spec[key], owner)
        for key, owner, who in (('blocks', 0, 'player'), ('opponent_blocks', 1, 'opponent'))
        if mode_spec.get(key)
    ]


# ---- The interface ------------------------------------------------------------------------------------------------------
def modifier_rows(run):
    """challenge_levels.active_modifiers: a mod mode's row beside the curses and levels."""
    mode_spec = spec(run)
    return (
        [dict(kind='mode', key=mode_spec['id'], name=mode_spec['name'], description=mode_spec.get('description') or '')]
        if mode_spec
        else []
    )


def defaults():
    """The game's own Easy and Endless numbers, for the Mod Maker's Modes page (tools/export_mod_maker_data.py)."""
    import easy_mode, endless

    return dict(
        easy=dict(
            name='Easy mode',
            heal=easy_mode.HEAL,
            boss_heal=BOSS_HEAL,
            coin_bonus=easy_mode.COIN_BONUS,
            removal=list(easy_mode.REMOVAL),
            curses=0,
            skip_shadow=True,
            unlocks=False,
        ),
        endless=dict(
            final_loop=endless.FINAL_LOOP,
            attack=endless.LOOP.get('attack', 100),
            defense=endless.LOOP.get('defense', 100),
            lp=endless.LOOP.get('lp', 2000),
            curses_per_loop=endless.CURSES_PER_LOOP,
        ),
        normal=dict(NORMAL),
        reserved=list(RESERVED),
    )


def ui():
    """content.modModes (mod_hooks.ui_content_json): what the New run window, the run end and Tag show."""
    import easy_mode, endless

    merged = data()
    return dict(
        easy=dict(
            name=easy_mode.NAME,
            description=easy_mode.DESCRIPTION,
            hidden=bool(merged['easy'].get('hidden')),
            unlocks=bool(merged['easy'].get('unlocks', False)),
            skip_shadow=bool(merged['easy'].get('skip_shadow', True)),
            changed=bool(merged['easy']),
        ),
        endless=dict(
            final_loop=endless.FINAL_LOOP,
            attack=endless.LOOP.get('attack', 100),
            defense=endless.LOOP.get('defense', 100),
            lp=endless.LOOP.get('lp', 2000),
            curses_per_loop=getattr(endless, 'CURSES_PER_LOOP', DEFAULT_LOOP_CURSES),
        ),
        modes=[
            dict(
                id=mode_spec['id'],
                name=mode_spec['name'],
                description=mode_spec.get('description', ''),
                challenge_level=mode_spec.get('challenge_level'),
                unlocks=bool(mode_spec.get('unlocks', True)),
                endless=bool(mode_spec.get('endless', True)),
                skip_shadow=bool(mode_spec.get('skip_shadow', False)),
                mod=mode_spec['mod'],
            )
            for mode_spec in merged['modes'].values()
        ],
    )
