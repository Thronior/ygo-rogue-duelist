"""The user's Dec 13 fused relic (relics_dec13.py) outside the duel: Grandmaster's Scroll = Ninja Scroll + Substitution Jutsu,
priced at the sum of its pieces (155), fuses in the shop, has a duel script, its art is a card no other relic shows, all 10
translations, never a shop offer or in the Draft pool, keeps Ninja Scroll's card weighting (archetype_relics.FUSED_STOCK),
puts a Ninjitsu Art of Transformation in the duel Deck when it has none, and no player text names a piece (recipes are
SECRET). Duel rules: android/test_relics_dec13.mjs."""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import archetype_relics as ar
import campaign as g
import draft_relics
import relic_fusions as rf
import relics_dec13 as d
import shop_rewards as s
import storage
from content import ART_INFO, ARTIFACTS, PLAYABLE_IDS

NEW = {"grandmasters_scroll": ("ninja_scroll", "substitution_jutsu")}
checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


# 1. Recipe, price and script.
ok({k: rf.RECIPES[k] for k in NEW} == NEW and set(NEW) == set(d.FUSED_KEYS), "recipe")
for key, pieces in NEW.items():
    ok(key in rf.NEW_KEYS, key)
    ok(
        ARTIFACTS[key][1] == sum(ARTIFACTS[p][1] for p in pieces) == 155,
        (key, ARTIFACTS[key]),
    )
    ok(rf.effect("fused_" + key), key)
    text = ARTIFACTS[key][2]
    ok(
        not any(ARTIFACTS[p][0] in text for p in pieces),
        "the text names a piece (recipes are secret)",
    )
    ok(
        "Ninjitsu Art of Transformation" in text
        and "500 ATK/DEF" in text
        and "with a different name from your hand or GY in face-down Defense Position"
        in text,
        text,
    )
ok(
    g.BY_NAME["Ninjitsu Art of Transformation"]["id"] == d.TRANSFORMATION,
    "Transformation id",
)
ok(
    ar.FUSED_STOCK.get("grandmasters_scroll") == "ninja_scroll",
    "Ninja Scroll card weighting kept",
)

# 2. Art: a card illustration no other relic uses.
custom = json.loads((ROOT / "data/relic-custom-art.json").read_text(encoding="utf-8"))
for key in NEW:
    art = ART_INFO[key]["art"]
    ok(art in g.BY_NAME and key not in custom, (key, art))
    ok([k for k, v in ART_INFO.items() if v["art"] == art] == [key], "art already used")
    ok(
        (ROOT / "assets/relics" / f"{g.BY_NAME[art]['id']}.jpg").is_file(),
        "run tools/generate_art_crops.py",
    )

# 3. Translations; never a shop offer; never in Draft.
for lang in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"):
    table = json.loads(
        (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf-8-sig")
    )
    for key in NEW:
        ok(ARTIFACTS[key][0] in table and ARTIFACTS[key][2] in table, (lang, key))
ok(
    not set(NEW) & set().union(*s.CATEGORY_RELICS.values()),
    "fused relics are never shop offers",
)
ok(not set(NEW) & set(draft_relics.eligible()), "fused relics are not in Draft")

# 4. Buying the last piece fuses the set, whichever piece comes last; the duel Deck gets its Transformation.
(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="relics-dec13-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    rng = random.Random(13)
    for key, pieces in NEW.items():
        for order in (pieces, pieces[::-1]):
            run = g.new_run(0, rng)
            run.update(stage="shop", round=1, gold=5000, artifacts=list(order[:-1]))
            g.restock(run, rng)
            run["shop"].append(
                dict(kind="artifact", id=order[-1], price=10, sold=False)
            )
            g.buy(run, len(run["shop"]) - 1, rng)
            ok(
                key in run["artifacts"] and not set(pieces) & set(run["artifacts"]),
                (key, run["artifacts"]),
            )

    def deck(artifacts):
        run = g.new_run(0, random.Random(18))
        g.auto_deck(run)
        run["stage"] = "shop"
        run["artifacts"] = artifacts
        g.routes(run, random.Random(2))
        run["opponent"] = run["routes"][0]
        request = g.prepare_duel(run, random.Random(3))
        lua = max(
            (g.RUNTIME / "puzzles").glob("*.lua"), key=lambda f: f.stat().st_mtime
        ).read_text(encoding="utf-8")
        return [
            int(x)
            for x in __import__("re").findall(
                r"Debug\.AddCard\((\d+),0,0,LOCATION_DECK", lua
            )
        ]

    ok(
        d.TRANSFORMATION in deck(["grandmasters_scroll"]),
        "the duel Deck holds a Transformation",
    )
    ok(d.TRANSFORMATION not in deck([]), "without the relic the starter Deck has none")
print(
    f"PASS Dec 13 fused relic: Grandmaster's Scroll recipe, price 155, script, art, 10 languages, not in shop or Draft, fuses in the shop, starting Transformation in the Deck ({checks} checks)"
)
