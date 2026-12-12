"""Randomizer mods (randomizer.json; user, 2026-12-09: "a whole randomizer section that allows players to modify every
aspect of the existing randomizer").

The card randomizer (randomizer.py) makes the randomized cards of Random Packs, Absolute Random, Copycat's Randomizer
loadout and Draft / Tag Random Packs; random_cards.py keeps the ones a run owns. A mod changes it with randomizer.json,
no code:

  {"appearance": {...}, "shapes": {...}, "effects": {...}, "names": {...}, "dealer": {...}}

Every setting is optional and named in KNOBS below (docs/modding/MODDING.md, "The card randomizer"). mod-merge.js writes
the mods' files to mods/randomizer.json ([{"mod", "data"}], load order; later mods win). install_randomizer() runs at
the end of randomizer.py and install_random_cards() at the end of random_cards.py, so every setting is in place before
any card is made, the same way on every device: both Tag / Draft partners run the same mods (the mod-set hash pairs
rooms), and the randomizer stays seeded. Bad values are reported (mod_hooks.problems) and left at the game's value; if
the settings together break the randomizer (a test batch of cards fails), they are all undone and that is reported.

The game's own values are what tools/export_mod_maker_data.py gives the Mod Maker (catalogue()).
"""

import json, re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).parent
problems = []  # every message reported by this module (also copied into mod_hooks.problems for the player to see)
_data = None  # cache of data(): the merged, checked settings
_C = 'random_cards'  # module names used in KNOBS: which module's attribute a setting changes
_R = 'randomizer'

# ---- The settings ------------------------------------------------------------------------------------------------------
# The sections of randomizer.json, in order: (section id, heading on the Maker's page; sent with the knobs).
# KNOBS rows: (section, key, module, attribute, kind, bounds, label, help). kind: number, int, bool, weights (known
# keys -> weight), shares (known keys -> 0-1), or a name handled in _apply (custom). Labels are the Maker's.
SECTIONS = [
    ('appearance', 'How often random cards appear'),
    ('shapes', 'Card shapes'),
    ('effects', 'Effects'),
    ('blocks', 'Effect blocks'),
    ('names', 'Names and art'),
    ('dealer', 'Real-card dealer'),
]
# Every setting a mod may change, in the row shape described above SECTIONS.
KNOBS = [
    (
        'appearance',
        'shop_chance',
        _C,
        'SHOP_CHANCE',
        'number',
        (0, 1),
        'Chance a shop has a Random Pack',
        'How often a normal shop puts a Random Pack in its second pack slot (0.05 = 1 shop in 20). Not in Copycat\'s Randomizer runs, whose shop only sells randomized cards.',
    ),
    (
        'appearance',
        'pack_size',
        _C,
        'PACK_SIZE',
        'int',
        (1, 15),
        'Cards in a Random Pack',
        'Also the Random Packs of Absolute Random, Tag and Draft rooms.',
    ),
    (
        'appearance',
        'copycat_pool',
        _C,
        'RANDOMIZER_POOL',
        'int',
        (30, 3000),
        'Cards Copycat\'s Randomizer makes',
        'Copycat\'s Randomizer loadout makes this many cards when the run starts; its packs and shop cards come from them. More cards take longer on phones.',
    ),
    (
        'shapes',
        'kinds',
        _R,
        'KIND_WEIGHTS',
        'weights',
        ('monster', 'spell', 'trap'),
        'Monsters, Spells and Traps',
        'How likely each kind of card is (weights: only their sizes against each other count).',
    ),
    (
        'shapes',
        'frames',
        _R,
        'FRAME_WEIGHTS',
        'weights',
        ('normal', 'effect', 'fusion', 'ritual'),
        'Monster frames',
        'Normal, Effect, Fusion and Ritual Monsters (a Ritual Monster brings its Ritual Spell).',
    ),
    (
        'shapes',
        'spell_types',
        _R,
        'SPELL_WEIGHTS',
        'weights',
        ('Normal', 'Quick-Play', 'Continuous', 'Equip', 'Field'),
        'Spell Cards',
        'Ritual Spells come with their Ritual Monster.',
    ),
    ('shapes', 'trap_types', _R, 'TRAP_WEIGHTS', 'weights', ('Normal', 'Continuous', 'Counter'), 'Trap Cards', ''),
    (
        'shapes',
        'levels',
        _R,
        'LEVELS',
        'levels',
        None,
        'Levels',
        'Per monster frame, how likely each Level is. ATK and DEF come from real monsters of that Level.',
    ),
    ('shapes', 'types', _R, 'RACE_WEIGHTS', 'types', None, 'Types', 'How likely each monster Type is. 0: never.'),
    (
        'shapes',
        'attributes',
        _R,
        'ATTR_WEIGHTS',
        'attributes',
        None,
        'Attributes',
        'How likely each Attribute is. 0: never.',
    ),
    (
        'shapes',
        'monster_kinds',
        _R,
        'MONSTER_KINDS',
        'shares',
        ('spirit', 'toon', 'union'),
        'Spirit, Toon and Union Monsters',
        'Share of Effect Monsters made as each kind (0.02 = 2%). 0 turns the kind off.',
    ),
    (
        'shapes',
        'type_match',
        _R,
        'TYPE_MATCH',
        'number',
        (0, 1),
        'Monsters take the Type their effect names',
        'A monster whose effect names a Type or Attribute ("add 1 Dragon monster") is that Type this often.',
    ),
    (
        'effects',
        'count_decay',
        _R,
        'COUNT_DECAY',
        'decay',
        ('conds', 'costs', 'acts', 'limits', 'others'),
        'How many pieces an effect gets',
        'Each extra piece is this many times as likely as one fewer (0.3: few, 0.9: many). Rolled cards.',
    ),
    (
        'effects',
        'max_pieces',
        _R,
        'EFFECT_CAPS',
        'caps',
        ('conds', 'costs', 'acts', 'limits', 'others'),
        'Most pieces in one effect',
        'Conditions, costs, actions, restrictions and others (coins, dice, upkeep). Rolled cards.',
    ),
    (
        'effects',
        'effect_chance',
        _R,
        'EFFECT_CHANCE',
        'shares',
        ('m_fusion', 'm_ritual', 's_ritual'),
        'Chance of an effect',
        'How often Fusion and Ritual Monsters have an effect, and Ritual Spells an extra one. Rolled cards.',
    ),
    (
        'effects',
        'structure',
        _R,
        'STRUCTURE',
        'structure',
        ('always_on', 'timing', 'state', 'aura_state', 'cost'),
        'Effect layout per card frame',
        'How often an effect is always-on, has a timing, a condition, (always-on) a condition, a cost. Rolled cards; the game\'s values come from real cards.',
    ),
    (
        'effects',
        'power_decay',
        _R,
        'POWER_DECAY',
        'triples',
        ('conds', 'costs'),
        'Costs and conditions on strong effects',
        'Like "How many pieces", for an ordinary, a strong and a very strong effect. Older rolled model only.',
    ),
    (
        'effects',
        'power_mult',
        _R,
        'POWER_MULT',
        'triple',
        (0, 5),
        'Strong effects bring costs',
        'Timing, condition and cost chances are multiplied by this for an ordinary, a strong and a very strong effect.',
    ),
    (
        'effects',
        'crazy',
        _R,
        'CRAZY',
        'number',
        (0, 1),
        'Crazy-strong cards',
        'Share of cards that keep an effect stronger than real cards allow.',
    ),
    (
        'effects',
        'stat_jitter',
        _R,
        'STAT_JITTER',
        'int',
        (0, 3000),
        'ATK changes vary by',
        'Rolled ATK/DEF changes move this much up or down (steps of 100).',
    ),
    (
        'effects',
        'tilt',
        _R,
        'TILT',
        'number',
        (-10, 10),
        'Amounts lean low',
        'How strongly amounts (damage, LP, ATK...) lean to the low end: -3 makes the lowest about 20 times likelier than the highest; 0 makes all equal.',
    ),
    (
        'effects',
        'tilt_per_condition',
        _R,
        'TILT_PER_CONDITION',
        'number',
        (-5, 5),
        'Each condition raises amounts',
        'Each condition on an effect moves its amounts this much toward the high end.',
    ),
    (
        'effects',
        'genre_cap',
        _R,
        'GENRE_CAP',
        'int',
        (1, 12),
        'Most effect categories per card',
        'A card shows at most this many effect category icons (destroy, draw, burn...).',
    ),
    (
        'effects',
        'equip_only',
        _R,
        'EQUIP_ONLY',
        'number',
        (0, 1),
        'Equip Spells name what they equip to',
        'Share of rolled Equip Spells that only equip to some monsters.',
    ),
    (
        'effects',
        'win_min_conditions',
        _R,
        'WIN_MIN_CONDITIONS',
        'int',
        (1, 4),
        'Conditions an instant win needs',
        'A "you win the Duel" effect needs at least this many conditions.',
    ),
    (
        'effects',
        'tiers',
        _R,
        'TIERS',
        'tiers',
        ('common', 'uncommon', 'rare', 'very rare'),
        'Block rarity tiers',
        'The weight of each rarity tier of the hand-made blocks.',
    ),
    (
        'effects',
        'unique_tier',
        _R,
        'UNIQUE_TIER',
        'number',
        (0, 10),
        'Unique mechanics',
        'The weight of each unique mechanic (Exodia-like sets, countdowns...). The game: about 1 card in 50.',
    ),
    (
        'effects',
        'families',
        _R,
        'FAMILY_FACTORS',
        'factors',
        None,
        'Effect families',
        'How much likelier blocks of a family are (burn, draw, negate...). 1: the game, 0.5: half as often.',
    ),
    (
        'effects',
        'durations',
        _R,
        'STAT_DURATION_WEIGHTS',
        'durations',
        None,
        'How long ATK/DEF changes last',
        'Weights for until the End Phase, until the end of the opponent\'s turn, until the end of the Battle Phase, permanently.',
    ),
    (
        'effects',
        'coin',
        _R,
        'COIN_TAILS',
        'coin',
        None,
        'Coin tosses and calls',
        'What a lost toss or a wrong call does (weights), and the damage it deals.',
    ),
    (
        'blocks',
        'blocks',
        _R,
        'BLOCK_FACTORS',
        'blocks',
        None,
        'Blocks on, off and how often',
        'Per block: how much likelier it is (2: twice as often, 0.5: half). 0 turns it off: never rolled or dealt, and no real-card layout that keeps it whole.',
    ),
    (
        'blocks',
        'texts',
        _R,
        'texts',
        'texts',
        None,
        'Block wording',
        'New English text for a block. Keep its {placeholders}. Other languages show English for a changed clause unless the mod translates it (i18n/random/<lang>.json).',
    ),
    (
        'names',
        'exclude',
        _R,
        'NAME_POOLS',
        'cards',
        None,
        'Never use these names',
        'Card IDs or exact names no randomized card is named after.',
    ),
    (
        'names',
        'exclude_art',
        _R,
        'ART_POOLS',
        'cards',
        None,
        'Never use this art',
        'Card IDs or exact names whose picture no randomized card uses.',
    ),
    (
        'names',
        'extra',
        _R,
        'NAME_POOLS',
        'cards',
        None,
        'Also use these cards',
        'Cards (also this mod\'s own) whose names and pictures randomized cards may use.',
    ),
    (
        'names',
        'only',
        _R,
        'NAME_POOLS',
        'cards',
        None,
        'Use only these cards',
        'Names and art come only from these cards (and "Also use"), each kind keeping at least 10 cards.',
    ),
    (
        'names',
        'art_matches_type',
        _R,
        'ART_BY_RACE',
        'bool',
        None,
        'Monster art shows its Type',
        'On: a monster\'s picture is a real monster of its Type. Off: any monster\'s.',
    ),
    (
        'dealer',
        'real_cards',
        _R,
        'DEAL_MODE',
        'bool',
        None,
        'Deal from real cards',
        'On (the game): most cards are real cards\' layouts filled with shuffled real effect pieces. Off: every card is rolled from the blocks, so the Effects settings shape every card.',
    ),
    (
        'dealer',
        'rolled_share',
        _R,
        'ROLLED_SHARE',
        'number',
        (0, 1),
        'Rolled cards among dealt ones',
        'Share of cards rolled from blocks instead of dealt, for variety.',
    ),
    (
        'dealer',
        'whimsy',
        _R,
        'WHIMSY',
        'number',
        (0, 1),
        'Twists on dealt effects',
        'Chance a dealt effect gets one twist: an extra action, cost or condition, or one condition less.',
    ),
    (
        'dealer',
        'whimsy_copy',
        _R,
        'WHIMSY_COPY',
        'number',
        (0, 1),
        'Twists on copied effects',
        'The same chance when the dealt effect came out as an exact copy of a real card\'s effect.',
    ),
    (
        'dealer',
        'free_hand_summon',
        _R,
        'FREE_HAND_SUMMON',
        'number',
        (0, 1),
        'Free hand Special Summons',
        'Share of "Special Summon this card from your hand" effects left without a condition or cost.',
    ),
    (
        'dealer',
        'hand_cost_share',
        _R,
        'HAND_COST_SHARE',
        'number',
        (0, 1),
        'Hand Summons pay a cost',
        'Of the requirements those effects get, the share that are costs (the rest are conditions).',
    ),
]
KNOB = {(s, k): row for row in KNOBS for s, k in [row[:2]]}  # (section, key) -> its KNOBS row
# Card frame slots of the randomizer (the keys of randomizer.STRUCTURE) and the names the Mod Maker shows for them.
SLOT_NAMES = {
    'm_none': 'Normal Monster',
    'm_main': 'Effect Monster',
    'm_fusion': 'Fusion Monster',
    'm_ritual': 'Ritual Monster',
    's_normal': 'Normal Spell',
    's_quick': 'Quick-Play Spell',
    's_cont': 'Continuous Spell',
    's_equip': 'Equip Spell',
    's_field': 'Field Spell',
    's_ritual': 'Ritual Spell',
    't_normal': 'Normal Trap',
    't_cont': 'Continuous Trap',
    't_counter': 'Counter Trap',
}
# The kinds of piece an effect is built from (the keys of "count_decay" and "max_pieces") and their labels in the Maker.
PIECES = {
    'conds': 'Conditions and timings',
    'costs': 'Costs',
    'acts': 'Actions',
    'limits': 'Restrictions',
    'others': 'Coins, dice and upkeep',
}
# What a failed coin toss or wrong call can do to the player (the keys of "coin_tails" and "call_tails").
TAILS = ('none', 'damage', 'skip_turn', 'mill_opp_gy')
LEVEL_FRAMES = ('normal', 'effect', 'fusion', 'ritual')  # monster frames that have their own Level weights
MAX_WEIGHT = 1e6  # the largest weight a mod may give; only the weights' sizes against each other matter
MIN_POOL_CARDS = 10  # a names or art pool smaller than this is refused and the game's own is kept
TEST_SEED = 20261209  # seed of install_randomizer's test batch


def _report(text):
    # Records a problem once, here and in the mods' problem list.
    import mod_hooks

    if text not in problems:
        problems.append(text)
    if text not in mod_hooks.problems:
        mod_hooks.problems.append(text)


# ---- Reading and checking ---------------------------------------------------------------------------------------------
def _number(value, lo, hi, integer=False):
    # `value` as a number inside lo..hi (booleans and NaN are refused); ValueError says what is wrong, in the mod's words.
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        raise ValueError(f'{value!r} is not a number')
    if integer and value != int(value):
        raise ValueError(f'{value} is not a whole number')
    if not lo <= value <= hi:
        raise ValueError(f'{value} is not between {lo} and {hi}')
    return int(value) if integer else float(value)


def _keyed(value, keys, lo, hi, integer=False):
    # An object {name: number}; `keys` (or None for any name) lists the names allowed.
    if not isinstance(value, dict):
        raise ValueError('it must be an object of {name: number}')
    out = {}
    for name, number in value.items():
        if keys is not None and name not in keys:
            raise ValueError(f'"{name}" is not one of {", ".join(map(str, keys))}')
        out[name] = _number(number, lo, hi, integer)
    return out


def _check(section, key, value):
    """The cleaned value of one setting, or ValueError."""
    import randomizer as R

    _, _, _, _, kind, bounds, _, _ = KNOB[section, key]
    if kind in ('number', 'int'):
        return _number(value, bounds[0], bounds[1], kind == 'int')
    if kind == 'bool':
        if not isinstance(value, bool):
            raise ValueError('it must be true or false')
        return value
    if kind == 'weights':
        return _keyed(value, bounds, 0, MAX_WEIGHT)
    if kind == 'shares':
        return _keyed(value, bounds, 0, 1)
    if kind == 'decay':
        return _keyed(value, bounds, 0, 0.95)
    if kind == 'caps':
        out = _keyed(value, bounds, 0, 5, True)
        if out.get('acts', 1) < 1:
            raise ValueError('an effect needs at least 1 action')
        return out
    if kind == 'tiers':
        return _keyed(value, bounds, 0, 1000)
    if kind == 'factors':
        return _keyed(value, list(R.EFFECT_FAMILIES), 0, 10)
    if kind == 'types':
        return _keyed(value, list(R.RACES), 0, MAX_WEIGHT)
    if kind == 'attributes':
        return _keyed(value, list(R.ATTRIBUTES), 0, MAX_WEIGHT)
    if kind == 'durations':
        return _keyed(value, list(R.STAT_DURATIONS), 0, MAX_WEIGHT)
    if kind == 'triple':
        if not isinstance(value, list) or len(value) != 3:
            raise ValueError('it must be a list of 3 numbers')
        return [_number(v, *bounds) for v in value]
    if kind == 'triples':
        if not isinstance(value, dict):
            raise ValueError('it must be an object')
        out = {}
        for k, v in value.items():
            if k not in bounds:
                raise ValueError(f'"{k}" is not one of {", ".join(bounds)}')
            if not isinstance(v, list) or len(v) != 3:
                raise ValueError(f'{k} must be a list of 3 numbers')
            out[k] = [_number(number, 0, 0.95) for number in v]
        return out
    if kind == 'levels':
        if not isinstance(value, dict):
            raise ValueError('it must be an object of {frame: {Level: weight}}')
        out = {}
        for frame, table in value.items():
            if frame not in LEVEL_FRAMES:
                raise ValueError(f'"{frame}" is not one of {", ".join(LEVEL_FRAMES)}')
            if not isinstance(table, dict):
                raise ValueError(f'{frame} must be an object of {{Level: weight}}')
            row = {}
            for level, weight in table.items():
                level_number = _number(int(level) if str(level).isdigit() else level, 1, 12, True)
                row[level_number] = _number(weight, 0, MAX_WEIGHT)
            out[frame] = row
        return out
    if kind == 'structure':
        if not isinstance(value, dict):
            raise ValueError('it must be an object of {slot: {rate: 0-1}}')
        out = {}
        for slot, rates in value.items():
            if slot not in R.STRUCTURE:
                raise ValueError(
                    f'"{slot}" is not a card frame the randomizer knows ({", ".join(sorted(R.STRUCTURE))})'
                )
            out[slot] = _keyed(rates, bounds, 0, 1)
        return out
    if kind == 'coin':
        if not isinstance(value, dict):
            raise ValueError('it must be an object')
        out = {}
        for k, v in value.items():
            if k in ('coin_tails', 'call_tails'):
                out[k] = _keyed(v, TAILS, 0, MAX_WEIGHT)
            elif k == 'amounts':
                if not isinstance(v, list) or not v:
                    raise ValueError('amounts must be a list of numbers')
                out[k] = [_number(number, 100, 10000, True) for number in v]
            else:
                raise ValueError(f'"{k}" is not one of coin_tails, call_tails, amounts')
        return out
    if kind == 'blocks':
        if not isinstance(value, dict):
            raise ValueError('it must be an object of {block: multiplier}')
        categories = R.CATEGORIES
        out = {}
        for k, v in value.items():
            if not any(k in category_blocks for category_blocks in categories.values()):
                raise ValueError(f'there is no block "{k}"')
            out[k] = _number(v, 0, 100)
        return out
    if kind == 'texts':
        if not isinstance(value, dict):
            raise ValueError('it must be an object of {block: text}')
        out = {}
        for k, text in value.items():
            meta = next((category_blocks[k] for category_blocks in R.CATEGORIES.values() if k in category_blocks), None)
            if meta is None:
                raise ValueError(f'there is no block "{k}"')
            field = 'gen_text' if 'gen_text' in meta else 'text'
            if field not in meta:
                raise ValueError(f'the block "{k}" has no text of its own (the game writes it)')
            if not isinstance(text, str) or not text.strip() or len(text) > 400:
                raise ValueError(f'{k}: the text must be 1-400 characters')
            extra = set(re.findall(r'\{\w+\}', text)) - set(re.findall(r'\{\w+\}', meta[field]))
            if extra:
                raise ValueError(
                    f'{k}: {", ".join(sorted(extra))} is not a placeholder of this block (it has {", ".join(sorted(set(re.findall(r"{\w+}", meta[field])))) or "none"})'
                )
            out[k] = text.strip()
        return out
    if kind == 'cards':
        if not isinstance(value, list):
            raise ValueError('it must be a list of card IDs or names')
        out = []
        for v in value:
            card = _card(v)
            if card is None:
                raise ValueError(f'there is no card {v!r}')
            out.append(card['id'])
        return out
    raise ValueError('unknown setting')


_CARDS = None  # cache of _all_cards(): card id -> small dict of its name, text, type, race, attribute and kind


def _all_cards():
    """Every card the randomizer may name or draw: the game's cards, its custom cards and the mods' new cards."""
    global _CARDS
    if _CARDS is None:
        _CARDS = {}
        for name in ('data/era-cards.json', 'data/custom-cards.json'):
            try:
                rows = json.loads((ROOT / name).read_text(encoding='utf8'))
            except (OSError, ValueError):
                continue
            for row in rows if isinstance(rows, list) else []:
                try:
                    cid = int(row['id'])
                except (KeyError, TypeError, ValueError):
                    continue
                kind = (
                    'spell'
                    if row.get('type') == 'Spell Card'
                    else 'trap'
                    if row.get('type') == 'Trap Card'
                    else 'monster'
                )
                if 'Token' in str(row.get('type', '')):
                    continue
                _CARDS[cid] = dict(
                    id=cid,
                    name=str(row.get('name', '')),
                    desc=str(row.get('desc', '')),
                    type=str(row.get('type', '')),
                    race=str(row.get('race', '')),
                    attribute=str(row.get('attribute', '')),
                    kind=kind,
                )
    return _CARDS


def _card(ref):
    # A card from a mod's reference: its id (number or digits) or its exact name (any case); None if unknown.
    cards = _all_cards()
    if isinstance(ref, bool):
        return None
    if isinstance(ref, int) or (isinstance(ref, str) and ref.strip().isdigit()):
        return cards.get(int(ref))
    if isinstance(ref, str):
        wanted_name = ref.strip().lower()
        return next((card for card in cards.values() if card['name'].lower() == wanted_name), None)
    return None


def _entries():
    # The rows of mods/randomizer.json ([{"mod", "data"}], load order), or none when mods are off or the file is unreadable.
    try:
        import mod_hooks

        path = ROOT / 'mods/randomizer.json'
        return json.loads(path.read_text(encoding='utf8')) if path.exists() and mod_hooks.enabled() else []
    except (OSError, ValueError) as error:
        _report(f'The randomizer settings of the mods could not be read ({error}).')
        return []


def _merge(into, section, key, value):
    # Adds one checked setting to the merged data: later mods win, but name lists are joined and nested objects are
    # merged key by key.
    have = into.setdefault(section, {})
    if section == 'names' and key in ('exclude', 'exclude_art', 'extra', 'only'):
        have[key] = list(dict.fromkeys(have.get(key, []) + value))
    elif isinstance(value, dict) and isinstance(have.get(key), dict):
        merged = dict(have[key])
        for k, v in value.items():
            merged[k] = dict(merged[k], **v) if isinstance(v, dict) and isinstance(merged.get(k), dict) else v
        have[key] = merged
    else:
        have[key] = value


def data():
    """The mods' randomizer.json settings, checked and merged in load order (later mods win)."""
    global _data
    if _data is not None:
        return _data
    _data = {}
    for entry in _entries():
        mod, settings = entry.get('mod', 'A mod'), entry.get('data')
        if not isinstance(settings, dict):
            _report(f'{mod}: randomizer.json must be a JSON object.')
            continue
        for section, values in settings.items():
            if section.startswith('_'):
                continue
            if section not in dict(SECTIONS):
                _report(
                    f'{mod}: randomizer.json has the unknown section "{section}" ({", ".join(section_id for section_id, _ in SECTIONS)}).'
                )
                continue
            if not isinstance(values, dict):
                _report(f'{mod}: randomizer.json "{section}" must be an object.')
                continue
            for key, value in values.items():
                if key.startswith('_'):
                    continue
                if (section, key) not in KNOB:
                    _report(
                        f'{mod}: randomizer.json "{section}" has the unknown setting "{key}" (the game keeps its own).'
                    )
                    continue
                try:
                    _merge(_data, section, key, _check(section, key, value))
                except (ValueError, TypeError) as error:
                    _report(f'{mod}: randomizer.json {section}.{key}: {error} (the game keeps its own).')
    return _data


# ---- Applying ---------------------------------------------------------------------------------------------------------
class _Undo(list):
    # A list of ways to put things back. Every change made to randomizer.py goes through set() / item(), so run()
    # can undo all of them if the settings together break the randomizer.
    def set(self, module, name, value):
        old = getattr(module, name)
        self.append(lambda: setattr(module, name, old))
        setattr(module, name, value)

    # Like set(), for one entry of a dict; undoing removes the entry again if it was new.
    def item(self, table, key, value):
        had, old = key in table, table.get(key)
        self.append(lambda: table.__setitem__(key, old) if had else table.pop(key, None))
        table[key] = value

    # Undoes every change, newest first.
    def run(self):
        for restore in reversed(self):
            restore()
        self.clear()


def _get(section, key, default=None):
    # One merged setting, or `default`.
    return data().get(section, {}).get(key, default)


def _apply(R, undo):
    """Every randomizer.py setting. ValueError: a combination that cannot work (reported, nothing kept)."""
    for (section, key), row in KNOB.items():
        module, name, kind = row[2], row[3], row[4]
        if module != _R or key not in data().get(section, {}):
            continue
        value = data()[section][key]
        if kind in ('number', 'int'):
            undo.set(R, name, value)
        elif kind == 'weights':
            table = dict(getattr(R, name), **value)
            if not any(table.values()):
                raise ValueError(f'shapes.{key}: at least one weight must be above 0')
            undo.set(R, name, type(getattr(R, name))(table))
            undo.set(R, 'SHAPE_PICK', True)
        elif kind in ('shares', 'decay', 'caps', 'factors'):
            undo.set(R, name, dict(getattr(R, name), **value))
    shapes, effects, names, dealer = (data().get(s, {}) for s in ('shapes', 'effects', 'names', 'dealer'))
    # Below: settings that need more than copying a number. Each change is recorded in `undo`.
    if 'monster_kinds' in shapes:
        if sum(R.MONSTER_KINDS.values()) > 1:
            raise ValueError('shapes.monster_kinds: the shares add up to more than 1')
        undo.set(R, 'KINDS_OFF', {k for k, v in shapes['monster_kinds'].items() if v == 0})
    if 'levels' in shapes:
        levels = dict(R.LEVELS)
        for frame, row in shapes['levels'].items():
            table = Counter(R.LEVELS[frame])
            table.update({level: 0 for level in row})
            for level, weight in row.items():
                table[level] = weight
            table = Counter({level: weight for level, weight in table.items() if weight > 0})
            if not table:
                raise ValueError(f'shapes.levels.{frame}: at least one Level must have a weight above 0')
            levels[frame] = table
        undo.set(R, 'LEVELS', levels)
        undo.set(R, 'LEVEL_PICK', set(shapes['levels']))
    if 'types' in shapes or 'attributes' in shapes:
        races = Counter(R.RACE_WEIGHTS)
        races.update({k: 0 for k in shapes.get('types', {})})
        for k, weight in shapes.get('types', {}).items():
            races[k] = weight
        attributes = Counter(R.ATTR_WEIGHTS)
        for k, weight in shapes.get('attributes', {}).items():
            attributes[k] = weight
        # A Type or Attribute weight of 0 removes every pair that uses it; the other weights scale the real-monster
        # pair table (PAIR_WEIGHTS), so a Type and Attribute still go together as on real cards.
        race_scale = {k: (races[k] / R.RACE_WEIGHTS[k] if R.RACE_WEIGHTS.get(k) else 0) for k in races}
        attribute_scale = {k: (attributes[k] / R.ATTR_WEIGHTS[k] if R.ATTR_WEIGHTS.get(k) else 0) for k in attributes}
        pairs = Counter(
            {
                pair: weight * race_scale.get(pair[0], 0) * attribute_scale.get(pair[1], 0)
                for pair, weight in R.PAIR_WEIGHTS.items()
            }
        )
        pairs = Counter({pair: weight for pair, weight in pairs.items() if weight > 0})
        if not pairs:
            raise ValueError(
                'shapes.types / attributes: no Type and Attribute pair is left (real monsters pair them, e.g. no WATER Fiends)'
            )
        undo.set(R, 'RACE_WEIGHTS', Counter({k: weight for k, weight in races.items() if weight > 0}))
        undo.set(R, 'ATTR_WEIGHTS', Counter({k: weight for k, weight in attributes.items() if weight > 0}))
        undo.set(R, 'PAIR_WEIGHTS', pairs)
        undo.set(
            R,
            'MATERIAL_RACES',
            {race: weight for race, weight in R.MATERIAL_RACES.items() if races.get(race, 0) > 0} or R.MATERIAL_RACES,
        )
        undo.set(R, 'PAIR_PICK', True)
    if 'effect_chance' in effects:
        undo.set(R, 'EFFECT_CHANCE_MOD', dict(effects['effect_chance']))
    if 'structure' in effects:
        for slot, rates in effects['structure'].items():
            for k, v in rates.items():
                undo.item(R.STRUCTURE[slot], k, v)
    if 'power_decay' in effects:
        undo.set(R, 'POWER_DECAY', dict(R.POWER_DECAY, **{k: tuple(v) for k, v in effects['power_decay'].items()}))
    if 'power_mult' in effects:
        undo.set(R, 'POWER_MULT', tuple(effects['power_mult']))
    if 'tiers' in effects or 'unique_tier' in effects:
        old = dict(R.TIERS)
        new = dict(old, **effects.get('tiers', {}))
        new['unique'] = effects.get('unique_tier', old['unique'])
        for k, tier in R.RARITY.items():
            if R.BLOCK_WEIGHTS.get(k) == old.get(tier) and new[tier] != old[tier]:
                undo.item(R.BLOCK_WEIGHTS, k, new[tier])
        for tier, v in new.items():
            undo.item(R.TIERS, tier, v)
    if 'durations' in effects:
        weights = tuple(
            effects['durations'].get(k, weight) for k, weight in zip(R.STAT_DURATIONS, R.STAT_DURATION_WEIGHTS)
        )
        if not any(weights):
            raise ValueError('effects.durations: at least one weight must be above 0')
        undo.set(R, 'STAT_DURATION_WEIGHTS', weights)
    if 'coin' in effects:
        for key, name in (('coin_tails', 'COIN_TAILS'), ('call_tails', 'CALL_TAILS')):
            if key in effects['coin']:
                table = dict(getattr(R, name), **effects['coin'][key])
                if not any(table.values()):
                    raise ValueError(f'effects.coin.{key}: at least one weight must be above 0')
                undo.set(R, name, table)
        if 'amounts' in effects['coin']:
            undo.set(R, 'COIN_AMOUNTS', tuple(effects['coin']['amounts']))
    blocks = data().get('blocks', {})
    if 'blocks' in blocks:
        factors = blocks['blocks']
        off = {k for k, v in factors.items() if v == 0}
        undo.set(R, 'BLOCK_FACTORS', {k: v for k, v in factors.items() if v != 0 and v != 1})
        undo.set(R, 'BLOCKS_OFF', off)
        undo.set(R, 'DEAL_OFF', set(R.DEAL_OFF) | off)
    if 'texts' in blocks:
        for k, text in blocks['texts'].items():
            meta = next(category_blocks[k] for category_blocks in R.CATEGORIES.values() if k in category_blocks)
            undo.item(meta, 'gen_text' if 'gen_text' in meta else 'text', text)
    if names:
        _names(R, undo, names)
    if 'real_cards' in dealer:
        undo.set(R, 'DEAL_MODE', bool(dealer['real_cards'] and R.DECK))


def _names(R, undo, names):
    # "names" section: which real cards the randomizer may take names and art from (exclude, exclude_art, extra, only).
    # A pool with fewer than 10 cards is refused and the game's own is kept.
    cards = _all_cards()
    no_name, no_art = set(names.get('exclude', ())), set(names.get('exclude_art', ()))
    extra = [cards[i] for i in names.get('extra', ()) if i in cards]
    only = set(names.get('only', ()))
    groups = {'monster': R.MONSTERS, 'spell': R.SPELLS, 'trap': R.TRAPS}
    name_pools, art_pools, by_race = {}, {}, {}

    def pool(kind, group, off):
        have = {card['id'] for card in group}
        rows = [card for card in group if card['id'] not in off and (not only or card['id'] in only)]
        rows += [
            dict(card) for card in extra if card['kind'] == kind and card['id'] not in have and card['id'] not in off
        ]
        rows += [
            dict(card)
            for card in (cards[i] for i in only if i in cards)
            if card['kind'] == kind
            and card['id'] not in have
            and card['id'] not in off
            and card['id'] not in {row['id'] for row in rows}
        ]
        return rows

    for kind, group in groups.items():
        changed = no_name or no_art or extra or only
        if not changed:
            continue
        name_rows, art_rows = pool(kind, group, no_name), pool(kind, group, no_art)
        for label, rows, target in (('names', name_rows, name_pools), ('art', art_rows, art_pools)):
            if len(rows) < MIN_POOL_CARDS:
                _report(
                    f'Randomizer mods: only {len(rows)} {kind} cards are left for {label} (at least 10 are needed), so the game\'s {kind} {label} are kept.'
                )
            elif [card['id'] for card in rows] != [card['id'] for card in group]:
                target[id(group)] = rows
    art_monsters = art_pools.get(id(R.MONSTERS))
    if names.get('art_matches_type', True) is False:
        for race in R.RACES:
            by_race[race] = art_monsters or R.MONSTERS
    elif art_monsters is not None:
        for race in R.RACES:
            by_race[race] = [card for card in art_monsters if card.get('race') == race]
    undo.set(R, 'NAME_POOLS', name_pools)
    undo.set(R, 'ART_POOLS', art_pools)
    undo.set(R, 'ART_BY_RACE', {race: rows for race, rows in by_race.items() if rows})


def _clear_caches(R):
    # randomizer.py caches its candidate lists and dealt cards; they must be rebuilt after any setting changes.
    for name in ('_CANDIDATES', '_WEIGHTS', '_SAMPLE_WEIGHTS', '_USE_WEIGHTS'):
        getattr(R, name).clear()
    del R._DEALERS[:]


def install_randomizer(R):
    """Called at the end of randomizer.py: the mods' randomizer settings, then a test batch of cards."""
    if not any(s in data() for s in ('shapes', 'effects', 'blocks', 'names', 'dealer')):
        return
    undo = _Undo()
    try:
        _apply(R, undo)
        _clear_caches(R)
        # A test batch: settings that leave a card frame nothing to roll fail here, not in a player's run.
        R.make_cards(TEST_SEED, [(None, None)] * 12 + [('monster', 'effect'), ('spell', None), ('trap', None)])
    except Exception as error:  # noqa: BLE001 - any failure undoes every setting
        undo.run()
        _report(
            f'Randomizer mods: these settings together stop the randomizer from making cards ({type(error).__name__}: {error}), '
            'so it uses the game\'s settings.'
        )
    finally:
        _clear_caches(R)


def install_random_cards(C):
    """Called at the end of random_cards.py: pack size, Copycat's pool, the shop chance."""
    for (section, key), row in KNOB.items():
        if row[2] == _C and key in data().get(section, {}):
            setattr(C, row[3], data()[section][key])
    C.PACK_INFO['size'] = C.PACK_SIZE


# ---- The Mod Maker's data (tools/export_mod_maker_data.py) -------------------------------------------------------------
def _plain(value):
    # The value as plain JSON data (Counters and sets become dicts and lists, floats are rounded).
    if isinstance(value, Counter):
        value = dict(value)
    if isinstance(value, dict):
        return {str(k): _plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_plain(v) for v in value]
    if isinstance(value, float):
        return round(value, 4)
    return value


def catalogue():
    """Every setting with its label, help, bounds and the game's value, the blocks with how often real cards use them,
    for the Maker's Randomizer pages."""
    import randomizer as R, random_cards as C

    mods = {_R: R, _C: C}
    knobs = []
    for section, key, module, name, kind, bounds, label, help_text in KNOBS:
        module_object = mods[module]
        if kind == 'levels':
            default = {frame: dict(sorted(R.LEVELS[frame].items())) for frame in LEVEL_FRAMES}
        elif kind == 'durations':
            default = dict(zip(R.STAT_DURATIONS, R.STAT_DURATION_WEIGHTS))
        elif kind == 'coin':
            default = dict(coin_tails=R.COIN_TAILS, call_tails=R.CALL_TAILS, amounts=list(R.COIN_AMOUNTS))
        elif kind == 'structure':
            default = {
                slot: {k: v for k, v in R.STRUCTURE[slot].items() if k in bounds} for slot in sorted(R.STRUCTURE)
            }
        elif kind == 'triples':
            default = {k: R.POWER_DECAY[k] for k in bounds}
        elif kind == 'tiers':
            default = {k: R.TIERS[k] for k in bounds}
        elif kind == 'cards' or kind == 'blocks' or kind == 'texts':
            default = None
        elif key == 'art_matches_type':
            default = True
        elif key == 'real_cards':
            default = bool(R.DEAL_MODE)
        else:
            default = getattr(module_object, name)
        row = dict(section=section, key=key, kind=kind, label=label, help=help_text, default=_plain(default))
        if kind in ('number', 'int', 'triple'):
            row.update(min=bounds[0], max=bounds[1])
        elif isinstance(bounds, tuple) and kind not in ('bool',):
            row['keys'] = list(bounds)
        if kind == 'types':
            row['keys'] = list(R.RACES)
        elif kind == 'attributes':
            row['keys'] = list(R.ATTRIBUTES)
        elif kind == 'factors':
            row['keys'] = list(R.EFFECT_FAMILIES)
        elif kind == 'durations':
            row['keys'] = list(R.STAT_DURATIONS)
        knobs.append(row)
    # Per block: [category, pieces in the real-card deal, rolled by the generator in some frame].
    dealt = Counter(piece['k'] for bag in ((R.DECK or {}).get('bags') or {}).values() for piece in bag)
    rolled = {k for category in R.CATEGORIES for slot in SLOT_NAMES for k in R._find_candidates(category, slot)}
    blocks = {
        k: [category, dealt.get(k, 0), int(k in rolled)]
        for category, table in R.CATEGORIES.items()
        for k in table
        if dealt.get(k) or k in rolled
    }
    return dict(
        sections=[dict(id=section_id, title=title) for section_id, title in SECTIONS],
        knobs=knobs,
        blocks=blocks,
        slots=SLOT_NAMES,
        pieces=PIECES,
        durations={k: v.strip() or 'permanently' for k, v in R.STAT_DURATIONS.items()},
    )
