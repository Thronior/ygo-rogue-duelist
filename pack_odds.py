"""Exact per-pack inclusion odds, grouped by identical draw eligibility/weight.

Used by the pack odds list (the 'pack-inspect' action in android/mobile_backend.py; inspect_pack returns one chance per
card). group_odds follows how campaign_expansion.open_pack draws a booster: 9 cards, the premium card (from the rare
list, else the common list) first, then up to 3 Normal Monster starters, then the rest from the common list. Keep the two
in step: a change to the draw there needs the same change here."""

from collections import defaultdict
from functools import lru_cache


@lru_cache(maxsize=128)
def group_odds(groups):
    """Chance that one card of each group is in a pack (a tuple in the same order as `groups`)."""
    # group = (population, common weight, premium weight, starter weight, normal): cards that are drawn alike are one
    # group. normal is 1 when the group's premium card is itself a starter (it then counts toward the 3 starters).
    # The state is (cards used per group, starters still owed); left == -1 is the premium draw, 0 the common draws.
    n = len(groups)
    zero = (0,) * n
    states = {(zero, -1): 1.0}
    for drawn in range(9):
        next_states = defaultdict(float)
        for (used, left), probability in states.items():
            pool = 2 if left == -1 else 3 if left > 0 else 1
            weights = [(g[0] - used[i]) * g[pool] for i, g in enumerate(groups)]
            if not sum(weights):
                # Common exhaustion falls back to all identities, with their standard weight.
                weights = [(g[0] - used[i]) * max(g[1:4]) for i, g in enumerate(groups)]
            total = sum(weights)
            for i, weight in enumerate(weights):
                if not weight:
                    continue
                taken = list(used)
                taken[i] += 1
                taken = tuple(taken)
                if left == -1:
                    basic = sum(g[0] for g in groups if g[3])
                    remaining = sum(g[0] - taken[j] for j, g in enumerate(groups) if g[3])
                    newleft = min(remaining, max(0, min(3, basic) - groups[i][4]))
                else:
                    newleft = max(0, left - 1)
                next_states[(taken, newleft)] += probability * weight / total
        states = next_states
    return tuple(sum(p * used[i] for (used, left), p in states.items()) / g[0] for i, g in enumerate(groups))


def inspect_pack(pid, profile):
    """Rows {'id', 'chance'} (plus 'locked': True for cards the profile has not unlocked) for pack `pid`."""
    import campaign as g, content, unlocks, card_rarity

    p = content.PACK_BY_ID[pid]
    # A mod pack with its own slots or size (mod_shop.py): the chances come from seeded opens of that pack.
    import mod_shop

    if mod_shop.custom(p):
        odds = mod_shop.pack_odds(p, profile)
        seen = set()
        rows = []
        for cid in (
            p['common']
            + p['rare']
            + [int(c) for s in p.get('slots') or [] if isinstance(s.get('from'), list) for c in s['from']]
        ):
            identity = g.print_identity(cid) if cid in g.BY_ID else None
            if identity is None or identity in seen:
                continue
            seen.add(identity)
            rows.append({'id': cid, 'chance': odds.get(cid, 0)})
        return rows
    overrides = p.get('rarity_weights', {})

    def unique(ids):
        out = {}
        for cid in ids:
            if unlocks.card_allowed(g.BY_ID[cid], profile):
                out.setdefault(g.print_identity(cid), cid)
        return out

    common = unique(p['common'])
    rare = unique(p['rare'])
    basic = unique(
        [
            cid
            for cid in (p['common'] if p.get('draft_only') else p['common'] + p['rare'] + p.get('starter_support', []))
            if g.normal_starter(cid)
        ]
    )
    all_cards = {**basic, **rare, **common}
    buckets = {}
    premium = rare or common

    def effective_weight(pool, identity, apply_override=False):
        cid = pool[identity]
        weight = card_rarity.weight(cid)
        if apply_override:
            weight *= float(overrides.get(str(cid), overrides.get(cid, 1)))
        return weight

    for identity, cid in all_cards.items():
        key = (
            effective_weight(common, identity, True) if identity in common else 0,
            effective_weight(premium, identity, True) if identity in premium else 0,
            effective_weight(basic, identity) if identity in basic else 0,
            int(g.normal_starter(premium.get(identity, cid))),
        )
        buckets.setdefault(key, []).append(cid)
    groups = tuple((len(ids), *key) for key, ids in buckets.items())
    if len(all_cards) < 9:
        return []
    odds = group_odds(groups)
    rows = [{'id': cid, 'chance': odds[i]} for i, ids in enumerate(buckets.values()) for cid in ids]
    seen = set(all_cards)
    for cid in p['common'] + p['rare'] + p.get('starter_support', []):
        identity = g.print_identity(cid)
        if identity not in seen:
            rows.append({'id': cid, 'chance': 0, 'locked': True})
            seen.add(identity)
    return rows
