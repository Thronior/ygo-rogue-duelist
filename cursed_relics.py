"""Saved, mandatory boss reward offers (Champion Trophy adds an optional second pick). Proposed relics remain inactive until approved.

The "shadow relic" offer after a boss lives in run['cursed_offer'] ({options, rerolls_left, boss_round, and during a
Champion Trophy extra pick: picked, extra_picks}). campaign_expansion creates it when a boss is beaten and blocks the
shop until it is chosen (require_choice). Ids stay `cursed_*` (saves and mods use them); players see "shadow relics".
"""

from pathlib import Path
import json, random
import approved_relics as ar
import archetype_relics
from content import ARTIFACTS

OFFER_SIZE = 3  # shadow relics in one offer
MIN_CHOICES = 6  # an offer needs at least this many eligible shadow relics


def approved():
    """Keys of the shadow relics that can be offered: data/cursed-relics.json's `approved` list plus mods' own."""
    path = Path(__file__).parent / 'data/cursed-relics.json'
    base = tuple(json.loads(path.read_text(encoding='utf8')).get('approved', [])) if path.exists() else ()
    # Shadow relics a mod adds (mod_hooks.SHADOW_RELICS, user 2026-12-07) are offered with the game's.
    import mod_hooks

    return base + tuple(sorted(key for key in mod_hooks.SHADOW_RELICS if key not in base))


def pending(run):
    """True while a shadow relic offer is waiting for a pick."""
    return bool(run and run.get('cursed_offer'))


def team_eligible(run, key):
    """approved_relics.eligible, or in Tag for either player (user, 2026-12-07: a shadow relic one teammate's character can
    use is offered to the team). Tag blocks the relics no player may take on both runs (blocked_cursed)."""
    if ar.eligible(run, key):
        return True
    import relic_affinity

    other = relic_affinity.tag_partner(run)
    return other is not None and ar.eligible(other, key)


def create_offer(run, rng=random):
    """Rolls 3 shadow relic options after a boss (needs at least 6 eligible, else no offer), or repairs a saved offer
    whose options are no longer eligible. Easy mode (challenge_level -1) never offers one."""
    if run.get('challenge_level') == -1:
        run.pop('cursed_offer', None)
        return
    if pending(run):
        offer = run['cursed_offer']
        if all(team_eligible(run, option) for option in offer['options']):
            return
        choices = [
            option
            for option in approved()
            if option in ARTIFACTS and team_eligible(run, option) and option not in run.get('artifacts', [])
        ]
        # A Champion Trophy second pick keeps its smaller list; a first pick needs a full 3.
        count = min(len(offer['options']), OFFER_SIZE) if offer.get('picked') else OFFER_SIZE
        if count and len(choices) >= count:
            offer['options'] = archetype_relics.sample(choices, count, run, rng)
        elif offer.get('picked'):
            finish(run, rng)
        else:
            run.pop('cursed_offer', None)
        return
    choices = [
        option
        for option in approved()
        if option in ARTIFACTS and team_eligible(run, option) and option not in run.get('artifacts', [])
    ]
    if len(choices) < MIN_CHOICES:
        return
    run['cursed_offer'] = {
        'options': archetype_relics.sample(choices, OFFER_SIZE, run, rng),
        'rerolls_left': 1 + int(ar.has(run, 'dice_jar')),
        'boss_round': run['round'],
    }


def reroll(run, rng=random):
    """Replaces the offered options with 3 new ones (never the old ones); uses up one reroll."""
    offer = run.get('cursed_offer')
    if not offer or offer['rerolls_left'] <= 0:
        raise ValueError('No shadow-relic reroll remains.')
    eligible = [
        option
        for option in approved()
        if option in ARTIFACTS
        and team_eligible(run, option)
        and option not in run.get('artifacts', [])
        and option not in offer['options']
    ]
    # A full fresh set of 3, also on a Champion Trophy second pick that shows only the 2 relics left over (user, 2026-11-25).
    count = OFFER_SIZE
    if len(eligible) < count:
        raise ValueError('There are not enough different shadow relics to reroll.')
    offer['options'] = archetype_relics.sample(eligible, count, run, rng)
    offer['rerolls_left'] -= 1


def choose(run, key, rng=random):
    """Takes one offered relic and ends the offer, unless Champion Trophy copies allow another pick."""
    offer = run.get('cursed_offer')
    if not offer or key not in offer['options'] or key not in approved() or key not in ARTIFACTS:
        raise ValueError('Choose one of the offered shadow relics.')
    if key in run['artifacts']:
        raise ValueError('You already own that relic.')
    # Champion Trophy: each copy owned when the first pick is made (before that pick can fuse one away) allows one
    # more pick from the same offer. offer['picked'] lists the picks so far; offer['extra_picks'] counts those left.
    if not offer.get('picked'):
        offer['extra_picks'] = max(ar.copies(run, 'champion_trophy'), int(ar.has(run, 'champion_trophy')))
    else:
        offer['extra_picks'] -= 1
    run['artifacts'].append(key)
    run.setdefault('cursed_artifacts', []).append(key)
    # Singleton Pact takes effect at once: extra copies leave the Deck (they stay owned).
    if key == 'cursed_singleton_pact':
        ar.trim_to_copy_limit(run)
    import relic_fusions

    relic_fusions.fuse(run)
    ar.reconcile_turn_order(run)
    if offer['extra_picks'] > 0:
        rest = [
            option
            for option in offer['options']
            if option != key and option in ARTIFACTS and team_eligible(run, option) and option not in run['artifacts']
        ]
        if rest:
            offer['options'] = rest
            offer['picked'] = offer.get('picked', []) + [key]
            return
    finish(run, rng)


def finish(run, rng=random):
    """Closes the offer and restocks the shop (campaign.restock)."""
    run.pop('cursed_offer', None)
    import campaign

    campaign.restock(run, rng)


def skip(run, rng=random):
    """Champion Trophy extra picks are optional; the first pick never is, except in Easy mode (easy_mode.py)."""
    offer = run.get('cursed_offer')
    import mod_modes  # Easy, and mod modes with "skip_shadow" (modes.json)

    if not offer or not (offer.get('picked') or mod_modes.skip_shadow(run)):
        raise ValueError('Choose a shadow relic before continuing to the shop.')
    finish(run, rng)


def require_choice(run):
    """Raises while an offer is pending, so the run cannot enter the shop without choosing."""
    if pending(run):
        raise ValueError('Choose a shadow relic before continuing to the shop.')
