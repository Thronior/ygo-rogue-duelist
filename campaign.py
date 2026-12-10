"""Campaign rules independent of Tk and the native EDOPro presentation.

The card tables (CARDS, BY_ID, BY_NAME) and deck helpers every other Python module imports as `campaign` (usually
`g`): deck validation, auto-deck building and the card identity used by copy limits. The run actions themselves are
installed here by campaign_expansion.install() when this module loads. Used by android/mobile_backend.py,
tag_campaign.py and the mod modules."""

from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RUNTIME = ROOT / 'runtime'
SAVE = ROOT / 'saves/run.json'
# The card pool (data/era-cards.json) is loaded by campaign_expansion.install() at the end of this module.
CARDS = []
BY_ID = {}
BY_NAME = {}
# CHARACTERS, OPPONENTS, ARTIFACTS and the run actions (new_run, save, open_pack, opponent_deck,
# prepare_duel, finish_duel, restock, buy) are installed by campaign_expansion.install() below.


def deck(run):
    """The card ids of the chosen deck (run['selected'] holds indices into run['pool'])."""
    return [run['pool'][i] for i in run['selected']]


def is_extra(cid):
    """Whether the card goes in the Extra Deck (checks only TYPE_FUSION)."""
    # 64 = TYPE_FUSION (0x40).
    return bool(BY_ID[cid]['data']['type'] & 64)


def card_identity(cid):
    """Lower-cased name of the card, or of the card it is an alias of (alternate artwork shares its original's name)."""
    c = BY_ID[cid]
    return BY_ID.get(c['data'].get('alias', 0), c)['name'].casefold()


def print_identity(cid):
    """Which cards are the same printing for packs and card sources: alternate artworks share their name, but a card that
    is only treated as another (Harpie Lady 1/2/3 and Cyber Harpie Lady as "Harpie Lady") is its own card there (user,
    2026-11-30: Mai's pack never dropped Harpie Lady 1/2/3 because the pack merged them into Harpie Lady)."""
    return BY_ID[cid]['name'].casefold()


def limit_identity(cid):
    """The name the three-copy limit counts: a card treated as another (Harpie Lady 1/2/3 and Cyber Harpie Lady as
    "Harpie Lady", A Legendary Ocean as "Umi", alternate artworks) shares that card's limit. The user undid separate
    Harpie limits on 2026-11-15."""
    return card_identity(cid)


def legal_fixed_cards(main, extra):
    """Apply shared-name limits to fixed player decks before presenting them."""
    counts = Counter()
    out = [[], []]
    for zone, cards in enumerate((main, extra)):
        for cid in cards:
            key = limit_identity(cid)
            if counts[key] >= 3 or len(out[zone]) >= (60 if zone == 0 else 15):
                continue
            counts[key] += 1
            out[zone].append(cid)
    return out


def validate(run):
    """None if the run's deck is legal, else the sentence telling the player what is wrong."""
    cards = deck(run)
    main = sum(not is_extra(c) for c in cards)
    extra = len(cards) - main
    from approved_relics import minimum

    # Mods' deck rules (mod_deck_rules.py): the Main Deck maximum, Extra Deck size and a Forbidden/Limited list.
    import mod_deck_rules

    most, extra_most = mod_deck_rules.main_max(run), mod_deck_rules.extra_max(run)
    if main < minimum(run) or main > most:
        return f'Your main deck needs {minimum(run)} to {most} cards.'
    if extra > extra_most and not (CHARACTERS[run['character']].get('copycat') and run.get('encore_active')):
        return f'Your Extra Deck can contain at most {extra_most} cards.'
    from approved_relics import copy_limit, card_limit

    limit = copy_limit(run)
    if mod_deck_rules.current(run).get('limits'):
        counts = Counter(limit_identity(c) for c in cards)
        for c in cards:
            most = card_limit(run, c)
            if most is not None and counts[limit_identity(c)] > most:
                name = BY_ID.get(BY_ID[c]['data'].get('alias', 0), BY_ID[c])['name']
                return (
                    f'{name} is Forbidden: take it out of your Deck.'
                    if most == 0
                    else f'You have {counts[limit_identity(c)]} copies of {name}. You can use at most {most}.'
                )
    if limit is not None:
        counts = Counter(limit_identity(c) for c in cards)
        over = next((c for c in cards if counts[limit_identity(c)] > limit), None)
        # Name the card (Discord, 2026-11-15: four Fire Princess blocked a Tag lock-in and the message did not say which).
        if over is not None:
            return (
                f"You have {counts[limit_identity(over)]} copies of {BY_ID.get(BY_ID[over]['data'].get('alias', 0), BY_ID[over])['name']}. You can use at most three copies of a card."
                if limit == 3
                else 'Singleton Pact: your Deck can contain only 1 copy of each card.'
                if 'cursed_singleton_pact' in run.get('artifacts', [])
                else f"You have {counts[limit_identity(over)]} copies of {BY_ID.get(BY_ID[over]['data'].get('alias', 0), BY_ID[over])['name']}. You can use at most {limit}."
            )
    return None


def auto_deck(run):
    """Fill run['selected'] with the best-scoring cards up to the Main Deck minimum, within the copy limits."""
    from content import fixed_deck

    if fixed_deck(run):
        return
    # Every signature card stays in the deck; they fill the first pool slots (the Deck Assembler variant has none).
    chosen, counts = list(range(len(run['guaranteed']))), Counter(limit_identity(c) for c in run['guaranteed'])
    options = list(range(len(chosen), len(run['pool'])))
    score = lambda i: auto_score(run, i)
    for i in sorted(options, key=score, reverse=True):
        cid = run['pool'][i]
        limit = __import__('approved_relics').card_limit(run, cid)
        if (limit is None or counts[limit_identity(cid)] < limit) and not is_extra(cid):
            chosen.append(i)
            counts[limit_identity(cid)] += 1
        if sum(not is_extra(run['pool'][j]) for j in chosen) >= __import__('approved_relics').minimum(run):
            break
    run['selected'] = sorted(chosen)


# A playable draft needs enough low-level monsters, then useful spells/traps.
def auto_score(run, i):
    c = BY_ID[run['pool'][i]]
    if is_extra(c['id']):
        return -10000
    if c['data']['type'] & 1:
        return 3000 + max(c['atk'], c['defense']) if normal_starter(c['id']) else c['atk'] - 2500
    return 2500


# Auto-fill (user, 2026-11-23): the pool indices that bring the Main Deck up to its minimum, best first by auto_deck's
# score, keeping every card already chosen and the copy limit. The deck editor's arrow previews them, then adds them.
def fill_picks(run):
    from content import fixed_deck, copies_deck
    from approved_relics import card_limit, minimum

    if fixed_deck(run) or copies_deck(run):
        return []
    chosen = set(run['selected'])
    counts = Counter(limit_identity(run['pool'][i]) for i in chosen)
    need = minimum(run) - sum(not is_extra(run['pool'][i]) for i in chosen)
    picks = []
    for i in sorted(
        (i for i in range(len(run['pool'])) if i not in chosen), key=lambda i: auto_score(run, i), reverse=True
    ):
        if need <= 0:
            break
        cid = run['pool'][i]
        limit = card_limit(run, cid)
        if is_extra(cid) or limit is not None and counts[limit_identity(cid)] >= limit:
            continue
        picks.append(i)
        counts[limit_identity(cid)] += 1
        need -= 1
    return picks


def rewards(run, events):
    """Coin and reward score for a finished duel's events (duel_rewards.score)."""
    from duel_rewards import score

    return score(run, events, BY_ID)


import sys
from campaign_expansion import install

install(sys.modules[__name__])


def normal_starter(cid):
    """Whether the card is a plain Normal-Summonable monster of level 1-4 (what a starting deck needs)."""
    # 0x40 fusion, 0x80 ritual, 0x2000000 TYPE_SPSUMMON (monsters that need a Special Summon).
    c = BY_ID[cid]
    t = c['data']['type']
    return (
        bool(t & 1)
        and not bool(t & (0x40 | 0x80 | 0x2000000))
        and 1 <= c['level'] <= 4
        and 'cannot be normal summoned' not in c.get('desc', '').lower()
    )
