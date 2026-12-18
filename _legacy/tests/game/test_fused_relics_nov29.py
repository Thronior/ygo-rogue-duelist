"""The Nov 29 fused relics outside the duel (user, 2026-11-29): each recipe fuses in the shop, XxOverkillstreak420xX pays a
random 20-100 coins per full 1,000 of overkill, Ocean Dominion keeps Umi cards weighted in the shop (unannounced), and every
fused relic has its art, a duel script and all 8 translations. Duel rules: android/test_fused_relics_nov29.mjs.
"""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import approved_relics as ar
import archetype_relics
import campaign as g
import relic_fusions as rf
import storage
from content import ART_INFO, ARTIFACTS, PLAYABLE_IDS

NEW = {
    "grimoire_of_greed": ("eye", "cursed_mulligans_offer"),
    "machine_kings_coating": ("gear", "machine_duplication", "metal_coating"),
    "living_monolith": ("stone", "restless_stone", "jar_of_echoes"),
    "storm_conduit": ("storm_core", "overcharge"),
    "eye_of_the_typhoon": ("mind_reader", "typhoon"),
    "rallying_banner": ("village_banner", "desperate", "twin_banner"),
    "overkill_streak": ("bounty_list", "overkill_bounty"),
    "duelist_kingdom_rules": (
        "cursed_anime_rule_3",
        "terraforming_relic",
        "field_amplifier",
    ),
    "ocean_dominion": ("shell", "ocean_relic"),
    "labyrinth_bastion": ("cursed_shield_bash", "patient_guardian", "anime_rule"),
    "vampires_feast": ("healing_echo", "cursed_vampiric_contact", "scarab"),
}
assert {k: rf.RECIPES[k] for k in NEW} == NEW, "the recipes the user picked"
for key, pieces in NEW.items():
    assert key in ARTIFACTS and ARTIFACTS[key][1] == sum(
        ARTIFACTS[p][1] for p in pieces
    ), key
    assert rf.effect("fused_" + key) is not None, key
    # Every piece is only in this set, so finishing it never takes a piece another set still needs. The user's Dec 9 sets
    # (relics_dec9.py) were picked later and may share a piece (Wildfire takes Storm Conduit's Lightning Fire), and so may the
    # Dec 10/11 ones (Destiny Draw takes Millennium Eye; user: "it's ok if one relic has 2 possible fusions").
    for p in pieces:
        assert [
            k
            for k, v in rf.RECIPES.items()
            if p in v and k not in rf.DEC9_KEYS | rf.DEC9B_KEYS | rf.DEC10_KEYS
        ] == [key], p
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf-8"))
for key in NEW:
    art = str(web["artifactInfo"][key]["art"])
    assert (
        ROOT
        / "android/web/assets/relics"
        / (art if art.endswith(".png") else art + ".jpg")
    ).is_file(), (key, art)
    assert key in web["fusedRelics"], key
assert web["artifactInfo"]["grimoire_of_greed"]["art"] == "Grimoire of Greed.png", (
    "Saryuja Skull Dread art"
)
for lang in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh"):
    table = json.loads(
        (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf-8-sig")
    )
    for key in NEW:
        name, _, text = ARTIFACTS[key]
        assert name in table and " ".join(text.split()) in table, (
            lang,
            key,
        )  # the screen reads line breaks as spaces (i18n.js)

(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="fusions-nov29-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    rng = random.Random(29)
    # Buying the last piece fuses each set and uses the pieces up (shadow relics leave the shadow list too).
    for key, pieces in NEW.items():
        run = g.new_run(0, rng)
        run.update(stage="shop", round=1, gold=5000, artifacts=list(pieces[:-1]))
        run["cursed_artifacts"] = [p for p in pieces if p.startswith("cursed_")]
        g.restock(run, rng)
        run["shop"].append(dict(kind="artifact", id=pieces[-1], price=10, sold=False))
        g.buy(run, len(run["shop"]) - 1, rng)
        assert key in run["artifacts"] and not set(pieces) & set(run["artifacts"]), (
            key,
            run["artifacts"],
        )
        assert not set(pieces) & set(run.get("cursed_artifacts", [])), key

    # XxOverkillstreak420xX: 2,999 overkill is 2 rolls of 20-100; under 1,000 pays nothing.
    run = {"artifacts": ["overkill_streak"]}
    random.seed(5)
    paid = [
        ar.rewards(run, [{"kind": "overkill", "amount": 2999}], False)[
            "XxOverkillstreak420xX"
        ]
        for _ in range(300)
    ]
    assert min(paid) >= 40 and max(paid) <= 200 and len(set(paid)) > 20, (
        min(paid),
        max(paid),
    )
    assert "XxOverkillstreak420xX" not in ar.rewards(
        run, [{"kind": "overkill", "amount": 999}], False
    )

    # Ocean Dominion: Umi cards weigh x4 in general stock, like the other fused bonus-stock relics.
    umi, ox = g.BY_NAME["Umi"], g.BY_NAME["Battle Ox"]
    boost = archetype_relics.fused_stock_boost(
        {}, [umi, ox], {"artifacts": ["ocean_dominion"], "pool": []}
    )
    assert (
        boost.get(umi["id"]) == archetype_relics.FUSED_STOCK_BOOST
        and ox["id"] not in boost
    ), boost
print(
    "PASS Nov 29 fused relics: 11 recipes fuse, prices, art, scripts, 8 languages, overkill coins, Ocean Dominion Umi weight"
)
