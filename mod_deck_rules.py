"""Deck rules from mods (deck-rules.json, user 2026-12-09): Main Deck minimum and maximum, Extra Deck size, copies per
card and Forbidden/Limited/Semi-Limited lists, each able to change during a run.

mod-merge.js writes mods/deck-rules.json: [{"mod": name, "data": <the mod's deck-rules.json>}] in load order. A mod's
file:

  {"min": 20, "max": 60, "extra": 15, "copies": 3, "banlist": "opening",
   "changes": [
     {"every": "duel", "add": {"min": 1}},                       every duel played adds 1 to the minimum
     {"if": {"duel": {"min": 4}}, "set": {"banlist": "late"}},    from duel 4 on, another list
     {"every": "boss", "add": {"min": 5}},                        "boss": bosses beaten; "level": Challenge Level; "loop"
     {"if": {"character": ["aria", 2]}, "set": {"copies": 2}}],   if: duel, bosses, challenge_level, character, loadout, loop
   "banlists": {"opening": {"forbidden": [ids or names], "limited": [...], "semi_limited": [...], "limits": {"id": n}}}}

Only the fields a mod sets replace the game's; the rest keep the game's rules (minimum 20/30/40 by bosses, at most 60
and 15, 3 copies, no list). Relics still work on top (approved_relics.minimum / copy_limit / card_limit): Collector's
Burden +10, Deck Thinning -10, Singleton Pact 1 copy, Broken Limiter no copy limit (a list's limits still apply).
"""

import json
from pathlib import Path

ROOT = Path(__file__).parent
# Numbers a mod's "set" / "add" may change: Main Deck minimum and maximum, Extra Deck size, copies per card.
FIELDS = ('min', 'max', 'extra', 'copies')
# What an "every" step counts (see counts()).
EVERY = ('duel', 'boss', 'level', 'loop')
# The game's own Main Deck maximum and Extra Deck size; a mod can lower them but never raise them above these.
MAIN_MAX, EXTRA_MAX = 60, 15
# The game's own Main Deck minimum: 20, then 10 more per boss beaten, up to 40 (always 40 in Endless loops).
MAIN_MIN_START = 20
MAIN_MIN_PER_BOSS = 10
MAIN_MIN_TOP = 40
DEFAULT_COPIES = 3  # the game's copies per card
DUELS_PER_LOOP = 9  # an Endless loop is 9 duels
DUELS_PER_BOSS = 3  # every 3rd duel is a boss
_entries = None  # [(mod name, checked data)] once loaded; None until the first use
# (list name, list contents) -> {card identity: copies allowed}, so a list is worked out once.
_identity_cache = {}


def _load():
    """The mods' checked deck-rules entries, read once from mods/deck-rules.json (empty when mods are off)."""
    global _entries
    if _entries is None:
        import mod_hooks

        path = ROOT / 'mods/deck-rules.json'
        _entries = []
        if path.exists() and mod_hooks.enabled():
            try:
                raw = json.loads(path.read_text(encoding='utf8'))
            except ValueError:
                raw = []
                mod_hooks.problems.append('The deck rules of the mods could not be read.')
            for entry in raw:
                try:
                    _entries.append((entry['mod'], check(entry.get('data') or {})))
                except (ValueError, TypeError, AttributeError) as error:
                    mod_hooks.problems.append(f"{entry.get('mod')}: deck-rules.json: {error}")
    return _entries


def reset():
    """Forget the loaded rules so the next use reads mods/deck-rules.json again (after mods change)."""
    global _entries
    _entries = None
    _identity_cache.clear()


def _whole(value, where):
    # A JSON number that is a whole number (3 or 3.0); booleans do not count. `where` names it in the error.
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise ValueError(f'{where} is a whole number (got {value!r})')
    return int(value)


def check(data):
    """Raises ValueError for a broken file; returns it as it is."""
    if not isinstance(data, dict):
        raise ValueError('the file holds one object')
    for key in FIELDS:
        if key in data:
            _whole(data[key], f'"{key}"')
    banlists = data.get('banlists') or {}
    if not isinstance(banlists, dict):
        raise ValueError('"banlists" maps a list name to its cards')
    names = set(banlists) | {None}
    if data.get('banlist') not in names and data.get('banlist') != '':
        raise ValueError(f'the banlist "{data.get("banlist")}" is not in "banlists"')
    for i, step in enumerate(data.get('changes') or []):
        where = f'change {i + 1}'
        if not isinstance(step, dict):
            raise ValueError(f'{where} is an object')
        if step.get('every') not in (None, *EVERY):
            raise ValueError(f'{where}: "every" is one of {", ".join(EVERY)}')
        for part in ('set', 'add'):
            for key, value in (step.get(part) or {}).items():
                if key == 'banlist' and part == 'set':
                    if value not in names and value != '':
                        raise ValueError(f'{where}: the banlist "{value}" is not in "banlists"')
                elif key in FIELDS:
                    _whole(value, f'{where}: "{key}"')
                else:
                    raise ValueError(
                        f'{where}: "{part}" takes {", ".join(FIELDS)}' + (' or banlist' if part == 'set' else '')
                    )
        if 'banlist' in step and step['banlist'] not in names and step['banlist'] != '':
            raise ValueError(f'{where}: the banlist "{step["banlist"]}" is not in "banlists"')
    for name, spec in banlists.items():
        if not isinstance(spec, dict):
            raise ValueError(f'the banlist "{name}" is an object')
        for key in ('forbidden', 'limited', 'semi_limited'):
            if not isinstance(spec.get(key, []), list):
                raise ValueError(f'"{key}" of the banlist "{name}" is a list of card IDs or names')
    return data


def counts(run):
    """What "every" counts: duels played, bosses beaten, the Challenge Level and Endless loops."""
    # An Endless loop is 9 duels (3 bosses); 'boss' counts a boss every 3rd duel.
    loop = max(0, int(run.get('loop', 0) or 0))
    duels = max(0, int(run.get('round', 0) or 0)) + DUELS_PER_LOOP * loop
    return dict(
        duel=duels, boss=duels // DUELS_PER_BOSS, level=max(0, int(run.get('challenge_level', 0) or 0)), loop=loop
    )


def _holds(cond, run):
    """Whether a change's "if" holds for this run (every named condition; no condition = always)."""
    import mod_hooks

    if not cond:
        return True
    # Here 'duel' is the number of the duel being played (1 = first), unlike counts(), which counts duels already played.
    context = dict(
        duel=int(run.get('round', 0) or 0) + 1,
        bosses=counts(run)['boss'],
        challenge_level=int(run.get('challenge_level', 0) or 0),
        loadout=int(run.get('variant', 0) or 0),
        loop=int(run.get('loop', 0) or 0),
    )
    for key, spec in cond.items():
        if key == 'character':
            refs = spec if isinstance(spec, list) else [spec]
            if run.get('character') not in {mod_hooks._ref_id(ref) for ref in refs}:
                return False
        elif key in context:
            if not mod_hooks._match_number(spec, context[key]):
                return False
        else:
            return False
    return True


def current(run):
    """The deck rules the mods set for this run now: only the keys a mod sets ('min', 'max', 'extra', 'copies' (None =
    no limit), 'banlist' (its name, '' = none)) plus 'limits' ({identity: n}) and 'list' (the list's own name)."""
    entries = _load() if run else []
    if not entries:
        return {}
    out, banlists = {}, {}
    counted = counts(run)
    for mod, data in entries:
        banlists.update(data.get('banlists') or {})
        for key in (*FIELDS, 'banlist'):
            if key in data:
                out[key] = data[key]
        for step in data.get('changes') or []:
            if not _holds(step.get('if'), run):
                continue
            times = counted[step['every']] if step.get('every') else 1
            for key, value in (step.get('set') or {}).items():
                out[key] = value
            if 'banlist' in step:
                out['banlist'] = step['banlist']
            for key, value in (step.get('add') or {}).items():
                base = out.get(key, _game_default(key, run))
                out[key] = (base if base is not None else 0) + int(value) * times
    # Keep the numbers in a playable range.
    if 'min' in out:
        out['min'] = max(1, min(MAIN_MAX, int(out['min'])))
    if 'max' in out:
        out['max'] = max(1, min(MAIN_MAX, int(out['max'])))
    if 'extra' in out:
        out['extra'] = max(0, min(EXTRA_MAX, int(out['extra'])))
    if 'copies' in out:
        out['copies'] = None if int(out['copies']) <= 0 else int(out['copies'])
    if out.get('banlist'):
        out['limits'] = _limits(out['banlist'], banlists.get(out['banlist']) or {})
    return out


def _game_default(key, run):
    """The game's own value for a field, the base an "add" step starts from (None = no limit)."""
    if key == 'min':
        from content import BOSS_EVERY

        return (
            MAIN_MIN_TOP
            if run.get('loop', 0)
            else min(MAIN_MIN_TOP, MAIN_MIN_START + MAIN_MIN_PER_BOSS * (max(0, run.get('round', 0)) // BOSS_EVERY))
        )
    return dict(max=MAIN_MAX, extra=EXTRA_MAX, copies=DEFAULT_COPIES).get(key)


def _limits(name, spec):
    """One banlist as {card identity: copies allowed}: forbidden 0, limited 1, semi-limited 2, plus explicit "limits"."""
    # Cards sharing a limit identity (alternate arts, treated-as names) share the lowest number.
    key = (name, json.dumps(spec, sort_keys=True))
    if key in _identity_cache:
        return _identity_cache[key]
    import campaign as g

    out = {}

    def put(ref, n):
        cid = None
        if isinstance(ref, int) or str(ref).isdigit():
            cid = int(ref)
        elif str(ref) in g.BY_NAME:
            cid = g.BY_NAME[str(ref)]['id']
        if cid in g.BY_ID:
            identity = g.limit_identity(cid)
            out[identity] = min(n, out.get(identity, n))

    for ref, copies in (spec.get('limits') or {}).items():
        put(ref, max(0, int(copies)))
    for field, copies in (('forbidden', 0), ('limited', 1), ('semi_limited', 2)):
        for ref in spec.get(field) or []:
            put(ref, copies)
    _identity_cache[key] = out
    return out


def card_limit(run, cid, general):
    """The copies of one card a Deck may hold: the general limit (None = none) and the list's limit, the lower."""
    rules = current(run)
    if not rules.get('limits'):
        return general
    import campaign as g

    listed = rules['limits'].get(g.limit_identity(cid))
    if listed is None:
        return general
    return listed if general is None else min(general, listed)


def client(run):
    """run['deck_rules'] for the deck editors (deck-minimum.js): the same numbers Python checks, and the listed cards by
    ID (every card of the pool whose name a list limits) so the editor marks them."""
    rules = current(run)
    if not rules:
        return None
    import campaign as g

    view = {field: rules[field] for field in (*FIELDS, 'banlist') if field in rules}
    limits = rules.get('limits') or {}
    if limits:
        ids = set(run.get('pool') or [])
        view['cards'] = {
            str(cid): limits[g.limit_identity(cid)] for cid in ids if cid in g.BY_ID and g.limit_identity(cid) in limits
        }
        view['listed'] = {
            'forbidden': sum(1 for copies in limits.values() if copies == 0),
            'limited': sum(1 for copies in limits.values() if copies == 1),
            'semi_limited': sum(1 for copies in limits.values() if copies == 2),
        }
    return view


def attach(run):
    """Called before a run goes to the client (mobile_backend.state, tag view)."""
    if not run:
        return run
    view = client(run) if _load() else None
    if view:
        run['deck_rules'] = view
    else:
        run.pop('deck_rules', None)
    return run


def main_max(run):
    """Largest Main Deck allowed: the mods' maximum, or more if relics raise the minimum above it (capped at 60)."""
    from approved_relics import minimum

    return max(int(current(run).get('max', MAIN_MAX)), min(MAIN_MAX, minimum(run)))


def extra_max(run):
    """Extra Deck size allowed (15 unless a mod sets another)."""
    return int(current(run).get('extra', EXTRA_MAX))
