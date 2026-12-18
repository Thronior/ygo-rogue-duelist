"""The user's second batch of relic picks of 2026-12-09 (relics_dec9b.py) outside the duel: 12 relics, 5 shadow relics and 6
fused relics at the user's prices, each recipe fuses in the shop, no new relic reuses another relic's card art, each has a duel
script (except the shop and coin relics), all 9 translations, a shop category (SECRET) and a Deck theme; Set It Up and Lucky
Loot's card choices, Speed Duelist's coin factor, Structured Approach's Deck chance and the Draft pool. Duel rules:
android/test_relics_dec9b.mjs."""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import approved_relics as ar
import artifact_effects
import campaign as g
import draft_relics
import relic_affinity as ra
import relic_fusions as rf
import relics_dec9b as d
import shop_rewards as s
import storage
from content import ART_INFO, ARTIFACTS, PLAYABLE_IDS

RELICS = {
    "substitution_jutsu": 95,
    "feral_instinct": 90,
    "territory": 90,
    "court_audience": 90,
    "crump_card": 120,
    "tainted_goddess_blessing": 120,
    "resupply": 110,
    "structured_approach": 90,
    "silent_rite": 100,
    "ritual_archive": 90,
    "divine_knowledge": 150,
    "blessing_of_mars": 100,
}
SHADOW = [
    "cursed_sands_of_time",
    "cursed_barbarians_rage",
    "cursed_heartstrings",
    "cursed_set_it_up",
    "cursed_speed_duelist",
]
NEW = {
    "apex_predator": ("fang", "territory"),
    "oblivion_fusion_destruction": ("soul_fusion", "fusion_chamber", "fusion_time"),
    "unbound_rite": ("silent_rite", "ritual_archive"),
    "overwhelming_power": ("titans_charge", "boss_monster", "dragon_lords_decree"),
    "lucky_loot": ("satchel", "cursed_collectors_burden", "carbon_copy"),
    "agents_of_heaven": ("divine_knowledge", "blessing_of_mars"),
}
NO_SCRIPT = {"resupply", "structured_approach", "cursed_speed_duelist", "lucky_loot"}

# 1. Relics, prices, recipes and scripts.
for key, price in RELICS.items():
    assert key in ARTIFACTS and ARTIFACTS[key][1] == price, (key, ARTIFACTS.get(key))
for key in [*RELICS, *SHADOW]:
    assert key in ARTIFACTS, key
    assert bool(artifact_effects.effect(ART_INFO[key]["effect"], 0)) == (
        key not in NO_SCRIPT
    ), key
assert set(SHADOW) <= set(ar.CURSED_IDS), set(SHADOW) - set(ar.CURSED_IDS)
assert {k: rf.RECIPES[k] for k in NEW} == NEW, "the recipes the user picked"
assert set(NEW) == set(d.FUSED_KEYS)
for key, pieces in NEW.items():
    assert key in ARTIFACTS and ARTIFACTS[key][1] == sum(
        ARTIFACTS[p][1] for p in pieces
    ), key
    assert bool(rf.effect("fused_" + key)) == (key not in NO_SCRIPT), key
assert (
    "Sanctuary in the Sky" in ARTIFACTS["blessing_of_mars"][2]
    and "other than" in ARTIFACTS["blessing_of_mars"][2]
)

# 2. Art: every new relic has its crop, and no other relic shows the same card.
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf-8"))
if all(k in web["artifactInfo"] for k in [*RELICS, *SHADOW, *NEW]):
    name_to_id = {c["name"]: str(c["id"]) for c in web["cards"]}

    def card(art):
        art = str(art)
        return name_to_id.get(art[:-4], art) if art.endswith(".png") else art

    mine = {k: card(web["artifactInfo"][k]["art"]) for k in [*RELICS, *SHADOW, *NEW]}
    for key, art in mine.items():
        assert (ROOT / "android/web/assets/relics" / (art + ".jpg")).is_file() or (
            ROOT / "android/web/assets/relics" / str(web["artifactInfo"][key]["art"])
        ).is_file(), (key, art)
    assert len(set(mine.values())) == len(mine), "each new relic has its own art"
    others = {
        card(v["art"]): k for k, v in web["artifactInfo"].items() if k not in mine
    }
    clash = {k: others[a] for k, a in mine.items() if a in others}
    assert not clash, f"art already used by {clash}"
else:
    print("(web content not synced yet: art check skipped)")

# 3. Translations, shop categories, Deck themes and the Draft pool.
for lang in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh", "ar"):
    table = json.loads(
        (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf-8-sig")
    )
    for key in [*RELICS, *SHADOW, *NEW]:
        name, _, text = ARTIFACTS[key]
        assert name in table, (lang, key, "name")
        for part in d.CURSED_PARTS.get(key, (" ".join(text.split()),)):
            assert part in table, (
                lang,
                key,
                part,
            )  # line breaks read as spaces (i18n.js)
mapped = set().union(*s.CATEGORY_RELICS.values())
regular = set(RELICS) - {"resupply", "structured_approach"}
assert regular <= mapped, regular - mapped
assert not set(NEW) & mapped, "fused relics are never shop offers"
assert (
    s.category_tiers("ritual")["silent_rite"] == "strong"
    and s.category_tiers("Beast")["territory"] == "strong"
)
# Crump Card has no Deck theme: no card tag marks bounce (Returning Tide and Riptide have none either).
assert regular - {"crump_card"} <= set(ra.RULES), regular - set(ra.RULES)
pool = {
    x["key"]
    for x in json.loads(
        (ROOT / "multiplayer/cloudflare/draft-relics.json").read_text(encoding="utf8")
    )
}
assert {x["key"] for x in draft_relics.offers()} == pool, "draft-relics.json is current"
assert (
    not {"cursed_set_it_up", "cursed_speed_duelist", "resupply", "structured_approach"}
    & pool
)

# 4. Speed Duelist: x2 by turn 8, x0.5 after turn 12, one turn more going second.
metrics = lambda n: [dict(kind="duel_metrics", turns=n)]
assert [d.speed_factor({}, metrics(n)) for n in (5, 8, 9, 12, 13)] == [2, 2, 1, 1, 0.5]
assert [d.speed_factor({"first_player": 1}, metrics(n)) for n in (9, 10, 13, 14)] == [
    2,
    1,
    1,
    0.5,
]

# 5. Buying the last piece fuses each set; Set It Up and Lucky Loot choices; Structured Approach's Deck chance.
(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="relics-dec9b-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    rng = random.Random(9)
    for key, pieces in NEW.items():
        run = g.new_run(0, rng)
        run.update(stage="shop", round=1, gold=5000, artifacts=list(pieces[:-1]))
        g.restock(run, rng)
        run["shop"].append(dict(kind="artifact", id=pieces[-1], price=10, sold=False))
        g.buy(run, len(run["shop"]) - 1, rng)
        assert key in run["artifacts"] and not set(pieces) & set(run["artifacts"]), (
            key,
            run["artifacts"],
        )
    run = g.new_run(0, rng)
    run["artifacts"] = ["cursed_set_it_up"]
    waiting = d.pending_choice(run)
    deck = {run["pool"][i] for i in run["selected"]}
    assert waiting["kind"] == "set_it_up" and set(waiting["cards"]) == deck, waiting
    d.choose(run, {"kind": "set_it_up", "card": waiting["cards"][0]})
    assert d.pending_choice(run) is None and run["set_it_up_cards"] == [
        waiting["cards"][0]
    ]
    try:
        d.choose(run, {"kind": "set_it_up", "card": waiting["cards"][0]})
        raise AssertionError("a second choice")
    except ValueError:
        pass
    run = g.new_run(0, rng)
    run["artifacts"] = ["lucky_loot"]
    size = len(run["pool"])
    d.after_victory(run, [89631139, 89631139, 46986414], False, False)
    assert d.pending_choice(run) == {
        "kind": "lucky_loot",
        "cards": [46986414, 89631139],
        "left": 1,
    }
    try:
        d.choose(run, {"kind": "lucky_loot", "card": 12345})
        raise AssertionError("a card that was not shown")
    except ValueError:
        pass
    d.choose(run, {"kind": "lucky_loot", "card": 89631139})
    assert (
        len(run["pool"]) == size + 3
        and run["pool"][-3:] == [89631139] * 3
        and d.pending_choice(run) is None
    )
    d.after_victory(run, [89631139], True, False)
    assert d.pending_choice(run) is None, "not with Copycat"
    decks = {}
    for owned in ([], ["structured_approach"]):
        n = 0
        for i in range(60):
            run = g.new_run(0, random.Random(i))
            run.update(
                stage="shop",
                round=1,
                gold=5000,
                artifacts=list(owned),
                gold_leaving_shop=0,
            )
            g.restock(run, random.Random(1000 + i))
            n += any(x.get("kind") in ("preconstructed", "deck") for x in run["shop"])
        decks[bool(owned)] = n
    assert decks[True] >= 6 and decks[True] > decks[False], decks
print(
    "PASS Dec 9 second batch: 12 relics, 5 shadow relics, 6 recipes fuse, prices, art, scripts, 9 languages, categories, themes, Draft pool, card choices, Speed Duelist, Structured Approach"
)
