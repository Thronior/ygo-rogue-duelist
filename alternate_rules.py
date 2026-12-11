"""Alternate Rules: a solo run option chosen before the run starts, saved as run['alternate_rules'].

The player picks one of two kinds when starting the run (mobile.js newRun > Alternate Rules):

1. Best of 3 ('bo3'): every encounter, bosses included, is a match of up to three duels against the same opponent;
   the first to win two duels takes it (campaign finish_duel). run['match'] holds the score of the match being
   played: wins, losses and the LP the player had when it began.
   - A duel that does not decide the match sends the player back to the shop, against the same opponent
     (run['routes'] is locked to it and boss rerolls wait), with the LP the match began with.
   - Every won duel pays its coins. The other victory rewards (reward cards, the next shop, healing, the boss's
     shadow relic, the next round) come once, with the duel that wins the match.
   - Losing two duels of a match ends the run like any defeat.
2. Legacy ('legacy'): a defeat still ends the run, but the cards the run owned are kept in the profile's
   vault (profile['legacy_vault']) and join the starting pool of the next Legacy run, outside the
   deck, for the deck editor. The vault holds at most three copies of each card and VAULT_MAX cards.

Both kinds earn achievements, unlocks, personal bests and collection progress like a Normal run (community PR, 2026-12-03).
They stay out of the online statistics (global run results and CPU win rates), since the rules differ. Run history
marks them Best of 3 or Legacy. Duelists whose deck is fixed or made for them (Copycat, the Dueling Engine, Randomizer
variants) carry no cards: their runs have no card pool to keep."""
from collections import Counter

BEST_OF_3 = 'bo3'
LEGACY = 'legacy'
MODES = (BEST_OF_3, LEGACY)
WINS_NEEDED = 2
VAULT_KEY = 'legacy_vault'
VAULT_MAX = 300
COPIES = 3
NAME = 'Alternate Rules'
NAMES = {BEST_OF_3: 'Best of 3', LEGACY: 'Legacy'}
DESCRIPTIONS = {
    BEST_OF_3: 'Every opponent is a best-of-3 match: win two duels to advance, lose two and the run ends. Every won '
               'duel pays its coins; the other rewards come when you win the match.',
    LEGACY: 'A defeat ends the run, but the cards you owned are kept and join the start of your next Legacy run.',
}
# Randomizer cards exist only inside their own run save (random_cards.py); they never leave it.
RANDOM_IDS = range(191_000_000, 201_000_000)


def mode(run):
    value = run.get('alternate_rules') if isinstance(run, dict) else None
    return value if value in MODES else None


def active(run):
    return mode(run) is not None


def best_of_3(run):
    return mode(run) == BEST_OF_3


def legacy(run):
    return mode(run) == LEGACY


def validate(value):
    """The mode a new-run request asked for, or None for an ordinary run."""
    if value in (None, '', False):
        return None
    if value not in MODES:
        raise ValueError('Unknown alternate rule.')
    return value


def vault(profile, by_id):
    """The saved cards that still exist in the card pool, in the order they were kept."""
    cards = profile.get(VAULT_KEY) if isinstance(profile, dict) else None
    if not isinstance(cards, list):
        return []
    return [c for c in cards if isinstance(c, int) and c in by_id and c not in RANDOM_IDS]


def start(run, kind, vault_cards=(), carries=True):
    """Marks a new run with its alternate rule. Legacy adds vault_cards to the end of the pool, outside the deck, when
    the duelist builds its deck from a pool (carries)."""
    run['alternate_rules'] = kind
    run['vault_cards'] = 0
    run['duels_lost'] = 0
    if kind == LEGACY and carries:
        cards = list(vault_cards)
        run['pool'].extend(cards)
        run['vault_cards'] = len(cards)
    return run


def in_match(run):
    """Whether a Best of 3 match has started and is still undecided."""
    return best_of_3(run) and isinstance(run.get('match'), dict)


def score_duel(run, won, lp_before):
    """Records one finished duel of a Best of 3 match (finish_duel calls it before paying anything).
    lp_before is the LP the player had before this duel. Returns True when the match goes on, so this duel only
    pays its coins (a win) or nothing (a loss); False when the duel decided the match, or for other runs."""
    if not best_of_3(run):
        return False
    match = run.get('match') if isinstance(run.get('match'), dict) else None
    if match is None:
        match = dict(wins=0, losses=0, lp=max(1, int(lp_before)))
    match['wins' if won else 'losses'] += 1
    if not won:
        run['duels_lost'] = int(run.get('duels_lost', 0)) + 1
    decided = match['wins'] >= WINS_NEEDED or match['losses'] >= WINS_NEEDED
    run['last_match'] = dict(wins=match['wins'], losses=match['losses'], decided=decided, won=decided and won)
    if decided:
        run.pop('match', None)
    else:
        run['match'] = match
    return not decided


def continue_match(run):
    """After a duel that did not decide the match: back to the shop, against the same opponent, with the LP the
    match began with. The shop keeps its stock; new cards and offers come with the match win."""
    match = run['match']
    run['stage'] = 'shop'
    run['lp'] = int(match['lp'])
    run['routes'] = [run['opponent']]
    run.pop('finished_at', None)


def kept_cards(run, limit_identity):
    """The cards a Legacy run hands to the vault: its pool without the duelist's signature cards (they
    come back with the duelist) and randomized cards, at most COPIES of each card and VAULT_MAX in all."""
    pool = run.get('pool', [])
    skip = len(run.get('guaranteed', []))
    extra = Counter(run.get('easy_cards', []))
    counts, out = Counter(), []
    for cid in pool[skip:]:
        if cid in RANDOM_IDS:
            continue
        if extra[cid]:
            extra[cid] -= 1
            continue
        try:
            key = limit_identity(cid)
        except KeyError:
            continue
        if counts[key] >= COPIES:
            continue
        counts[key] += 1
        out.append(cid)
        if len(out) >= VAULT_MAX:
            break
    return out


def save_vault(run, profile, limit_identity):
    """At the end of a Legacy run (a defeat, or a won run), the vault becomes the cards the run owned.
    Returns the number of cards kept, or None when nothing changed."""
    if not legacy(run) or not run.get('legacy_carries', True):
        return None
    cards = kept_cards(run, limit_identity)
    profile[VAULT_KEY] = cards
    run['vault_saved'] = len(cards)
    return len(cards)


def modifier_rows(run):
    """The run's modifier rows: its kind, and the score while a Best of 3 match is undecided."""
    kind = mode(run)
    rows = [dict(kind='alternate_rules', name=NAMES[kind], description=DESCRIPTIONS[kind])]
    if in_match(run):
        rows.append(dict(kind='alternate_rules', name='Best of 3 match',
                         description=f"Score {run['match']['wins']}-{run['match']['losses']} against this opponent."))
    return rows
