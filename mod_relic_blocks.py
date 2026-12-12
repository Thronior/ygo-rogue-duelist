"""Relic effects made of blocks, without code (mods, docs/modding/DESIGN.md; user, 2026-12-07).

A relic's "blocks" is a list of effects: {"when": block, "if": [blocks], "do": [blocks]}. Each block is {"k": key,
...parameters}. This module writes the game's own Lua for them (the mod sends no code) and the relic's English text.
The Mod Maker draws the same blocks in Blockly from CATALOGUE (tools/export_mod_maker_data.py).

The relic's owner is player 0, as in every relic script (passives.py). Challenge Levels of mods use the same blocks for
the player (owner 0) or for the opponent as if it owned a relic (owner 1): lua(effects, owner). Blocks whose "when" is
a campaign moment (CAMPAIGN_WHENS: after a duel) have no Lua; mod_hooks.py applies them to the run. An effect with no
"when" block is always active ("always": during every duel, and its shop blocks for the whole run; user, 2026-12-07).

Summon procedures (DwayneHardt on Discord, Dec 10: "a relic much like the blue eyes radiance relic with the blocks";
"I will make it possible with blocks i promise"): the "when" blocks summon_procedure(_ignoring) give each copy of a card
a way to be Special Summoned, the game's own method for Blue-Eyes Radiance (approved_relic_effects.summon_proc). Their
costs are "if" blocks (cost_*), paid as the summon starts; "it" blocks (it_*) act on the summoned monster, and on the
monster of a "When ... is Summoned" moment.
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
# Every other EDOPro archetype counts too (data/archetype-names.json, tools/archetype_names.py), and so do the mods' own:
# mod-merge.js withModArchetypes adds them, and the EDOPro ones mod cards are in, to data/archetypes.json (user, Dec 11:
# archetypes by name, "it should also work with new archetypes").
_edopro_archetypes = None


def archetypes():
    """{archetype name: set code} from data/archetypes.json (empty if the file cannot be read)."""
    import json
    from pathlib import Path

    global _edopro_archetypes
    if _edopro_archetypes is None:
        try:
            rows = json.loads((Path(__file__).parent / 'data/archetype-names.json').read_text(encoding='utf8'))[
                'archetypes'
            ]
            _edopro_archetypes = {name: int(code) for code, name, _ in reversed(rows)}
        except (OSError, ValueError, KeyError):
            _edopro_archetypes = {}
    try:
        rows = json.loads((Path(__file__).parent / 'data/archetypes.json').read_text(encoding='utf8'))['archetypes']
    except (OSError, ValueError, KeyError):
        rows = []
    return {
        **_edopro_archetypes,
        **{
            archetype['name']: int(archetype['setcode'])
            for archetype in rows
            if archetype.get('name') and archetype.get('setcode') is not None
        },
    }


# The Mod Maker's archetype menu: the game's own list (data/archetypes.json); it adds the mod's own and those its cards
# are in, and a relic may name any other EDOPro archetype.
def _game_archetypes():
    import json
    from pathlib import Path

    try:
        return [
            archetype['name']
            for archetype in json.loads((Path(__file__).parent / 'data/archetypes.json').read_text(encoding='utf8'))[
                'archetypes'
            ]
            if archetype.get('name')
        ]
    except (OSError, ValueError, KeyError):
        return []


# Card names (a "card" parameter): the card pool's names (campaign.BY_NAME, mods' cards included once the run content is
# loaded), else the card database. The Lua checks the card's code (c:IsCode also matches its alternate artworks).
_names = None


def card_codes():
    """Card name -> card id for the "card" parameters (see above)."""
    global _names
    try:
        import campaign

        if campaign.BY_NAME:
            return {
                name: int(card['id'])
                for name, card in campaign.BY_NAME.items()
                if isinstance(card, dict) and card.get('id')
            }
    except Exception:
        pass
    if _names is None:
        import json
        from pathlib import Path

        _names = {}
        for name in ('era-cards', 'custom-cards'):
            try:
                for card in json.loads((Path(__file__).parent / f'data/{name}.json').read_text(encoding='utf8')):
                    _names.setdefault(card['name'], int(card['id']))
            except (OSError, ValueError, KeyError, TypeError):
                pass
    return _names


def card_code(name):
    """The id of the card named `name`; ValueError when no card has that name."""
    code = card_codes().get(str(name or ''))
    if not code:
        raise ValueError(f'no card is named "{name}"')
    return code


# "from" parameter values: (words in the relic text, EDOPro LOCATION_* flags the Lua searches).
FROM = {
    'hand': ('your hand', 'LOCATION_HAND'),
    'deck': ('your Deck', 'LOCATION_DECK'),
    'hand_deck': ('your hand or Deck', 'LOCATION_HAND|LOCATION_DECK'),
    'gy': ('your GY', 'LOCATION_GRAVE'),
    'hand_gy': ('your hand or GY', 'LOCATION_HAND|LOCATION_GRAVE'),
}
# "from_field" values of the cost_send blocks (hand and/or Monster Zones), shaped like FROM.
FROM_FIELD = {
    'hand': ('your hand', 'LOCATION_HAND'),
    'field': ('your field', 'LOCATION_MZONE'),
    'hand_field': ('your hand and/or field', 'LOCATION_HAND|LOCATION_MZONE'),
}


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
        # Summon procedures (Blue-Eyes Radiance): the card gets a way to be Special Summoned. Costs are cost_* "if" blocks.
        'summon_procedure': dict(
            text='You can Special Summon 1 {card} from {from}', params={'card': 'card', 'from': 'from'}
        ),
        'summon_procedure_ignoring': dict(
            text='You can Special Summon 1 {card} from {from}, ignoring its Summoning conditions',
            params={'card': 'card', 'from': 'from'},
        ),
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
        # Costs of a summon procedure, paid as the summon starts (in this order).
        'cost_send': dict(
            text='send {n} {card} from {from_field} to the GY',
            params={'n': N(1, 5), 'card': 'card', 'from_field': 'from_field'},
        ),
        'cost_send_monster': dict(
            text='send {n} {monster} monster{s} from {from_field} to the GY',
            params={'n': N(1, 5), 'monster': 'monster', 'from_field': 'from_field'},
        ),
        'cost_tribute': dict(text='Tribute {n} {monster} monster{s}', params={'n': N(1, 5), 'monster': 'monster'}),
        'cost_discard': dict(text='discard {n} card{s}', params={'n': N(1, 5)}),
        'cost_banish_gy': dict(
            text='banish {n} {monster} monster{s} from your GY', params={'n': N(1, 5), 'monster': 'monster'}
        ),
        'cost_lp': dict(text='pay {n} LP', params={'n': N(1, 100000)}),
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
        # Dennis on Discord, Dec 11: a relic that moves an opponent's attack to another monster you control, if you want.
        # Only after "When your opponent's monster declares an attack" (REDIRECT_WHEN).
        'redirect_attack': dict(
            text='you can change the attack target to another {monster} monster you control',
            params={'monster': 'monster'},
        ),
        # The summoned monster: of a summon procedure, or of a "When ... is Summoned" moment.
        'it_unaffected': dict(
            text="it is unaffected by other card effects until the end of your opponent's next turn", params={}
        ),
        'it_gain_atk': dict(text='it gains {n} ATK', params={'n': N(1, 10000)}),
        'it_gain_def': dict(text='it gains {n} DEF', params={'n': N(1, 10000)}),
        'it_pierce': dict(text='it inflicts piercing battle damage', params={}),
        'it_indestructible_battle': dict(text='it cannot be destroyed by battle', params={}),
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
# The "do" blocks a "While you own this relic" effect accepts.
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
# The only "do" blocks a moment outside duels takes: coins, the run's LP and the shop reroll price.
CAMPAIGN_ACTIONS = {'gain_coins', 'lose_coins', 'heal_run', 'gain_coins_percent', 'lose_lp_run', 'reset_reroll'}
# "if" blocks that limit how often an effect fires instead of testing the board.
LIMITS = ('once_per_turn', 'once_per_duel', 'chance')
# "when" blocks that give a card a way to be Special Summoned instead of reacting to a moment.
PROCEDURES = {'summon_procedure', 'summon_procedure_ignoring'}
# "if" blocks that are costs paid for a summon procedure, not conditions (allowed only with PROCEDURES).
COSTS = {'cost_send', 'cost_send_monster', 'cost_tribute', 'cost_discard', 'cost_banish_gy', 'cost_lp'}
# "do" blocks that act on "it", the monster just Summoned (need a moment in SUMMON_WHENS).
IT_ACTIONS = {'it_unaffected', 'it_gain_atk', 'it_gain_def', 'it_pierce', 'it_indestructible_battle'}
# Moments with a summoned monster for the "it" blocks.
SUMMON_WHENS = PROCEDURES | {
    'summon',
    'normal_summon',
    'special_summon',
    'tribute_summon',
    'fusion_summon',
    'ritual_summon',
    'flipped',
}
# Safety cap on how many times one effect may fire in a single turn (see lua()).
USES_PER_TURN = 20


def _number(block, key, spec):
    # Return block[key] as an int, or raise ValueError if it is missing, not a number or outside the allowed range.
    _, low, high = spec
    value = block.get(key)
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not low <= value <= high:
        raise ValueError(f'"{block["k"]}" needs {key} between {low} and {high}')
    return int(value)


def normalize(effects):
    """The effects with an empty "when" filled in as "always" (an effect without one is always active)."""
    if not isinstance(effects, list):
        return effects
    return [
        dict(effect, when=effect.get('when') or {'k': 'always'}) if isinstance(effect, dict) else effect
        for effect in effects
    ]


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
        elif kind == 'card':
            card_code(block.get(key))
        elif kind == 'from' and block.get(key, 'hand') not in FROM:
            raise ValueError(f'"{block["k"]}": from must be one of {", ".join(FROM)}')
        elif kind == 'from_field' and block.get(key, 'hand_field') not in FROM_FIELD:
            raise ValueError(f'"{block["k"]}": from_field must be one of {", ".join(FROM_FIELD)}')
        elif kind == 'monster':
            monster = block.get(key, 'any')
            if str(monster).startswith('set:'):
                if monster[4:] not in archetypes():
                    raise ValueError(f'"{block["k"]}": {monster[4:]} is not an archetype the game knows')
            elif monster != 'any' and monster not in RACE_CONST and monster not in ATTRIBUTES:
                raise ValueError(f'"{block["k"]}": {monster} is not a Type, Attribute or archetype')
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
    # A catalogue text with the block's parameters written in ({whose}, {card}, {from}, {side}, {monster}, {n}...).
    out = text
    side = block.get('side', 'you')
    out = out.replace('{whose}', WHOSE_TEXT.get(block.get('whose', 'you'), 'your'))
    out = out.replace('{card}', f'"{block.get("card", "")}"')
    out = out.replace('{from}', FROM.get(block.get('from', 'hand'), FROM['hand'])[0])
    out = out.replace(
        '{from_field}', FROM_FIELD.get(block.get('from_field', 'hand_field'), FROM_FIELD['hand_field'])[0]
    )
    out = out.replace('{side} draws', 'you draw' if side == 'you' else 'your opponent draws')
    out = out.replace('{side}', 'your' if side == 'you' else "your opponent's")
    monster_name = _monster_name(block.get('monster', 'any'))
    out = out.replace('{monster} monsters', 'Monsters' if monster_name is None else f'{monster_name} monsters')
    out = out.replace(' {monster} monster', ' monster' if monster_name is None else f' {monster_name} monster')
    n = block.get('n')
    out = out.replace('{n}', f'{n:,}' if isinstance(n, int) else str(n)).replace('{s}', '' if n == 1 else 's')
    if n == 1:
        out = out.replace('1 coins', '1 coin').replace('1 additional coins', '1 additional coin')
    return out


def text(effects):
    """English text of a relic's block effects."""
    effects = normalize(effects)
    sentences = []
    for effect in effects:
        if effect['when']['k'] in PROCEDURES:
            sentences.append(_procedure_text(effect))
            continue
        when = _fill(CATALOGUE['when'][effect['when']['k']]['text'], effect['when'])
        limits = [block for block in effect.get('if', []) if block['k'] in LIMITS]
        conditions = [
            _fill(CATALOGUE['if'][block['k']]['text'], block) for block in effect.get('if', []) if block not in limits
        ]
        actions = [_fill(CATALOGUE['do'][block['k']]['text'], block) for block in effect.get('do', [])]
        body = ', then '.join(actions)
        if conditions:
            body = 'if ' + ' and '.join(conditions) + ', ' + body
        if effect['when']['k'] == 'always':
            # Lasting effects are separate statements ("Shop prices are 10% lower. Shops offer 1 additional relic").
            sentence = (
                '. '.join(act[0].upper() + act[1:] for act in actions)
                if not conditions
                else 'While ' + ' and '.join(conditions) + ', ' + ', and '.join(actions)
            )
        else:
            sentence = f'{when}: {body}'
        extra = [_fill(CATALOGUE['if'][block['k']]['text'], block) for block in limits]
        sentences.append(sentence + (f" ({', '.join(extra)})" if extra else '') + '.')
    return ' '.join(sentences)


def _procedure_text(e):
    """'Once per turn: You can send 3 "Blue-Eyes White Dragon" from your hand and/or field to the GY; Special Summon 1
    "Blue-Eyes Shining Dragon" from your hand or Deck, ignoring its Summoning conditions. It is unaffected ...'"""
    ifs = e.get('if', [])
    limit = next(
        (
            {'once_per_turn': 'Once per turn', 'once_per_duel': 'Once per duel'}[block['k']]
            for block in ifs
            if block['k'] in ('once_per_turn', 'once_per_duel')
        ),
        None,
    )
    conds = [
        _fill(CATALOGUE['if'][block['k']]['text'], block)
        for block in ifs
        if block['k'] not in LIMITS and block['k'] not in COSTS
    ]
    costs = [_fill(CATALOGUE['if'][block['k']]['text'], block) for block in ifs if block['k'] in COSTS]
    summon = _fill(CATALOGUE['when'][e['when']['k']]['text'], e['when'])[len('You can ') :]
    head = ', '.join(
        part for part in (limit, ('if ' if limit else 'If ') + ' and '.join(conds) if conds else None) if part
    )
    body = 'You can ' + (' and '.join(costs) + '; ' + summon if costs else summon)
    out = (head + ': ' if head else '') + body + '.'
    for block in e.get('do', []):
        act = _fill(CATALOGUE['do'][block['k']]['text'], block)
        out += ' ' + (act[0].upper() + act[1:] if block['k'] in IT_ACTIONS else 'Then, ' + act) + '.'
    return out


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
        player = me if k == 'discard_random' else op
        return _random('LOCATION_HAND', player, 'true', 'Duel.SendtoGrave(sel,REASON_EFFECT+REASON_DISCARD)')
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
    if k == 'redirect_attack':
        # The player picks one of their other monsters the attacker can attack, or none (min 0) to keep the target.
        return (
            f'local a,d=Duel.GetAttacker(),Duel.GetAttackTarget() '
            f'if a and a:IsControler({op}) and a:IsRelateToBattle() and not a:IsStatus(STATUS_ATTACK_CANCELED) then '
            f'Duel.Hint(HINT_SELECTMSG,{me},HINTMSG_ATTACKTARGET) '
            f'local g=Duel.SelectMatchingCard({me},function(c) return c~=d and {flt} and c:IsCanBeBattleTarget(a) end,{me},LOCATION_MZONE,0,0,1,nil) '
            f'if #g>0 then Duel.ChangeAttackTarget(g:GetFirst()) end end'
        )
    if k == 'damage_both':
        return f'Duel.Damage({me},{n},REASON_EFFECT,true) Duel.Damage({op},{n},REASON_EFFECT,true) Duel.RDComplete()'
    if k in IT_ACTIONS:
        # it: the summoned monsters (a group); it_reset: how long (a summon procedure registers before the card is on
        # the field, so leaving the hand or Deck must not end it).
        code, value, until = {
            'it_unaffected': (
                'EFFECT_IMMUNE_EFFECT',
                'function(x,te) local o=te:GetOwner() return o~=x:GetOwner() and o:GetOriginalCode()>0 end',
                True,
            ),
            'it_gain_atk': ('EFFECT_UPDATE_ATTACK', n, False),
            'it_gain_def': ('EFFECT_UPDATE_DEFENSE', n, False),
            'it_pierce': ('EFFECT_PIERCE', 1, False),
            'it_indestructible_battle': ('EFFECT_INDESTRUCTABLE_BATTLE', 1, False),
        }[k]
        reset = 'it_reset|RESET_PHASE|PHASE_END|RESET_OPPO_TURN' if until else 'it_reset'
        return (
            f'for tc in it:Iter() do local x=Effect.CreateEffect(tc) x:SetType(EFFECT_TYPE_SINGLE) x:SetCode({code}) '
            f'x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) x:SetValue({value}) x:SetReset({reset}) tc:RegisterEffect(x) end'
        )
    raise ValueError(f'"{k}" only works in a "While you own this relic" or "After a duel" effect')


def _event_lines(when, me, op):
    # For a "when" block: (EDOPro event codes to listen to, Lua condition on that event). eg/ep/re/rp are the usual
    # EDOPro event arguments (cards, player, effect, effect's player); `player` is the one whose cards count.
    k, side = when['k'], when.get('side', 'you')
    player = me if side == 'you' else op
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
            f'eg:IsExists(function(c) return c:IsControler({player}) and c:IsFaceup() and {flt} end,1,nil)',
        )
    if k == 'normal_summon':
        flt = _monster_filter(when.get('monster'))
        return [
            'EVENT_SUMMON_SUCCESS'
        ], f'eg:IsExists(function(c) return c:IsControler({player}) and c:IsFaceup() and {flt} end,1,nil)'
    if k == 'tribute_summon':
        return [
            'EVENT_SUMMON_SUCCESS'
        ], f'eg:IsExists(function(c) return c:IsControler({player}) and c:IsSummonType(SUMMON_TYPE_TRIBUTE) end,1,nil)'
    if k == 'flipped':
        return ['EVENT_FLIP'], f'eg:IsExists(function(c) return c:IsControler({player}) end,1,nil)'
    if k == 'attack_declared':
        return ['EVENT_ATTACK_ANNOUNCE'], f'Duel.GetAttacker():IsControler({player})'
    if k == 'battle_damage':
        return ['EVENT_BATTLE_DAMAGE'], f'ep=={op if side == "you" else me}'
    if k == 'battle_destroyed':
        return ['EVENT_BATTLE_DESTROYED'], f'eg:IsExists(function(c) return c:IsPreviousControler({player}) end,1,nil)'
    if k == 'destroyed':
        return ['EVENT_DESTROYED'], f'eg:IsExists(function(c) return c:IsPreviousControler({player}) end,1,nil)'
    if k == 'sent_to_gy':
        return ['EVENT_TO_GRAVE'], f'eg:IsExists(function(c) return c:IsControler({player}) end,1,nil)'
    if k == 'drawn':
        return ['EVENT_DRAW'], f'ep=={player}'
    if k == 'damage_taken':
        return ['EVENT_DAMAGE'], f'ep=={me}'
    if k == 'opponent_damaged':
        return ['EVENT_DAMAGE'], f'ep=={op}'
    if k == 'lp_gained':
        return ['EVENT_RECOVER'], f'ep=={me}'
    if k == 'spell_activated':
        return ['EVENT_CHAIN_SOLVED'], f're and re:IsActiveType(TYPE_SPELL) and rp=={player}'
    if k == 'trap_activated':
        return ['EVENT_CHAIN_SOLVED'], f're and re:IsActiveType(TYPE_TRAP) and rp=={player}'
    if k == 'monster_effect':
        return ['EVENT_CHAIN_SOLVED'], f're and re:IsActiveType(TYPE_MONSTER) and rp=={player}'
    if k in ('special_summon', 'fusion_summon', 'ritual_summon'):
        kind = {
            'special_summon': _monster_filter(when.get('monster')),
            'fusion_summon': 'c:IsSummonType(SUMMON_TYPE_FUSION)',
            'ritual_summon': 'c:IsSummonType(SUMMON_TYPE_RITUAL)',
        }[k]
        return [
            'EVENT_SPSUMMON_SUCCESS'
        ], f'eg:IsExists(function(c) return c:IsControler({player}) and {kind} end,1,nil)'
    if k == 'card_set':
        return ['EVENT_MSET', 'EVENT_SSET'], f'eg:IsExists(function(c) return c:IsControler({player}) end,1,nil)'
    if k == 'banished':
        return ['EVENT_REMOVE'], f'eg:IsExists(function(c) return c:IsPreviousControler({player}) end,1,nil)'
    raise ValueError(f'unknown trigger {k}')


def check(effects):
    # (Also rules out blocks that cannot work at a moment, e.g. a shop block in a duel trigger.)
    """Raises ValueError on a block that does not exist or has a wrong parameter."""
    effects = normalize(effects)
    if not isinstance(effects, list) or not effects:
        raise ValueError('"blocks" needs at least one effect')
    for effect in effects:
        if not isinstance(effect, dict):
            raise ValueError('each effect is {"when", "if", "do"}')
        _check(effect.get('when') or {}, 'when')
        for block in effect.get('if', []):
            _check(block, 'if')
        if not effect.get('do') and effect['when'].get('k') not in PROCEDURES:
            raise ValueError('each effect needs at least one action in "do"')
        for block in effect.get('do', []):
            _check(block, 'do')
        k, action_keys = effect['when']['k'], {block['k'] for block in effect['do']}
        if_keys = {block['k'] for block in effect.get('if', [])}
        if if_keys & COSTS and k not in PROCEDURES:
            raise ValueError('costs ("send ... to the GY", "pay ... LP"...) only go with "You can Special Summon"')
        if 'redirect_attack' in action_keys and not (
            k == 'attack_declared' and effect['when'].get('side') == 'opponent'
        ):
            raise ValueError(
                '"change the attack target" needs the moment "When your opponent\'s monster declares an attack"'
            )
        if action_keys & IT_ACTIONS and k not in SUMMON_WHENS:
            raise ValueError(
                '"it" blocks need a moment with a summoned monster ("You can Special Summon", "When ... is Summoned")'
            )
        if k in PROCEDURES:
            if 'chance' in if_keys:
                raise ValueError(
                    '"You can Special Summon" cannot be random: give it "once per turn" or "once per duel"'
                )
            wrong_moment = action_keys & (CONTINUOUS_ONLY | CAMPAIGN_ACTIONS | set(PASSIVE_ACTIONS) | STAT_ACTIONS)
            if wrong_moment:
                raise ValueError(f'"{sorted(wrong_moment)[0]}" does not work after "You can Special Summon"')
            continue
        if k == 'always':
            if action_keys - ALWAYS_ACTIONS:
                raise ValueError(
                    '"While you own this relic" only takes ATK and DEF changes, piercing, battle damage and shop blocks'
                )
            if action_keys & set(PASSIVE_ACTIONS) and effect.get('if'):
                raise ValueError(
                    'shop and after-victory blocks ("shop prices are lower"...) always apply: they take no condition'
                )
            if any(block['k'] in LIMITS for block in effect.get('if', [])):
                raise ValueError('"While you own this relic" cannot be once per turn, once per duel or random')
        elif k in CAMPAIGN_WHENS:
            if action_keys - CAMPAIGN_ACTIONS:
                raise ValueError(
                    'effects outside duels (after a duel, in the shop) only take coins, LP and shop reroll blocks'
                )
            if any(block['k'] != 'chance' for block in effect.get('if', [])):
                raise ValueError('effects outside duels (after a duel, in the shop) only take a chance condition')
        else:
            wrong_moment = action_keys & (CONTINUOUS_ONLY | CAMPAIGN_ACTIONS | set(PASSIVE_ACTIONS))
            if wrong_moment:
                raise ValueError(f'"{sorted(wrong_moment)[0]}" does not work at that moment')


def _always(b, conds, me, op):
    # Lua for one lasting action: a global field effect that stays registered for the whole duel while the conditions hold.
    k = b['k']
    cond = f"e:SetCondition(function() return {' and '.join(conds) or 'true'} end) "
    flt = _monster_filter(b.get('monster'))
    if k in STATS:
        code, sign, whose, filtered = STATS[k]
        target_range = 'LOCATION_MZONE,0' if whose == 'me' else '0,LOCATION_MZONE'
        return (
            f'do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange({target_range}) '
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
    for effect in effects:
        if effect['when']['k'] in CAMPAIGN_WHENS:
            continue
        conditions = [
            condition for condition in (_condition(block, me, op) for block in effect.get('if', [])) if condition
        ]
        chance = next((block['n'] for block in effect.get('if', []) if block['k'] == 'chance'), None)
        if effect['when']['k'] == 'always':
            out.extend(
                _always(block, conditions, me, op) for block in effect['do'] if block['k'] not in PASSIVE_ACTIONS
            )
            continue
        if effect['when']['k'] in PROCEDURES:
            out.append(_procedure(effect, me, op))
            continue
        events, trigger = _event_lines(effect['when'], me, op)
        cond = ' and '.join([trigger] + conditions)
        actions = ' '.join(_action(block, me, op) for block in effect['do'])
        if any(block['k'] in IT_ACTIONS for block in effect['do']):
            player = me if effect['when'].get('side', 'you') == 'you' else op
            flt = _monster_filter(effect['when'].get('monster'))
            actions = (
                f'local it=eg:Filter(function(c) return c:IsControler({player}) and c:IsFaceup() and c:IsLocation(LOCATION_MZONE) and {flt} end,nil) '
                f'local it_reset=RESET_EVENT|RESETS_STANDARD {actions}'
            )
        roll = f'if Duel.GetRandomNumber(1,100)>{chance} then return end ' if chance else ''
        # At most USES_PER_TURN times a turn: "When you draw: draw 1" or "When a card is sent to the GY: mill 1" would
        # otherwise feed itself until the duel runs out of memory.
        # "busy": an effect never triggers itself from inside its own action ("When your opponent draws: they draw 1"
        # made the duel engine stop with a recursive event).
        body = (
            f'local used,started,last_turn,uses,use_turn,busy=false,false,-1,0,-1,false '
            f'local function cond(e,tp,eg,ep,ev,re,r,rp) if busy or (use_turn==Duel.GetTurnCount() and uses>={USES_PER_TURN}) then return false end return {cond} end '
            f'local function op(e,tp,eg,ep,ev,re,r,rp) started=true used=true last_turn=Duel.GetTurnCount() '
            f'if use_turn~=last_turn then use_turn,uses=last_turn,0 end uses=uses+1 {roll}busy=true {actions} busy=false end '
        )
        regs = ' '.join(
            f'local e{i}=Effect.GlobalEffect() e{i}:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) '
            f'e{i}:SetCode({code}) e{i}:SetCondition(cond) e{i}:SetOperation(op) Duel.RegisterEffect(e{i},{me})'
            for i, code in enumerate(events)
        )
        out.append(f'do {body}{regs} end')
    return '\n'.join(out)


# Each cost: (candidates filter on x, where, how it is paid). The summoned card c is never a cost.
def _cost(b):
    k, n = b['k'], b.get('n', 1)
    flt = _monster_filter(b.get('monster')).replace('c:', 'x:')
    if k in ('cost_send', 'cost_send_monster'):
        what = f'x:IsCode({card_code(b["card"])})' if k == 'cost_send' else f'x:IsMonster() and {flt}'
        return (
            f'{what} and (x:IsLocation(LOCATION_HAND) or x:IsFaceup()) and x:IsAbleToGraveAsCost()',
            FROM_FIELD[b.get('from_field', 'hand_field')][1],
            'Duel.SendtoGrave(g,REASON_COST)',
            'HINTMSG_TOGRAVE',
            n,
        )
    if k == 'cost_tribute':
        return f'{flt} and x:IsReleasable()', 'LOCATION_MZONE', 'Duel.Release(g,REASON_COST)', 'HINTMSG_RELEASE', n
    if k == 'cost_discard':
        return (
            'x:IsDiscardable(REASON_COST)',
            'LOCATION_HAND',
            'Duel.SendtoGrave(g,REASON_COST|REASON_DISCARD)',
            'HINTMSG_DISCARD',
            n,
        )
    if k == 'cost_banish_gy':
        return (
            f'x:IsMonster() and {flt} and x:IsAbleToRemoveAsCost()',
            'LOCATION_GRAVE',
            'Duel.Remove(g,POS_FACEUP,REASON_COST)',
            'HINTMSG_REMOVE',
            n,
        )
    raise ValueError(k)


def _procedure(e, me, op):
    """A summon procedure (EFFECT_SPSUMMON_PROC) on each copy of the card, as approved_relic_effects.summon_proc does
    for Blue-Eyes Radiance: offered from the hand or Deck like any Special Summon, its costs chosen in the target and paid
    in the operation. With no free Monster Zone, a cost that can take a monster from the field takes one there first."""
    when, ifs = e['when'], e.get('if', [])
    code, where = card_code(when['card']), FROM[when.get('from', 'hand')][1]
    ignoring = when['k'] == 'summon_procedure_ignoring'
    conds = [c for c in (_condition(b, me, op) for b in ifs if b['k'] not in COSTS) if c]
    costs = [_cost(b) for b in ifs if b['k'] in COSTS and b['k'] != 'cost_lp']
    lp_cost = sum(b['n'] for b in ifs if b['k'] == 'cost_lp')
    lines = [f'local function f{i}(x,c) return x~=c and {cost_filter} end' for i, (cost_filter, *_) in enumerate(costs)]
    enough = ' and '.join(
        [
            f'D.IsExistingMatchingCard(f{i},tp,{location},0,{count},nil,c)'
            for i, (_, location, _, _, count) in enumerate(costs)
        ]
        + ([f'D.CheckLPCost(tp,{lp_cost})'] if lp_cost else [])
        + ['true']
    )
    # A free Monster Zone, or a cost that can free one (a monster of ours on the field it takes).
    frees = (
        ' or '.join(
            f'D.IsExistingMatchingCard(function(x) return f{i}(x,c) and x:IsLocation(LOCATION_MZONE) end,tp,LOCATION_MZONE,0,1,nil)'
            for i, (_, location, *_x) in enumerate(costs)
            if 'MZONE' in location
        )
        or 'false'
    )
    pick = []
    for i, (_, location, _, hint, count) in enumerate(costs):
        field = 'MZONE' in location
        pick.append(
            f'do local g=D.GetMatchingGroup(function(x) return f{i}(x,c) and not taken:IsContains(x) end,tp,{location},0,nil) local s=Group.CreateGroup() '
            + (
                f'if zone<=0 then local f=g:Filter(Card.IsLocation,nil,LOCATION_MZONE) if #f>0 then D.Hint(HINT_SELECTMSG,tp,{hint}) local one=f:Select(tp,1,1,true,nil) '
                f'if not one or #one==0 then return false end s:Merge(one) zone=1 end end '
                if field
                else ''
            )
            + f'if #s<{count} then D.Hint(HINT_SELECTMSG,tp,{hint}) local rest=g:Filter(function(x) return not s:IsContains(x) end,nil):Select(tp,{count}-#s,{count}-#s,true,nil) '
            f'if not rest or #rest==0 then return false end s:Merge(rest) end if #s~={count} then return false end '
            f's:KeepAlive() parts[{i + 1}]=s taken:Merge(s) end'
        )
    pay = ' '.join(
        f'do local g=parts[{i + 1}] if g then {how} g:DeleteGroup() end end'
        for i, (_, _, how, _, _) in enumerate(costs)
    )
    after = ' '.join(_action(b, me, op) for b in e.get('do', []))
    can = 'true' if ignoring else 'c:IsCanBeSpecialSummoned(e,0,tp,false,false)'
    cond = ' and '.join(conds) or 'true'
    return (
        f'do local D=(_G and _G.Duel) or Duel local used,last_turn,parts=false,-1,{{}} {" ".join(lines)} '
        f'local given={{}} local function give() for c in D.GetMatchingGroup(function(c) return c:GetOriginalCode()=={code} or c:IsCode({code}) end,{me},'
        f'LOCATION_HAND|LOCATION_DECK|LOCATION_GRAVE|LOCATION_REMOVED,0,nil):Iter() do if not given[c] then given[c]=true '
        f'local e=Effect.CreateEffect(c) e:SetDescription(1104) e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_SPSUMMON_PROC) '
        f'e:SetProperty(EFFECT_FLAG_UNCOPYABLE) e:SetRange({where}) '
        f'e:SetCondition(function(e,c) if c==nil then return true end local tp=c:GetControler() if tp~={me} then return false end '
        f'return {cond} and {can} and {enough} and (D.GetLocationCount(tp,LOCATION_MZONE)>0 or {frees}) end) '
        f'e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,c) parts={{}} local taken=Group.CreateGroup() local zone=D.GetLocationCount(tp,LOCATION_MZONE) '
        f'{" ".join(pick)} taken:KeepAlive() e:SetLabelObject(taken) return true end) '
        f'e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp,c) local taken=e:GetLabelObject() if taken then taken:DeleteGroup() e:SetLabelObject(nil) end '
        f'used=true last_turn=Duel.GetTurnCount() --[[relic-hint]] {f"Duel.PayLPCost(tp,{lp_cost}) " if lp_cost else ""}{pay} parts={{}} '
        f'local it=Group.FromCards(c) local it_reset=RESET_EVENT|(RESETS_STANDARD&~RESET_TOFIELD) {after} end) '
        f'c:RegisterEffect(e) end end end give() '
        f'local again=Effect.GlobalEffect() again:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) again:SetCode(EVENT_PHASE_START|PHASE_DRAW) '
        f'again:SetOperation(function() give() end) Duel.RegisterEffect(again,{me}) end'
    )


def passives(effects):
    """{effect kind: amount} of a relic's run-wide shop blocks (campaign_expansion.amount adds them)."""
    out = {}
    for effect in normalize(effects or []):
        if effect['when']['k'] == 'always':
            for block in effect.get('do', []):
                if block['k'] in PASSIVE_ACTIONS:
                    out[PASSIVE_ACTIONS[block['k']]] = out.get(PASSIVE_ACTIONS[block['k']], 0) + int(block['n'])
    return out


def campaign_effects(effects, when):
    """The effects at a moment outside duels (CAMPAIGN_WHENS), for mod_hooks.py."""
    return [effect for effect in normalize(effects or []) if effect['when']['k'] == when]


def apply_campaign(effects, when, run, rng):
    """Coins and healing of a relic's effects outside duels (mod_hooks.relic_moment)."""
    for effect in campaign_effects(effects, when):
        chance = next((block['n'] for block in effect.get('if', []) if block['k'] == 'chance'), None)
        if chance is not None and rng.random() * 100 >= chance:
            continue
        for block in effect['do']:
            if block['k'] == 'gain_coins':
                run['gold'] = int(run.get('gold', 0)) + block['n']
            elif block['k'] == 'lose_coins':
                run['gold'] = max(0, int(run.get('gold', 0)) - block['n'])
            elif block['k'] == 'heal_run':
                run['lp'] = int(run.get('lp', 0)) + block['n']
            elif block['k'] == 'gain_coins_percent':
                run['gold'] = int(run.get('gold', 0)) + int(run.get('gold', 0)) * block['n'] // 100
            elif block['k'] == 'lose_lp_run':
                run['lp'] = max(1, int(run.get('lp', 0)) - block['n'])
            elif block['k'] == 'reset_reroll':
                run['shop_rerolls'] = 0


def catalogue():
    """For the Mod Maker: every block with its text and parameters, and where each kind of block may go."""

    def params(spec):
        out = {}
        for key, kind in spec['params'].items():
            out[key] = dict(kind='number', min=kind[1], max=kind[2]) if isinstance(kind, tuple) else dict(kind=kind)
        return out

    return {
        part: [dict(key=block_key, text=block['text'], params=params(block)) for block_key, block in blocks.items()]
        for part, blocks in CATALOGUE.items()
    } | dict(
        races=sorted(RACE_CONST),
        attributes=ATTRIBUTES,
        archetypes=sorted(_game_archetypes(), key=str.lower),
        always=sorted(ALWAYS_ACTIONS),
        campaignWhens=sorted(CAMPAIGN_WHENS),
        campaignActions=sorted(CAMPAIGN_ACTIONS),
        continuousOnly=sorted(CONTINUOUS_ONLY),
        passive=sorted(PASSIVE_ACTIONS),
    )
