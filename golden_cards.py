"""Permanent Golden Card Sleeve choices shared by solo and tag campaigns.

Each 'golden_sleeve' relic in run['artifacts'] lets the player pick one deck card for a permanent golden sleeve. The
picks live in run['golden_cards'] (card ids). Used by campaign_expansion.py (shop and duel setup), tag_campaign.py and
android/mobile_backend.py (the choose action)."""


def choices(run):
    """Card ids that already have a golden sleeve (a list stored in the run)."""
    # Older saves kept a single 'golden_card'; move it into the list.
    cards = run.setdefault('golden_cards', [])
    if not cards and run.get('golden_card'):
        cards.append(run.pop('golden_card'))
    return cards


def pending(run):
    """How many Golden Card Sleeves the player owns but has not yet put on a card."""
    return max(0, run.get('artifacts', []).count('golden_sleeve') - len(choices(run)))


def choose(run, card):
    """Put a golden sleeve on one card of the current deck; raises ValueError if the choice is not allowed."""
    card = int(card)
    # challenge_level -1 (LVL -1) disables relics, so no sleeve can be chosen there.
    if run.get('challenge_level') == -1 or not pending(run):
        raise ValueError('No Golden Card Sleeve is waiting for a choice.')
    if card not in [run['pool'][i] for i in run.get('selected', [])]:
        raise ValueError('Choose a card from your current deck.')
    if card in choices(run):
        raise ValueError('This card already has a permanent Golden Card Sleeve.')
    choices(run).append(card)
