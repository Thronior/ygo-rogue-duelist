"""Mod events that give things, more moments, more conditions, mod options and boss curses (user 2026-12-09, Mod Maker
batch 2, items 6, 12, 13, 14 and 17). Everything here is data from mods; with no mod on, every call returns at once.

mod-merge.js (mod-events-merge.js) writes for Python:
  mods/events.json   [{"mod": name, "id", "index": load-order index, "events": [...], "menus": {...}}]
  mods/options.json  {"<mod id>": {"<option id>": value}}   (mod.json "options", set in the game's Mod Manager)

Rewards: an event or a menu button the client runs (android/web/mod-events.js) asks for its reward with the action
'mod-event' (mobile_backend). Only the reference travels ("event:<mod id>:<n>" or "menu:<mod id>:<menu>:<item>" and the
action's index); the reward is read here from the merged mod data, never from the client. Run rules (run.json) give the
same rewards at every moment (apply_rewards).

In-duel events ("on": turn_start, lp_below, card_played, monster_destroyed) are written as Lua for the duel (duel_lua,
through mod_hooks.duel_lua and passives.script): the duel engine decides when they happen, so replays and resumed duels
play the same. Each one sends the hint HINT + mod index * 1000 + event index; duel.js turns it into a cue and the client
shows the event's banners, bubbles, sounds and pictures. Their duel effects (lp, atk, def, draw, blocks) are in the Lua.
"""

import json, random, traceback
from pathlib import Path

ROOT = Path(__file__).parent
# Base of the duel hints a mod event sends (HINT + mod index * EVENTS_PER_MOD + event index); duel.js reads this range, so the
# number must not change. At most 1000 events per mod fit in one mod's slice.
HINT = 3800000000000
# The "on" moments that run inside the duel engine (as Lua); the others are run by the client or the campaign.
DUEL_ONS = ('turn_start', 'lp_below', 'card_played', 'monster_destroyed')
# The keys of a "do" that give the player something (apply_rewards handles each); an action with none is only cosmetic.
REWARD_KEYS = (
    'coins',
    'heal',
    'relic',
    'relic_choice',
    'cards',
    'pack',
    'curse',
    'remove_relic',
    'remove_card',
    'random_cards',
    'var',
)
# What a menu button or event action costs (_pay): coins, LP, or cards the player picks ("trade_cards"), with
# "coins_per_card" for each card handed over (user, Dec 11: "a button to the shop that lets them trade cards for money
# or random other cards").
COST_KEYS = ('pay', 'pay_lp', 'trade_cards')
# Keys of an in-duel action (_duel_actions): life points, ATK/DEF boost, cards drawn, and relic-block effects.
DUEL_KEYS = ('lp', 'atk', 'def', 'draw', 'blocks')
USES_PER_TURN = 20  # safety cap: one in-duel event fires at most this often per turn (stops endless trigger loops)
EVENTS_PER_MOD = 1000  # each mod's slice of the hint numbers above HINT
REWARDS_KEPT_EVER = 500  # "once": "ever" rewards the profile remembers (the oldest are forgotten)
REWARDS_KEPT_RUN = 200  # "once": "run" rewards the run remembers
RELIC_CHOICE_MAX = 6  # most relics one "relic_choice" reward offers
RANDOM_CARDS_MAX = 30  # most cards one "random_cards" reward gives (per traded card with "per_card")
EVENT_DRAW_MAX = 5  # most cards one in-duel event action draws
# Caches of the mods' files, filled on first use (the mod list does not change while the game runs).
_events = None
_options = None
_variables = None
_depth = 0  # how deep apply_rewards is inside a pack_opened rule (see the guard there)


def _read(name, default):
    """A JSON file written by the mod merger in the mods/ folder, or `default` when missing or broken."""
    path = ROOT / 'mods' / name
    try:
        return json.loads(path.read_text(encoding='utf8')) if path.exists() else default
    except (OSError, ValueError):
        return default


def _problem(text):
    """Adds a message (once) to the mod problem list the player sees in the Mods window."""
    import mod_hooks

    if text not in mod_hooks.problems:
        mod_hooks.problems.append(text)


def events_files():
    """All mods' event entries (mods/events.json); empty when no mod is on."""
    global _events
    if _events is None:
        import mod_hooks

        _events = _read('events.json', []) if mod_hooks.enabled() else []
    return _events


# ---- Mod options (mod.json "options") -------------------------------------------------------------------------------
def options():
    """{mod id: {option id: value}} as the player set them in the Mod Manager."""
    global _options
    if _options is None:
        import mod_hooks

        _options = _read('options.json', {}) if mod_hooks.enabled() else {}
    return _options


# ---- Variables (mod.json "variables"; 电狗 on Discord, Dec 11: "variables for the modmaker") -------------------------
# Numbers a mod keeps: this run's in run['mod_vars'], kept ones ("keep": true) in the profile's mod_vars, both keyed
# "<mod id>:<name>". Undeclared names are this run's, starting at 0. android/web/mod-options.js reads the same values.
def variables():
    global _variables
    if _variables is None:
        import mod_hooks

        _variables = _read('variables.json', {}) if mod_hooks.enabled() else {}
    return _variables


def _var_spec(mod, name):
    """The mod's declaration of variable `name` (its mod.json "variables" row), or {} when it is undeclared."""
    return next((row for row in variables().get(_mod_id(mod), []) if row.get('id') == name), {})


def var_value(run, mod, name, profile=None):
    """A mod variable's value: from the profile if declared "keep", else from the run; its "start" (or 0) if unset."""
    spec, key = _var_spec(mod, name), f'{_mod_id(mod)}:{name}'
    if spec.get('keep'):
        if profile is None:
            import storage

            profile = storage.profile()
        store = profile.get('mod_vars') or {}
    else:
        store = (run or {}).get('mod_vars') or {}
    value = store.get(key)
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else spec.get('start', 0)


def change_vars(run, mod, specs):
    """{"name", "set": n} or {"name", "add": n} (or a list): changes the mod's variables, kept within the declared min and
    max. Returns {name: new value}."""
    import storage

    changed, profile = {}, None
    for spec in specs if isinstance(specs, list) else [specs]:
        name = str((spec or {}).get('name', '')) if isinstance(spec, dict) else ''
        if not name:
            continue
        declaration = _var_spec(mod, name)
        if declaration.get('keep') and profile is None:
            profile = storage.profile()
        old = var_value(run, mod, name, profile)
        try:
            new = float(spec['set']) if 'set' in spec else old + float(spec.get('add', 0))
        except (TypeError, ValueError):
            continue
        if 'max' in declaration:
            new = min(new, declaration['max'])
        if 'min' in declaration:
            new = max(new, declaration['min'])
        new = int(new) if float(new).is_integer() else round(new, 4)
        store = profile.setdefault('mod_vars', {}) if declaration.get('keep') else run.setdefault('mod_vars', {})
        store[f'{_mod_id(mod)}:{name}'] = new
        changed[name] = new
    if profile is not None:
        storage.write(storage.ROOT / 'profile.json', profile)
    return changed


def _mod_id(mod):
    """A mod's id from its id or its name (mods/rules.json names mods by their name)."""
    import mod_hooks

    for entry in mod_hooks.enabled():
        if mod in (entry.get('id'), entry.get('name')):
            return entry.get('id')
    return mod


def option_value(mod, option):
    """One mod option's current value, or None when it was never set."""
    return options().get(_mod_id(mod), {}).get(str(option))


# ---- Conditions (item 14) -------------------------------------------------------------------------------------------
def _number(spec, value):
    """Matches a number against a condition: {min, max} range, a list of allowed values, or one exact value."""
    if isinstance(spec, dict):
        return spec.get('min', value) <= value <= spec.get('max', value)
    if isinstance(spec, list):
        return value in spec
    return value == spec


def _deck(run):
    """Card ids of the run's deck: run['selected'] holds indexes into the card pool, run['pool']."""
    pool = run.get('pool') or []
    return [pool[i] for i in run.get('selected') or [] if 0 <= i < len(pool)]


def _achievement_done(ref, profile):
    """Whether the achievement with this id (or a mod's "<mod>:<id>") is done; mods' achievements are looked up first."""
    import mod_hooks

    ref = str(ref)
    rows = mod_hooks.achievements(profile)
    if not any(row['id'] == ref or row['id'].endswith(':' + ref) for row in rows):
        import achievement_model

        rows = achievement_model.entries(profile)
    return any(row.get('done') for row in rows if row['id'] == ref or row['id'].endswith(':' + ref))


def holds(cond, run, mod=None):
    """The conditions mod_hooks._holds does not know: card, deck_card, coins, lp, deck_size, easy, counter, achievement,
    option, var. All must hold."""
    if not cond:
        return True
    if 'card' in cond:
        pool = run.get('pool') or []
        if not all(
            int(card_id) in pool for card_id in (cond['card'] if isinstance(cond['card'], list) else [cond['card']])
        ):
            return False
    if 'deck_card' in cond:
        deck = _deck(run)
        if not all(
            int(card_id) in deck
            for card_id in (cond['deck_card'] if isinstance(cond['deck_card'], list) else [cond['deck_card']])
        ):
            return False
    for key, value in (
        ('coins', lambda: int(run.get('gold') or 0)),
        ('lp', lambda: int(run.get('lp') or 0)),
        ('deck_size', lambda: len(run.get('selected') or [])),
    ):
        if key in cond and not _number(cond[key], value()):
            return False
    if 'easy' in cond and bool(cond['easy']) != bool(run.get('easy')):
        return False
    if 'counter' in cond or 'achievement' in cond:
        import storage

        profile = storage.profile()
        if 'counter' in cond:
            spec = cond['counter'] if isinstance(cond['counter'], dict) else {'name': cond['counter'], 'min': 1}
            name = str(spec.get('name', ''))
            # A mod counter is the profile's lifetime count (key 'mod:<name>') plus this run's own count (run['mod_counts']).
            value = int(profile.get('mod:' + name, 0) or 0) + int((run.get('mod_counts') or {}).get(name, 0))
            if not _number({k: v for k, v in spec.items() if k in ('min', 'max')} or {'min': 1}, value):
                return False
        if 'achievement' in cond and not _achievement_done(cond['achievement'], profile):
            return False
    if 'var' in cond:
        for spec in cond['var'] if isinstance(cond['var'], list) else [cond['var']]:
            if not isinstance(spec, dict):
                return False
            value = var_value(run, spec.get('mod') or mod or '', str(spec.get('name', '')))
            if 'is' in spec and value != spec['is']:
                return False
            if ('min' in spec or 'max' in spec) and not _number(
                {k: spec[k] for k in ('min', 'max') if k in spec}, value
            ):
                return False
    if 'option' in cond:
        for spec in cond['option'] if isinstance(cond['option'], list) else [cond['option']]:
            if not isinstance(spec, dict):
                return False
            value = option_value(spec.get('mod') or mod or '', spec.get('id'))
            if 'is' in spec and value != spec['is']:
                return False
            if ('min' in spec or 'max' in spec) and not (
                isinstance(value, (int, float)) and _number({k: spec[k] for k in ('min', 'max') if k in spec}, value)
            ):
                return False
    return True


# ---- Rewards (item 12) ----------------------------------------------------------------------------------------------
def _boss_round(run):
    import boss_preview

    duel_round = int(run.get('round', 0)) + (1 if run.get('stage') == 'duel' else 0)
    return boss_preview.boss_round(duel_round)


def _remove_card(run, cid):
    """Takes one copy of a card out of the card pool: a copy outside the deck first. The deck and the misprints keep
    pointing at the same cards (they hold pool indexes)."""
    pool = run.get('pool') or []
    copies = [index for index, card in enumerate(pool) if card == cid]
    if not copies:
        return False
    selected = set(run.get('selected') or [])
    spare = [index for index in copies if index not in selected]
    index = (spare or copies)[-1]
    pool.pop(index)
    run['selected'] = [j - (j > index) for j in run.get('selected') or [] if j != index]
    if run.get('card_mods'):
        run['card_mods'] = {str(int(k) - (int(k) > index)): v for k, v in run['card_mods'].items() if int(k) != index}
    return True


def _list(value):
    """Mod data may give one value or a list: always a list."""
    return value if isinstance(value, list) else [value]


def apply_rewards(run, do, rng=None, skip=(), mod='', traded=()):
    """Applies the reward keys of a "do" (event action or rule) to the run. Returns what the client shows:
    {"pack": id, "cards": [...]} for an opened pack, {"relic_choice": True} when a relic choice waits."""
    import content

    rng = rng or random
    out = {}
    if not isinstance(do, dict):
        return out
    if do.get('var') and 'var' not in skip:
        out['vars'] = change_vars(run, mod, do['var'])
    if 'coins' in do and 'coins' not in skip:
        import mod_hooks

        run['gold'] = max(0, int(mod_hooks._apply(int(run.get('gold') or 0), do['coins'])))
    if 'heal' in do and 'heal' not in skip:
        amount = int(do['heal'])
        run['lp'] = int(run.get('lp') or 0) + amount if amount >= 0 else max(1, int(run.get('lp') or 0) + amount)
    # challenge_level -1 is Easy mode, which gives no relics, so relic rewards are skipped there.
    if run.get('challenge_level') != -1:
        import campaign as g

        for key in [k for name in ('relic', 'relics') if name in do and name not in skip for k in _list(do[name])]:
            if key in content.ARTIFACTS and key not in run.get('artifacts', []):
                run['pool'] = list(run.get('pool') or []) + list(g.acquire_relic(run, key, rng) or [])
            elif key not in content.ARTIFACTS:
                _problem(f'{mod}: there is no relic "{key}" to give')
        if do.get('relic_choice') and 'relic_choice' not in skip:
            options = [
                k for k in _list(do['relic_choice']) if k in content.ARTIFACTS and k not in run.get('artifacts', [])
            ]
            if options and not (run.get('relic_offer') or {}).get('options'):
                run['relic_offer'] = dict(
                    options=options[:RELIC_CHOICE_MAX],
                    rerolls_left=0,
                    title=str(do.get('title') or 'Choose a relic')[:60],
                )
                out['relic_choice'] = True
    for key in _list(do.get('remove_relic', [])) if 'remove_relic' not in skip else []:
        if key in run.get('artifacts', []):
            run['artifacts'].remove(key)
    if 'cards' in do and 'cards' not in skip:
        import campaign as g

        cards = [int(c) for c in _list(do['cards']) if int(c) in g.BY_ID]
        run['pool'] = list(run.get('pool') or []) + cards
        out.setdefault('cards', []).extend(cards)
    if do.get('coins_per_card') and traded:
        run['gold'] = max(0, int(run.get('gold') or 0) + int(do['coins_per_card']) * len(traded))
    pick = do.get('random_cards')
    if isinstance(pick, dict) and 'random_cards' not in skip:
        # {"n": 1, "from": [ids], "per_card": true}: random cards (any card without "from"), n for each traded card.
        import campaign as g

        pool = [int(c) for c in _list(pick.get('from', [])) if int(c) in g.BY_ID] or [c['id'] for c in g.CARDS]
        amount = max(0, min(RANDOM_CARDS_MAX, int(pick.get('n', 1)))) * (len(traded) if pick.get('per_card') else 1)
        cards = [rng.choice(pool) for _ in range(amount)]
        run['pool'] = list(run.get('pool') or []) + cards
        out.setdefault('cards', []).extend(cards)
    for cid in _list(do.get('remove_card', [])) if 'remove_card' not in skip else []:
        _remove_card(run, int(cid))
    if do.get('pack') and 'pack' not in skip:
        import campaign as g

        cards = g.open_pack(str(do['pack']), rng)
        run['pool'] = list(run.get('pool') or []) + cards
        out.update(pack=str(do['pack']), cards=out.get('cards', []) + cards)
        # A pack_opened rule that gives a pack would open packs forever: a reward pack's own rules run one level deep.
        global _depth
        if _depth < 1:
            _depth += 1
            try:
                moment(run, 'pack_opened', rng)
            finally:
                _depth -= 1
    if do.get('curse') and 'curse' not in skip:
        curses = [k for k in _list(do['curse']) if k in content.CURSES]
        plan = run.get('mod_boss_curses') or {}
        key = dict(loop=int(run.get('loop') or 0), round=_boss_round(run))
        if {k: plan.get(k) for k in key} != key:
            plan = dict(key, curses=[])
        plan['curses'] = list(dict.fromkeys(plan['curses'] + curses))
        run['mod_boss_curses'] = plan
        out['curses'] = curses
    return out


def trade_allowed(run, rule, index):
    """Can the card at this card pool index be handed over in a "trade_cards" ({"n", "up_to", "from": [ids], "kind":
    "monster" | "spell" | "trap", "from_deck": bool})? Deck cards only with from_deck."""
    import campaign as g

    pool = run.get('pool') or []
    if not 0 <= index < len(pool) or (index in set(run.get('selected') or []) and not rule.get('from_deck')):
        return False
    cid = int(pool[index])
    if rule.get('from') and cid not in {int(c) for c in _list(rule['from'])}:
        return False
    kind = rule.get('kind')
    card_type = int((g.BY_ID.get(cid) or {}).get('data', {}).get('type', 0))
    return not kind or bool(card_type & {'monster': 1, 'spell': 2, 'trap': 4}.get(kind, 0))


def _pay(run, do, picked):
    """Takes what an action costs (COST_KEYS) after checking all of it, so a refused trade costs nothing. Returns the
    card ids handed over."""
    pay, pay_lp = max(0, int(do.get('pay') or 0)), max(0, int(do.get('pay_lp') or 0))
    if pay > int(run.get('gold') or 0):
        raise ValueError(f'This costs {pay} coins.')
    if pay_lp and pay_lp >= int(run.get('lp') or 0):
        raise ValueError(f'This costs {pay_lp} LP.')
    rule, indexes = do.get('trade_cards'), []
    if isinstance(rule, dict):
        count = max(1, int(rule.get('n', 1)))
        try:
            indexes = sorted({int(i) for i in picked or []})
        except (TypeError, ValueError):
            raise ValueError('Pick the cards to trade.')
        if len(indexes) != len(picked or []) or not (
            1 <= len(indexes) <= count if rule.get('up_to') else len(indexes) == count
        ):
            raise ValueError(
                f"Pick {'up to ' if rule.get('up_to') else ''}{count} card{'s' if count != 1 else ''} to trade."
            )
        if not all(trade_allowed(run, rule, i) for i in indexes):
            raise ValueError('One of these cards cannot be traded.')
    run['gold'] = int(run.get('gold') or 0) - pay
    run['lp'] = int(run.get('lp') or 0) - pay_lp
    traded = [int(run['pool'][i]) for i in indexes]
    for i in reversed(indexes):
        _remove_index(run, i)
    return traded


def _remove_index(run, i):
    """One card out of the card pool by its index; the deck and the misprints keep pointing at the same cards."""
    run['pool'].pop(i)
    run['selected'] = [j - (j > i) for j in run.get('selected') or [] if j != i]
    if run.get('card_mods'):
        run['card_mods'] = {str(int(k) - (int(k) > i)): v for k, v in run['card_mods'].items() if int(k) != i}


def _find(ref):
    """(the event or menu item, the mod's entry) for a reference from the client ('event:<mod id>:<n>' or
    'menu:<mod id>:<menu>:<item>'), or (None, None)."""
    parts = str(ref).split(':')
    for entry in events_files():
        if len(parts) >= 3 and parts[1] == entry.get('id'):
            try:
                if parts[0] == 'event' and len(parts) == 3:
                    return entry['events'][int(parts[2])], entry
                if parts[0] == 'menu' and len(parts) == 4:
                    return entry['menus'][parts[2]]['items'][int(parts[3])], entry
            except (KeyError, IndexError, ValueError, TypeError):
                return None, None
    return None, None


def reward(run, value, rng=None):
    """mobile_backend 'mod-event': the reward of one action of a mod event or menu button."""
    if not run:
        raise ValueError('Start a run first.')
    owner, entry = _find((value or {}).get('ref'))
    if owner is None:
        raise ValueError('This mod event does not exist.')
    actions = owner.get('do') if isinstance(owner.get('do'), list) else [owner.get('do')]
    index = int((value or {}).get('action', 0))
    if not 0 <= index < len(actions) or not isinstance(actions[index], dict):
        raise ValueError('This mod event has no such action.')
    action = actions[index]
    if not any(k in action for k in REWARD_KEYS + COST_KEYS + ('coins_per_card',)):
        return {}
    import mod_hooks

    # The event's conditions about the run are checked again here; those about the moment (duel, boss, opponent, turn,
    # chance) were the client's to check when it happened.
    cond = {k: v for k, v in (owner.get('if') or {}).items() if k not in ('chance', 'turn', 'duel', 'boss', 'opponent')}
    if cond and not mod_hooks._holds({'if': cond, 'mod': entry.get('id')}, run, {}, random):
        raise ValueError('This reward is not available now.')
    # Once: a run's or the device's record keeps a reward from being taken twice. In-duel events give theirs once a duel.
    key = f"{value['ref']}:{index}"
    once = owner.get('once')
    if owner.get('on') in DUEL_ONS and run.get('duel'):
        once, key = 'run', f"{key}@{run['duel'].get('id')}"
    if once == 'ever':
        import storage

        profile = storage.profile()
        if key in profile.get('mod_rewards_taken', []):
            raise ValueError('This reward was already taken.')
        profile['mod_rewards_taken'] = (profile.get('mod_rewards_taken', []) + [key])[-REWARDS_KEPT_EVER:]
        storage.write(storage.ROOT / 'profile.json', profile)
    elif once == 'run':
        if key in run.get('mod_rewards_taken', []):
            raise ValueError('This reward was already taken.')
        run['mod_rewards_taken'] = (run.get('mod_rewards_taken', []) + [key])[-REWARDS_KEPT_RUN:]
    traded = _pay(run, action, (value or {}).get('cards'))
    out = apply_rewards(run, action, rng or random, mod=entry.get('mod', ''), traded=traded)
    if traded:
        out['traded'] = traded
    return out


# ---- More moments for run rules (item 13) ---------------------------------------------------------------------------
def moment(run, when, rng=None, item=None):
    """Run rules (run.json "when") at the shop and route moments: shop_opened, shop_rerolled, item_bought, relic_bought,
    pack_bought, single_bought, pack_opened, shop_left, opponent_chosen. shop_left and opponent_chosen come once per
    encounter (a refused duel start does not give them twice)."""
    import mod_hooks

    if not mod_hooks.enabled() or not any(r['when'] == when for r in mod_hooks._rule_files()['rules']):
        return
    if when in ('shop_left', 'opponent_chosen'):
        mark = f"{run.get('loop', 0)}:{run.get('round', 0)}"
        marks = run.setdefault('mod_moment_marks', {})
        if marks.get(when) == mark:
            return
        marks[when] = mark
    import content

    duel = int(run.get('round', 0)) + 1
    ctx = dict(duel=duel, boss=duel % content.BOSS_EVERY == 0, opponent=run.get('opponent'))
    for rule in mod_hooks._matching(when, run, ctx, rng):
        do = rule.get('do') or {}
        if 'lp' in do:
            run['lp'] = max(1, int(mod_hooks._apply(int(run['lp']), do['lp'])))
        if do.get('count'):
            counts = run.setdefault('mod_counts', {})
            counts[str(do['count'])] = counts.get(str(do['count']), 0) + 1
        try:
            apply_rewards(run, do, rng, mod=rule.get('mod', ''))
        except ValueError as error:
            _problem(f"{rule.get('mod')}: a {when} rule could not give its reward ({error})")
        mod_hooks._code(rule, run, dict(ctx, when=when, item=item))


def route_moment(run, when, rng=None):
    """campaign_expansion.prepare_duel: shop_left and opponent_chosen (run rules, mod relic blocks have no such moment)."""
    import mod_hooks

    if mod_hooks.enabled():
        moment(run, when, rng)


# ---- In-duel events (items 12 and 13) -------------------------------------------------------------------------------
def _side(value, default='any'):
    """A mod's "whose" as a Lua player number text: you = '0' (the human), opponent = '1', anyone = None."""
    return {'you': '0', 'opponent': '1', 'any': None, 'each': None}.get(value or default, None)


def _triggers(e):
    """[(event code, Lua condition)] for an in-duel event."""
    on, who = e['on'], _side(e.get('whose'), 'you' if e['on'] == 'lp_below' else 'any')
    code = int(e['card']) if str(e.get('card', '')).isdigit() else None
    is_code = f' and c:IsCode({code})' if code else ''
    controller_check = f'c:IsControler({who})' if who else 'true'
    if on == 'turn_start':
        return [('EVENT_PHASE_START+PHASE_DRAW', f'Duel.GetTurnPlayer()=={who}' if who else 'true')]
    if on == 'lp_below':
        player, limit = who or '0', int(e.get('below', 0))
        return [('EVENT_ADJUST', f'Duel.GetLP({player})<{limit}'), ('EVENT_DAMAGE', f'Duel.GetLP({player})<{limit}')]
    if on == 'card_played':
        summon = f'eg:IsExists(function(c) return {controller_check}{is_code} end,1,nil)'
        played = (
            f're and re:IsHasType(EFFECT_TYPE_ACTIVATE)'
            + (f' and rp=={who}' if who else '')
            + (f' and re:GetHandler():IsCode({code})' if code else '')
        )
        return [
            (event_code, summon)
            for event_code in ('EVENT_SUMMON_SUCCESS', 'EVENT_SPSUMMON_SUCCESS', 'EVENT_FLIP_SUMMON_SUCCESS')
        ] + [('EVENT_CHAINING', played)]
    if on == 'monster_destroyed':
        previous_controller = f'c:IsPreviousControler({who}) and ' if who else ''
        return [
            (
                'EVENT_DESTROYED',
                f'eg:IsExists(function(c) return {previous_controller}c:IsPreviousLocation(LOCATION_MZONE){is_code} end,1,nil)',
            )
        ]
    raise ValueError(f'unknown in-duel moment {on}')


def _duel_actions(actions):
    """Lua lines for an in-duel event's actions. `player` is the player they happen to (0 = you, 1 = opponent)."""
    import mod_relic_blocks as mrb

    out = []
    for action in actions:
        if not isinstance(action, dict):
            continue
        player = 1 if action.get('side') == 'opponent' else 0
        if 'lp' in action:
            amount = int(action['lp'])
            out.append(
                f'Duel.Recover({player},{amount},REASON_EFFECT)'
                if amount > 0
                else f'Duel.SetLP({player},math.max(0,Duel.GetLP({player})-{-amount}))'
            )
        for key, code in (('atk', 'EFFECT_UPDATE_ATTACK'), ('def', 'EFFECT_UPDATE_DEFENSE')):
            if key in action:
                out.append(
                    f'do local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD) x:SetCode({code}) '
                    f'x:SetTargetRange(LOCATION_MZONE,0) x:SetValue({int(action[key])}) Duel.RegisterEffect(x,{player}) end'
                )
        if 'draw' in action and int(action['draw']) > 0:
            out.append(f'Duel.Draw({player},{min(EVENT_DRAW_MAX, int(action["draw"]))},REASON_EFFECT)')
        for block in action.get('blocks') or []:
            mrb._check(block, 'do')
            if block['k'] in mrb.CONTINUOUS_ONLY | mrb.CAMPAIGN_ACTIONS | set(mrb.PASSIVE_ACTIONS):
                raise ValueError(f'the block "{block["k"]}" does not work in an in-duel event')
            out.append(mrb._action(block, player, 1 - player))
    return out


def _turn_lua(spec):
    """Lua condition for the "turn" condition: a {min, max} range, a list of turn numbers, or one turn number."""
    if isinstance(spec, dict):
        parts = [
            f'Duel.GetTurnCount()>={int(spec["min"])}' if 'min' in spec else '',
            f'Duel.GetTurnCount()<={int(spec["max"])}' if 'max' in spec else '',
        ]
        return ' and '.join(part for part in parts if part) or 'true'
    if isinstance(spec, list):
        return '(' + ' or '.join(f'Duel.GetTurnCount()=={int(turn)}' for turn in spec) + ')' if spec else 'true'
    return f'Duel.GetTurnCount()=={int(spec)}'


def event_lua(e, hint):
    """The Lua of one in-duel event: its trigger and turn condition, its chance, the hint for the client, its effects."""
    cond = e.get('if') or {}
    turn = _turn_lua(cond['turn']) if 'turn' in cond else 'true'
    chance = float(cond['chance']) if 'chance' in cond else None
    roll = (
        f'if Duel.GetRandomNumber(1,1000)>{int(chance * 1000)} then return end '
        if chance is not None and chance < 1
        else ''
    )
    actions_lua = ' '.join(_duel_actions(e.get('do') or []))
    repeat = bool(e.get('repeat'))
    lp_rearm = e['on'] == 'lp_below' and repeat
    registrations = []
    for i, (code, trigger) in enumerate(_triggers(e)):
        registrations.append(
            f'local function c{i}(e,tp,eg,ep,ev,re,r,rp) if not ok() then return false end '
            + (
                f'if not ({trigger}) then armed=true return false end return armed '
                if lp_rearm
                else f'return {trigger} '
            )
            + 'end '
            f'local e{i}=Effect.GlobalEffect() e{i}:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) e{i}:SetCode({code}) '
            f'e{i}:SetCondition(c{i}) e{i}:SetOperation(op) Duel.RegisterEffect(e{i},0)'
        )
    # Lua flags: used = already fired (one-shot events); armed = lp_below may fire again after LP goes back above the
    # limit; busy = ignores events caused by this event's own actions; uses/use_turn = count against USES_PER_TURN.
    once = 'false' if repeat else 'used'
    return (
        f'do local used,armed,busy,uses,use_turn=false,true,false,0,-1 '
        f'local function ok() if busy or {once} or (use_turn==Duel.GetTurnCount() and uses>={USES_PER_TURN}) then return false end return {turn} end '
        f'local function op(e,tp,eg,ep,ev,re,r,rp) used=true armed=false '
        f'if use_turn~=Duel.GetTurnCount() then use_turn,uses=Duel.GetTurnCount(),0 end uses=uses+1 {roll}'
        f'busy=true Duel.Hint(HINT_MESSAGE,0,{hint}) {actions_lua} busy=false end ' + ' '.join(registrations) + ' end'
    )


def duel_lua(run):
    """Lua of the in-duel events whose run conditions hold in this duel (mod_hooks.duel_lua -> passives.script)."""
    import mod_hooks, content

    entries = events_files()
    if not entries:
        return []
    duel = int(run.get('round', 0)) + 1
    ctx = dict(duel=duel, boss=duel % content.BOSS_EVERY == 0, opponent=run.get('opponent'))
    lines = []
    for entry in entries:
        for index, event in enumerate(entry.get('events') or []):
            if not isinstance(event, dict) or event.get('on') not in DUEL_ONS:
                continue
            cond = {k: v for k, v in (event.get('if') or {}).items() if k not in ('turn', 'chance')}
            try:
                if not mod_hooks._holds({'if': cond, 'mod': entry.get('id')}, run, ctx, random):
                    continue
                lines.append(
                    f'-- mod event {entry.get("mod")} #{index}\n'
                    + event_lua(event, HINT + int(entry.get('index', 0)) * EVENTS_PER_MOD + index)
                )
            except (ValueError, TypeError, KeyError) as error:
                _problem(f'{entry.get("mod")}: in-duel event {index + 1}: {error}')
    return lines


def check_events():
    """Reports in-duel events that cannot be written (bad blocks or moments), once, at start (ui_content_json)."""
    for entry in events_files():
        for index, event in enumerate(entry.get('events') or []):
            if isinstance(event, dict) and event.get('on') in DUEL_ONS:
                try:
                    event_lua(event, HINT)
                except (ValueError, TypeError, KeyError) as error:
                    _problem(f'{entry.get("mod")}: in-duel event {index + 1}: {error}')


# ---- Curses per Challenge Level and per boss (item 17) --------------------------------------------------------------
def _curse_specs():
    """[(level, {"add", "remove", "forced"})] of every mod's challenges.json, and {opponent id: [curses]} of bosses.json."""
    import mod_hooks

    levels, bosses = [], {}
    path = ROOT / 'mods/rules.json'
    for entry in _read('rules.json', []) if mod_hooks.enabled() and path.exists() else []:
        for level, spec in ((entry.get('challenges') or {}).get('levels') or {}).items():
            if isinstance(spec, dict) and isinstance(spec.get('curses'), dict) and str(level).lstrip('-').isdigit():
                levels.append((int(level), spec['curses']))
        for ref, boss in (entry.get('bosses') or {}).items():
            if isinstance(boss, dict) and boss.get('curses') and not str(ref).startswith('_'):
                bosses.setdefault(mod_hooks._ref_id(ref), []).extend(_list(boss['curses']))
    return sorted(levels, key=lambda x: x[0]), bosses


_curses = None


def curse_specs():
    """Cached _curse_specs(): ([(level, spec)], {opponent id: [curses]})."""
    global _curses
    if _curses is None:
        _curses = _curse_specs()
    return _curses


def curse_block(level):
    """Curses never drawn at this Challenge Level: removed at or below it, or added only from a higher level."""
    levels, _ = curse_specs()
    if not levels:
        return set()
    added = {curse for _, spec in levels for curse in _list(spec.get('add', []))}
    present = {
        curse: curse not in added
        for _, spec in levels
        for curse in _list(spec.get('add', [])) + _list(spec.get('remove', []))
    }
    for at, spec in levels:
        if at > int(level or 0):
            break
        for curse in _list(spec.get('add', [])):
            present[curse] = True
        for curse in _list(spec.get('remove', [])):
            present[curse] = False
    return {curse for curse, is_present in present.items() if not is_present}


def boss_curses(run, curses):
    """A boss duel's curses with the mods' fixed ones: forced from the Challenge Level up, the boss's own (bosses.json
    "curses"), and the ones an event or rule put on the next boss ("curse" reward)."""
    import content

    levels, bosses = curse_specs()
    plan = run.get('mod_boss_curses') or {}
    if not levels and not bosses and not plan:
        return curses
    extra = [
        curse
        for at, spec in levels
        if at <= int(run.get('challenge_level') or 0)
        for curse in _list(spec.get('forced', []))
    ]
    extra += bosses.get(run.get('opponent'), [])
    if plan.get('loop') == int(run.get('loop') or 0) and plan.get('round') == int(run.get('round', 0)):
        extra += plan.get('curses', [])
    out = list(curses)
    for curse in extra:
        if curse in content.CURSES and curse not in out:
            out.append(curse)
    return out


def ui_data():
    """For ui_content_json: the in-duel events and curse names are checked (problems), and the boss intros of mods
    (bosses.json "intro": {"image", "line", "sound"}) go to the boss reveal ({opponent id: intro})."""
    import content, mod_hooks

    try:
        check_events()
        levels, bosses = curse_specs()
        for _, spec in levels:
            for curse in [curse for part in ('add', 'remove', 'forced') for curse in _list(spec.get(part, []))]:
                if curse not in content.CURSES:
                    _problem(f'A Challenge Level names the curse "{curse}", which does not exist')
        for opponent, keys in bosses.items():
            for curse in keys:
                if curse not in content.CURSES:
                    _problem(f'The boss {opponent} has the curse "{curse}", which does not exist')
    except Exception:
        _problem('Mod events could not be checked.\n' + traceback.format_exc(limit=3))
    intros = {}
    for entry in _read('rules.json', []) if mod_hooks.enabled() else []:
        for ref, boss in (entry.get('bosses') or {}).items():
            intro = boss.get('intro') if isinstance(boss, dict) and not str(ref).startswith('_') else None
            opponent = mod_hooks._ref_id(ref)
            if isinstance(intro, dict) and opponent is not None:
                shown = {
                    field: str(intro[field])[: 200 if field == 'line' else 300]
                    for field in ('image', 'line', 'sound')
                    if intro.get(field)
                }
                if shown:
                    intros[str(opponent)] = shown
    return intros
