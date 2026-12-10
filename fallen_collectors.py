"""Release-bundled, shared Collector opponents for later campaign loops.

Reads data/fallen-collectors.json (decks shipped with each release, identical on every device). Rows are checked with
sanitize(); add_route() puts fallen Collectors on the routes of a looped run, and opponent() is how duel setup
(campaign_expansion, mobile_backend) asks "is there a fallen Collector for this opponent?".
"""

import copy
from collections import Counter


def sanitize(rows):
    """Keeps only rows with a legal deck: playable character, 40-60 main cards, at most 15 extra cards, at most 3
    copies per limit identity, and every card in the right zone (main vs Extra Deck)."""
    import campaign as g
    import content

    result = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        deck = row.get('deck', {})
        character = row.get('character')
        if character not in content.PLAYABLE_IDS or not isinstance(deck, dict):
            continue
        main, extra = deck.get('main'), deck.get('extra', [])
        if not isinstance(main, list) or not isinstance(extra, list) or not 40 <= len(main) <= 60 or len(extra) > 15:
            continue
        if any(type(cid) is not int or cid not in g.BY_ID for cid in main + extra):
            continue
        if any(g.is_extra(cid) for cid in main) or any(not g.is_extra(cid) for cid in extra):
            continue
        if max(Counter(g.limit_identity(cid) for cid in main + extra).values(), default=0) > 3:
            continue
        result.append(
            dict(
                id=str(row.get('id', ''))[:64],
                name=str(row.get('name', 'Fallen duelist'))[:32],
                character=character,
                deck=dict(main=main[:], extra=extra[:]),
            )
        )
    return result


def candidates():
    """The valid fallen Collectors. `character` becomes the opponent id the row stands in for; the deck owner's own
    character is kept as `avatar_character`."""
    # Release data is identical on every device and never reads the player's save.
    import json
    from pathlib import Path

    rows = json.loads((Path(__file__).parent / 'data/fallen-collectors.json').read_text(encoding='utf8'))['opponents']
    identities = {row['id']: row['opponent_id'] for row in rows}
    return [dict(row, avatar_character=row['character'], character=identities[row['id']]) for row in sanitize(rows)]


def add_route(run, rng):
    """Stores run['fallen_routes'] ({route character id as str: Collector row}) on looped runs, not during the
    Encore challenge. `rng` is unused here; callers pass it for a shared signature."""
    run.pop('fallen_routes', None)
    if not run.get('loop') or run.get('encore_active'):
        return
    selected = {str(d['character']): copy.deepcopy(d) for d in candidates() if d['character'] in run['routes']}
    if selected:
        run['fallen_routes'] = selected


def opponent(run, cid=None):
    """The fallen Collector standing in for opponent `cid` (default: the run's current one), or None."""
    if not run.get('loop') or run.get('encore_active'):
        return None
    return run.get('fallen_routes', {}).get(str(run.get('opponent') if cid is None else cid))
