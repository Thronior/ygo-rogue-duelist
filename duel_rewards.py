"""Shared, finite, small duel milestones. No character ID changes the payout.

Turns a duel's recorded events (summons, activations, damage, turns ...) into numbers (metrics) and those into the coin
bonuses the after-duel list pays (score) and the in-duel bonus list shows (progress). campaign_expansion.py calls it
after a duel; mod_feats.py adds the mods' own feats to the same list; build_android.py exports RULES to the page."""

from collections import Counter

# EDOPro card type bits (a card's data['type']).
TYPE_MONSTER = 0x1
TYPE_SPELL = 0x2
TYPE_TRAP = 0x4
TYPE_SPELL_OR_TRAP = 0x6
SPELL_TRAP_SUBTYPES = 0x1F0000  # the Quick-Play, Continuous, Equip, Field and Counter bits together
OPENING_HAND = 5  # cards in a normal opening hand
DUELS_PER_BOSS = 3  # every third duel is a boss
VICTORY_COINS = 30  # the base award of every won duel, and the least a win pays
MAX_DUEL_COINS = 400  # the most one won duel pays
ANCIENT_TREASURE_COINS = 50  # coins per Ancient Treasure event

# One row per coin bonus: (metric name, threshold the metric must reach, label shown to the player, coins).
RULES = []


def tiers(metric, label, steps):
    """Add one RULES row per (threshold, coins) step, labelled '<label>: <threshold>+'."""
    for threshold, coins in steps:
        RULES.append((metric, threshold, f'{label}: {threshold:,}+', coins))


# Progressive, countable milestones. Every crossed tier pays once per victorious duel.
for metric, label in [
    ('summons', 'Monsters summoned'),
    ('normal_summons', 'Normal Summons'),
    ('special_summons', 'Special Summons'),
    ('tribute_summons', 'Tribute Summons'),
    ('normal_monsters', 'Normal Monsters summoned'),
    ('effect_monsters', 'Effect Monsters summoned'),
    ('sets', 'Cards set'),
    ('monster_sets', 'Monsters set'),
    ('spell_trap_sets', 'Spells/Traps set'),
    ('battle_destroy', 'Enemy cards destroyed by battle'),
    ('destroy', 'Enemy cards destroyed outside battle'),
    ('destroyed_total', 'Enemy cards destroyed'),
    ('spells', 'Spells activated'),
    ('traps', 'Traps activated'),
    ('effects', 'Monster effects activated'),
    ('attacks', 'Attacks declared'),
    ('banish', 'Cards banished'),
]:
    tiers(metric, label, [(1, 2), (3, 4), (5, 6), (8, 9), (12, 12)])
for metric, label in [
    ('flip_summons', 'Flip Summons'),
    ('fusion', 'Fusion Monsters summoned'),
    ('ritual', 'Ritual Monsters summoned'),
    ('high_level', 'Level 5+ monsters summoned'),
    ('level_eight', 'Level 8+ monsters summoned'),
    ('unique_monsters', 'Different monsters summoned'),
]:
    tiers(metric, label, [(1, 3), (2, 5), (3, 8), (5, 12)])
for metric, label in [('races', 'Different monster Types summoned'), ('attributes', 'Different Attributes summoned')]:
    tiers(metric, label, [(2, 3), (3, 5), (4, 8), (6, 15)])
for metric, label in [('damage', 'Damage dealt'), ('effect_damage', 'Effect damage dealt'), ('healed', 'LP recovered')]:
    tiers(
        metric,
        label,
        [(500, 2), (1500, 4), (3000, 6), (5000, 10), (8000, 15), (12000, 17), (16000, 19), (24000, 22), (32000, 25)],
    )
for metric, label in [('peak_attack', 'Highest face-up ATK'), ('peak_defense', 'Highest face-up DEF')]:
    tiers(metric, label, [(2000, 2), (2500, 4), (3000, 6), (4000, 10), (5000, 15)])
# Tiers past 8,000 (Septarium, 2026-11-16): loops, healing decks and burn reach them; payouts in data/reward-rarity.json.
tiers(
    'big_hit', 'Largest damage hit', [(1000, 2), (2000, 4), (3000, 7), (4000, 10), (6000, 15), (8000, 17), (10000, 20)]
)
tiers('draws', 'Cards drawn beyond opening hand', [(2, 2), (5, 4), (8, 6), (12, 10)])
tiers('peak_field', 'Face-up monsters controlled at once', [(2, 2), (3, 4), (4, 7), (5, 10)])
for metric, label, coins in [
    ('exact_lethal', 'Exact lethal damage', 30),
    ('untouched', 'Win without taking damage', 8),
    ('close_call', 'Win with 500 LP or less', 15),
    ('swift', 'Win within 4 total turns', 60),
    ('blitz', 'Win within 2 total turns', 100),
    ('boss_victory', 'Defeat a boss', 10),
]:
    RULES.append((metric, 1, label, coins))
# Reproducible calibration from the 100-duel audit; unseen events keep a bounded reward.
# data/reward-rarity.json can override a rule's coins by its label.
from pathlib import Path
import json

_calibration = Path(__file__).resolve().parent / 'data/reward-rarity.json'
if _calibration.exists():
    _payouts = json.loads(_calibration.read_text(encoding='utf8')).get('payouts', {})
    RULES[:] = [(name, threshold, label, int(_payouts.get(label, coins))) for name, threshold, label, coins in RULES]

# Pace bonuses stack to 205/105/70/60/50/5 coins by total turns 2/4/6/8/10/20.
RULES[:] = [
    (name, threshold, label, 35 if name == 'swift' else 100 if name == 'blitz' else coins)
    for name, threshold, label, coins in RULES
]
for metric, turns, coins in [('quick', 6, 10), ('early_eight', 8, 10), ('early_ten', 10, 45), ('early_twenty', 20, 5)]:
    RULES.append((metric, 1, f'Win within {turns} total turns', coins))

RULES.append(('signature_played', 1, 'Play your signature card', 10))
# jerichoholic on Discord, agreed by the user 2026-11-20: the battle damage that ends the duel comes from a monster the
# opponent owns (Change of Heart, Monster Reborn, Brain Control). sleeve-metrics.js records it as stolenFinish.
# Hidden 2026-11-20 at 15 coins with the other hidden feats below (user: "beating your opponent with an attack from
# their monster that you control ... make it give 15").
RULES.append(('stolen_finish', 1, 'Beat them with their own monster', 15))

# Hidden coin feats (jerichoholic and CITYDRIVER on Discord, list picked by the user 2026-11-20): paid like any rule,
# but never listed before a player earns one. build_android.py keeps them out of battleCoinRules (the shop Coin
# scorecard and the in-duel bonus list) and sends them as secretCoinRules; campaign_expansion.update_profile records
# each one earned in profile['secret_coin_feats'], and the shop scorecard lists the discovered ones from then on.
# Never list them in Help, tips or patch notes.
SECRET = {
    'stolen_finish': 'Beat them with their own monster',
    'forbidden_slap': 'Slapped by the Forbidden One',  # the winning attack is by an Exodia arm
    'little_finish': 'Little but mighty',  # the winning attacker has 500 ATK or less
    'one_turn_kill': 'One Turn Kill',  # from full LP to 0 within one turn
    'godlike': "That's Godlike",  # the final hit goes 7,000+ past 0
    'last_stand': 'Hanging by a thread',  # win with 100 LP or less
    'brink': 'Back from the brink',  # fell to 1,000 LP or less, won with 4,000+
    'outnumbered': 'Against all odds',  # the opponent controls more monsters at the end
    'last_draw': 'The last draw',  # win with no cards left in your Deck
    'no_monsters': 'No monsters needed',  # win without summoning or setting a monster
    'wipeout': 'Total annihilation',  # one card effect destroys 4+ opponent cards
    'god_tribute': 'Three tributes for a god',  # a Tribute Summon using 3 monsters
    'triple_threat': 'Triple threat',  # 3 face-up monsters with the same name
    'three_gods': 'The gods walk the earth',  # 3 different Divine-Beasts at once
    'lady_luck': 'Lady Luck',  # 3 coin tosses in a row land heads
}
SECRET_COINS = {
    'forbidden_slap': 30,
    'little_finish': 10,
    'one_turn_kill': 50,
    'godlike': 50,
    'last_stand': 40,
    'brink': 30,
    'outnumbered': 20,
    'last_draw': 100,
    'no_monsters': 40,
    'wipeout': 20,
    'god_tribute': 10,
    'triple_threat': 20,
    'three_gods': 80,
    'lady_luck': 15,
}
for _metric, _coins in SECRET_COINS.items():
    RULES.append((_metric, 1, SECRET[_metric], _coins))
SECRET_LABELS = set(SECRET.values())
# The exact condition of each hidden feat, shown under it in the shop Coin scorecard once the player has found it (bebop and
# jerichoholic, Discord 2026-11-21; user 2026-11-22). Never listed anywhere for a feat that is not found.
SECRET_HINTS = {
    'stolen_finish': 'Win the Duel with an attack by a monster your opponent owns.',
    'forbidden_slap': 'Win the Duel with an attack by "Right Arm of the Forbidden One" or "Left Arm of the Forbidden One".',
    'little_finish': 'Win the Duel with an attack by a monster with 500 or less ATK.',
    'one_turn_kill': "Win the Duel by reducing your opponent's LP from full to 0 in a single turn.",
    'godlike': "Win the Duel with a final hit that deals 7,000 or more damage beyond your opponent's remaining LP.",
    'last_stand': 'Win the Duel with 100 LP or less.',
    'brink': 'Win the Duel with 4,000 or more LP after falling to 1,000 LP or less.',
    'outnumbered': 'Win the Duel while your opponent controls more monsters than you.',
    'last_draw': 'Win the Duel with no cards left in your Deck.',
    'no_monsters': 'Win the Duel without Summoning or Setting a monster.',
    'wipeout': "Destroy 4 or more of your opponent's cards with a single card effect.",
    'god_tribute': 'Tribute Summon a monster by Tributing 3 monsters.',
    'triple_threat': 'Control 3 face-up monsters with the same name.',
    'three_gods': 'Control 3 different Divine-Beast monsters at the same time.',
    'lady_luck': 'Get heads on 3 coin tosses in a row.',
}
EXODIA_ARMS = {'Right Arm of the Forbidden One', 'Left Arm of the Forbidden One'}


def secret_metrics(m, e, by_id, run):
    '''The hidden feats read from the duel's sleeve_metrics summary (android/web/sleeve-metrics.js).'''
    lp_win = e.get('winReason') in (None, 1)
    finisher = by_id.get(e.get('finisher'))
    m['forbidden_slap'] = int(lp_win and bool(finisher) and finisher['name'] in EXODIA_ARMS)
    m['little_finish'] = int(lp_win and bool(e.get('weakFinish')))
    m['one_turn_kill'] = int(lp_win and bool(e.get('oneTurnKill')))
    m['godlike'] = int(lp_win and e.get('bestOverkill', 0) >= 7000)
    lowest_lp = e.get('lowestLp')
    m['brink'] = int(lowest_lp is not None and lowest_lp <= 1000 and run.get('lp', 0) >= 4000)
    m['outnumbered'] = int('oppMonsters' in e and e['oppMonsters'] > e.get('monsters', 0))
    m['last_draw'] = int(e.get('deck', -1) == 0)
    m['no_monster_summary'] = int('summons' in e and e['summons'] == 0)
    m['wipeout'] = int(e.get('bestOneEffect', 0) >= 4)
    m['god_tribute'] = int(bool(e.get('tribute3')))
    m['triple_threat'] = int(e.get('sameName', 0) >= 3)
    m['three_gods'] = int(e.get('divine', 0) >= 3)
    m['lady_luck'] = int(e.get('bestCoinStreak', 0) >= 3)


def metrics(run, events, by_id):
    """Count what happened in a duel from its event list; returns a Counter of metric name -> number.

    by_id maps card id to card record. Yes/no metrics are 1 or 0 and may be missing (Counter gives 0)."""
    counts = Counter()
    summoned = set()
    races = set()
    attributes_seen = set()
    # True once the page sent its 'duel_metrics' summary; turn and no-damage bonuses need it.
    known = False
    spell_ids = set()
    trap_ids = set()
    effect_ids = set()
    spell_types = set()
    signatures = set(run.get('guaranteed', []))
    for event in events:
        if event.get('kind') in ('summon', 'activate') and event.get('card') in signatures:
            counts['signature_played'] = 1
        kind = event.get('kind')
        card = by_id.get(event.get('card'))
        card_type = card['data']['type'] if card else 0
        if kind == 'duel_metrics':
            known = True
            for key in ('peak_attack', 'peak_defense', 'peak_field', 'turns'):
                counts[key] = max(counts[key], event.get(key, 0))
        elif kind == 'summon':
            counts['summons'] += 1
            counts[event.get('method', 'normal') + '_summons'] += 1
            if card:
                summoned.add(card['id'])
                races.add(card['race'])
                attributes_seen.add(card['attribute'])
                counts['high_level'] += card['level'] >= 5
                counts['low_level'] += 1 <= card['level'] <= 3
                counts['level_eight'] += card['level'] >= 8
                # EDOPro TYPE_ bits: 0x10 Normal, 0x20 Effect, 0x40 Fusion, 0x80 Ritual.
                for key, mask in [('normal_monsters', 16), ('effect_monsters', 32), ('fusion', 64), ('ritual', 128)]:
                    counts[key] += bool(card_type & mask)
        elif kind == 'activate':
            if card_type & TYPE_MONSTER:
                counts['effects'] += 1
                effect_ids.add(card['id'])
            if card_type & TYPE_SPELL:
                counts['spells'] += 1
                spell_ids.add(card['id'])
                spell_types.add(card_type & SPELL_TRAP_SUBTYPES)
            if card_type & TYPE_TRAP:
                counts['traps'] += 1
                trap_ids.add(card['id'])
            if card_type & TYPE_SPELL_OR_TRAP:
                # Spell/Trap subtypes: 0x10000 Quick-Play, 0x20000 Continuous, 0x40000 Equip, 0x80000 Field, 0x100000 Counter.
                for key, mask in [
                    ('quick_spells', 0x10000),
                    ('equip', 0x40000),
                    ('field', 0x80000),
                    ('continuous', 0x20000),
                    ('counter', 0x100000),
                ]:
                    counts[key] += bool(card_type & mask)
        elif kind == 'tribute_summons':
            counts['tribute_summons'] += 1
        elif kind == 'exact_lethal':
            counts['exact_lethal'] = 1
        elif kind == 'damage':
            counts['damage'] += event.get('amount', 0)
            counts['big_hit'] = max(counts['big_hit'], event.get('amount', 0))
        elif kind in ('damage_taken', 'draw', 'recover'):
            counts[kind] += event.get('amount', 0)
        elif kind in ('attack', 'battle_destroy', 'destroy', 'banish'):
            counts[{'attack': 'attacks'}.get(kind, kind)] += 1
        elif kind == 'set':
            counts['sets'] += 1
            if card and card_type & TYPE_MONSTER:
                counts['monster_sets'] += 1
            if card and card_type & TYPE_SPELL_OR_TRAP:
                counts['spell_trap_sets'] += 1
        elif kind == 'effect_damage':
            counts['effect_damage'] += event.get('amount', 0)
        # The blow must be the one that won: a later card win (Exodia, Final Countdown) does not count.
        elif kind == 'sleeve_metrics':
            counts['stolen_finish'] = int(bool(event.get('stolenFinish')) and event.get('winReason') in (None, 1))
            secret_metrics(counts, event, by_id, run)
    counts.update(
        unique_monsters=len(summoned),
        races=len(races),
        attributes=len(attributes_seen),
        mixed=int(counts['spells'] > 0 and counts['traps'] > 0),
        healed=counts['recover'],
        no_spells=int(counts['spells'] == 0),
        no_traps=int(counts['traps'] == 0),
        no_summons=int(counts['summons'] == 0 and counts['monster_sets'] == 0),
        effect_win=int(counts['effect_damage'] > 0),
    )
    # Cards of the opening hand, so 'draws' counts only cards drawn beyond it (the 'rulebook' and 'eye' relics change its size).
    opening = (1 if 'rulebook' in run.get('artifacts', []) else OPENING_HAND) + (
        1 if 'eye' in run.get('artifacts', []) else 0
    )
    counts['draws'] = max(0, counts['draw'] - opening)
    counts['untouched'] = int(known and counts['damage_taken'] == 0)
    counts['close_call'] = int(0 < run['lp'] <= 500)
    counts['healthy'] = int(run['lp'] >= 8000)
    # Going second displays the opponent's opening turn as 0, so extend every
    # turn-based coin threshold by one backend turn while keeping its label intact.
    turn_offset = int(run.get('first_player') == 1)
    counts['swift'] = int(known and 0 < counts['turns'] <= 4 + turn_offset)
    counts['blitz'] = int(known and 0 < counts['turns'] <= 2 + turn_offset)
    counts['quick'] = int(known and 0 < counts['turns'] <= 6 + turn_offset)
    counts['early_eight'] = int(known and 0 < counts['turns'] <= 8 + turn_offset)
    counts['early_ten'] = int(known and 0 < counts['turns'] <= 10 + turn_offset)
    counts['early_twenty'] = int(known and 0 < counts['turns'] <= 20 + turn_offset)
    counts['slow_turns'] = max(0, counts['turns'] - 10 - turn_offset)
    counts['destroyed_total'] = counts['battle_destroy'] + counts['destroy']
    counts['unique_activations'] = len(spell_ids | trap_ids | effect_ids)
    battle = max(0, counts['damage'] - counts['effect_damage'])
    # Every third duel is a boss (round is counted from 0).
    boss = (run.get('round', 0) + 1) % DUELS_PER_BOSS == 0
    conditions = {
        'battle_and_effect': battle > 0 and counts['effect_damage'] > 0,
        'spell_and_monster': counts['spells'] and counts['effects'],
        'trap_and_monster': counts['traps'] and counts['effects'],
        'all_tools': counts['spells'] and counts['traps'] and counts['effects'],
        'normal_and_effect': counts['normal_monsters'] and counts['effect_monsters'],
        'normal_and_special': counts['normal_summons'] and counts['special_summons'],
        'all_summons': counts['normal_summons'] and counts['special_summons'] and counts['flip_summons'],
        'fusion_and_ritual': counts['fusion'] and counts['ritual'],
        'low_and_high': counts['low_level'] and counts['high_level'],
        'light_and_dark': {'LIGHT', 'DARK'} <= attributes_seen,
        'four_elements': {'EARTH', 'WATER', 'FIRE', 'WIND'} <= attributes_seen,
        'six_attributes': {'EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'} <= attributes_seen,
        'spell_variety': len(spell_types) >= 3,
        'unique_spells': len(spell_ids) >= 3,
        'unique_traps': len(trap_ids) >= 2,
        'unique_effects': len(effect_ids) >= 3,
        'battle_and_removal': counts['battle_destroy'] and counts['destroy'],
        'healing_offense': counts['recover'] > 0 and counts['damage'] >= 3000,
        'recovery': counts['damage_taken'] > 0 and counts['recover'] >= 1000,
        'survivor': counts['damage_taken'] >= 4000,
        'last_stand': 0 < run['lp'] <= 100,
        'no_special': counts['summons'] > 0 and counts['special_summons'] == 0,
        'normal_team': counts['normal_monsters'] >= 3 and counts['effect_monsters'] == 0,
        'spell_specialist': counts['spells'] >= 5 and counts['traps'] == 0,
        'trap_specialist': counts['traps'] >= 3 and counts['spells'] == 0,
        'monster_specialist': counts['effects'] >= 3 and counts['spells'] == 0 and counts['traps'] == 0,
        'all_battle': battle >= 3000 and counts['effect_damage'] == 0,
        'all_effect': counts['effect_damage'] >= 1000 and battle == 0,
        'no_attacks': known and counts['attacks'] == 0,
        'minimalist': counts['summons'] == 1 and counts['monster_sets'] == 0,
        'full_house': counts['peak_field'] >= 5 and counts['spells'] and counts['traps'],
        'boss_victory': boss,
        'boss_untouched': boss and counts['untouched'],
        'boss_swift': boss and counts['quick'],
        'champion_victory': run.get('encore_active', False),
        'comeback_damage': counts['damage_taken'] > counts['damage'] > 0,
        # Hidden: no summon or set events and a duel summary that saw no summon of yours either.
        'no_monsters': known
        and counts['no_monster_summary']
        and counts['summons'] == 0
        and counts['monster_sets'] == 0,
    }
    counts.update({name: int(bool(met)) for name, met in conditions.items()})
    return counts


# These conditions can only be decided at victory; all other thresholds are monotonic.
VICTORY_ONLY = {
    'early_twenty',
    'early_eight',
    'early_ten',
    'untouched',
    'close_call',
    'healthy',
    'swift',
    'blitz',
    'quick',
    'no_spells',
    'no_traps',
    'no_summons',
    'effect_win',
    'survivor',
    'last_stand',
    'no_special',
    'normal_team',
    'spell_specialist',
    'trap_specialist',
    'monster_specialist',
    'all_battle',
    'all_effect',
    'no_attacks',
    'minimalist',
    'boss_victory',
    'boss_untouched',
    'boss_swift',
    'champion_victory',
    'comeback_damage',
    'stolen_finish',
    'forbidden_slap',
    'little_finish',
    'one_turn_kill',
    'godlike',
    'brink',
    'outnumbered',
    'last_draw',
    'no_monsters',
}


def pace_penalty(turns, turn_offset=0):
    """Continuous brackets: 7/turn after 10, 12/turn after 20, then +3 each decade. Returns coins to subtract; turn_offset is 1
    when the player went second."""
    turns = int(turns)
    offset = int(bool(turn_offset))
    # extra: turns past 10. Each full ten of them (a block) costs 70 coins plus 30 per earlier block (the 70 * blocks +
    # 15 * blocks * (blocks - 1) part); each turn of the unfinished block costs 7 plus 3 per full block; and every turn
    # past 20 costs 2 more.
    extra = max(0, turns - 10 - offset)
    blocks, remainder = divmod(extra, 10)
    return 70 * blocks + 15 * blocks * (blocks - 1) + remainder * (7 + 3 * blocks) + 2 * max(0, turns - 20 - offset)


def progress(run, events, by_id, victory=False):
    """Bonuses {label: coins} reached so far; unless victory is True, bonuses that can only be judged at the end are left out."""
    counts = metrics(run, events, by_id)
    out = {
        label: coins
        for metric, threshold, label, coins in RULES
        if (victory or metric not in VICTORY_ONLY) and counts[metric] >= threshold
    }
    import mod_feats

    mod_feats.add(out, counts, run, events, victory)  # mods' own duel feats (feats.json, 2026-12-09)
    slow = -pace_penalty(counts['turns'], run.get('first_player') == 1)
    if slow:
        out['Slow duel'] = slow
    if victory and sum(out.values()) < 0:
        out['Victory minimum'] = -sum(out.values())
    from custom_cards import coins

    # Each Ancient Treasure event in the duel pays 50 coins (custom_cards.coins).
    bonus = coins(events)
    for i in range(bonus // ANCIENT_TREASURE_COINS):
        out['Ancient Treasure' + (f' · {i + 1}' if i else '')] = ANCIENT_TREASURE_COINS
    return out


def score(run, events, by_id):
    """After a won duel: returns (tally {label: coins}, total). The total is at least the 30-coin victory award and at most 400."""
    counts = metrics(run, events, by_id)
    tally = {'Victory': VICTORY_COINS}
    for metric, threshold, label, coins in RULES:
        if counts[metric] >= threshold:
            tally[label] = coins
    import mod_feats

    mod_feats.add(tally, counts, run, events)  # mods' own duel feats (feats.json, 2026-12-09)
    slow = -pace_penalty(counts['turns'], run.get('first_player') == 1)
    if slow:
        tally['Slow duel'] = slow
    # Pace can remove milestone earnings, never the base victory award.
    total = sum(tally.values())
    if total < VICTORY_COINS:
        tally['Victory minimum'] = VICTORY_COINS - total
        total = VICTORY_COINS
    return tally, min(MAX_DUEL_COINS, total)
