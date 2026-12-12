"""Exact per-pack inclusion odds, grouped by identical draw eligibility/weight.

Used by the pack odds list (the 'pack-inspect' action in android/mobile_backend.py; inspect_pack returns one chance per
card). group_odds follows how campaign_expansion.open_pack draws a booster: 9 cards, the premium card (from the rare
list, else the common list) first, then up to 3 Normal Monster starters, then the rest from the common list. Keep the two
in step: a change to the draw there needs the same change here."""

from collections import defaultdict
from functools import lru_cache

PACK_SIZE = 9  # cards in a booster
PACK_STARTERS = 3  # Normal Monster starters a booster holds at most


@lru_cache(maxsize=128)
def group_odds(groups):
    """Chance that one card of each group is in a pack (a tuple in the same order as `groups`)."""
    # group = (population, common weight, premium weight, starter weight, normal): cards that are drawn alike are one
    # group. normal is 1 when the group's premium card is itself a starter (it then counts toward the 3 starters).
    # The state is (cards used per group, starters still owed); left == -1 is the premium draw, 0 the common draws.
    # column: the group field whose weight this draw uses (2 premium, 3 starter, 1 common).
    group_count = len(groups)
    zero = (0,) * group_count
    states = {(zero, -1): 1.0}
    for drawn in range(PACK_SIZE):
        next_states = defaultdict(float)
        for (used, left), probability in states.items():
            column = 2 if left == -1 else 3 if left > 0 else 1
            weights = [(group[0] - used[i]) * group[column] for i, group in enumerate(groups)]
            if not sum(weights):
                # Common exhaustion falls back to all identities, with their standard weight.
                weights = [(group[0] - used[i]) * max(group[1:4]) for i, group in enumerate(groups)]
            total = sum(weights)
            for i, weight in enumerate(weights):
                if not weight:
                    continue
                taken = list(used)
                taken[i] += 1
                taken = tuple(taken)
                if left == -1:
                    starter_cards = sum(group[0] for group in groups if group[3])
                    remaining = sum(group[0] - taken[j] for j, group in enumerate(groups) if group[3])
                    new_left = min(remaining, max(0, min(PACK_STARTERS, starter_cards) - groups[i][4]))
                else:
                    new_left = max(0, left - 1)
                next_states[(taken, new_left)] += probability * weight / total
        states = next_states
    return tuple(
        sum(chance * used[i] for (used, left), chance in states.items()) / group[0] for i, group in enumerate(groups)
    )


def inspect_pack(pid, profile):
    """Rows {'id', 'chance'} (plus 'locked': True for cards the profile has not unlocked) for pack `pid`."""
    import campaign as g, content, unlocks, card_rarity

    pack = content.PACK_BY_ID[pid]
    # A mod pack with its own slots or size (mod_shop.py): the chances come from seeded opens of that pack.
    import mod_shop

    if mod_shop.custom(pack):
        odds = mod_shop.pack_odds(pack, profile)
        seen = set()
        rows = []
        for cid in (
            pack['common']
            + pack['rare']
            + [
                int(card)
                for slot in pack.get('slots') or []
                if isinstance(slot.get('from'), list)
                for card in slot['from']
            ]
        ):
            identity = g.print_identity(cid) if cid in g.BY_ID else None
            if identity is None or identity in seen:
                continue
            seen.add(identity)
            rows.append({'id': cid, 'chance': odds.get(cid, 0)})
        return rows
    overrides = pack.get('rarity_weights', {})

    def unique(ids):
        # print identity -> the first allowed card id of that print
        by_identity = {}
        for cid in ids:
            if unlocks.card_allowed(g.BY_ID[cid], profile):
                by_identity.setdefault(g.print_identity(cid), cid)
        return by_identity

    common = unique(pack['common'])
    rare = unique(pack['rare'])
    basic = unique(
        [
            cid
            for cid in (
                pack['common']
                if pack.get('draft_only')
                else pack['common'] + pack['rare'] + pack.get('starter_support', [])
            )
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
    if len(all_cards) < PACK_SIZE:
        return []
    odds = group_odds(groups)
    rows = [{'id': cid, 'chance': odds[i]} for i, ids in enumerate(buckets.values()) for cid in ids]
    seen = set(all_cards)
    for cid in pack['common'] + pack['rare'] + pack.get('starter_support', []):
        identity = g.print_identity(cid)
        if identity not in seen:
            rows.append({'id': cid, 'chance': 0, 'locked': True})
            seen.add(identity)
    return rows
