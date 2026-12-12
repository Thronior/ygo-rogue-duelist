"""Game data for the Mod Maker (docs/modding/DESIGN.md step 7): a read-only snapshot without any secret.

  python/python.exe tools/export_mod_maker_data.py <output.json>

Writes cards, packs, characters and loadouts, opponents, decks, relics (no fused relics), the relic effect kinds a mod
can use without code, the randomizer's effect blocks with the game's real-card block effects as starting points,
Challenge Level texts and the profile numbers achievements can count.

Mod makers see everything about how the game works (user, 2026-12-07): fused relics, shop category relics, the loadout
relic lists and every shop weight are in it. Never in it: hidden coin feats, cheat mode and debug codes, secret duels,
the Time Wizard secret. tools/tests/test_mod_maker_data.py checks the file for them.
"""

import glob, json, os, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

import campaign as g  # noqa: E402
import content, relic_fusions, randomizer, challenge_levels  # noqa: E402
from artifact_text import description  # noqa: E402

MACHINE_CLONE_TOKEN = 190000059  # the relics' Machine Clone Token (see tokens())
TYPE_MONSTER = 1  # EDOPro TYPE_MONSTER bit of a card's type
ARCHETYPE_BITS = 0xFFF  # the low 12 bits of a set code are the base archetype
SET_CODE_MASK = 0xFFFF  # one 16-bit set code; EDOPro's setcode packs up to four
OT_RUSH = 0x200  # EDOPro's "ot" (scope) bit of Rush Duel cards
TYPE_TAG_PREFIX_LENGTH = 5  # len('race:') == len('attr:') in a card category tag
SET_TAG_PREFIX_LENGTH = 4  # len('set:')

# Relic effect kinds that work from data alone (passives.py, campaign_expansion.amount): a mod relic may use these.
EFFECT_KINDS = [
    'atk',
    'def',
    'both',
    'normal',
    'tribute',
    'small',
    'pierce',
    'empty_hand',
    'solo',
    'diversity',
    'normal_grave',
    'eclipse',
    'dial',
    'underdog',
    'empty_draw',
    'standby',
    'burn',
    'reduce',
    'trap_negate',
    'spell_negate',
    'phoenix',
    'gold',
    'victory_heal',
    'shop_heal',
    'enemy_lp',
    'opening',
]
# Profile numbers a mod's achievements can count.
PROFILE_METRICS = [
    'wins',
    'runs',
    'victories',
    'max_gold',
    'max_bought',
    'max_artifacts',
    'decks_bought',
    'highest_challenge_level',
]


def cards():
    """Every game card as [id, name, type, race, attribute, level, atk, defense, text]."""
    return [
        [
            card['id'],
            card['name'],
            card['type'],
            card.get('race', ''),
            card.get('attribute', ''),
            card.get('level', 0),
            card.get('atk', 0),
            card.get('defense', 0),
            card.get('desc', ''),
        ]
        for card in g.CARDS
    ]


def tokens():
    """The game's Tokens (data/tokens.json, data/custom-tokens.json) with their stats from the duel engine's data, for the
    Mod Maker's token picker on blocks that make a token."""
    import randomizer

    root = Path(__file__).resolve().parents[1]
    engine = json.loads((root / 'android/web/engine-data.json').read_text(encoding='utf8'))
    rows = json.loads((root / 'data/tokens.json').read_text(encoding='utf8')) + json.loads(
        (root / 'data/custom-tokens.json').read_text(encoding='utf8')
    )
    name_of = lambda bits, table: next((name for name, value in table.items() if value == bits), '')
    offered, seen = [], set()
    for token in rows:
        stats = engine.get(str(token['id']))
        # Tokens that copy a monster's stats (Clone Token...) have none of their own: not offered. The relics' Machine
        # Clone Token (190000059, user Dec 12) has 0/0 placeholders for the same reason.
        if (
            not stats
            or token['id'] in seen
            or stats['level'] <= 0
            or stats['attack'] < 0
            or token['id'] == MACHINE_CLONE_TOKEN
        ):
            continue
        seen.add(token['id'])
        offered.append(
            dict(
                id=token['id'],
                name=token['name'],
                race=name_of(int(stats['race']), randomizer.RACES),
                attr=name_of(int(stats['attribute']), randomizer.ATTRIBUTES),
                level=stats['level'],
                atk=stats['attack'],
                defense=stats['defense'],
            )
        )
    return sorted(offered, key=lambda t: t['name'])


def token_blocks():
    """randomizer.TOKEN_BLOCKS: where a token-making block keeps the picked token's code and stats."""
    import randomizer

    return {
        key: dict(keys=block['keys'], **({'filter': block['filter']} if 'filter' in block else {'text': block['text']}))
        for key, block in randomizer.TOKEN_BLOCKS.items()
    }


def characters():
    """The playable duelists: sprite, pack, and each loadout's cards, starting relic and starting packs."""
    duelists = []
    for i in content.PLAYABLE_IDS:
        character = content.CHARACTERS[i]
        loadouts = [character.get('loadout_name', 'Standard')] + (
            [character['alternate']['name']] if character.get('alternate') else []
        )
        rows = [
            dict(
                name=loadouts[0],
                cards=list(character.get('cards') or []),
                starting_relic=character.get('starting_relic'),
                starting_packs=list(character.get('starting_packs') or []),
            )
        ]
        if character.get('alternate'):
            alternate = character['alternate']
            rows.append(
                dict(
                    name=alternate.get('name'),
                    cards=list(alternate.get('cards') or []),
                    starting_relic=alternate.get('starting_relic'),
                    starting_packs=list(alternate.get('starting_packs') or []),
                )
            )
        duelists.append(
            dict(
                id=i,
                name=character['name'],
                sprite=character['sprite'],
                pack=character['pack'],
                starting_relic=character['starting_relic'],
                loadouts=loadouts,
                loadoutInfo=rows,
            )
        )
    return duelists


def relics():
    # Nothing is hidden from mod makers (user 2026-12-07): fused relics are listed too, marked "fused".
    rows = []
    for key, (name, price, desc) in content.ARTIFACTS.items():
        if key in content.RETIRED_ARTIFACTS:
            continue
        info = content.ART_INFO[key]
        extra = {}
        if key in relic_fusions.KEYS:
            extra = dict(fused=True, pieces=list(relic_fusions.RECIPES[key]))
            if key in relic_fusions.NEEDED:
                extra['needed'] = relic_fusions.NEEDED[key]
        if key in SHADOW:
            extra['shadow'] = True
        if info['effect'] in AMOUNT_KINDS or key in OUTSIDE_KEYS:
            extra['outside'] = True
        if info['effect'] in AMOUNT_KINDS:
            # The game reads its amount outside duels: amount(run, effect) in a relic's Python can stand in for it.
            extra['amountKind'] = True
        rows.append(
            dict(
                key=key,
                name=name,
                price=price,
                description=desc,
                effect=info['effect'],
                tag=info['tag'],
                amount=info.get('amount', 0),
                **extra,
            )
        )
    return rows


# Relics with effects outside duels (user 2026-12-07: their code can be changed too): run-wide totals the game reads with
# campaign_expansion.amount(run, kind), and relics the campaign code checks by name (approved_relics.has / copies).
def _outside():
    import re

    kinds, keys = set(), set()
    for name in (
        'campaign_expansion.py',
        'campaign.py',
        'shop_rewards.py',
        'reward_slots.py',
        'cursed_relics.py',
        'choice_relics.py',
    ):
        path = ROOT / name
        if not path.exists():
            continue
        text = path.read_text(encoding='utf8')
        kinds |= set(re.findall(r"amount\(\w+,\s*'([a-z_]+)'", text))
        keys |= set(re.findall(r"ar\.(?:has|copies|free_use)\(\w+,\s*'([a-z_]+)'", text))
    return kinds, keys


AMOUNT_KINDS, OUTSIDE_KEYS = _outside()
SHADOW = set(__import__('cursed_relics').approved())


def relic_code():
    """data/relic-code.json for the Mod Maker: each game relic's own duel Lua, as passives.script writes it for a run that
    owns only that relic (the lines a run without it does not have). The Maker loads it when a game relic is changed."""
    import passives

    base = dict(artifacts=[], curses=[], challenge_level=0, round=2, loop=0, lp=8000, character=0)
    plain = set(passives.script(base).splitlines())
    code = {}
    for key in content.ARTIFACTS:
        if key in content.RETIRED_ARTIFACTS:
            continue
        try:
            # The first line is the duel's metadata for the client (-- SHADOW_RUN_AI {...}), not the relic's code.
            lines = [
                line
                for line in passives.script(dict(base, artifacts=[key])).splitlines()
                if line not in plain and not line.startswith('-- SHADOW_RUN_AI')
            ]
        except Exception:
            continue
        if lines:
            code[key] = chr(10).join(lines)
    return code


def curses():
    """The boss curses (key, name, description)."""
    return [dict(key=key, name=curse[0], description=curse[1]) for key, curse in content.CURSES.items()]


def shop_categories():
    """The shop categories a mod may change (weights.json shop_categories): their cards, and the relics that come
    CATEGORY_RELIC_BOOST times as often after a Duel in that category. Each relic has a tier (user 2026-12-07): strong takes
    the whole boost, medium and light take tier_shares of its gain (x5 / x3 / x2 at the default)."""
    import shop_rewards

    categories = []
    for key in sorted(shop_rewards.LABELS):
        categories.append(
            dict(
                key=key,
                name=shop_rewards.LABELS[key],
                offered=key in shop_rewards.reward_keys(),
                relics=sorted(shop_rewards.category_relics(key)),
                tiers=shop_rewards.category_tiers(key),
                cards=[card['id'] for card in g.CARDS if shop_rewards.matches(card, key)],
            )
        )
    return dict(
        boost=shop_rewards.CATEGORY_RELIC_BOOST,
        tier_shares=dict(shop_rewards.CATEGORY_TIERS_SHARE),
        categories=categories,
    )


TAG_NAMES = {
    'level:low': 'Level 3 or lower monsters',
    'level:4': 'Level 4 monsters',
    'level:high': 'Level 5 or higher monsters',
    'level:7+': 'Level 7 or higher monsters',
    'level:7+dragon': 'Level 7 or higher Dragons',
    'normal': 'Normal Monsters',
    'normal:small': 'Level 3 or lower Normal Monsters',
    'spirit': 'Spirit monsters',
    'union': 'Union monsters',
    'flip': 'Flip monsters',
    'fusion': 'Fusion cards',
    'ritual': 'Ritual cards',
    'gadget': 'Gadgets',
    'guardian': 'The six Guardians',
    'gate_trio': 'Sanga, Kazejin and Suijin',
    'chaos': 'Chaos monsters (banish LIGHT and DARK)',
    'toon': 'Toon cards',
    'destiny': 'Destiny Board and Spirit Messages',
    'wall': 'Walls (DEF 1500+ above ATK)',
    'high_def': 'High DEF monsters',
    'graveyard': 'Cards that use the Graveyard',
    'equip': 'Equip Spells',
    'field': 'Field Spells',
    'continuous': 'Continuous Spells and Traps',
    'trap_monster': 'Trap monsters',
    'burn': 'Burn (inflict damage)',
    'heal': 'LP gain',
    'lp_cost': 'LP costs',
    'banish': 'Banish',
    'spell_counter': 'Spell Counters',
    'token': 'Tokens',
    'coin': 'Coin tosses',
    'dice': 'Dice rolls',
}
TUNING_HELP = {
    'BROAD': 'Share of the Deck (Types, Attributes) that earns a single its full boost',
    'COMMON': 'Same, for Level and wall categories',
    'NARROW': 'Threshold kept for card-count categories',
    'CEILING_MIN': 'Least a category boosts its singles',
    'CEILING_MAX': 'Most a category boosts its singles',
    'ARCHETYPE_CEILING': 'Boost ceiling of archetype categories',
    'NARROW_HALF': 'Cards (in a 20-card Deck) for half the boost of a card-count category',
    'NARROW_FULL': 'Cards for the full boost',
    'MARK_YES_COPIES': 'Copies a Yes-marked owned card counts as',
    'NEUTRAL_CARD_CAP': 'Most a plain staple gains from the average',
    'DEAD_CARD': 'Factor for a single whose categories the Deck lacks',
    'CARD_BOOST_CAP': 'Most a single can be boosted',
    'RELATED_BOOST': 'Factor for singles that name (or are named by) a Deck card',
    'THEME_START': 'Chance a fitting relic theme is offered',
    'THEME_TOP': 'Most chance a theme reaches',
    'THEME_CATEGORY': 'Theme chance when the shop category after a Duel shares it',
    'BOOST_CAP': 'Most a relic can be boosted',
    'NOT_OWNED': 'Factor while a relic\'s named cards are missing',
    'DEAD_RELIC': 'Factor for a relic whose cards the Deck lacks',
    'LOW_LP_SLOPE': 'LP-recovery relics: extra weight at 0 LP',
    'SKIPPED': 'Factor for a relic offered and not bought',
    'SKIP_VISITS': 'Shops that factor lasts',
    'PRICEY': 'Early shops: factor for relics far above your coins',
    'EARLY_SHOPS': 'How many shops count as early',
    'EARLY_SLACK': 'Coins above yours a relic may cost before it counts as pricey',
    'LOADOUT_MIN': 'Least boost of a loadout relic',
    'SHOP_RELIC_WEIGHT': 'Weight of shop relics (prices, rerolls...)',
    'FAMILY_BASE': 'Family relics: base weight',
    'FAMILY_PER_CARD': 'Family relics: weight per matching Deck card',
    'FAMILY_CAP': 'Family relics: most weight',
    'FUSED_STOCK_BOOST': 'Fused stock relics: factor for their cards',
    'FUSED_STOCK_CAP': 'Fused stock relics: most a card gains',
    'WEIGHTED_SHOP_SLOTS': 'Shop relic slots that use the full weighting (the rest are random)',
    'RANDOM_SLOT_BOOSTED': 'Random slots: factor for boosted relics',
    'FOCUS_WEIGHT': 'Shop category: weight of its core cards',
    'SUPPORT_WEIGHT': 'Shop category: weight of its support cards',
    'WEAK_NORMAL_WEIGHT': 'Weak Normal Monsters in a shop category',
    'REMOVAL_WEIGHT': 'Weight of removal categories after a Duel',
    'CATEGORY_WEIGHTED_SLOTS': 'Opponent categories picked with the Deck weighting',
    'DIVINE_WEIGHT': 'Weight of the DIVINE category',
    'ULTRA_WEIGHT': 'Shop and pack weight of Ultra Rare and limited cards',
}


def _set_name(ids, code):
    """A readable name for a set code data/archetypes.json does not name: the words its cards' names start with, else two
    of its cards."""
    cards = sorted(g.BY_ID[i]['name'] for i in ids if i in g.BY_ID)
    words = [name.split() for name in cards]
    common = []
    for parts in zip(*words):
        if len(set(parts)) != 1:
            break
        common.append(parts[0])
    prefix = ' '.join(common).strip(' -"')
    if len(prefix) >= 3:
        return f'"{prefix}" cards'
    return ', '.join(cards[:2]) + (' and more' if len(cards) > 2 else '') + f' (0x{code:x})'


def weights():
    """Everything that weighs the shop (mod_weights.py): card categories with their cards, the relics following them,
    loadout relics, named cards, rarity, relic groups and the tuning numbers. Mod makers see all of it (user, 2026-12-07)."""
    import relic_affinity as ra, archetype_relics as ar, shop_rewards, card_rarity, mod_weights
    from content import ARTIFACTS, RETIRED_ARTIFACTS

    tags, sets = {}, {}
    for card in g.CARDS:
        for tag in ra.card_tags(card):
            tags.setdefault(tag, []).append(card['id'])
        for tag in ra.card_weight_tags(card, raw=True):
            if tag.startswith('set:'):
                sets.setdefault(tag, []).append(card['id'])
    try:
        names = {
            int(archetype['setcode']) & ARCHETYPE_BITS: archetype['name']
            for archetype in json.loads((ROOT / 'data/archetypes.json').read_text(encoding='utf8'))['archetypes']
        }
    except (OSError, ValueError, KeyError):
        names = {}
    ceilings = ra.compute_card_ceilings()
    kinds = {ra.BROAD: 'broad', ra.COMMON: 'common', ra.NARROW: 'narrow'}
    categories = {}

    def default_kind(t):
        return 'narrow' if t.startswith('set:') else 'broad' if t.startswith(('race:', 'attr:')) else 'narrow'

    for tag, ids in sorted(tags.items()):
        if not tag.split(':')[-1]:
            continue
        name = TAG_NAMES.get(tag) or (
            tag[TYPE_TAG_PREFIX_LENGTH:] + ' monsters'
            if tag.startswith('race:')
            else tag[TYPE_TAG_PREFIX_LENGTH:] + ' monsters'
            if tag.startswith('attr:')
            else tag
        )
        categories[tag] = dict(
            name=name,
            group='type' if tag.startswith('race:') else 'attribute' if tag.startswith('attr:') else 'feature',
            kind=default_kind(tag),
            ceiling=ceilings.get(tag),
            boostCards=not tag.startswith(ra.CARD_TAG_SKIP),
            cards=ids,
        )
    for tag, ids in sorted(sets.items(), key=lambda x: int(x[0][SET_TAG_PREFIX_LENGTH:])):
        code = int(tag[SET_TAG_PREFIX_LENGTH:])
        # Archetypes with only 1 monster (and one-card ones) are left out of the Maker (user, 2026-12-07); a mod may
        # still name "set:<code>" in weights.json. Spell/Trap groups (Spirit Message, Trap Hole) stay.
        if len(ids) <= 1 or sum(1 for card_id in ids if g.BY_ID[card_id]['data']['type'] & TYPE_MONSTER) == 1:
            continue
        categories[tag] = dict(
            name=names.get(code) or _set_name(ids, code),
            group='archetype',
            kind='narrow',
            ceiling=ceilings.get(tag, ra.ARCHETYPE_CEILING),
            boostCards=True,
            cards=ids,
        )
    # All the relics of one archetype share one card list (relic_affinity.theme_card_lists, user 2026-12-07): one category
    # per archetype, "relic:<first relic key>", which every relic of it follows. Editing it edits the whole archetype's list.
    lists, families = ra.theme_card_lists(), ra.relic_families()
    family_of = {}
    for key, ids in sorted(lists.items()):
        family = [
            member for member in families.get(key, (key,)) if member in ARTIFACTS and member not in RETIRED_ARTIFACTS
        ] or [key]
        family_of[key] = family[0]
        if key == family[0] and key in ARTIFACTS:
            categories['relic:' + key] = dict(
                name=' / '.join(ARTIFACTS[member][0] for member in family) + ' cards',
                group='relic',
                kind='set',
                ceiling=None,
                boostCards=False,
                cards=sorted(ids),
                relics=family,
            )
    themes = {}
    for key in ARTIFACTS:
        if key in RETIRED_ARTIFACTS:
            continue
        rules = [dict(categories=['relic:' + family_of[key]], kind='set')] if key in lists else []
        for wanted, full in ([ra.RULES[key]] if key in ra.RULES else []) + list(ra.EXTRA_RULES.get(key, ())):
            rules.append(dict(categories=list(wanted), kind=kinds.get(full, 'narrow')))
        if rules:
            themes[key] = rules
    try:
        loadouts = {
            loadout: sorted(keys)
            for loadout, keys in json.loads((ROOT / 'data/loadout-relics.json').read_text(encoding='utf8')).items()
            if not loadout.startswith('_')
        }
    except (OSError, ValueError):
        loadouts = {}
    named = {
        key: dict(cards=[g.BY_NAME[name]['id'] for name in card_names if name in g.BY_NAME], need=need)
        for key, (card_names, need) in ar.SPECIFIC_CARDS.items()
    }
    modules = dict(relic_affinity=ra, archetype_relics=ar, shop_rewards=shop_rewards, card_rarity=card_rarity)
    tuning = [
        dict(
            name=setting,
            module=module_name,
            value=getattr(modules[module_name], setting),
            help=TUNING_HELP.get(setting, ''),
            integer=setting in mod_weights.INTEGERS,
        )
        for module_name, settings in mod_weights.TUNING.items()
        for setting in settings
    ]
    groups = {group: sorted(getattr(ar, group_list)) for group, group_list in mod_weights.GROUPS.items()}
    ultra = sorted(card_rarity.ULTRA)
    return dict(
        categories=categories,
        relicThemes=themes,
        loadoutRelics=loadouts,
        namedCards=named,
        rarity=dict(ar.RARITY),
        groups=groups,
        tuning=tuning,
        ultraCards=ultra,
    )


def effect_kinds():
    """EFFECT_KINDS, each with a sample description of the game's relic text (its amount shown as N)."""
    kinds = []
    for kind in EFFECT_KINDS:
        sample = dict(effect=kind, amount=300, filter='', parameters={})
        try:
            text = description('sample', sample, '')
        except Exception:
            text = ''
        kinds.append(dict(kind=kind, sample=text.replace('300', 'N')))
    return kinds


SELECTORS = set()


def blocks():
    """The randomizer's effect blocks per category, as the Maker's block editor shows them: key, label, text, the slots
    they fit, settings and an example from a real card."""
    categories = {}
    SELECTORS.update(selector_blocks())
    for cat, table in randomizer.CATEGORIES.items():
        rows = []
        for key, spec in sorted(table.items()):
            example = next(
                (
                    template[1]
                    for template in spec.get('templates', [])
                    if isinstance(template, (list, tuple)) and len(template) > 1 and isinstance(template[1], dict)
                ),
                None,
            )
            params = {
                setting: list(value) if isinstance(value, tuple) else value
                for setting, value in spec.items()
                if setting in ('n', 'side', 'zone', 'kind', 'to') and isinstance(value, (int, str, tuple, list))
            }
            # A condition's "kind" (event or state) is how the game sorts it, not a setting (Deds' screenshot, 2026-12-07).
            if cat == 'conds' and params.get('kind') in ('event', 'state'):
                del params['kind']
            # Settings only mods use (the dealer never rolls them): stat_mod_all's duration (Dec 8).
            params.update(MOD_PARAMS.get((cat, key), {}))
            # An archetype for the cards the block picks (selector_blocks); the Maker shows it as a name.
            if key in SELECTORS and cat in ('acts', 'costs', 'conds'):
                params.setdefault('setcode', [''])
            rows.append(
                dict(
                    key=key,
                    label=spec.get('label', ''),
                    text=spec.get('text', spec.get('tclause', '')),
                    fits=sorted(spec.get('fits', [])),
                    params=params,
                    example=example,
                )
            )
            # Always-on blocks ("This card's effects cannot be negated."): the game makes them their own always-on effect
            # when they sit among an activated effect's actions (mod_hooks.split_always_on); the Maker's text does the same.
            if cat == 'acts' and key in randomizer.AURAS:
                rows[-1]['always'] = True
            # A targeting action's target ("target 1 monster on the field"): the game writes it before the semicolon
            # ("Target 1 monster on the field; return it to the hand"), and the Maker's text does the same.
            if cat == 'acts' and spec.get('tclause') and 'text' in spec:
                rows[-1]['tclause'] = spec['tclause']
            # "Others" have no text of their own in the game (randomizer._deal_text writes them): the Maker's blocks
            # need a label and a text. The coin and die blocks hold more actions (mod_hooks.wrap_problem).
            if cat == 'others' and key in OTHER_TEXT:
                rows[-1].update(OTHER_TEXT[key])
            # Limits the game writes around the effect ("Once per turn: ...", "You can only use this effect of ... once
            # per turn."): no text of their own, so the Maker's blocks read "opt" without a label (Dec 8).
            # Timings and forced timings: the game writes "You can ..." after a timing unless it is forced (Dec 8).
            if cat == 'conds' and spec.get('kind') == 'event':
                rows[-1]['event'] = True
                if spec.get('forced'):
                    rows[-1]['forced'] = True
            if cat == 'limits' and key in LIMIT_LABEL and not rows[-1]['label']:
                rows[-1]['label'] = LIMIT_LABEL[key]
        categories[cat] = rows
    return categories


# Extra block settings, labels and texts only the Maker needs (blocks() adds them; see the comments there).
MOD_PARAMS = {
    ('acts', 'stat_mod_all'): {'duration': list(randomizer.STAT_DURATIONS)},
    # What "destroy all cards on the field, except ..." keeps (randomizer.lua real_sel); all empty: all other cards
    # (Puddin' on Discord, Dec 11: Demise). '' and False first, so a new block starts with none of them set.
    ('acts', 'destroy_all_except_sel'): {
        'kind': ['', 'monster', 'spell', 'trap', 'st'],
        'race': [''],
        'attr': [''],
        'faceup': [False],
        'normal': [False],
    },
    # Search by name (Dennis on Discord, Dec 11): how many and from where; the cards go in its card box.
    ('acts', 'search_named'): {'n': [1, 2, 3], 'zone': ['deck', 'gy', 'deck_gy']},
}

LIMIT_LABEL = {
    'opt': 'Once per turn',
    'hopt': 'Once per turn (by card name)',
    'once_duel': 'Once per Duel (by card name)',
}

OTHER_TEXT = {
    'coin': dict(
        label='Toss a coin', text='toss {coins} coin(s): Heads runs the actions, Tails runs its own', wrap=True
    ),
    'call': dict(
        label='Call a coin toss',
        text='toss a coin and call it: a right call runs the actions, a wrong one runs its own',
        wrap=True,
    ),
    'dice_mult': dict(
        label='Roll a die and multiply',
        text='roll a six-sided die and multiply the actions\' amounts by the result',
        wrap=True,
    ),
    'dice_branch': dict(
        label='Roll a die', text='roll a six-sided die: each range of results runs its own actions', wrap=True
    ),
    'upkeep': dict(label='Upkeep', text='During your Standby Phase, pay {n} LP or destroy this card.'),
    'curse_damage': dict(label='Curse damage', text='During your Standby Phase, you take {n} damage.'),
}

SPLIT_CATS = ('conds', 'costs', 'acts', 'limits', 'others')


def split_effects(card, splits):
    """A real card's effects with its whole-card blocks replaced by their small pieces (data/randomizer-splits.json,
    user Dec 7: break up the big "do" blocks), the same way tools/build_randomizer_templates.apply_splits builds the
    deal: a split is used only when every piece is a known block of its category that fits the card's slot."""
    category_of = {key: category for category, table in randomizer.CATEGORIES.items() for key in table}
    effects = []
    for effect in card['effects']:
        big = next(
            (
                piece['k']
                for piece in effect.get('acts', [])
                if piece.get('k') in splits and card['name'] in splits[piece['k']]
            ),
            None,
        )
        if big is None:
            effects.append(effect)
            continue
        replacement = [
            {**split, **{cat: effect.get(cat, []) for cat in split.get('keep', ())}}
            for split in splits[big][card['name']]
        ]
        if not replacement or any(
            category_of.get(piece.get('k')) != cat
            or card['slot'] not in randomizer.CATEGORIES[cat][piece['k']].get('fits', ())
            for split in replacement
            for cat in SPLIT_CATS
            for piece in split.get(cat, [])
        ):
            effects.append(effect)
            continue
        effects += [
            {
                'kind': split.get('kind', 'activated'),
                **{cat: [dict(piece) for piece in split.get(cat, [])] for cat in SPLIT_CATS if split.get(cat)},
            }
            for split in replacement
        ]
    return effects


def recreations():
    """Each real card's effects as blocks (fully covered ones), keyed by card id: a mod card can start from them.
    Whole-card blocks come split into their pieces (conditions, costs, actions...), as the randomizer deals them."""
    splits = json.loads((ROOT / 'data/randomizer-splits.json').read_text(encoding='utf8')).get('splits', {})
    rows = {}
    for path in sorted(glob.glob(str(ROOT / 'temp/recreate/cards/batch-*.json'))):
        for card in json.loads(Path(path).read_text(encoding='utf-8-sig')):
            if card.get('coverage') == 'full' and card.get('effects') and card['id'] in g.BY_ID:
                rows[str(card['id'])] = dict(
                    slot=card['slot'],
                    frame=card.get('frame', ''),
                    frame_tags=card.get('frame_tags', []),
                    effects=split_effects(card, splits),
                )
    return rows


def game_decks(index):
    """Every opponent deck a mod can change (decks/<file>.ydk replaces data/decks/<file>.ydk): tiers 1-3, the
    tier-exclusive opponents and Tier 4, with their cards. Fallen Collectors keep their decks inline and are left out."""
    rows = []

    def add(character, tier, name):
        """Adds one deck file (once) with its cards read from the .ydk."""
        file = index.get(name, name)
        path = ROOT / 'data/decks' / (file + '.ydk')
        if not path.exists() or any(entry['file'] == file for entry in rows):
            return
        deck = dict(main=[], extra=[])
        part = 'main'
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            line = line.strip()
            if line in ('#main', '#extra'):
                part = line[1:]
            elif line == '!side':
                part = None
            elif part and line.isdecimal():
                deck[part].append(int(line))
        who = content.CHARACTERS[character]['name'] if character < len(content.CHARACTERS) else f'Duelist {character}'
        rows.append(dict(file=file, name=name, character=character, opponent=who, tier=tier, **deck))

    for key, tiers in content.FIXED_OPPONENTS.items():
        for row in tiers:
            add(int(key), int(row.get('tier') or 1), row['deck'])
    for character, row in content.TIER_EXCLUSIVE_OPPONENTS.items():
        for tier, name in (row.get('tier_decks') or {}).items():
            add(character, int(tier), name)
        add(character, int(row.get('tier') or 1), row['deck'])
    tier4 = json.loads((ROOT / 'data/tier4-decks.json').read_text(encoding='utf8'))
    for key, row in tier4.items():
        if row.get('deck'):
            add(int(row.get('character', key)), 4, row['deck'])
    return sorted(rows, key=lambda r: (r['opponent'], r['tier'], r['file']))


# Example mods in docs/modding/examples zipped for the Maker: (folder, what it shows).
EXAMPLES = [
    ('first-mod', 'the hand-made walkthrough of docs/modding/README.md: two cards, a pack and a changed card'),
    ('sky-sample', 'new cards (two made from blocks), a pack and a translation'),
    ('relic-sample', 'new relics and changes to game relics'),
    ('roster-sample', 'a new playable duelist with her pack and relics'),
    ('rules-sample', 'run rules, a boss, challenges and achievements'),
    ('events-sample', 'a welcome banner, sounds and events'),
    ('everything-sample', 'the full example: one thing for every page of the Mod Maker'),
]


# Frames the game's duels and screens know (user, 2026-12-09: "adding cards that aren't in the game yet but are in the
# EDOPro database"): no Synchro, Xyz, Pendulum, Link, Token, Skill or Rush cards.
_NOT_PLAYABLE = 0x2000 | 0x800000 | 0x1000000 | 0x4000000 | 0x4000 | 0x8000000


def edopro_cards():
    """data/edopro-cards.json: every EDOPro card (runtime/expansions/cards.cdb and the delta's cards.delta.cdb) the game does not have, for the Maker's
    "Add cards" window and its EDOPro export. Rows: [id, name, desc, type, race, attribute, level, atk, def, setcodes
    (the 16-bit codes packed in EDOPro's 64-bit setcode, as a list: JavaScript numbers cannot hold all 64 bits), alias,
    ot, category, strings (the 16 str columns, trailing empty ones left out), script (1: the game ships the card's
    official script in android/web/scripts.json, itself or for the card it is an alternate art of; 0: it does not, so
    the Maker fetches it from Project Ignis's CardScripts when the card has an effect)]. A mod adds such a card by its
    own ID; with script 1 it needs no script of its own (a mod's card script would ask players to trust it)."""
    import sqlite3

    have = {card['id'] for card in g.CARDS}
    scripts = json.loads((ROOT / 'android/web/scripts.json').read_text(encoding='utf8'))
    # EDOPro's newer cards come in its delta database, which wins over the base one, as in EDOPro (KooriJoufu on Discord,
    # Dec 11: "Add cards" found nothing for 70405001, Black Luster Soldier - Soldier of Light and Darkness).
    datas, texts = {}, {}
    for path in (ROOT / 'runtime/expansions/cards.cdb', ROOT / 'runtime/repositories/delta-bagooska/cards.delta.cdb'):
        if path.exists():
            db = sqlite3.connect(path)
            datas.update((row[0], row) for row in db.execute('select * from datas'))
            texts.update((row[0], row) for row in db.execute('select * from texts'))
            db.close()
    rows = []
    for cid in sorted(datas):
        data_row, text_row = datas[cid], texts.get(cid)
        cid, ot, alias, setcode, card_type, atk, defense, level, race, attribute, cat = data_row
        # Alternate arts of the game's cards stay in the list: a .ydk often names them, and the Maker reads them as
        # the game's card (edopro.js).
        if not text_row or cid in have or card_type & _NOT_PLAYABLE or ot & OT_RUSH:
            continue
        strings = list(text_row[3:19])
        while strings and not strings[-1]:
            strings.pop()
        setcodes = [(setcode >> (16 * i)) & SET_CODE_MASK for i in range(4) if (setcode >> (16 * i)) & SET_CODE_MASK]
        script = int(f'c{cid}.lua' in scripts or bool(alias) and f'c{alias}.lua' in scripts)
        rows.append(
            [
                cid,
                text_row[1],
                text_row[2],
                card_type,
                race,
                attribute,
                level,
                atk,
                defense,
                setcodes,
                alias,
                ot,
                cat,
                strings,
                script,
            ]
        )
    return rows


def archetype_names():
    """data/archetypes.json for the Maker: [[set code, name, 1 when a card joins it by its name alone]] from EDOPro
    (tools/archetype_names.py; the game reads the same rows). A custom card's "archetypes" put it in an archetype (OCTO on
    Discord, Dec 11: "when you create a "Red-Eyes" Fusion card ... easily assign it to the "Red-Eyes" archetype"), and so
    does its name (user, Dec 11: "archetypes should work with names only")."""
    sys.path.insert(0, str(ROOT / 'tools'))
    import archetype_names

    return archetype_names.rows()


def selector_blocks():
    """The card blocks whose cards are picked by randomizer.lua real_sel(c, p) (directly or through a helper): their
    "setcode" setting then keeps them to an archetype, the game's own or a mod's (user, Dec 11: "it should also work
    with new archetypes")."""
    import re

    src = (ROOT / 'data/randomizer/randomizer.lua').read_text(encoding='utf8')
    starts = [
        match.start()
        for match in re.finditer(r'^(?:local function |function |R\.|local \w+\s*=\s*function)', src, re.M)
    ] + [len(src)]
    chunks = [src[start:end] for start, end in zip(starts, starts[1:])]

    def name(chunk):
        match = re.match(r'(?:local function |function )([\w.]+)', chunk) or re.match(
            r'local (\w+)\s*=\s*function', chunk
        )
        return match.group(1) if match else None

    marked, grown = {'real_sel'}, True
    while grown:
        grown = False
        for chunk in chunks:
            function_name = name(chunk)
            if (
                function_name
                and function_name not in marked
                and any(
                    re.search(r'\b' + re.escape(marked_name) + r'\([^()]*\bp\b', chunk)
                    or re.search(r'\b' + re.escape(marked_name) + r'\b[^\n]*,\s*p\)', chunk)
                    for marked_name in marked
                )
            ):
                marked.add(function_name)
                grown = True
    keys = set()
    for chunk in chunks:
        match = re.match(r'R\.\w+\.(\w+)\s*=', chunk)
        if match and any(re.search(r'\b' + re.escape(marked_name) + r'\b', chunk) for marked_name in marked):
            keys.add(match.group(1))
    return keys


def main(target):
    """Writes the snapshot to `target` and, beside it, archetypes.json, edopro-cards.json, relic-code.json and the curse
    icons; also ../game/lua/randomizer.lua and ../examples/ (the example mods)."""
    index = json.loads((ROOT / 'data/decks/index.json').read_text(encoding='utf8'))
    data = dict(
        format=1,
        version=(ROOT / 'VERSION').read_text().strip(),
        cards=cards(),
        packs=[
            dict(
                id=pack['id'],
                name=pack['name'],
                draft_only=bool(pack.get('draft_only')),
                cards=len(pack['common']) + len(pack['rare']),
                common=list(pack['common']),
                rare=list(pack['rare']),
            )
            for pack in content.PACKS
        ],
        characters=characters(),
        opponents=[dict(id=i, name=content.CHARACTERS[i]['name']) for i in sorted(content.GAME_DECKS)],
        # Every deck a card can be put in: the index's names and the deck files the game reads by file name (Opening
        # Duel decks 8-14, Tier 4, the WCT 2004 decks...). MAGIKYLE on Discord, 2026-12-07: a card put in "all the
        # tutorial decks" never showed up, because the Opening Duel picks from 14 decks and only 7 could be chosen.
        decks=sorted(set(index) | {path.stem for path in (ROOT / 'data/decks').glob('*.ydk')} - set(index.values())),
        gameDecks=game_decks(index),
        # The shop's Starter and Structure Decks (starter-decks.json in a mod, 2026-12-09).
        starterDecks=[
            dict(id=deck['id'], name=deck['name'], art=deck.get('art', deck['id']), cards=list(deck['cards']))
            for deck in json.loads((ROOT / 'data/preconstructed.json').read_text(encoding='utf8'))['decks']
        ],
        relics=relics(),
        curses=curses(),
        effectKinds=effect_kinds(),
        blocks=blocks(),
        # A die range's own costs and limits (randomizer.BAND_COSTS; mod_hooks.band_extras_problem), Dec 8.
        statDurations=randomizer.STAT_DURATIONS,
        dieResults=dict(costs=list(randomizer.BAND_COSTS), once=randomizer.BAND_ONCE, locks=randomizer.BAND_LOCKS),
        recreations=recreations(),
        tokens=tokens(),
        tokenBlocks=token_blocks(),
        curseIcons=sorted(
            path.stem[len('genres-') :]
            for path in (Path(__file__).resolve().parents[1] / 'assets/icons/yugipedia').glob('genres-*.png')
        ),
        levels=list(challenge_levels.DESCRIPTIONS),
        metrics=PROFILE_METRICS,
        # Duel numbers a mod's duel feats can count (feats.json; mod_feats.py): the public coin rules only.
        featMetrics=__import__('mod_feats').labels(),
        relicBlocks=__import__('mod_relic_blocks').catalogue(),
        shop=shop_categories(),
        weights=weights(),
        # The card randomizer's settings with the game's values, and its blocks (mod_randomizer.py, randomizer.json).
        randomizer=__import__('mod_randomizer').catalogue(),
        # Sleeves, music, opponent lines and Duel Looks (tools/mod_cosmetics_data.py, android/web/mod-cosmetics.js).
        cosmetics=__import__('mod_cosmetics_data').cosmetics(),
        # Easy and Endless numbers for the Modes page (modes.json; mod_modes.py), 2026-12-09.
        modes=__import__('mod_modes').defaults(),
    )
    Path(target).parent.mkdir(parents=True, exist_ok=True)
    Path(target).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    Path(target).with_name('archetypes.json').write_text(
        json.dumps(archetype_names(), ensure_ascii=False, separators=(',', ':')), encoding='utf8'
    )
    Path(target).with_name('edopro-cards.json').write_text(
        json.dumps(edopro_cards(), ensure_ascii=False, separators=(',', ':')), encoding='utf8'
    )
    # The game's helper for cards made from blocks (Randomizer.BuildReal): the Maker's EDOPro export ships it beside the
    # card scripts, which load it (randomizer._deal_script).
    scripts = json.loads((ROOT / 'android/web/scripts.json').read_text(encoding='utf8'))
    lua = Path(target).parent.parent / 'game/lua'
    lua.mkdir(parents=True, exist_ok=True)
    (lua / 'randomizer.lua').write_text(scripts['randomizer.lua'], encoding='utf8')
    code = relic_code()
    Path(target).with_name('relic-code.json').write_text(
        json.dumps(code, ensure_ascii=False, separators=(',', ':')), encoding='utf8'
    )
    # Example mods the Maker opens (its "Open an example mod" button): docs/modding/examples zipped, without the loader's
    # own test mods.
    examples = Path(target).parent.parent / 'examples'
    examples.mkdir(exist_ok=True)
    rows = []
    import zipfile

    for key, what in EXAMPLES:
        folder = ROOT / 'docs/modding/examples' / key
        manifest = json.loads((folder / 'mod.json').read_text(encoding='utf8'))
        with zipfile.ZipFile(examples / (key + '.zip'), 'w', zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(folder.rglob('*')):
                if path.is_file():
                    archive.write(path, path.relative_to(folder).as_posix())
        rows.append(dict(id=key, name=manifest['name'], what=what))
    (examples / 'index.json').write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf8')
    # The game's curse icons (assets/icons/yugipedia/genres-*.png, 36 KB): the Maker's curse icon picker shows them.
    icons = Path(target).with_name('curse-icons')
    icons.mkdir(exist_ok=True)
    for path in sorted((Path(__file__).resolve().parents[1] / 'assets/icons/yugipedia').glob('genres-*.png')):
        (icons / path.name[len('genres-') :]).write_bytes(path.read_bytes())
    # The modding guide, which the Maker's Guide panel shows (mod-maker/explain.js).
    Path(target).with_name('guide.md').write_bytes((ROOT / 'docs/modding/MODDING.md').read_bytes())
    print(
        f'Wrote {target}: {len(data["cards"])} cards, {len(data["relics"])} relics, {len(data["recreations"])} real-card effects'
    )


if __name__ == '__main__':
    main(sys.argv[1])
