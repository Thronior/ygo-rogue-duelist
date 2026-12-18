"""The user's relic picks of 2026-12-09 (relics_dec9.py) outside the duel: the 8 relics and 10 fused relics exist at the
user's prices, each recipe fuses in the shop, no new relic reuses another relic's card art (a cutout counts too), each has a
duel script, all 9 translations, a shop category (SECRET) and a Deck theme. Duel rules: android/test_relics_dec9.mjs.
"""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import artifact_effects
import campaign as g
import relic_affinity as ra
import relic_fusions as rf
import relics_dec9 as d
import shop_rewards as s
import storage
from content import ART_INFO, ARTIFACTS, PLAYABLE_IDS

RELICS = {
    "infernal_tithe": 90,
    "infernal_recruiter": 70,
    "vanguard_call": 100,
    "inherited_blade": 80,
    "funeral_pyre": 90,
    "riptide": 60,
    "tailwind": 90,
    "bedrock": 85,
}
NEW = {
    "dark_rulers_court": ("horn", "infernal_tithe", "infernal_recruiter"),
    "banner_of_the_vanguard": ("blade", "vanguard_call"),
    "legacy_of_the_sword": ("armory_aid", "ultimate_armory", "inherited_blade"),
    "heavenly_court": ("halo", "sanctuary_hymn", "herald_of_heaven"),
    "dimensional_sovereign": ("exile_standard", "omni_banishment", "ghost_destruction"),
    "inferno_crown": ("ember", "funeral_pyre"),
    "maelstrom": ("tide", "riptide"),
    "cyclone_crown": ("gale", "tailwind"),
    "gaias_bulwark": ("earth", "bedrock", "cursed_barbarians_rage"),
    "wildfire": ("storm_core", "ember"),
}

# 1. Relics, prices and recipes.
for key, price in RELICS.items():
    assert key in ARTIFACTS and ARTIFACTS[key][1] == price, (key, ARTIFACTS.get(key))
    assert artifact_effects.effect(ART_INFO[key]["effect"], 0), key
assert {k: rf.RECIPES[k] for k in NEW} == NEW, "the recipes the user picked"
assert set(NEW) == set(d.FUSED_KEYS)
for key, pieces in NEW.items():
    assert key in ARTIFACTS and ARTIFACTS[key][1] == sum(
        ARTIFACTS[p][1] for p in pieces
    ), key
    assert rf.effect("fused_" + key), key
assert (
    ARTIFACTS["dark_rulers_court"][1] == 230
    and ARTIFACTS["legacy_of_the_sword"][1] == 280
)

# 2. Art: every new relic has its crop, and no other relic shows the same card, as a crop or as a cutout (a .png named
# after the card).
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf-8"))
name_to_id = {c["name"]: str(c["id"]) for c in web["cards"]}


def card(art):
    art = str(art)
    return name_to_id.get(art[:-4], art) if art.endswith(".png") else art


mine = {k: str(web["artifactInfo"][k]["art"]) for k in [*RELICS, *NEW]}
for key, art in mine.items():
    assert (
        ROOT
        / "android/web/assets/relics"
        / (art if art.endswith(".png") else art + ".jpg")
    ).is_file(), (
        key,
        art,
    )  # Deds' cutouts (Dec 10) are .png
assert len(set(mine.values())) == len(mine), "each new relic has its own art"
others = {card(v["art"]): k for k, v in web["artifactInfo"].items() if k not in mine}
clash = {k: others[a] for k, a in mine.items() if a in others}
assert not clash, f"art already used by {clash}"

# 3. Translations, shop categories and Deck themes.
for lang in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh", "ar"):
    table = json.loads(
        (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf-8-sig")
    )
    for key in mine:
        name, _, text = ARTIFACTS[key]
        assert name in table and " ".join(text.split()) in table, (
            lang,
            key,
        )  # the screen reads line breaks as spaces (i18n.js)
mapped = set().union(*s.CATEGORY_RELICS.values())
assert set(RELICS) <= mapped, set(RELICS) - mapped
assert not set(NEW) & mapped, "fused relics are never shop offers"
assert (
    s.category_tiers("Fiend")["infernal_tithe"] == "strong"
    and s.category_tiers("equip")["inherited_blade"] == "strong"
)
assert set(RELICS) <= set(ra.RULES), set(RELICS) - set(ra.RULES)

# 4. Buying the last piece fuses each set and uses the pieces up.
(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="relics-dec9-", dir=ROOT / "temp") as tmp:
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
print(
    "PASS Dec 9 relics: 8 relics, 10 recipes fuse, prices, unique art, scripts, 9 languages, shop categories, Deck themes"
)
