"""The user's Dec 10 and Dec 11 fused relic picks (relics_dec10.py) outside the duel: each recipe, priced at the sum of its
pieces (shadow relics count 0), fuses in the shop, has a duel script, its art is a card no other relic shows, all 9
translations, never a shop offer or in the Draft pool, and no player text names a piece (recipes are SECRET).
Duel rules: android/test_relics_dec10*.mjs; campaign rules of the Dec 11 picks: tools/test_relics_dec10_[abc].py.
"""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import draft_relics
import relic_fusions as rf
import relics_dec10 as d
import shop_rewards as s
import storage
from content import ART_INFO, ARTIFACTS, PLAYABLE_IDS

NEW = {k: pieces for k, _, _, _, pieces in d.FUSED}
assert (
    NEW["doomsday_clock"] == ("cursed_ominous_clock", "fire_extinguisher")
    and len(NEW) == 8
)

# 1. Recipe, price and script.
assert {k: rf.RECIPES[k] for k in NEW} == NEW and set(NEW) == set(d.FUSED_KEYS)
for key, pieces in NEW.items():
    assert key in rf.NEW_KEYS, key
    assert ARTIFACTS[key][1] == sum(ARTIFACTS[p][1] for p in pieces), (
        key,
        ARTIFACTS[key],
    )
    assert rf.effect("fused_" + key), key
    text = ARTIFACTS[key][2]
    assert not any(ARTIFACTS[p][0] in text for p in pieces), (
        "the text names a piece (recipes are secret)"
    )

assert ARTIFACTS["doomsday_clock"][1] == 110

# 2. Art: a card illustration no other relic uses.
custom = json.loads((ROOT / "data/relic-custom-art.json").read_text(encoding="utf-8"))
for key in NEW:
    if key in custom:
        continue  # a drawn cutout replaced the card art (Nori and Deds, Dec 14-15)
    art = ART_INFO[key]["art"]
    assert art in g.BY_NAME, (key, art)
    assert [k for k, v in ART_INFO.items() if v["art"] == art] == [key], (
        "art already used"
    )
    assert (ROOT / "assets/relics" / f"{g.BY_NAME[art]['id']}.jpg").is_file(), (
        "run tools/generate_art_crops.py"
    )

# 3. Translations; never a shop offer; never in Draft.
for lang in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh", "ar"):
    table = json.loads(
        (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf-8-sig")
    )
    for key in NEW:
        assert ARTIFACTS[key][0] in table and ARTIFACTS[key][2] in table, (lang, key)
assert not set(NEW) & set().union(*s.CATEGORY_RELICS.values()), (
    "fused relics are never shop offers"
)
assert not set(NEW) & set(draft_relics.eligible()), "fused relics are not in Draft"

# 4. Buying the last piece fuses the set, whichever piece comes last.
(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="relics-dec10-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    rng = random.Random(10)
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
        run["artifacts"] = list(pieces)
        rf.fuse(run)
        assert key in run["artifacts"] and not set(pieces) & set(run["artifacts"]), (
            key,
            run["artifacts"],
        )
print(
    f"PASS Dec 10/11 fused relics ({len(NEW)}): recipes, prices, script, art, 9 languages, not in shop or Draft, fuses in the shop"
)
