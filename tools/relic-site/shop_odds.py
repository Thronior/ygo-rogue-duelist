"""The relic site's weight calculator (user, Dec 23): runs the game's own shop relic code (archetype_relics.shop_sample,
the same call campaign_expansion.restock makes) many times for a chosen duelist, loadout, shop category, owned relics and
Deck, and counts how often each relic is offered. Loaded by the site's worker.js under Pyodide with the live game's files;
tools/build_relic_site.py also runs it under desktop Python to check it.

The offer weights and the Deck theme chances only depend on the run, so they are worked out once per calculation and
reused for every simulated shop (same results, many times faster); the random parts (theme rolls, slots) run each time.
"""

import json
import random
from collections import Counter

import archetype_relics as A
import approved_relics as ar
import campaign as g
import campaign_expansion  # noqa: F401  (adds new_run, shop_relic_pool, amount)
import shop_rewards as S
from content import ARTIFACTS


def _card_ids(text: str):
    """A decklist: .ydk passcodes, or one card per line as "3 Name", "3x Name", "Name x3" or "Name"."""
    by_name = {c["name"].casefold(): c["id"] for c in g.CARDS}
    ids, unknown = [], []
    for raw in str(text or "").splitlines():
        line = raw.strip()
        # A .ydk's Side Deck is not part of the Deck.
        if line.lower().startswith("!side"):
            break
        if not line or line.startswith(("#", "!", "//")):
            continue
        if line.isdigit():
            cid = int(line)
            (ids.append(cid) if cid in g.BY_ID else unknown.append(line))
            continue
        n, name = 1, line
        head, _, rest = line.partition(" ")
        if head.lower().rstrip("x").isdigit() and rest:
            n, name = int(head.lower().rstrip("x")), rest.strip()
        else:
            body, _, tail = line.rpartition(" ")
            if (
                body
                and tail.lower().lstrip("x").isdigit()
                and tail.lower().startswith("x")
            ):
                n, name = int(tail.lower().lstrip("x")), body.strip()
        cid = by_name.get(name.casefold())
        if cid is None:
            unknown.append(name)
        else:
            ids += [cid] * max(1, min(n, 3))
    return ids, unknown


def _run(spec):
    # The calculator has no save: every duelist and loadout counts as unlocked while the run is made.
    import storage
    from content import PLAYABLE_IDS

    real = storage.profile
    base = real()
    storage.profile = lambda *a, **k: dict(
        base, unlocked=list(PLAYABLE_IDS), variants_unlocked=True
    )
    try:
        run = g.new_run(
            int(spec["character"]),
            random.Random(0),
            variant=int(spec.get("variant", 0)),
        )
    finally:
        storage.profile = real
    run["artifacts"] = [k for k in spec.get("owned", []) if k in ARTIFACTS]
    ids, unknown = _card_ids(spec.get("deck", ""))
    if ids:
        run["pool"] = ids
        run["selected"] = list(range(len(ids)))
    run["round"] = max(1, int(spec.get("round", 4)))
    run["gold"] = max(0, int(spec.get("coins", 300)))
    run["bias"] = spec.get("category", "")
    return run, unknown


def odds(spec_json: str) -> str:
    spec = json.loads(spec_json)
    run, unknown = _run(spec)
    available = g.shop_relic_pool(run)
    category = spec.get("category", "")
    favored = S.category_tiers(category) if category else {}
    count = min(
        3
        + g.amount(run, "extra_artifact")
        + 2 * ar.copies(run, "cursed_rusted_compass")
        + 3 * ar.copies(run, "grand_bazaar"),
        len(available),
    )
    modifier = max(0, 1 - g.amount(run, "discount") / 100)
    prices = {
        a: ar.price(run, "artifact", max(1, round(ARTIFACTS[a][1] * modifier)))
        for a in available
    }
    weights = A.offer_weights(
        list(available), run, favored, S.CATEGORY_RELIC_BOOST, prices, shop=True
    )
    themes = A.team_theme_chances(run)
    real_w, real_t = A.offer_weights, A.team_theme_chances
    A.offer_weights = lambda *a, **k: weights
    A.team_theme_chances = lambda *a, **k: themes
    n = max(100, min(int(spec.get("shops", 2000)), 20000))
    seen = Counter()
    try:
        rng = random.Random(int(spec.get("seed", 1)))
        for _ in range(n):
            for a in A.shop_sample(
                list(available),
                count,
                run,
                rng,
                favored,
                S.CATEGORY_RELIC_BOOST,
                prices,
            ):
                seen[a] += 1
    finally:
        A.offer_weights, A.team_theme_chances = real_w, real_t
    return json.dumps(
        dict(
            shops=n,
            slots=count,
            unknown=unknown[:20],
            deck=len(run.get("selected") or []),
            relics=[
                dict(
                    key=k,
                    chance=seen[k] / n,
                    base=round(weights[k][0], 4),
                    boost=round(weights[k][1], 4),
                )
                for k in available
            ],
            themes=[
                dict(members=sorted(t[1]), chance=round(t[0], 4))
                for gid, t in sorted(themes.items(), key=lambda x: -x[1][0])
                if t[0] > 0
            ],
        )
    )


# The Cards page's calculator (user, Dec 23): the live build's own single-card weights for a Deck, a shop category and a
# number of rerolls this visit, the same factors campaign_expansion.restock multiplies (rarity, Deck weighting, fused stock
# relics, Polymerization, Spell/Trap removal per reroll, the category's focus weights).
def deck_gains(run):
    """({feature tag: boost the Deck gives it}, related canonical ids): what relic_affinity.card_multipliers works from,
    for explaining a card's weight."""
    import relic_affinity as R

    pool = R.deck_cards(run)
    total = sum(pool.values())
    have = Counter()
    for cid, copies in pool.items():
        for tag in set(R.card_weight_tags(g.BY_ID[cid])):
            have[tag] += copies
    ceilings = R._card_ceilings or R.compute_card_ceilings()
    gains = {
        tag: 1
        + (ceilings.get(tag, R.CEILING_MIN) - 1)
        * (
            R.narrow_progress(n, run)
            if R._tag_threshold(tag) == R.NARROW
            else min(1, n / total / R._tag_threshold(tag))
        )
        for tag, n in have.items()
        if n and total
    }
    return gains, (R.related_ids(pool) if total else set())


def card_reason(card, gains, related, weight, label=lambda t: t):
    """Why a card has its Deck weighting, in a few words."""
    import relic_affinity as R

    tags = R.card_weight_tags(card)
    if not gains:
        return "empty Deck: every card weighs 1"
    if not tags:
        why = "no features: the featured cards' average"
    elif not any(t in gains for t in tags):
        why = f"none of its features is in the Deck (x{R.DEAD_CARD:g})"
    else:
        best = max((t for t in tags if t in gains), key=lambda t: gains[t])
        why = f"{'its archetype' if best.startswith('set:') else label(best)} x{gains[best]:.2f}"
    if R.canonical_id(card["id"]) in related:
        why += f"; x{R.RELATED_BOOST:g} related (its text names a Deck card, or a Deck card names it)"
    if weight >= R.CARD_BOOST_CAP - 1e-9:
        why += f"; capped at x{R.CARD_BOOST_CAP:g}"
    return why


def _chance(p, k):
    return 1 - (1 - min(1.0, p)) ** k if k > 0 else 0.0


def stock_reason(deck_weight, general_weight):
    """The fused bonus-stock relics' boost (archetype_relics.fused_stock_boost) for the Why column, or nothing."""
    boost = general_weight / deck_weight if deck_weight else 1.0
    return f"; fused relic bonus stock x{boost:.3g}" if boost > 1.0001 else ""


def card_odds(spec_json: str) -> str:
    import card_rarity as CR
    import relic_affinity as R

    try:
        from relic_weights_doc import tag_label
    except ImportError:
        tag_label = lambda t: t  # noqa: E731
    spec = json.loads(spec_json)
    run, unknown = _run(spec)
    # No decklist: the duelist's whole starting card pool is the Deck (a new run's own Deck is only picked in its draft).
    if not run.get("selected") or not str(spec.get("deck", "")).strip():
        run["selected"] = list(range(len(run.get("pool") or [])))
    category = spec.get("category", "") or ""
    rerolls = max(0, min(int(spec.get("rerolls", 0) or 0), 50))
    maxed = S.maxed_identities(run) if hasattr(S, "maxed_identities") else set()
    cards = [c for c in g.CARDS if not maxed or S.limit_key(c["id"]) not in maxed]
    deck = R.card_multipliers(cards, run, {})
    general = (
        A.fused_stock_boost(deck, cards, run)
        if hasattr(A, "fused_stock_boost")
        else deck
    )
    poly = S.polymerization_boost(run) if hasattr(S, "polymerization_boost") else {}
    removal = (
        {c["id"] for c in cards if S.removes_backrow(c)}
        if hasattr(S, "removes_backrow")
        else set()
    )
    step = 1 + rerolls
    common = (
        lambda c: CR.weight(c["id"])
        * poly.get(c["id"], 1.0)
        * (step if c["id"] in removal and step > 1 else 1)
    )
    w_general = {c["id"]: common(c) * general.get(c["id"], 1.0) for c in cards}
    shelf = [c for c in cards if category and S.matches(c, category)]
    k_deck = (
        S.deck_weighted_slots(category, min(5, len(shelf)))
        if shelf and hasattr(S, "deck_weighted_slots")
        else 0
    )
    k_rest = min(5, len(shelf)) - k_deck
    focus = (
        (lambda c: S.focus_weight(c, category))
        if hasattr(S, "focus_weight")
        else (lambda c: 1.0)
    )
    w_shelf_deck = {c["id"]: w_general[c["id"]] * focus(c) for c in shelf}
    w_shelf_rest = {c["id"]: common(c) * focus(c) for c in shelf}
    w_removal = {c["id"]: CR.weight(c["id"]) for c in cards if c["id"] in removal}
    totals = [
        sum(x.values()) or 1 for x in (w_general, w_shelf_deck, w_shelf_rest, w_removal)
    ]
    # Without a category the 5 featured slots are general stock too.
    general_slots = 4 if shelf else 9
    gains, related = deck_gains(run)
    rows = []
    for c in cards:
        cid = c["id"]
        miss = (1 - _chance(w_general[cid] / totals[0], general_slots)) * (
            1 - _chance(w_removal.get(cid, 0) / totals[3], 1)
        )
        if cid in w_shelf_deck:
            miss *= (1 - _chance(w_shelf_deck[cid] / totals[1], k_deck)) * (
                1 - _chance(w_shelf_rest[cid] / totals[2], k_rest)
            )
        rows.append(
            [
                cid,
                c["name"],
                round(deck.get(cid, 1.0), 3),
                round(w_general[cid], 3),
                round(w_shelf_deck[cid], 3) if cid in w_shelf_deck else None,
                round(1 - miss, 5),
                card_reason(c, gains, related, deck.get(cid, 1.0), tag_label)
                + stock_reason(deck.get(cid, 1.0), general.get(cid, 1.0)),
            ]
        )
    return json.dumps(
        dict(
            cards=rows,
            deck=len(run.get("selected") or []),
            unknown=unknown[:20],
            shelf=len(shelf),
            deck_slots=k_deck,
            general_slots=general_slots,
            rerolls=rerolls,
            poly=bool(poly),
        )
    )
