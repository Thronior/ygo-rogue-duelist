"""Relic effects made of blocks, without code (mods, docs/modding/DESIGN.md; user, 2026-12-07).

A relic's "blocks" is a list of effects: {"when": block, "if": [blocks], "do": [blocks]}. Each block is {"k": key,
...parameters}. This module writes the game's own Lua for them (the mod sends no code) and the relic's English text.
The Mod Maker draws the same blocks in Blockly from CATALOGUE (tools/export_mod_maker_data.py).

The relic's owner is player 0, as in every relic script (passives.py). Challenge Levels of mods use the same blocks for
the player (owner 0) or for the opponent as if it owned a relic (owner 1): lua(effects, owner). Blocks whose "when" is
a campaign moment (CAMPAIGN_WHENS: after a duel) have no Lua; mod_hooks.py applies them to the run. An effect with no
"when" block is always active ("always": during every duel, and its shop blocks for the whole run; user, 2026-12-07).
"""

# Monster Type name (as the card data and the Mod Maker spell it) -> the EDOPro Lua constant.
RACE_CONST = {
    'Warrior': 'RACE_WARRIOR',
    'Spellcaster': 'RACE_SPELLCASTER',
    'Fairy': 'RACE_FAIRY',
    'Fiend': 'RACE_FIEND',
    'Zombie': 'RACE_ZOMBIE',
    'Machine': 'RACE_MACHINE',
    'Aqua': 'RACE_AQUA',
    'Pyro': 'RACE_PYRO',
    'Rock': 'RACE_ROCK',
    'Winged Beast': 'RACE_WINGEDBEAST',
    'Plant': 'RACE_PLANT',
    'Insect': 'RACE_INSECT',
    'Thunder': 'RACE_THUNDER',
    'Dragon': 'RACE_DRAGON',
    'Beast': 'RACE_BEAST',
    'Beast-Warrior': 'RACE_BEASTWARRIOR',
    'Dinosaur': 'RACE_DINOSAUR',
    'Fish': 'RACE_FISH',
    'Sea Serpent': 'RACE_SEASERPENT',
    'Reptile': 'RACE_REPTILE',
    'Psychic': 'RACE_PSYCHIC',
    'Divine-Beast': 'RACE_DIVINE',
}
# Attribute names; the Lua constant is ATTRIBUTE_<name> (see _monster_filter).
ATTRIBUTES = ['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE']
# "whose" parameter -> the word used in the relic's English text.
WHOSE_TEXT = {'you': 'your', 'opponent': "your opponent's", 'each': 'each'}


# Archetypes (player question, Dec 10: "a block that affects a whole Weight/Archetype (i.e. all Harpie monsters gain XX)"):
# a monster parameter may be "set:<name>" with a name from data/archetypes.json; the Lua checks the card's set code
# (c:IsSetCard), as the real archetype rules do, and the text quotes the name: '"Harpie" monsters you control gain 300 ATK'.
def archetypes():
    """{archetype name: set code} from data/archetypes.json (empty if the file cannot be read)."""
    import json
    from pathlib import Path

    try:
        rows = json.loads((Path(__file__).parent / 'data/archetypes.json').read_text(encoding='utf8'))['archetypes']
    except (OSError, ValueError, KeyError):
        return {}
    return {a['name']: int(a['setcode']) for a in rows if a.get('name') and a.get('setcode') is not None}


def _monster_name(m):
    # The monster parameter as shown in text: None for 'any', a quoted name for 'set:<name>', else the Type/Attribute.
    if not m or m == 'any':
        return None
    return f'"{m[4:]}"' if str(m).startswith('set:') else m


# A number parameter that must lie between lo and hi (checked by _number).
N = lambda lo, hi: ('number', lo, hi)
# Parameter kinds: number (min, max), whose, side (you/opponent), monster (a Type, an Attribute or any).
CATALOGUE = {
    'when': {
        'duel_start': dict(text='At the start of the duel', params={}),
        'turn_start': dict(text='At the start of {whose} turn', params={'whose': 'whose'}),
        'standby': dict(text='During {whose} Standby Phase', params={'whose': 'whose'}),
        'battle_phase': dict(text='At the start of {whose} Battle Phase', params={'whose': 'whose'}),
        'end_phase': dict(text="At the end of {whose} turn", params={'whose': 'whose'}),
        'summon': dict(text='When {side} {monster} monster is Summoned', params={'side': 'side', 'monster': 'monster'}),
        'tribute_summon': dict(text='When {side} monster is Tribute Summoned', params={'side': 'side'}),
        # Normal Summons only (Tribute Summons too), not Special or Flip Summons (Dragunfire on Discord, Dec 9).
        'normal_summon': dict(
            text='When {side} {monster} monster is Normal Summoned', params={'side': 'side', 'monster': 'monster'}
        ),
        'flipped': dict(text='When {side} monster is flipped face-up', params={'side': 'side'}),
        'attack_declared': dict(text='When {side} monster declares an attack', params={'side': 'side'}),
        'battle_damage': dict(text='When {side} monster inflicts battle damage', params={'side': 'side'}),
        'battle_destroyed': dict(text='When {side} monster is destroyed by battle', params={'side': 'side'}),
        'destroyed': dict(text='When {side} card is destroyed', params={'side': 'side'}),
        'sent_to_gy': dict(text='When a card is sent to {side} Graveyard', params={'side': 'side'}),
        'drawn': dict(text='When {side} draws', params={'side': 'side'}),
        'damage_taken': dict(text='When you take damage', params={}),
        'opponent_damaged': dict(text='When your opponent takes damage', params={}),
        'lp_gained': dict(text='When you gain LP', params={}),
        'spell_activated': dict(text='When {side} Spell Card resolves', params={'side': 'side'}),
        'trap_activated': dict(text='When {side} Trap Card resolves', params={'side': 'side'}),
        # More moments (user 2026-12-07: "more blocks that would make sense for a relic").
        'special_summon': dict(
            text='When {side} {monster} monster is Special Summoned', params={'side': 'side', 'monster': 'monster'}
        ),
        'fusion_summon': dict(text='When {side} monster is Fusion Summoned', params={'side': 'side'}),
        'ritual_summon': dict(text='When {side} monster is Ritual Summoned', params={'side': 'side'}),
        'card_set': dict(text='When a card is Set on {side} field', params={'side': 'side'}),
        'banished': dict(text='When {side} card is banished', params={'side': 'side'}),
        'monster_effect': dict(text='When {side} monster effect resolves', params={'side': 'side'}),
        'always': dict(text='While you own this relic', params={}),
        # Campaign moments (no Lua): mod_hooks.py applies their "do" to the run.
        'duel_won': dict(text='After you win a duel', params={}),
        'boss_won': dict(text='After you beat a boss', params={}),
        'duel_lost': dict(text='After you lose a duel', params={}),
        'acquired': dict(text='When you get this relic', params={}),
        'shop_opened': dict(text='When a shop opens', params={}),
        'shop_rerolled': dict(text='When you reroll a shop', params={}),
        'item_bought': dict(text='When you buy something in a shop', params={}),
        'relic_bought': dict(text='When you buy a relic', params={}),
        'pack_bought': dict(text='When you buy a booster pack', params={}),
        'single_bought': dict(text='When you buy a single card', params={}),
    },
    'if': {
        'lp_at_most': dict(text='your LP are {n} or less', params={'n': N(0, 100000)}),
        'lp_at_least': dict(text='your LP are {n} or more', params={'n': N(0, 100000)}),
        'opponent_lp_at_most': dict(text="your opponent's LP are {n} or less", params={'n': N(0, 100000)}),
        'opponent_lp_at_least': dict(text="your opponent's LP are {n} or more", params={'n': N(0, 100000)}),
        'lp_lower': dict(text="your LP are lower than your opponent's", params={}),
        'monsters_at_least': dict(text='you control {n} or more monsters', params={'n': N(0, 5)}),
        'monsters_at_most': dict(text='you control {n} or fewer monsters', params={'n': N(0, 5)}),
        'opponent_monsters_at_least': dict(text='your opponent controls {n} or more monsters', params={'n': N(0, 5)}),
        'opponent_monsters_at_most': dict(text='your opponent controls {n} or fewer monsters', params={'n': N(0, 5)}),
        'opponent_more_monsters': dict(text='your opponent controls more monsters than you', params={}),
        'control_monster': dict(text='you control a face-up {monster} monster', params={'monster': 'monster'}),
        'no_spell_trap': dict(text='you control no Spells or Traps', params={}),
        'hand_at_most': dict(text='you have {n} or fewer cards in your hand', params={'n': N(0, 60)}),
        'hand_at_least': dict(text='you have {n} or more cards in your hand', params={'n': N(0, 60)}),
        'gy_at_least': dict(text='you have {n} or more cards in your Graveyard', params={'n': N(0, 60)}),
        'deck_at_most': dict(text='you have {n} or fewer cards in your Deck', params={'n': N(0, 60)}),
        'turn_at_least': dict(text='it is turn {n} or later', params={'n': N(1, 99)}),
        'your_turn': dict(text='it is your turn', params={}),
        'opponent_turn': dict(text="it is your opponent's turn", params={}),
        'lp_higher': dict(text="your LP are higher than your opponent's", params={}),
        'opponent_hand_at_most': dict(
            text='your opponent has {n} or fewer cards in their hand', params={'n': N(0, 60)}
        ),
        'opponent_hand_at_least': dict(
            text='your opponent has {n} or more cards in their hand', params={'n': N(0, 60)}
        ),
        'spell_trap_at_least': dict(text='you control {n} or more Spells and Traps', params={'n': N(0, 6)}),
        'opponent_spell_trap_at_least': dict(
            text='your opponent controls {n} or more Spells and Traps', params={'n': N(0, 6)}
        ),
        'opponent_gy_at_least': dict(
            text="your opponent has {n} or more cards in their Graveyard", params={'n': N(0, 60)}
        ),
        'banished_at_least': dict(text='you have {n} or more banished cards', params={'n': N(0, 60)}),
        'control_atk_at_least': dict(
            text='you control a face-up monster with {n} or more ATK', params={'n': N(0, 100000)}
        ),
        'opponent_control_atk_at_least': dict(
            text='your opponent controls a face-up monster with {n} or more ATK', params={'n': N(0, 100000)}
        ),
        'turn_at_most': dict(text='it is turn {n} or earlier', params={'n': N(1, 99)}),
        'chance': dict(text='{n}% of the time', params={'n': N(1, 100)}),
        'once_per_turn': dict(text='once per turn', params={}),
        'once_per_duel': dict(text='once per duel', params={}),
    },
    'do': {
        'gain_lp': dict(text='gain {n} LP', params={'n': N(1, 100000)}),
        'lose_lp': dict(text='lose {n} LP', params={'n': N(1, 100000)}),
        'set_lp': dict(text='your LP become {n}', params={'n': N(1, 100000)}),
        'damage': dict(text='inflict {n} damage to your opponent', params={'n': N(1, 100000)}),
        'opponent_gain_lp': dict(text='your opponent gains {n} LP', params={'n': N(1, 100000)}),
        'draw': dict(text='draw {n} card{s}', params={'n': N(1, 5)}),
        'opponent_draw': dict(text='your opponent draws {n} card{s}', params={'n': N(1, 5)}),
        'discard_random': dict(text='discard 1 random card', params={}),
        'opponent_discard_random': dict(text='your opponent discards 1 random card', params={}),
        'search_deck': dict(
            text='add 1 random {monster} monster from your Deck to your hand', params={'monster': 'monster'}
        ),
        'search_spell': dict(text='add 1 random Spell from your Deck to your hand', params={}),
        'search_trap': dict(text='add 1 random Trap from your Deck to your hand', params={}),
        # The player picks the card (Dragunfire, Dec 9: "I only see options to get a random one, how can I specify?").
        'search_deck_choose': dict(
            text='add 1 Level {n} or lower {monster} monster from your Deck to your hand',
            params={'n': N(1, 12), 'monster': 'monster'},
        ),
        'recover_gy': dict(
            text='add 1 random {monster} monster from your Graveyard to your hand', params={'monster': 'monster'}
        ),
        'revive': dict(
            text='Special Summon 1 random {monster} monster from your Graveyard', params={'monster': 'monster'}
        ),
        'boost_atk': dict(
            text='{monster} monsters you control gain {n} ATK', params={'monster': 'monster', 'n': N(1, 10000)}
        ),
        'boost_def': dict(
            text='{monster} monsters you control gain {n} DEF', params={'monster': 'monster', 'n': N(1, 10000)}
        ),
        'lower_atk': dict(
            text='{monster} monsters you control lose {n} ATK', params={'monster': 'monster', 'n': N(1, 10000)}
        ),
        'weaken_atk': dict(text="monsters your opponent controls lose {n} ATK", params={'n': N(1, 10000)}),
        'weaken_def': dict(text="monsters your opponent controls lose {n} DEF", params={'n': N(1, 10000)}),
        'opponent_boost_atk': dict(text="monsters your opponent controls gain {n} ATK", params={'n': N(1, 10000)}),
        'opponent_boost_def': dict(text="monsters your opponent controls gain {n} DEF", params={'n': N(1, 10000)}),
        'destroy_random': dict(text='destroy 1 random monster your opponent controls', params={}),
        'destroy_random_spell_trap': dict(text='destroy 1 random Spell or Trap your opponent controls', params={}),
        'destroy_own_random': dict(text='destroy 1 random monster you control', params={}),
        'banish_random': dict(text='banish 1 random monster your opponent controls', params={}),
        'bounce_random': dict(text="return 1 random monster your opponent controls to the hand", params={}),
        'opponent_defense': dict(text="change all monsters your opponent controls to Defense Position", params={}),
        'mill_opponent': dict(
            text="send the top {n} card{s} of your opponent's Deck to the GY", params={'n': N(1, 10)}
        ),
        'mill_self': dict(text="send the top {n} card{s} of your Deck to the GY", params={'n': N(1, 10)}),
        'banish_opponent_gy': dict(text="banish 1 random card from your opponent's Graveyard", params={}),
        'recover_spell': dict(text='add 1 random Spell from your Graveyard to your hand', params={}),
        'gy_to_deck': dict(
            text='shuffle {n} random card{s} from your Graveyard into your Deck', params={'n': N(1, 10)}
        ),
        'set_spell_trap': dict(text='Set 1 random Spell or Trap from your Deck', params={}),
        'summon_from_deck': dict(
            text='Special Summon 1 random Level 4 or lower {monster} monster from your Deck',
            params={'monster': 'monster'},
        ),
        'opponent_attack_position': dict(
            text='change all monsters your opponent controls to face-up Attack Position', params={}
        ),
        'destroy_opponent_spell_traps': dict(text='destroy all Spells and Traps your opponent controls', params={}),
        'damage_both': dict(text='inflict {n} damage to each player', params={'n': N(1, 100000)}),
        # Continuous ("While you own this relic") only.
        'pierce': dict(
            text='{monster} monsters you control inflict piercing battle damage', params={'monster': 'monster'}
        ),
        'halve_battle_damage': dict(text='battle damage you take is halved', params={}),
        'no_battle_damage': dict(text='you take no battle damage', params={}),
        'double_battle_damage': dict(text='battle damage your opponent takes is doubled', params={}),
        'no_effect_damage': dict(text='you take no effect damage', params={}),
        'extra_attack': dict(
            text='{monster} monsters you control can make a second attack during each Battle Phase',
            params={'monster': 'monster'},
        ),
        'indestructible_battle': dict(
            text='{monster} monsters you control cannot be destroyed by battle', params={'monster': 'monster'}
        ),
        'indestructible_effect': dict(
            text='{monster} monsters you control cannot be destroyed by card effects', params={'monster': 'monster'}
        ),
        'extra_normal_summon': dict(
            text='you can Normal Summon 1 {monster} monster in addition to your Normal Summon each turn',
            params={'monster': 'monster'},
        ),
        # Campaign moments (After you win a duel...) only.
        'gain_coins': dict(text='gain {n} coins', params={'n': N(1, 100000)}),
        'lose_coins': dict(text='lose {n} coins', params={'n': N(1, 100000)}),
        'heal_run': dict(text='heal {n} LP', params={'n': N(1, 100000)}),
        'gain_coins_percent': dict(text='gain coins equal to {n}% of your coins', params={'n': N(1, 100)}),
        'lose_lp_run': dict(text='lose {n} LP (not below 1)', params={'n': N(1, 100000)}),
        'reset_reroll': dict(text='the next shop reroll costs as little as the first', params={}),
        # Run-wide ("While you own this relic") only: they add to the same totals as the game's own shop relics
        # (campaign_expansion.amount), so they stack with Bargain, Treasure Map, Golden Urn and the rest.
        'shop_discount': dict(text='shop prices are {n}% lower', params={'n': N(1, 90)}),
        'extra_relic_slot': dict(text='shops offer {n} additional relic{s}', params={'n': N(1, 5)}),
        'duel_coins': dict(text='earn {n} additional coins after each victory', params={'n': N(1, 10000)}),
        'interest': dict(
            text='after each victory, earn coins equal to {n}% of your held coins', params={'n': N(1, 100)}
        ),
        'victory_heal': dict(
            text='after each victory, gain {n} LP, up to your healing limit', params={'n': N(1, 100000)}
        ),
        'extra_reward_card': dict(
            text="after each victory, add {n} additional random card{s} from your opponent's decklist to your card pool",
            params={'n': N(1, 5)},
        ),
        'pack_refund': dict(
            text='after buying a booster pack, receive a refund of {n} coins (up to the price paid minus 1)',
            params={'n': N(1, 1000)},
        ),
        'purchase_copy': dict(
            text='each card you buy in a shop has a {n}% chance to come with a second copy', params={'n': N(1, 100)}
        ),
        'coin_heal': dict(
            text='after each victory, gain {n} LP for every 10 coins you hold, up to your healing limit',
            params={'n': N(1, 1000)},
        ),
    },
}
# Blocks that change ATK/DEF; in an "always" effect they become a field effect (STATS says which side and sign).
STAT_ACTIONS = {
    'boost_atk',
    'boost_def',
    'lower_atk',
    'weaken_atk',
    'weaken_def',
    'opponent_boost_atk',
    'opponent_boost_def',
}
# Blocks that only make sense as a lasting effect ("While you own this relic"), never at a single moment.
CONTINUOUS_ONLY = {
    'pierce',
    'halve_battle_damage',
    'no_battle_damage',
    'double_battle_damage',
    'no_effect_damage',
    'extra_attack',
    'indestructible_battle',
    'indestructible_effect',
    'extra_normal_summon',
}
# Run-wide block -> the effect kind whose amount it adds to (campaign_expansion.amount via mod_hooks.relic_amount).
PASSIVE_ACTIONS = {
    'shop_discount': 'discount',
    'extra_relic_slot': 'extra_artifact',
    'duel_coins': 'gold',
    'interest': 'interest',
    'victory_heal': 'victory_heal',
    'extra_reward_card': 'reward_card',
    'pack_refund': 'pack_refund',
    'purchase_copy': 'purchase_clone',
    'coin_heal': 'coin_heal',
}
ALWAYS_ACTIONS = STAT_ACTIONS | CONTINUOUS_ONLY | set(PASSIVE_ACTIONS)
# Moments outside duels: no Lua, mod_hooks.relic_moment applies their "do" to the run.
CAMPAIGN_WHENS = {
    'duel_won',
    'boss_won',
    'duel_lost',
    'acquired',
    'shop_opened',
    'shop_rerolled',
    'item_bought',
    'relic_bought',
    'pack_bought',
    'single_bought',
}
CAMPAIGN_ACTIONS = {'gain_coins', 'lose_coins', 'heal_run', 'gain_coins_percent', 'lose_lp_run', 'reset_reroll'}
# "if" blocks that limit how often an effect fires instead of testing the board.
LIMITS = ('once_per_turn', 'once_per_duel', 'chance')
# Safety cap on how many times one effect may fire in a single turn (see lua()).
USES_PER_TURN = 20


def _number(block, key, spec):
    # Return block[key] as an int, or raise ValueError if it is missing, not a number or outside the allowed range.
    _, lo, hi = spec
    value = block.get(key)
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not lo <= value <= hi:
        raise ValueError(f'"{block["k"]}" needs {key} between {lo} and {hi}')
    return int(value)


def normalize(effects):
    """The effects with an empty "when" filled in as "always" (an effect without one is always active)."""
    if not isinstance(effects, list):
        return effects
    return [dict(e, when=e.get('when') or {'k': 'always'}) if isinstance(e, dict) else e for e in effects]


def _check(block, part):
    # Validate one block of the given part ('when', 'if' or 'do') against CATALOGUE; return its catalogue entry.
    if not isinstance(block, dict) or block.get('k') not in CATALOGUE[part]:
        raise ValueError(f'unknown {part} block {block.get("k") if isinstance(block, dict) else block!r}')
    spec = CATALOGUE[part][block['k']]
    for key, kind in spec['params'].items():
        if isinstance(kind, tuple):
            _number(block, key, kind)
        elif kind == 'whose' and block.get(key, 'you') not in WHOSE_TEXT:
            raise ValueError(f'"{block["k"]}": whose must be you, opponent or each')
        elif kind == 'side' and block.get(key, 'you') not in ('you', 'opponent'):
            raise ValueError(f'"{block["k"]}": side must be you or opponent')
        elif kind == 'monster':
            m = block.get(key, 'any')
            if str(m).startswith('set:'):
                if m[4:] not in archetypes():
                    raise ValueError(f'"{block["k"]}": {m[4:]} is not an archetype the game knows')
            elif m != 'any' and m not in RACE_CONST and m not in ATTRIBUTES:
                raise ValueError(f'"{block["k"]}": {m} is not a Type, Attribute or archetype')
    return spec


def _monster_filter(m):
    # Lua test on a card `c` for a monster parameter: any / a Type / an archetype (set code) / an Attribute.
    if not m or m == 'any':
        return 'true'
    if m in RACE_CONST:
        return f'c:IsRace({RACE_CONST[m]})'
    if str(m).startswith('set:'):
        return f'c:IsSetCard({hex(archetypes().get(m[4:], 0))})'
    return f'c:IsAttribute(ATTRIBUTE_{m})'


# ---- Text -----------------------------------------------------------------------------------------------------------
def _fill(text, block):
    out = text
    side = block.get('side', 'you')
    out = out.replace('{whose}', WHOSE_TEXT.get(block.get('whose', 'you'), 'your'))
    out = out.replace('{side} draws', 'you draw' if side == 'you' else 'your opponent draws')
    out = out.replace('{side}', 'your' if side == 'you' else "your opponent's")
    m = _monster_name(block.get('monster', 'any'))
    out = out.replace('{monster} monsters', 'Monsters' if m is None else f'{m} monsters')
    out = out.replace(' {monster} monster', ' monster' if m is None else f' {m} monster')
    n = block.get('n')
    out = out.replace('{n}', f'{n:,}' if isinstance(n, int) else str(n)).replace('{s}', '' if n == 1 else 's')
    if n == 1:
        out = out.replace('1 coins', '1 coin').replace('1 additional coins', '1 additional coin')
    return out


def text(effects):
    """English text of a relic's block effects."""
    effects = normalize(effects)
    sentences = []
    for e in effects:
        when = _fill(CATALOGUE['when'][e['when']['k']]['text'], e['when'])
        limits = [b for b in e.get('if', []) if b['k'] in LIMITS]
        conds = [_fill(CATALOGUE['if'][b['k']]['text'], b) for b in e.get('if', []) if b not in limits]
        acts = [_fill(CATALOGUE['do'][b['k']]['text'], b) for b in e.get('do', [])]
        body = ', then '.join(acts)
        if conds:
            body = 'if ' + ' and '.join(conds) + ', ' + body
        if e['when']['k'] == 'always':
            # Lasting effects are separate statements ("Shop prices are 10% lower. Shops offer 1 additional relic").
            sentence = (
                '. '.join(a[0].upper() + a[1:] for a in acts)
                if not conds
                else 'While ' + ' and '.join(conds) + ', ' + ', and '.join(acts)
            )
        else:
            sentence = f'{when}: {body}'
        extra = [_fill(CATALOGUE['if'][b['k']]['text'], b) for b in limits]
        sentences.append(sentence + (f" ({', '.join(extra)})" if extra else '') + '.')
    return ' '.join(sentences)


# ---- Lua ------------------------------------------------------------------------------------------------------------
# me: the player the effect works for (the relic's owner), op: the other one.
def _condition(block, me, op):
    # Lua expression for one "if" block, or None for blocks with no board test (chance is rolled in lua()).
    # me / op are the player numbers (0 or 1) passed to the Duel.* functions.
    k, n = block['k'], block.get('n')
    count = lambda who, where: f'Duel.GetFieldGroupCount({who},{where},0)'
    return {
        'lp_at_most': f'Duel.GetLP({me})<={n}',
        'lp_at_least': f'Duel.GetLP({me})>={n}',
        'opponent_lp_at_most': f'Duel.GetLP({op})<={n}',
        'opponent_lp_at_least': f'Duel.GetLP({op})>={n}',
        'lp_lower': f'Duel.GetLP({me})<Duel.GetLP({op})',
        'monsters_at_least': f'{count(me, "LOCATION_MZONE")}>={n}',
        'monsters_at_most': f'{count(me, "LOCATION_MZONE")}<={n}',
        'opponent_monsters_at_least': f'{count(op, "LOCATION_MZONE")}>={n}',
        'opponent_monsters_at_most': f'{count(op, "LOCATION_MZONE")}<={n}',
        'opponent_more_monsters': f'{count(op, "LOCATION_MZONE")}>{count(me, "LOCATION_MZONE")}',
        'control_monster': f'Duel.IsExistingMatchingCard(function(c) return c:IsFaceup() and {_monster_filter(block.get("monster"))} end,{me},LOCATION_MZONE,0,1,nil)',
        'no_spell_trap': f'{count(me, "LOCATION_SZONE")}==0',
        'hand_at_most': f'{count(me, "LOCATION_HAND")}<={n}',
        'hand_at_least': f'{count(me, "LOCATION_HAND")}>={n}',
        'gy_at_least': f'{count(me, "LOCATION_GRAVE")}>={n}',
        'deck_at_most': f'{count(me, "LOCATION_DECK")}<={n}',
        'turn_at_least': f'Duel.GetTurnCount()>={n}',
        'turn_at_most': f'Duel.GetTurnCount()<={n}',
        'your_turn': f'Duel.GetTurnPlayer()=={me}',
        'lp_higher': f'Duel.GetLP({me})>Duel.GetLP({op})',
        'opponent_hand_at_most': f'{count(op, "LOCATION_HAND")}<={n}',
        'opponent_hand_at_least': f'{count(op, "LOCATION_HAND")}>={n}',
        'spell_trap_at_least': f'{count(me, "LOCATION_SZONE")}>={n}',
        'opponent_spell_trap_at_least': f'{count(op, "LOCATION_SZONE")}>={n}',
        'opponent_gy_at_least': f'{count(op, "LOCATION_GRAVE")}>={n}',
        'banished_at_least': f'{count(me, "LOCATION_REMOVED")}>={n}',
        'control_atk_at_least': f'Duel.IsExistingMatchingCard(function(c) return c:IsFaceup() and c:IsAttackAbove({n}) end,{me},LOCATION_MZONE,0,1,nil)',
        'opponent_control_atk_at_least': f'Duel.IsExistingMatchingCard(function(c) return c:IsFaceup() and c:IsAttackAbove({n}) end,{op},LOCATION_MZONE,0,1,nil)',
        'opponent_turn': f'Duel.GetTurnPlayer()=={op}',
        'once_per_turn': 'last_turn~=Duel.GetTurnCount()',
        'once_per_duel': 'not used',
    }.get(k)


def _stat(code, value, who, flt):
    # Lua that changes ATK/DEF of every face-up monster `who` controls now (and matching flt), until it leaves the field.
    return (
        f'local g=Duel.GetMatchingGroup(function(c) return c:IsFaceup() and {flt} end,{who},LOCATION_MZONE,0,nil) '
        f'for tc in g:Iter() do local x=Effect.CreateEffect(tc) x:SetType(EFFECT_TYPE_SINGLE) x:SetCode({code}) '
        f'x:SetValue({value}) x:SetReset(RESET_EVENT+RESETS_STANDARD) tc:RegisterEffect(x) end'
    )


# (code, sign, whose monsters, uses the monster filter) of each ATK/DEF action; "me" or "op".
STATS = {
    'boost_atk': ('EFFECT_UPDATE_ATTACK', 1, 'me', True),
    'boost_def': ('EFFECT_UPDATE_DEFENSE', 1, 'me', True),
    'lower_atk': ('EFFECT_UPDATE_ATTACK', -1, 'me', True),
    'weaken_atk': ('EFFECT_UPDATE_ATTACK', -1, 'op', False),
    'weaken_def': ('EFFECT_UPDATE_DEFENSE', -1, 'op', False),
    'opponent_boost_atk': ('EFFECT_UPDATE_ATTACK', 1, 'op', False),
    'opponent_boost_def': ('EFFECT_UPDATE_DEFENSE', 1, 'op', False),
}


def _random(where_from, who, flt, then):
    """Pick 1 random card matching flt in who's where_from and run `then` on it (sel)."""
    return (
        f'local g=Duel.GetMatchingGroup(function(c) return {flt} end,{who},{where_from},0,nil) '
        f'if #g>0 then local sel=g:RandomSelect({who},1) {then} end'
    )


def _action(block, me, op):
    # Lua for one "do" block. Random picks use g:RandomSelect, so the player is never asked to choose (except
    # search_deck_choose); revive and summon blocks check there is a free Monster Zone first.
    k, n = block['k'], block.get('n')
    flt = _monster_filter(block.get('monster'))
    if k == 'gain_lp':
        return f'Duel.Recover({me},{n},REASON_EFFECT)'
    if k == 'opponent_gain_lp':
        return f'Duel.Recover({op},{n},REASON_EFFECT)'
    if k == 'damage':
        return f'Duel.Damage({op},{n},REASON_EFFECT)'
    if k == 'lose_lp':
        return f'Duel.SetLP({me},math.max(0,Duel.GetLP({me})-{n}))'
    if k == 'set_lp':
        return f'Duel.SetLP({me},{n})'
    if k == 'draw':
        return f'Duel.Draw({me},{n},REASON_EFFECT)'
    if k == 'opponent_draw':
        return f'Duel.Draw({op},{n},REASON_EFFECT)'
    if k in ('discard_random', 'opponent_discard_random'):
        who = me if k == 'discard_random' else op
        return _random('LOCATION_HAND', who, 'true', 'Duel.SendtoGrave(sel,REASON_EFFECT+REASON_DISCARD)')
    if k in ('search_deck', 'search_spell', 'search_trap', 'recover_gy'):
        where = 'LOCATION_GRAVE' if k == 'recover_gy' else 'LOCATION_DECK'
        kind = {'search_spell': 'c:IsType(TYPE_SPELL)', 'search_trap': 'c:IsType(TYPE_TRAP)'}.get(
            k, f'c:IsType(TYPE_MONSTER) and {flt}'
        )
        return _random(
            where,
            me,
            f'{kind} and c:IsAbleToHand()',
            f'Duel.SendtoHand(sel,nil,REASON_EFFECT) Duel.ConfirmCards({op},sel)',
        )
    if k == 'search_deck_choose':
        return (
            f'Duel.Hint(HINT_SELECTMSG,{me},HINTMSG_ATOHAND) '
            f'local g=Duel.SelectMatchingCard({me},function(c) return c:IsType(TYPE_MONSTER) and c:IsLevelBelow({n}) and {flt} and c:IsAbleToHand() end,{me},LOCATION_DECK,0,1,1,nil) '
            f'if #g>0 then Duel.SendtoHand(g,nil,REASON_EFFECT) Duel.ConfirmCards({op},g) end'
        )
    if k == 'revive':
        return (
            f'if Duel.GetLocationCount({me},LOCATION_MZONE)>0 then '
            + _random(
                'LOCATION_GRAVE',
                me,
                f'c:IsType(TYPE_MONSTER) and {flt} and c:IsCanBeSpecialSummoned(e,0,{me},false,false)',
                f'Duel.SpecialSummon(sel,0,{me},{me},false,false,POS_FACEUP_ATTACK)',
            )
            + ' end'
        )
    if k in STATS:
        code, sign, whose, filtered = STATS[k]
        return _stat(code, sign * n, me if whose == 'me' else op, flt if filtered else 'true')
    if k == 'destroy_random':
        return _random('LOCATION_MZONE', op, 'true', 'Duel.Destroy(sel,REASON_EFFECT)')
    if k == 'destroy_own_random':
        return _random('LOCATION_MZONE', me, 'true', 'Duel.Destroy(sel,REASON_EFFECT)')
    if k == 'destroy_random_spell_trap':
        return _random('LOCATION_SZONE', op, 'c:IsType(TYPE_SPELL+TYPE_TRAP)', 'Duel.Destroy(sel,REASON_EFFECT)')
    if k == 'banish_random':
        return _random('LOCATION_MZONE', op, 'c:IsAbleToRemove()', 'Duel.Remove(sel,POS_FACEUP,REASON_EFFECT)')
    if k == 'bounce_random':
        return _random('LOCATION_MZONE', op, 'c:IsAbleToHand()', 'Duel.SendtoHand(sel,nil,REASON_EFFECT)')
    if k == 'opponent_defense':
        return (
            f'local g=Duel.GetMatchingGroup(function(c) return c:IsAttackPos() and c:IsCanChangePosition() end,{op},LOCATION_MZONE,0,nil) '
            f'if #g>0 then Duel.ChangePosition(g,POS_FACEUP_DEFENSE) end'
        )
    if k == 'mill_opponent':
        return f'Duel.DiscardDeck({op},{n},REASON_EFFECT)'
    if k == 'mill_self':
        return f'Duel.DiscardDeck({me},{n},REASON_EFFECT)'
    if k == 'banish_opponent_gy':
        return _random('LOCATION_GRAVE', op, 'c:IsAbleToRemove()', 'Duel.Remove(sel,POS_FACEUP,REASON_EFFECT)')
    if k == 'recover_spell':
        return _random(
            'LOCATION_GRAVE',
            me,
            'c:IsType(TYPE_SPELL) and c:IsAbleToHand()',
            f'Duel.SendtoHand(sel,nil,REASON_EFFECT) Duel.ConfirmCards({op},sel)',
        )
    if k == 'gy_to_deck':
        return (
            f'local g=Duel.GetMatchingGroup(Card.IsAbleToDeck,{me},LOCATION_GRAVE,0,nil) '
            f'if #g>0 then Duel.SendtoDeck(g:RandomSelect({me},math.min({n},#g)),nil,SEQ_DECKSHUFFLE,REASON_EFFECT) end'
        )
    if k == 'set_spell_trap':
        return (
            f'if Duel.GetLocationCount({me},LOCATION_SZONE)>0 then '
            + _random(
                'LOCATION_DECK',
                me,
                'c:IsType(TYPE_SPELL+TYPE_TRAP) and not c:IsType(TYPE_FIELD) and c:IsSSetable()',
                f'Duel.SSet({me},sel)',
            )
            + ' end'
        )
    if k == 'summon_from_deck':
        return (
            f'if Duel.GetLocationCount({me},LOCATION_MZONE)>0 then '
            + _random(
                'LOCATION_DECK',
                me,
                f'c:IsType(TYPE_MONSTER) and c:IsLevelBelow(4) and {flt} and c:IsCanBeSpecialSummoned(e,0,{me},false,false)',
                f'Duel.SpecialSummon(sel,0,{me},{me},false,false,POS_FACEUP_ATTACK)',
            )
            + ' end'
        )
    if k == 'opponent_attack_position':
        return (
            f'local g=Duel.GetMatchingGroup(function(c) return c:IsDefensePos() and c:IsCanChangePosition() end,{op},LOCATION_MZONE,0,nil) '
            f'if #g>0 then Duel.ChangePosition(g,POS_FACEUP_ATTACK) end'
        )
    if k == 'destroy_opponent_spell_traps':
        return f'local g=Duel.GetFieldGroup({op},LOCATION_SZONE,0) if #g>0 then Duel.Destroy(g,REASON_EFFECT) end'
    if k == 'damage_both':
        return f'Duel.Damage({me},{n},REASON_EFFECT,true) Duel.Damage({op},{n},REASON_EFFECT,true) Duel.RDComplete()'
    raise ValueError(f'"{k}" only works in a "While you own this relic" or "After a duel" effect')


def _event_lines(when, me, op):
    # For a "when" block: (EDOPro event codes to listen to, Lua condition on that event). eg/ep/re/rp are the usual
    # EDOPro event arguments (cards, player, effect, effect's player); p is the player whose cards count.
    k, side = when['k'], when.get('side', 'you')
    p = me if side == 'you' else op
    whose = {'you': f'Duel.GetTurnPlayer()=={me}', 'opponent': f'Duel.GetTurnPlayer()=={op}', 'each': 'true'}[
        when.get('whose', 'you')
    ]
    if k == 'duel_start':
        return ['EVENT_PHASE_START+PHASE_DRAW'], 'Duel.GetTurnCount()==1 and not started'
    if k == 'turn_start':
        return ['EVENT_PHASE_START+PHASE_DRAW'], whose
    # EVENT_PHASE is raised again and again while the phase lasts: these moments come once a turn (last_turn, set by op).
    if k == 'standby':
        return ['EVENT_PHASE+PHASE_STANDBY'], f'{whose} and last_turn~=Duel.GetTurnCount()'
    if k == 'battle_phase':
        return ['EVENT_PHASE_START+PHASE_BATTLE_START'], whose
    if k == 'end_phase':
        return ['EVENT_PHASE+PHASE_END'], f'{whose} and last_turn~=Duel.GetTurnCount()'
    if k == 'summon':
        flt = _monster_filter(when.get('monster'))
        return (
            ['EVENT_SUMMON_SUCCESS', 'EVENT_SPSUMMON_SUCCESS', 'EVENT_FLIP_SUMMON_SUCCESS'],
            f'eg:IsExists(function(c) return c:IsControler({p}) and c:IsFaceup() and {flt} end,1,nil)',
        )
    if k == 'normal_summon':
        flt = _monster_filter(when.get('monster'))
        return [
            'EVENT_SUMMON_SUCCESS'
        ], f'eg:IsExists(function(c) return c:IsControler({p}) and c:IsFaceup() and {flt} end,1,nil)'
    if k == 'tribute_summon':
        return [
            'EVENT_SUMMON_SUCCESS'
        ], f'eg:IsExists(function(c) return c:IsControler({p}) and c:IsSummonType(SUMMON_TYPE_TRIBUTE) end,1,nil)'
    if k == 'flipped':
        return ['EVENT_FLIP'], f'eg:IsExists(function(c) return c:IsControler({p}) end,1,nil)'
    if k == 'attack_declared':
        return ['EVENT_ATTACK_ANNOUNCE'], f'Duel.GetAttacker():IsControler({p})'
    if k == 'battle_damage':
        return ['EVENT_BATTLE_DAMAGE'], f'ep=={op if side == "you" else me}'
    if k == 'battle_destroyed':
        return ['EVENT_BATTLE_DESTROYED'], f'eg:IsExists(function(c) return c:IsPreviousControler({p}) end,1,nil)'
    if k == 'destroyed':
        return ['EVENT_DESTROYED'], f'eg:IsExists(function(c) return c:IsPreviousControler({p}) end,1,nil)'
    if k == 'sent_to_gy':
        return ['EVENT_TO_GRAVE'], f'eg:IsExists(function(c) return c:IsControler({p}) end,1,nil)'
    if k == 'drawn':
        return ['EVENT_DRAW'], f'ep=={p}'
    if k == 'damage_taken':
        return ['EVENT_DAMAGE'], f'ep=={me}'
    if k == 'opponent_damaged':
        return ['EVENT_DAMAGE'], f'ep=={op}'
    if k == 'lp_gained':
        return ['EVENT_RECOVER'], f'ep=={me}'
    if k == 'spell_activated':
        return ['EVENT_CHAIN_SOLVED'], f're and re:IsActiveType(TYPE_SPELL) and rp=={p}'
    if k == 'trap_activated':
        return ['EVENT_CHAIN_SOLVED'], f're and re:IsActiveType(TYPE_TRAP) and rp=={p}'
    if k == 'monster_effect':
        return ['EVENT_CHAIN_SOLVED'], f're and re:IsActiveType(TYPE_MONSTER) and rp=={p}'
    if k in ('special_summon', 'fusion_summon', 'ritual_summon'):
        kind = {
            'special_summon': _monster_filter(when.get('monster')),
            'fusion_summon': 'c:IsSummonType(SUMMON_TYPE_FUSION)',
            'ritual_summon': 'c:IsSummonType(SUMMON_TYPE_RITUAL)',
        }[k]
        return ['EVENT_SPSUMMON_SUCCESS'], f'eg:IsExists(function(c) return c:IsControler({p}) and {kind} end,1,nil)'
    if k == 'card_set':
        return ['EVENT_MSET', 'EVENT_SSET'], f'eg:IsExists(function(c) return c:IsControler({p}) end,1,nil)'
    if k == 'banished':
        return ['EVENT_REMOVE'], f'eg:IsExists(function(c) return c:IsPreviousControler({p}) end,1,nil)'
    raise ValueError(f'unknown trigger {k}')


def check(effects):
    # (Also rules out blocks that cannot work at a moment, e.g. a shop block in a duel trigger.)
    """Raises ValueError on a block that does not exist or has a wrong parameter."""
    effects = normalize(effects)
    if not isinstance(effects, list) or not effects:
        raise ValueError('"blocks" needs at least one effect')
    for e in effects:
        if not isinstance(e, dict):
            raise ValueError('each effect is {"when", "if", "do"}')
        _check(e.get('when') or {}, 'when')
        for b in e.get('if', []):
            _check(b, 'if')
        if not e.get('do'):
            raise ValueError('each effect needs at least one action in "do"')
        for b in e['do']:
            _check(b, 'do')
        k, acts = e['when']['k'], {b['k'] for b in e['do']}
        if k == 'always':
            if acts - ALWAYS_ACTIONS:
                raise ValueError(
                    '"While you own this relic" only takes ATK and DEF changes, piercing, battle damage and shop blocks'
                )
            if acts & set(PASSIVE_ACTIONS) and e.get('if'):
                raise ValueError(
                    'shop and after-victory blocks ("shop prices are lower"...) always apply: they take no condition'
                )
            if any(b['k'] in LIMITS for b in e.get('if', [])):
                raise ValueError('"While you own this relic" cannot be once per turn, once per duel or random')
        elif k in CAMPAIGN_WHENS:
            if acts - CAMPAIGN_ACTIONS:
                raise ValueError(
                    'effects outside duels (after a duel, in the shop) only take coins, LP and shop reroll blocks'
                )
            if any(b['k'] != 'chance' for b in e.get('if', [])):
                raise ValueError('effects outside duels (after a duel, in the shop) only take a chance condition')
        else:
            bad = acts & (CONTINUOUS_ONLY | CAMPAIGN_ACTIONS | set(PASSIVE_ACTIONS))
            if bad:
                raise ValueError(f'"{sorted(bad)[0]}" does not work at that moment')


def _always(b, conds, me, op):
    # Lua for one lasting action: a global field effect that stays registered for the whole duel while the conditions hold.
    k = b['k']
    cond = f"e:SetCondition(function() return {' and '.join(conds) or 'true'} end) "
    flt = _monster_filter(b.get('monster'))
    if k in STATS:
        code, sign, whose, filtered = STATS[k]
        rng = 'LOCATION_MZONE,0' if whose == 'me' else '0,LOCATION_MZONE'
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange({rng}) '
            f"e:SetTarget(function(e,c) return {flt if filtered else 'true'} end) {cond}"
            f'e:SetValue({sign * b["n"]}) Duel.RegisterEffect(e,{me}) end'
        )
    if k == 'pierce':
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_PIERCE) '
            f'e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return {flt} end) {cond}Duel.RegisterEffect(e,{me}) end'
        )
    if k == 'halve_battle_damage':
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_BATTLE_DAMAGE) '
            f'e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) {cond}e:SetValue(HALF_DAMAGE) Duel.RegisterEffect(e,{me}) end'
        )
    if k == 'no_battle_damage':
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_AVOID_BATTLE_DAMAGE) '
            f'e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) {cond}e:SetValue(1) Duel.RegisterEffect(e,{me}) end'
        )
    if k == 'double_battle_damage':
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_BATTLE_DAMAGE) '
            f'e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(0,1) {cond}e:SetValue(DOUBLE_DAMAGE) Duel.RegisterEffect(e,{me}) end'
        )
    if k == 'no_effect_damage':
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_DAMAGE) '
            f'e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) {cond}'
            f'e:SetValue(function(e,re,val,r) if r&REASON_EFFECT~=0 then return 0 end return val end) Duel.RegisterEffect(e,{me}) '
            f'local e2=e:Clone() e2:SetCode(EFFECT_NO_EFFECT_DAMAGE) e2:SetValue(1) Duel.RegisterEffect(e2,{me}) end'
        )
    single = {
        'extra_attack': 'EFFECT_EXTRA_ATTACK',
        'indestructible_battle': 'EFFECT_INDESTRUCTABLE_BATTLE',
        'indestructible_effect': 'EFFECT_INDESTRUCTABLE_EFFECT',
    }
    if k in single:
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({single[k]}) e:SetTargetRange(LOCATION_MZONE,0) '
            f'e:SetTarget(function(e,c) return {flt} end) {cond}e:SetValue(1) Duel.RegisterEffect(e,{me}) end'
        )
    if k == 'extra_normal_summon':
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_EXTRA_SUMMON_COUNT) '
            f'e:SetTargetRange(LOCATION_HAND+LOCATION_MZONE,0) e:SetTarget(function(e,c) return {flt} end) {cond}Duel.RegisterEffect(e,{me}) end'
        )
    raise ValueError(f'unknown continuous action {k}')


def lua(effects, owner=0):
    """The Lua (the game's own code, written from the blocks), run in every duel for `owner` (0: the player, 1: the
    opponent, for Challenge Levels). Effects at campaign moments have none (campaign_effects)."""
    check(effects)
    effects = normalize(effects)
    me, op = owner, 1 - owner
    out = []
    for e in effects:
        if e['when']['k'] in CAMPAIGN_WHENS:
            continue
        conds = [c for c in (_condition(b, me, op) for b in e.get('if', [])) if c]
        chance = next((b['n'] for b in e.get('if', []) if b['k'] == 'chance'), None)
        if e['when']['k'] == 'always':
            out.extend(_always(b, conds, me, op) for b in e['do'] if b['k'] not in PASSIVE_ACTIONS)
            continue
        events, trigger = _event_lines(e['when'], me, op)
        cond = ' and '.join([trigger] + conds)
        acts = ' '.join(_action(b, me, op) for b in e['do'])
        roll = f'if Duel.GetRandomNumber(1,100)>{chance} then return end ' if chance else ''
        # At most USES_PER_TURN times a turn: "When you draw: draw 1" or "When a card is sent to the GY: mill 1" would
        # otherwise feed itself until the duel runs out of memory.
        # "busy": an effect never triggers itself from inside its own action ("When your opponent draws: they draw 1"
        # made the duel engine stop with a recursive event).
        body = (
            f'local used,started,last_turn,uses,use_turn,busy=false,false,-1,0,-1,false '
            f'local function cond(e,tp,eg,ep,ev,re,r,rp) if busy or (use_turn==Duel.GetTurnCount() and uses>={USES_PER_TURN}) then return false end return {cond} end '
            f'local function op(e,tp,eg,ep,ev,re,r,rp) started=true used=true last_turn=Duel.GetTurnCount() '
            f'if use_turn~=last_turn then use_turn,uses=last_turn,0 end uses=uses+1 {roll}busy=true {acts} busy=false end '
        )
        regs = ' '.join(
            f'local e{i}=Effect.GlobalEffect() e{i}:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) '
            f'e{i}:SetCode({code}) e{i}:SetCondition(cond) e{i}:SetOperation(op) Duel.RegisterEffect(e{i},{me})'
            for i, code in enumerate(events)
        )
        out.append(f'do {body}{regs} end')
    return '\n'.join(out)


def passives(effects):
    """{effect kind: amount} of a relic's run-wide shop blocks (campaign_expansion.amount adds them)."""
    out = {}
    for e in normalize(effects or []):
        if e['when']['k'] == 'always':
            for b in e.get('do', []):
                if b['k'] in PASSIVE_ACTIONS:
                    out[PASSIVE_ACTIONS[b['k']]] = out.get(PASSIVE_ACTIONS[b['k']], 0) + int(b['n'])
    return out


def campaign_effects(effects, when):
    """The effects at a moment outside duels (CAMPAIGN_WHENS), for mod_hooks.py."""
    return [e for e in normalize(effects or []) if e['when']['k'] == when]


def apply_campaign(effects, when, run, rng):
    """Coins and healing of a relic's effects outside duels (mod_hooks.relic_moment)."""
    for e in campaign_effects(effects, when):
        chance = next((b['n'] for b in e.get('if', []) if b['k'] == 'chance'), None)
        if chance is not None and rng.random() * 100 >= chance:
            continue
        for b in e['do']:
            if b['k'] == 'gain_coins':
                run['gold'] = int(run.get('gold', 0)) + b['n']
            elif b['k'] == 'lose_coins':
                run['gold'] = max(0, int(run.get('gold', 0)) - b['n'])
            elif b['k'] == 'heal_run':
                run['lp'] = int(run.get('lp', 0)) + b['n']
            elif b['k'] == 'gain_coins_percent':
                run['gold'] = int(run.get('gold', 0)) + int(run.get('gold', 0)) * b['n'] // 100
            elif b['k'] == 'lose_lp_run':
                run['lp'] = max(1, int(run.get('lp', 0)) - b['n'])
            elif b['k'] == 'reset_reroll':
                run['shop_rerolls'] = 0


def catalogue():
    """For the Mod Maker: every block with its text and parameters, and where each kind of block may go."""

    def params(spec):
        out = {}
        for key, kind in spec['params'].items():
            out[key] = dict(kind='number', min=kind[1], max=kind[2]) if isinstance(kind, tuple) else dict(kind=kind)
        return out

    return {
        part: [dict(key=k, text=v['text'], params=params(v)) for k, v in blocks.items()]
        for part, blocks in CATALOGUE.items()
    } | dict(
        races=sorted(RACE_CONST),
        attributes=ATTRIBUTES,
        archetypes=sorted(archetypes(), key=str.lower),
        always=sorted(ALWAYS_ACTIONS),
        campaignWhens=sorted(CAMPAIGN_WHENS),
        campaignActions=sorted(CAMPAIGN_ACTIONS),
        continuousOnly=sorted(CONTINUOUS_ONLY),
        passive=sorted(PASSIVE_ACTIONS),
    )
