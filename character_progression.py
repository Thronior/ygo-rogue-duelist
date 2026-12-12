"""Shared unlock observations; reads results without modifying duel gameplay.

observe() runs when the profile is refreshed from a run and copies progress counters into the profile (what character
unlock rules and sleeve rewards read). duel() runs after each duel. Both are called from campaign_expansion.
"""

from collections import Counter
import duel_rewards

TYPE_MONSTER = 0x1  # EDOPro type bit of every monster card


def observe(profile, run):
    """Updates the profile's progress counters from this run; safe to call repeatedly (see the watermark below)."""
    profile['packs_variety'] = max(profile.get('packs_variety', 0), len(set(run.get('bought_pack_ids', []))))
    profile['relic_variety'] = max(profile.get('relic_variety', 0), len(set(run.get('artifacts', []))))
    # Per-run watermark makes repeated saves/profile refreshes idempotent.
    purchased = run.get('singles_bought', 0)
    profile['singles_bought'] = profile.get('singles_bought', 0) + max(0, purchased - run.get('credited_singles', 0))
    run['credited_singles'] = purchased
    for key in run.get('character_challenges', []):
        profile[key] = 1
    if run.get('secret_challenge') and run.get('encore_won'):
        profile['relicless_unlocked' if run.get('secret_challenge') == 'relicless' else 'gallery_unlocked'] = True
    if (
        not run.get('secret_challenge')
        and run.get('stage') == 'complete'
        and not run.get('card_purchases', run.get('purchased', 0))
    ):
        profile['frugal_run'] = 1
    if not run.get('secret_challenge') and run.get('stage') == 'complete' and not run.get('relics_bought', 0):
        profile['relicless_shop'] = 1
    import sleeve_progress

    sleeve_progress.observe(profile, run)
    # Duke Devlin unlock (2026-11-13): roll 10 dice and toss 10 coins across all duels; progress shows the smaller count.
    stats = profile.get('sleeve_stats', {})
    profile['dice_and_coins'] = min(int(stats.get('diceRolled', 0)), int(stats.get('coinsTossed', 0)))


def duel(game, run, result, won, boss):
    """Records which challenge conditions a finished duel met in run['character_challenges'] and feeds sleeve
    progress. `result` is the duel result (lp = the player's final life points, events = the duel event log)."""
    cards = [game.BY_ID[cid] for cid in game.deck(run) if not game.is_extra(cid)]
    metrics = duel_rewards.metrics(run, result.get('events', []), game.BY_ID)
    # Challenge name -> met in this duel. Level 5+ monsters need a Tribute.
    conditions = {
        'six_attributes': {'LIGHT', 'DARK', 'FIRE', 'WATER', 'WIND', 'EARTH'}
        <= set(card.get('attribute') for card in cards if card['data']['type'] & TYPE_MONSTER),
        'tribute_roster': sum(card.get('level', 0) >= 5 and bool(card['data']['type'] & TYPE_MONSTER) for card in cards)
        >= 6,
        'ten_thousand_lp': result['lp'] >= 10000,
        'singleton_win': bool(cards) and len({card['id'] for card in cards}) == len(cards),
        'clutch_boss': boss and 0 < result['lp'] <= 500,
        'two_rituals': metrics['ritual'] >= 2,
        'five_banished': any(
            event.get('kind') == 'duel_metrics' and event.get('banished_count', 0) >= 5
            for event in result.get('events', [])
        ),
        'fusion_win': metrics['fusion'] > 0,
        'sixty_win': len(cards) == 60,
        'normal_win': bool(cards) and all(card['data']['type'] & TYPE_MONSTER for card in cards),
        'champion_win': bool(run.get('encore_active')),
    }
    import sleeve_progress

    # Who was beaten, for the 'Defeat <duelist> 5 times' sleeves (2026-11-20); the loop challenge is the World Champion
    # on loop 0 and Obelisk after that.
    if run.get('encore_active') and not run.get('secret_challenge'):
        opponent = 'World Champion' if not run.get('encore_opponent') else 'Obelisk the Tormentor'
    else:
        index = (run.get('duel') or {}).get('opponent', run.get('opponent'))
        opponent = (
            game.CHARACTERS[index]['name'] if isinstance(index, int) and 0 <= index < len(game.CHARACTERS) else None
        )
    sleeve_progress.duel(run, result, won, metrics, cards=cards, boss=boss, opponent=opponent)
    run['character_challenges'] = sorted(
        set(run.get('character_challenges', []))
        | {name for name, met in conditions.items() if met and (won or name == 'two_rituals')}
    )
