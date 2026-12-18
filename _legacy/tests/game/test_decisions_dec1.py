"""The developer's decisions of 2026-12-01 (Python side). The duels are in android/test_decisions_dec1.mjs.
1. Ring of Destruction keeps its official script: Konami's OCG database (cid 5005, supplementary info 2024-07-01) checks the
   ATK-at-or-below-LP condition only when the card is activated and targets; at resolution it destroys the face-up target.
2. (Messenger of Peace upkeep: android/test_cpu_flags_dec1.mjs.)
3. Harpie's Call: a 90-coin regular relic, Harpie-themed, and the third piece of Harpie Lady Sisters' Nest.
4. Berserker's Pact appears about half as often (RARITY .5).
5. Twin-Barrel Dragon is an ordinary Common in Bandit Keith's pack: added, nothing replaced, not a signature card.
"""

import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import approved_relic_effects
import archetype_relics
import campaign as g
import content
import relic_affinity
import relic_fusions
import shop_rewards

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


# 1. Ring of Destruction: the shipped script is the official one (no ATK/LP re-check at resolution).
official = (ROOT / "runtime/script/official/c83555666.lua").read_text(encoding="utf8")
shipped = json.loads((ROOT / "android/web/scripts.json").read_text(encoding="utf8"))[
    "c83555666.lua"
]
ok(shipped == official, "Ring of Destruction ships its official script")
ok(
    "tc:IsRelateToEffect(e) and tc:IsFaceup() and Duel.Destroy" in official
    and "GetLP(1-tp)" not in official.split("function s.activate")[1],
    "Ring of Destruction re-checks only that the target is still face-up, not its ATK against the LP",
)

# 3. Harpie's Call.
name, price, text = content.ARTIFACTS["harpies_call"][:3]
ok((name, price) == ("Harpie's Call", 90), "Harpie's Call costs 90")
ok(
    text == 'Add up to 3 random "Harpie Lady" from your Deck to your starting hand.',
    text,
)
lua = approved_relic_effects.effect("approved_harpies_call")
ok(
    "c:IsCode(76812113)" in lua
    and "RandomSelect(0,math.min(3,#g))" in lua
    and "EVENT_STARTUP" in lua,
    'its script adds up to 3 random "Harpie Lady"',
)
test = archetype_relics.member_test("harpies_call", {"pool": [], "artifacts": []})
names = lambda *n: [g.BY_NAME[x] for x in n]
ok(
    all(
        test(c)
        for c in names(
            "Harpie Lady",
            "Harpie Lady 1",
            "Harpie Lady 2",
            "Harpie Lady 3",
            "Cyber Harpie Lady",
        )
    ),
    'cards treated as "Harpie Lady" count',
)
ok(
    not any(
        test(c)
        for c in names(
            "Harpie Lady Sisters", "Harpie's Pet Dragon", "Harpie's Feather Duster"
        )
    ),
    "Harpie Lady Sisters and other Harpie cards do not",
)
ok(
    not archetype_relics.has_member(
        "harpies_call", {"pool": [g.BY_NAME["Vorse Raider"]["id"]], "artifacts": []}
    ),
    'not offered before the card pool holds a "Harpie Lady"',
)
ok(
    archetype_relics.has_member(
        "harpies_call", {"pool": [g.BY_NAME["Harpie Lady 2"]["id"]], "artifacts": []}
    ),
    "offered once it does",
)
ok(
    "harpies_call" in shop_rewards.category_relics("harpie"),
    "the Harpie shop category favours it",
)
theme = [
    members
    for parts, members in relic_affinity.theme_groups().values()
    if "harpies_call" in members
]
ok(
    theme and "harpie_feather" in theme[0],
    "Harpie's Call shares the Harpie theme with Harpie Feather",
)
lists = json.loads((ROOT / "data/relic-theme-cards.json").read_text(encoding="utf8"))
ok(
    sorted(lists.get("harpies_call", []))
    == sorted(c["id"] for c in g.CARDS if test(c)),
    "the build wrote its card list",
)
# Weighted by the Deck's Harpie Ladies like the other card-theme relics.
deck = lambda *ids: {
    "pool": list(ids),
    "selected": list(range(len(ids))),
    "artifacts": [],
}
harpies = deck(
    *[g.BY_NAME["Harpie Lady"]["id"]] * 6, *[g.BY_NAME["Vorse Raider"]["id"]] * 20
)
ok(
    relic_affinity.details(["harpies_call"], harpies)["harpies_call"][1] >= 6,
    "a Harpie Lady Deck counts its Harpie Ladies for it",
)

# The Nest: three pieces; the two old ones alone no longer fuse.
ok(
    relic_fusions.RECIPES["harpie_nest"]
    == ("harpie_feather", "harpies_of_a_feather", "harpies_call"),
    "the Nest takes Harpie's Call as a third piece",
)
run = {"artifacts": ["harpie_feather", "harpies_of_a_feather"]}
ok(
    relic_fusions.fuse(run) == [] and "harpie_nest" not in run["artifacts"],
    "two pieces do not fuse any more",
)
run["artifacts"].append("harpies_call")
made = relic_fusions.fuse(run)
ok(
    [m["relic"] for m in made] == ["harpie_nest"]
    and run["artifacts"] == ["harpie_nest"],
    "all three fuse and are used up",
)
nest = content.ARTIFACTS["harpie_nest"]
ok(
    nest[2].startswith(
        'Add up to 3 random "Harpie Lady" from your Deck to your starting hand. At the start of the Duel: Special Summon 1 "Harpie\'s Pet Dragon" from your Deck in Attack Position. Your Harpie monsters gain 800 ATK.'
    ),
    nest[2],
)
ok(
    nest[1]
    == sum(content.ARTIFACTS[p][1] for p in relic_fusions.RECIPES["harpie_nest"]),
    "its value is its three pieces",
)
ok(
    not any(w in nest[2] for w in ("Feather", "Call", "Harpies of a")),
    "the Nest text names none of its pieces",
)
lua = relic_fusions.effect("fused_harpie_nest")
ok(
    "c:IsCode(76812113)" in lua
    and "c:IsCode(52040216)" in lua
    and "POS_FACEUP_ATTACK" in lua
    and "EFFECT_DESTROY_REPLACE" in lua,
    "its script: the Harpie Ladies, the Pet Dragon and the protection",
)
ok(
    not __import__("approved_relics").has(
        {"artifacts": ["harpie_nest"]}, "harpies_call"
    ),
    "the piece itself is gone (the Nest carries its effect)",
)

# Translations: name, texts and the Nest in all 8 languages.
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    for key in ("Harpie's Call", text, nest[2]):
        ok(key in table, (lang, key[:40]))

# 4. Berserker's Pact: half the weight of an ordinary shadow relic in every offer.
ok(
    archetype_relics.RARITY["cursed_berserkers_pact"] == 0.5,
    "Berserker's Pact RARITY .5",
)
plain = {
    "artifacts": [],
    "pool": [g.BY_NAME["Vorse Raider"]["id"]] * 30,
    "challenge_level": 0,
}
w = archetype_relics.offer_weights(
    ["cursed_berserkers_pact", "cursed_blood_toll"], plain
)
ok(abs(w["cursed_berserkers_pact"][0] - 0.5 * w["cursed_blood_toll"][0]) < 1e-9, w)
hits = sum(
    archetype_relics.sample(
        ["cursed_berserkers_pact", "cursed_blood_toll"], 1, plain, random.Random(i)
    )
    == ["cursed_berserkers_pact"]
    for i in range(3000)
)
ok(
    800 < hits < 1200,
    f"Berserker's Pact is picked about 1 time in 3 against one ordinary shadow relic ({hits}/3000)",
)

# 5. Twin-Barrel Dragon in Bandit Keith's pack.
TWIN = g.BY_NAME["Twin-Barrel Dragon"]["id"]
keith = content.PACK_BY_ID["DRAFT-BANDIT-KEITH"]
ok(
    TWIN in keith["common"]
    and TWIN not in keith["rare"]
    and TWIN not in keith.get("rare_display", []),
    "Twin-Barrel Dragon is in the common pool",
)
ok(
    keith["rarities"][str(TWIN)] == ["Common"],
    "as a Common, like in every other pack that has it",
)
# Added beside the 55 commons, nothing replaced (56 + 35). His pack was reworked on 2026-12-13 (Fiendish Engine loadout,
# token cards, a few staples in, weak off-theme cards out: tests/game/test_keith_metalmorph.py), so the counts are that pack's.
ok(
    len(keith["common"]) == 64 and len(keith["rare"]) == 37,
    "Twin-Barrel Dragon stays a Common through the Dec 13 rework",
)
ok(
    all(
        TWIN not in v
        for v in json.loads(
            (ROOT / "data/character-signatures.json").read_text(encoding="utf8")
        ).values()
        if isinstance(v, list)
    )
    and "Twin-Barrel Dragon"
    not in (ROOT / "data/character-signatures.json").read_text(encoding="utf8"),
    "not a signature card",
)
print(f"PASS decisions dec1: {checks} checks")
