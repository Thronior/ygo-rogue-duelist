"""Relics in Draft Duels (online draft loop, 2026-11-13).

The rooms Worker offers relics from eligible() (exported to multiplayer/cloudflare/draft-relics.json by
tools/generate_collector_catalog.py). Both clients build the duel's relic scripts with duel_setup() from the same
room data, so their engines stay identical. The rules follow the Tag final duel (tag_campaign.prepare_finale). sandbox.py (Free Duels) reuses eligible(), _base() and
duel_setup()."""

import random
import campaign as g, content, passives, approved_relics as ar, relic_fusions

# Opening-hand relics act through the draw count, not the script, so the script test below misses them.
OPENING = ('rulebook',)
OPENING_HAND = 5  # cards in a normal opening hand


def _base(character):
    """A bare run for a duelist (unknown ids fall back to duelist 0) with no relics or curses, for building duel scripts."""
    try:
        run = g.new_run(int(character))
    except Exception:
        run = g.new_run(0)
    run.update(artifacts=[], curses=[], loop=0, first_player=0, mirror_copy=None, challenge_level=0)
    return run


# Relics whose effect, or whose upside, happens outside the duel (user, 2026-11-16): coins, healing between duels, shop
# prices and stock, deck-building rules, run curses. In a Draft match they would do nothing, or only their downside.
# Premature Triumph and Blind Fortune pick who goes first, which the Draft room decides itself.
NOT_IN_DUEL = frozenset(
    {
        'machine_foundry',  # Fusion Dividend: coins per Fusion Summon
        'cursed_loaded_purse',  # coins after a win (opponent +4000 LP)
        'cursed_glass_treasury',  # more victory coins, no LP recovery between duels
        'cursed_wounded_merchant',  # shop discount (-1000 starting LP)
        'cursed_rusted_compass',  # shop relic stock and prices
        'cursed_cursed_refund',  # booster refunds and single prices
        'cursed_collectors_burden',  # reward cards and deck minimum
        'cursed_golden_grave',  # coins per monster in the GY (-400 DEF)
        'cursed_blind_fortune',  # coins after a win, always go second
        'cursed_premature_triumph',  # always go first (1 fewer opening card)
        'cursed_black_market_seal',  # shop prices
        'cursed_singleton_pact',  # deck-building rules
        'cursed_blood_toll',  # pay the shop with LP
        'cursed_cursed_restock',  # shop rerolls
        'protection_charm',  # disables run curses; Draft has none
        'cursed_set_it_up',  # a card chosen in the campaign (relics_dec9b)
        'cursed_speed_duelist',  # victory coins
    }
)


def eligible():
    """Every relic that changes a duel: no shop/coin relics, removed relics or relics that ask for a campaign choice.
    Shadow relics are included (the user's choice, 2026-11-13); fused relics are not (user, 2026-11-15: they made
    matches unfair too fast)."""
    import re

    strip = lambda s: re.sub(r'-- SHADOW_RUN_AI .*', '', s)
    base = _base(0)
    plain = strip(passives.multiplayer_script(base, 1))
    keys = []
    for key, info in content.ART_INFO.items():
        if (
            key in ar.REMOVED
            or key in ar.CHOICE_RELICS
            or key in relic_fusions.KEYS
            or key in NOT_IN_DUEL
            or info.get('tag') == 'economy'
        ):
            continue
        if (
            key in OPENING
            or info.get('effect') == 'opening'
            or strip(passives.multiplayer_script(dict(base, artifacts=[key]), 1)) != plain
        ):
            keys.append(key)
    return keys


# Rarity (user, 2026-11-15): offers stay random, but stronger relics come up less often. The tier follows the shop
# price; shadow relics cost nothing in the shop and count as Uncommon. archetype_relics.RARITY (relics rare by design)
# multiplies on top. No rarity label is shown to players.
# (shop price below which the tier applies, draw weight, name), cheapest first; dearer relics are VERY_RARE.
TIERS = ((95, 1.0, 'Common'), (150, 0.6, 'Uncommon'), (250, 0.3, 'Rare'))
VERY_RARE = (0.1, 'Very rare')


def tier(key):
    """(draw weight, name) of a relic's rarity tier; see TIERS."""
    price = content.ARTIFACTS[key][1]
    if key in ar.CURSED_IDS and not price:
        return TIERS[1][1:]
    return next((row[1:] for row in TIERS if price < row[0]), VERY_RARE)


def weight(key):
    """The relic's draw weight in the Worker's offers: its tier's weight times its archetype rarity."""
    import archetype_relics

    return round(tier(key)[0] * archetype_relics.RARITY.get(key, 1.0), 4)


def offers():
    """The Worker's draft-relics.json: each eligible relic with its draw weight."""
    return [{'key': key, 'weight': weight(key)} for key in eligible()]


def duel_setup(value):
    """value: relics, characters and decks ({main, extra}) per engine player (0 goes first), and the duel seed.
    Returns the passives script and both opening-hand sizes."""
    scripts = []
    draws = []
    sides = []
    for side in (0, 1):
        artifacts = [key for key in value['relics'][side] if key in content.ART_INFO]
        others = [key for key in artifacts if key not in ('magic_mirror', 'blank_relic')]
        mirror = (
            random.Random(f"{value['seed']}:{side}").choice(others) if 'magic_mirror' in artifacts and others else None
        )
        info = [content.ART_INFO[key] for key in artifacts if key != 'magic_mirror'] + (
            [content.ART_INFO[mirror]] if mirror else []
        )
        sides.append((artifacts, mirror, info))
    # Broke Man's Rulebook: "Both players open with 1 card", whichever human owns it, as in the campaign (Nori, Discord 2026-11-21).
    rulebook = any(relic['effect'] == 'rulebook' for _, _, info in sides for relic in info)
    for side, (artifacts, mirror, info) in enumerate(sides):
        opening = (
            1 if rulebook else OPENING_HAND + sum(relic['amount'] for relic in info if relic['effect'] == 'opening')
        )
        draws.append(ar.opening({'artifacts': artifacts, 'mirror_copy': mirror}, opening))
        deck = value['decks'][side]
        cards = list(deck.get('main', [])) + list(deck.get('extra', []))
        run = _base(value['characters'][side])
        # Ominous Clock counts the turns of this Draft's earlier duels (value['clock'], draft-ui.js; Discord Dec 10, Heartless).
        clock = list(value.get('clock') or [])
        run.update(
            artifacts=artifacts,
            mirror_copy=mirror,
            pool=cards,
            selected=list(range(len(cards))),
            clock_turns=max(0, int((clock[side] if side < len(clock) else 0) or 0)),
        )
        scripts.append(passives.multiplayer_script(run, side) if artifacts else '')
    # Every Draft duel gets the mixed seed (engine.js expandedSeed), relics or not (2026-11-23): without the marker the
    # core is seeded [seed,17,71,31] and its first dice rolls and coin tosses came out the same in every duel.
    return {
        'passives': '\n'.join(['-- SHADOW_RUN_RNG 2'] + [script for script in scripts if script]),
        'draw': draws[0],
        'enemyDraw': draws[1],
    }
