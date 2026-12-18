"""Shop category tiers (user, 2026-12-07): every Type/Attribute/archetype/subtype relic sits in a shop category, a relic may sit
in many at strong (x5), medium (x3) or light (x2), and the card-list fixes from the same audit. SECRET: never in player text.
"""

import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import archetype_relics as a
import campaign as g
import content as c
import cursed_relics
import relic_affinity as ra
import relic_fusions
import shop_rewards as s

fails = []


def ok(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


fused = set(relic_fusions.KEYS)
cursed = set(cursed_relics.approved())
offerable = {
    k
    for k in c.ARTIFACTS
    if k not in c.RETIRED_ARTIFACTS
    and k not in fused
    and k not in cursed
    and k not in a.SHOP_RELICS
}
mapped = set().union(*s.CATEGORY_RELICS.values())

# 1. Every shop relic whose Deck theme is a Type, Attribute, archetype or subtype has a shop category.
SUBTYPE_TAGS = {
    "ritual",
    "fusion",
    "union",
    "spirit",
    "flip",
    "toon",
    "token",
    "normal",
    "normal:small",
    "gadget",
    "guardian",
    "gate_trio",
    "destiny",
    "trap_monster",
    "chaos",
    "level:7+dragon",
}
lists = ra.theme_card_lists()


def typed(key):
    tags = [
        t
        for wanted, _ in ([ra.RULES[key]] if key in ra.RULES else [])
        + list(ra.EXTRA_RULES.get(key, ()))
        for t in wanted
    ]
    return key in lists or any(
        t.startswith(("race:", "attr:")) or t in SUBTYPE_TAGS for t in tags
    )


missing = sorted(k for k in offerable if typed(k) and k not in mapped)
ok(
    not missing,
    f"every Type/Attribute/archetype/subtype relic has a shop category {missing}",
)
for key in (
    "herald_of_heaven",
    "machine_duplication",
    "gadget_call",
    "gadget_stronghold",
    "unionize",
    "pyramid_of_lightning",
    "bond_of_egypt",
    "shadow_of_anubis",
    "field_of_attraction",
    "metal_coating",
    "destiny_hourglass",
    "sealed_fate",
):
    ok(key in mapped, key + " mapped")

# 2. Categories only list relics the shop can offer (no fused, shadow or shop relics) and every tier name is known.
bad = sorted({r for v in s.CATEGORY_RELICS.values() for r in v if r not in offerable})
ok(not bad, f"categories hold only offerable relics {bad}")
ok(
    all(
        t in s.CATEGORY_TIERS_SHARE
        for v in s.CATEGORY_RELIC_TIERS.values()
        for t in v.values()
    ),
    "tier names",
)
ok(
    all(set(s.CATEGORY_RELIC_TIERS[k]) == set(v) for k, v in s.CATEGORY_RELICS.items()),
    "tiers cover exactly the category relics",
)

# 3. Tiers and their boosts.
m = s.category_tiers("Machine")
ok(
    (m["gear"], m["union_dock"], m["token_regiment"]) == ("strong", "medium", "light"),
    "Machine: Ancient Gear strong, Union Dock medium, Token Regiment light",
)
ok(
    [a.tier_boost(t, 5) for t in ("strong", "medium", "light")] == [5, 3, 2],
    "x5 / x3 / x2 at the default boost",
)
plain = {"character": 1, "artifacts": [], "pool": [], "selected": []}
boost = lambda cat: a.offer_weights(
    ["kindred_bond"], plain, s.category_tiers(cat), s.CATEGORY_RELIC_BOOST
)["kindred_bond"][1]
ok(
    (boost("effect"), boost("Beast"), boost("Aqua"), boost("Fiend")) == (5, 3, 2, 1),
    "Kindred Bond: Effect x5, Beast x3, Aqua x2, Fiend x1",
)
ok(
    a.offer_weights(["kindred_bond"], plain, {"kindred_bond"}, 5)["kindred_bond"][1]
    == 5,
    "a plain set still counts as strong",
)
ok(
    s.category_tiers("Beast", "effect")["kindred_bond"] == "strong",
    "Tag: a relic in both categories takes its stronger tier",
)
ok(
    s.category_tiers("Rock")["field_of_attraction"] == "medium"
    and s.category_tiers("Winged Beast")["harpies_call"] == "medium",
    "archetype relics are medium in their Type",
)
ok(
    s.category_tiers("Dragon")["blue_eyes_radiance"] == "medium"
    and s.category_tiers("blueeyes")["blue_eyes_radiance"] == "strong",
    "Blue-Eyes relics: medium in Dragon, strong in Blue-Eyes",
)

# 4. The theme lift: strong lifts to THEME_CATEGORY, medium to THEME_CATEGORY_MEDIUM, light not at all.
real = a.team_theme_chances
a.team_theme_chances = lambda run: {"g": (0.0, ["kindred_bond"], 1.0, 0)}
pool = ["kindred_bond"] + [k for k in sorted(offerable) if k != "kindred_bond"][:40]
w = {k: (1.0, 1.0, False) for k in pool}


def lift(cat, trials=4000):
    rng = random.Random(5)
    tiers = s.category_tiers(cat)
    return (
        sum(
            a.themed_picks(list(pool), 3, plain, rng, w, tiers) == ["kindred_bond"]
            for _ in range(trials)
        )
        / trials
    )


hi, mid, low = lift("effect"), lift("Beast"), lift("Aqua")
a.team_theme_chances = real
ok(
    0.8 < hi < 0.9 and 0.6 < mid < 0.73 and low == 0,
    f"theme lift strong {hi:.2f}, medium {mid:.2f}, light {low:.2f}",
)

# 5. Card lists.
card = lambda n: g.BY_NAME[n]
ok(
    all(
        s.matches(card(n), "chaos") and s.is_core(card(n), "chaos")
        for n in (
            "Kamionwizard",
            "Morphing Jar #2",
            "Yellow Luster Shield",
            "Black Magic Ritual",
            "Chaosrider Gustaph",
        )
    ),
    "official Chaos members are Chaos cards",
)
ok(
    s.matches(card("Arsenal Summoner"), "guardian")
    and s.is_core(card("Arsenal Summoner"), "guardian"),
    "Arsenal Summoner is a Guardian card",
)
foa = lists.get("field_of_attraction", frozenset())
ok(
    card("Alpha The Magnet Warrior")["id"] in foa
    and card("Valkyrion the Magna Warrior")["id"] in foa
    and card("Panther Warrior")["id"] not in foa
    and card("Ryu Senshi")["id"] not in foa,
    "Field of Attraction: Magnet Warriors and Valkyrion, not Panther Warrior or Ryu Senshi",
)
ok(
    a.SPECIFIC_CARDS.get("sanctuary_hymn") == (("The Sanctuary in the Sky",), 1),
    "Sanctuary Hymn needs The Sanctuary in the Sky",
)

# 6. Mods (run last: they change the module's tables): a relic new to a category is strong, one already in it keeps its tier
# even when the mod lists the whole category (the Mod Maker does), and "relic_tiers" sets tiers outright.
s.apply_mod_categories(
    {"Rock": {"add_relics": ["typhoon"], "remove_relics": ["earth"]}}
)
r = s.category_tiers("Rock")
ok(
    r.get("typhoon") == "strong"
    and "earth" not in r
    and r["field_of_attraction"] == "medium",
    "mod add_relics strong, remove_relics gone, others keep their tier",
)
s.apply_mod_categories(
    {
        "Machine": {
            "relics": list(s.CATEGORY_RELICS["Machine"]) + ["loyalty"],
            "relic_tiers": {"gear": "light", "token_regiment": "bogus"},
        }
    }
)
r = s.category_tiers("Machine")
ok(
    (r["loyalty"], r["union_dock"], r["gear"], r["token_regiment"])
    == ("strong", "medium", "light", "light"),
    "mod full relics list keeps tiers; relic_tiers sets them; unknown tier ignored",
)
s.apply_mod_categories(
    {
        "my_cat": {
            "name": "Mine",
            "only_cards": True,
            "relics": ["loyalty", "typhoon"],
            "relic_tiers": {"typhoon": "medium"},
        }
    }
)
ok(
    s.category_tiers("my_cat") == {"loyalty": "strong", "typhoon": "medium"},
    "a new mod category: strong unless relic_tiers says otherwise",
)

print("\n" + ("ALL OK" if not fails else f"{len(fails)} FAILED"))
sys.exit(1 if fails else 0)
