"""Shop weighting from mods (weights.json, docs/modding/DESIGN.md; user, 2026-12-07: "let modders edit these categories
freely both for relics and cards").

The game weighs the shop by the run's Deck through card categories: features such as a Type ("race:Dragon"), an Attribute
("attr:FIRE"), a Level band ("level:7+"), an effect ("burn", "coin", "token"...), an archetype ("set:69" for set code 0x45)
or an archetype relic's own card list ("relic:<key>"). A relic follows one or more categories (its themes); a shop single
gains weight from the categories the Deck shares with it. Mods may change all of it in weights.json:

  "card_categories": {"<category>": {
      "name": text,
      "filter": {"kinds": [...], "races": [...], "attributes": [...], "level_min", "level_max", "atk_min", "atk_max",
                 "def_min", "def_max", "name_has": [...], "text_has": [...]},   # replaces the game's own test
      "cards": [ids],              # exact member list (replaces the game's test and any filter)
      "add": [ids], "remove": [ids],
      "kind": "broad" | "common" | "narrow",   # how the Deck's count turns into a boost (share of monsters, or card count)
      "ceiling": number,           # the most a single of this category gains (x2 to x8 in the game)
      "boost_cards": bool}}        # whether shop singles gain from it at all
  "relic_themes": {"<relic>": [{"categories": [...], "kind": "broad" | "common" | "narrow" | "set"}]}   # [] = none
  "loadout_relics": {"<character id or key>:<loadout>": [relics]}   # relics whose Deck gain is doubled (at least x2)
  "named_cards": {"<relic>": {"cards": [ids or names], "need": n} | null}   # x0.3 while the card pool lacks them
  "relic_rarity": {"<relic>": number}
  "relic_groups": {"shop_relics" | "heal_between" | "heal_in_duel" | "last_stand" | "family": {"add": [...], "remove": [...]}}
  "card_weights": {"<card id>": number}     # card rarity in the shop and in packs
  "tuning": {"<NAME>": number}              # the numbers in TUNING below
Later mods win. Everything here is read once, when the game modules load; with no mods nothing changes.
"""

import json
from pathlib import Path

ROOT = Path(__file__).parent
# Every number of the shop weighting a mod may change, by module name (the constants of that module; tuning in
# weights.json replaces them at load time by _tune).
TUNING = {
    'relic_affinity': (
        'BROAD',
        'COMMON',
        'NARROW',
        'CEILING_MIN',
        'CEILING_MAX',
        'ARCHETYPE_CEILING',
        'NARROW_HALF',
        'NARROW_FULL',
        'MARK_YES_COPIES',
        'NEUTRAL_CARD_CAP',
        'DEAD_CARD',
        'CARD_BOOST_CAP',
        'RELATED_BOOST',
        'THEME_START',
        'THEME_TOP',
        'THEME_CATEGORY',
        'THEME_CATEGORY_MEDIUM',
    ),
    'archetype_relics': (
        'BOOST_CAP',
        'NOT_OWNED',
        'DEAD_RELIC',
        'LOW_LP_SLOPE',
        'SKIPPED',
        'SKIP_VISITS',
        'PRICEY',
        'EARLY_SHOPS',
        'EARLY_SLACK',
        'LOADOUT_MIN',
        'SHOP_RELIC_WEIGHT',
        'FAMILY_BASE',
        'FAMILY_PER_CARD',
        'FAMILY_CAP',
        'FUSED_STOCK_BOOST',
        'FUSED_STOCK_CAP',
        'WEIGHTED_SHOP_SLOTS',
        'RANDOM_SLOT_BOOSTED',
    ),
    'shop_rewards': (
        'FOCUS_WEIGHT',
        'SUPPORT_WEIGHT',
        'WEAK_NORMAL_WEIGHT',
        'REMOVAL_WEIGHT',
        'CATEGORY_WEIGHTED_SLOTS',
        'DIVINE_WEIGHT',
    ),
    'card_rarity': ('ULTRA_WEIGHT',),
}
# Tuning numbers that must stay whole numbers (counts, not weights).
INTEGERS = {
    'NARROW_HALF',
    'NARROW_FULL',
    'MARK_YES_COPIES',
    'SKIP_VISITS',
    'EARLY_SHOPS',
    'EARLY_SLACK',
    'WEIGHTED_SHOP_SLOTS',
    'CATEGORY_WEIGHTED_SLOTS',
}
# weights.json "relic_groups" name -> the set constant of archetype_relics.py it edits.
GROUPS = {
    'shop_relics': 'SHOP_RELICS',
    'heal_between': 'HEAL_BETWEEN',
    'heal_in_duel': 'HEAL_IN_DUEL',
    'last_stand': 'LAST_STAND',
    'family': 'FAMILY',
}
# Relic theme kinds: broad, common and narrow are the strengths set by BROAD, COMMON and NARROW in relic_affinity.py;
# set follows a card list instead.
KINDS = ('broad', 'common', 'narrow', 'set')
problems = []  # messages for mods whose weights.json could not be read
_data = None


def data():
    """The mods' weights.json entries merged in load order."""
    global _data
    if _data is not None:
        return _data
    _data = dict(
        card_categories={},
        relic_themes={},
        loadout_relics={},
        named_cards={},
        relic_rarity={},
        relic_groups={},
        card_weights={},
        tuning={},
    )
    try:
        import mod_hooks

        path = ROOT / 'mods/weights.json'
        entries = json.loads(path.read_text(encoding='utf8')) if path.exists() and mod_hooks.enabled() else []
    except (OSError, ValueError):
        entries = []
    for entry in entries:
        d = entry.get('data') or {}
        try:
            for cid, spec in (d.get('card_categories') or {}).items():
                old = _data['card_categories'].get(cid, {})
                merged = dict(old, **spec)
                merged['add'] = list(old.get('add', [])) + [int(x) for x in spec.get('add', [])]
                merged['remove'] = list(old.get('remove', [])) + [int(x) for x in spec.get('remove', [])]
                if 'cards' in spec:
                    merged['cards'] = [int(x) for x in spec['cards']]
                if merged.get('kind') not in (None,) + KINDS[:3]:
                    raise ValueError(f'card category {cid}: kind must be broad, common or narrow')
                _data['card_categories'][str(cid)] = merged
            for key, themes in (d.get('relic_themes') or {}).items():
                clean = []
                for t in themes or []:
                    if t.get('kind', 'narrow') not in KINDS:
                        raise ValueError(f'relic {key}: theme kind must be one of {", ".join(KINDS)}')
                    cats = [str(c) for c in t.get('categories') or [] if c]
                    if cats:
                        clean.append(dict(categories=cats, kind=t.get('kind', 'narrow')))
                _data['relic_themes'][key] = clean
            for key, relics in (d.get('loadout_relics') or {}).items():
                _data['loadout_relics'][str(key)] = [str(r) for r in relics or []]
            _data['named_cards'].update(d.get('named_cards') or {})
            _data['relic_rarity'].update({k: float(v) for k, v in (d.get('relic_rarity') or {}).items()})
            for name, change in (d.get('relic_groups') or {}).items():
                if name not in GROUPS:
                    raise ValueError(f'unknown relic group {name}')
                g = _data['relic_groups'].setdefault(name, dict(add=[], remove=[]))
                g['add'] += list(change.get('add', []))
                g['remove'] += list(change.get('remove', []))
            _data['card_weights'].update({int(k): float(v) for k, v in (d.get('card_weights') or {}).items()})
            known = {n for names in TUNING.values() for n in names}
            for name, value in (d.get('tuning') or {}).items():
                if name not in known:
                    raise ValueError(f'unknown tuning number {name}')
                _data['tuning'][name] = float(value)
        except (ValueError, TypeError, AttributeError) as error:
            problems.append(f'{entry.get("mod", "A mod")}: its weights could not be read ({error}).')
    return _data


def active():
    """Whether any mod changes the weighting at all (so callers can skip all the mod work)."""
    d = data()
    return any(d.values())


def _tune(module):
    # Overwrite the module's tuned constants with the mods' numbers.
    name = module.__name__
    for key in TUNING.get(name, ()):
        if key in data()['tuning']:
            value = data()['tuning'][key]
            setattr(module, key, int(round(value)) if key in INTEGERS else value)


# ---- relic_affinity -------------------------------------------------------------------------------------------------
def install_affinity(ra):
    """Called at the end of relic_affinity.py: tuning, relic themes and the card categories' test."""
    if not active():
        return
    old = {ra.BROAD: 'broad', ra.COMMON: 'common', ra.NARROW: 'narrow'}
    _tune(ra)
    share = dict(broad=ra.BROAD, common=ra.COMMON, narrow=ra.NARROW)
    # The theme kind is read back by identity (theme_groups): keep every rule on the tuned numbers.
    if any(k in data()['tuning'] for k in ('BROAD', 'COMMON', 'NARROW')):
        for key, (tags, full) in list(ra.RULES.items()):
            ra.RULES[key] = (tags, share[old.get(full, 'narrow')])
        for key, groups in list(ra.EXTRA_RULES.items()):
            ra.EXTRA_RULES[key] = [(tags, share[old.get(full, 'narrow')]) for tags, full in groups]
    for key, themes in data()['relic_themes'].items():
        ra.RULES.pop(key, None)
        ra.EXTRA_RULES.pop(key, None)
        rules = [(tuple(t['categories']), share[t['kind']]) for t in themes if t['kind'] != 'set']
        if rules:
            ra.RULES[key] = rules[0]
        if rules[1:]:
            ra.EXTRA_RULES[key] = rules[1:]


def card_category_specs():
    """The mods' card_categories entries, by category name."""
    return data()['card_categories']


def _filter_test(f):
    # Build a card test from a weights.json "filter"; all given parts must match (within a part, any value).
    kinds = {k.lower() for k in f.get('kinds') or []}
    races, attrs = set(f.get('races') or []), set(f.get('attributes') or [])
    names = [n.lower() for n in f.get('name_has') or []]
    texts = [t.lower() for t in f.get('text_has') or []]
    bounds = [
        (k, f.get(k))
        for k in ('level_min', 'level_max', 'atk_min', 'atk_max', 'def_min', 'def_max')
        if f.get(k) is not None
    ]
    # EDOPro TYPE_* flags by the names mods use (TYPE_MONSTER 0x1, TYPE_SPELL 0x2, TYPE_TRAP 0x4, ...).
    BITS = dict(
        monster=1,
        spell=2,
        trap=4,
        normal=0x10,
        effect=0x20,
        fusion=0x40,
        ritual=0x80,
        spirit=0x200,
        union=0x400,
        gemini=0x800,
        tuner=0x1000,
        flip=0x200000,
        toon=0x400000,
        quickplay=0x10000,
        continuous=0x20000,
        equip=0x40000,
        field=0x80000,
        counter=0x100000,
        token=0x4000,
    )

    def test(c):
        t = c['data']['type']
        if kinds and not any(t & BITS.get(k, 0) for k in kinds):
            return False
        if races and c.get('race') not in races:
            return False
        if attrs and c.get('attribute') not in attrs:
            return False
        for k, v in bounds:
            # Level, ATK and DEF only exist on monsters.
            if not t & 1:
                return False
            field = {'level': 'level', 'atk': 'atk', 'def': 'defense'}[k.split('_')[0]]
            n = int(c.get(field) or 0)
            if (k.endswith('_min') and n < v) or (k.endswith('_max') and n > v):
                return False
        if names and not any(n in c['name'].lower() for n in names):
            return False
        if texts and not any(x in (c.get('desc') or '').lower() for x in texts):
            return False
        return True

    return test


_tests = {}  # category -> its compiled filter test


def member(cid_tag, c, game_has):
    """Whether card c belongs to the mod-changed category (game_has: whether the game's own test says so)."""
    spec = data()['card_categories'][cid_tag]
    if 'cards' in spec:
        return c['id'] in _ids(cid_tag)
    if c['id'] in _set(cid_tag, 'remove'):
        return False
    if c['id'] in _set(cid_tag, 'add'):
        return True
    if spec.get('filter'):
        if cid_tag not in _tests:
            _tests[cid_tag] = _filter_test(spec['filter'])
        return _tests[cid_tag](c)
    return game_has


_sets = {}  # (category, field) -> frozenset of ids, cached


def _set(tag, field):
    # Card ids of a category's "add" / "remove" / "cards" list.
    k = (tag, field)
    if k not in _sets:
        _sets[k] = frozenset(data()['card_categories'][tag].get(field) or ())
    return _sets[k]


# Card ids a category lists as its exact members ("cards").
def _ids(tag):
    return _set(tag, 'cards')


def adjust_tags(c, tags):
    """card_tags with the mods' categories applied (tags: the game's own set, changed in place). Set codes and archetype
    relic lists are handled by card_weight_tags and theme lists."""
    for tag in data()['card_categories']:
        if tag.startswith(('set:', 'relic:')):
            continue
        if member(tag, c, tag in tags):
            tags.add(tag)
        else:
            tags.discard(tag)
    return tags


def adjust_set_tags(c, tags):
    """card_weight_tags with the mods' archetype ("set:<code>") categories applied."""
    out = list(tags)
    for tag in data()['card_categories']:
        if tag.startswith('set:'):
            has = tag in out
            if member(tag, c, has) and not has:
                out.append(tag)
            elif has and not member(tag, c, has):
                out.remove(tag)
    return out


def boosts_cards(tag, default):
    """Whether shop singles gain weight from this category ("boost_cards"; default: the game's own choice)."""
    return bool(data()['card_categories'].get(tag, {}).get('boost_cards', default))


def category_members(tag):
    """Card ids of a category as the game now sees it."""
    import campaign as g
    import relic_affinity as ra

    if tag.startswith('relic:'):
        return frozenset(ra.theme_card_lists().get(tag[6:], ()))
    if tag.startswith('set:'):
        return frozenset(c['id'] for c in g.CARDS if tag in ra.card_weight_tags(c, raw=True))
    return frozenset(c['id'] for c in g.CARDS if tag in ra.card_tags(c))


def theme_lists(lists):
    """relic_affinity.theme_card_lists with the mods' relic themes: a relic with "set" themes follows the union of their
    categories' cards; a relic the mods gave themes without one loses its list. "relic:<key>" categories may be edited."""
    if not active():
        return lists
    out = dict(lists)
    cats = data()['card_categories']
    import campaign as g

    for tag, spec in cats.items():
        if tag.startswith('relic:'):
            key = tag[6:]
            base = out.get(key, frozenset())
            out[key] = frozenset(c['id'] for c in g.CARDS if member(tag, c, c['id'] in base))
    for key, themes in data()['relic_themes'].items():
        sets = [t for t in themes if t['kind'] == 'set']
        if not sets:
            out.pop(key, None)
            continue
        ids = set()
        for t in sets:
            for tag in t['categories']:
                ids |= out.get(tag[6:], frozenset()) if tag.startswith('relic:') else _members_direct(tag, g)
        out[key] = frozenset(ids)
    return out


def _members_direct(tag, g):
    # Cards in a category by the game's own tests (no "relic:" lists).
    import relic_affinity as ra

    if tag.startswith('set:'):
        return frozenset(c['id'] for c in g.CARDS if tag in ra.card_weight_tags(c, raw=True))
    return frozenset(c['id'] for c in g.CARDS if tag in ra.card_tags(c))


def kind_of(tag):
    """The mod's "kind" for a category (broad, common or narrow), or None to keep the game's."""
    return data()['card_categories'].get(tag, {}).get('kind')


def ceiling_of(tag):
    """The mod's "ceiling" for a category, or None to keep the game's."""
    v = data()['card_categories'].get(tag, {}).get('ceiling')
    return None if v is None else float(v)


# ---- archetype_relics -------------------------------------------------------------------------------------------------
def install_relics(ar):
    """Called at the end of archetype_relics.py: tuning, rarity, named cards, relic groups."""
    if not active():
        return
    _tune(ar)
    d = data()
    ar.RARITY.update(d['relic_rarity'])
    for key, spec in d['named_cards'].items():
        if spec is None or not spec.get('cards'):
            ar.SPECIFIC_CARDS.pop(key, None)
        else:
            ar.SPECIFIC_CARDS[key] = (tuple(spec['cards']), int(spec.get('need', 1)))
    for name, change in d['relic_groups'].items():
        attr = GROUPS[name]
        value = (set(getattr(ar, attr)) | set(change['add'])) - set(change['remove'])
        setattr(ar, attr, frozenset(value) if isinstance(getattr(ar, attr), frozenset) else value)
    ar.LP_RECOVERY = ar.HEAL_BETWEEN | ar.HEAL_IN_DUEL | ar.LAST_STAND


def has_relic_theme(key):
    """Whether a mod gave this relic its own themes (even an empty list)."""
    return key in data()['relic_themes']


def loadout_relics(table):
    """data/loadout-relics.json's table with the mods' lists (keys "<character id or key>:<loadout>")."""
    if not data()['loadout_relics']:
        return table
    import mod_hooks

    out = dict(table)
    for key, relics in data()['loadout_relics'].items():
        who, _, variant = key.partition(':')
        cid = mod_hooks.CHARACTER_KEYS.get(who, int(who) if who.isdigit() else None)
        if cid is not None:
            out[f'{cid}:{int(variant or 0)}'] = set(relics)
    return out


# ---- shop_rewards, card_rarity ------------------------------------------------------------------------------------------
def install_shop(sr):
    """Called at the end of shop_rewards.py: apply the tuning numbers."""
    if active():
        _tune(sr)


def install_rarity(cr):
    """Called at the end of card_rarity.py: apply the tuning numbers and the mods' card weights."""
    if active():
        _tune(cr)
        cr.MOD_WEIGHTS.update(data()['card_weights'])
