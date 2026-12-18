"""Shop relics and the relic weight review (user, 2026-11-29): the shop relics (prices, extra stock, rerolls, packs and the two
pickers) weigh x2 in every relic roll and nothing about the Deck changes that; the review gave six Deck-style relics a theme.
"""

import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import archetype_relics as ar
import campaign as g
import content
import relic_affinity as ra

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


shop = sorted(ar.SHOP_RELICS)
ok(all(k in content.ARTIFACTS for k in shop), "every shop relic exists")
run = g.new_run(0, random.Random(3))
run["round"] = 1
run["gold"] = 0
others = [
    k for k in content.ARTIFACTS if not k.startswith("cursed_") and k not in shop
][:40]
prices = {k: 9999 for k in shop}
run["relic_skips"] = {k: 2 for k in shop}
for favored in ((), tuple(shop)):
    for in_shop in (False, True):
        w = ar.offer_weights(
            shop + others, run, favored, 5, prices if in_shop else None, shop=in_shop
        )
        # Economy shop relics (Bargain...) also take x3 in the first 3 shops (50K survey, Dec 10; ar.economy_factor).
        ok(
            all(
                w[k]
                == (
                    ar.SHOP_RELIC_WEIGHT * ar.economy_factor(k, run, in_shop),
                    1.0,
                    False,
                )
                for k in shop
            ),
            f"x2 flat (favored={bool(favored)}, shop={in_shop}): "
            + str({k: w[k] for k in shop[:3]}),
        )
ok(ar.SHOP_RELIC_WEIGHT == 2.0, "the weight is x2")

# The random shop slots keep the x2 (they only drop Deck boosts): count Card Picker in the third slot over many stocks.
plain = [k for k in others if ar.offer_weights([k], run)[k] == (1.0, 1.0, False)][:20]
hits = {"card_picker": 0, "plain": 0}
rng = random.Random(9)
run["relic_skips"] = {}
for _ in range(4000):
    stock = ar.shop_sample(["card_picker"] + plain, 3, run, rng, weighted_taken=2)
    hits["card_picker"] += "card_picker" in stock
    hits["plain"] += plain[0] in stock
ok(
    hits["card_picker"] > 1.5 * hits["plain"],
    f"random slot: Card Picker about twice as often as a plain relic {hits}",
)

# No theme, Deck or category ever lists a shop relic.
groups = ra.theme_groups()
ok(
    not any(set(members) & ar.SHOP_RELICS for _, members in groups.values()),
    "shop relics are in no theme",
)
import shop_rewards

ok(
    not set().union(*shop_rewards.CATEGORY_RELICS.values()) & ar.SHOP_RELICS,
    "and no shop category",
)

# Review: the six relics now sit in the theme their cards share.
want = {
    "chaos_orb": "eclipse",
    "grave_lantern": "cursed_crowded_crypt",
    "third_gate": "omni_banishment",
    "herald_of_heaven": "sanctuary_hymn",
    "patient_guardian": "sword_and_shield",
    "anime_rule": "sword_and_shield",
}
for key, partner in want.items():
    ok(
        any(key in members and partner in members for _, members in groups.values()),
        f"{key} shares a theme with {partner}",
    )
ok(
    ar.SPECIFIC_CARDS["herald_of_heaven"][0] == ("The Sanctuary in the Sky",),
    "Herald of Heaven needs its Field Spell",
)
print(f"PASS shop relics x2 everywhere, weight review themes ({checks} checks)")
