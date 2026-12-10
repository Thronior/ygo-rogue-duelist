"""Saved boss draws and run-wide reroll prices.

Before each boss duel the player sees a few boss routes; they can pay to reroll them or to reveal one boss's deck.
Used by android/mobile_backend.py (solo) and tag_campaign.py (shared run)."""

import random
import approved_relics as ar
from copy import deepcopy


def reveal_price(run):
    """Coins to reveal one boss's deck: 15, or free once per encounter with Cyber Jar."""
    return 0 if ar.free_use(run, 'cyber_jar', 'reveal') else 15


def price(run):
    """Coins for the next boss reroll: 30, 50, then 100, 150, 200... as rerolls are used this run."""
    if ar.free_use(run, 'cyber_jar', 'boss'):
        return 0
    n = max(0, int(run.get('boss_rerolls', 0)))
    return [30, 50][n] if n < 2 else 100 + 50 * (n - 2)


def reroll_avoided_curses(run):
    """Through loop 1 a boss reroll never brings back a curse the previous roll had (user, 2026-11-08): players
    reroll when the curse is bad for their build."""
    if run.get('loop'):
        return set()
    curses = run.get('route_curses') or {}
    return {key for opponent in run.get('routes') or [] for key in curses.get(str(opponent), [])}


def reroll(game, run, rng=random):
    """Redraw the boss routes, pay for it and return the cost; raises ValueError when not allowed."""
    if run.get('stage') not in ('draft', 'shop') or (run['round'] + 1) % 3 or run.get('cursed_offer'):
        raise ValueError('Boss rerolls are only available before a boss duel.')
    cost = price(run)
    import payment

    if not payment.can_pay(run, cost):
        payment.pay(run, cost, 'a boss reroll')
    # Generate and validate before charging, without mutating the live save on failure.
    candidate = deepcopy(run)
    game.routes(candidate, rng, exclude=run.get('routes', []), avoid_curses=reroll_avoided_curses(run))
    from content import opponent_record

    for cid in candidate['routes']:
        opponent_record(candidate['round'], cid, candidate.get('loop', 0))
    payment.pay(candidate, cost, 'a boss reroll')
    if cost == 0:
        ar.use_free(candidate, 'boss')
    else:
        candidate['boss_rerolls'] = candidate.get('boss_rerolls', 0) + 1
    run.update(candidate)
    if 'fallen_routes' not in candidate:
        run.pop('fallen_routes', None)
    return cost


def reveal(run, opponent):
    """Reveal one route's deck, remember it in the run and return the coins charged (0 if no payment is needed)."""
    import approved_relics as ar

    opponent = int(opponent)
    if run.get('stage') not in ('draft', 'shop') or opponent not in run.get('routes', []):
        raise ValueError('Choose an available opponent.')
    known = run.setdefault('revealed_opponents', [])
    if opponent in known or ar.has(run, 'deck_spyglass') or (run['round'] + 1) % 3 == 0:
        return 0
    cost = reveal_price(run)
    import payment

    payment.pay(run, cost, 'revealing this opponent')
    known.append(opponent)
    if cost == 0:
        ar.use_free(run, 'reveal')
    return cost
