"""Fusion Gate's Dec 13 rework and Fusion Weapon's removal (user, 2026-12-13): Fusion Gate = Fusion Chamber + Fusion Time +
Fusion Dividend (290, the sum of its pieces), its new text in all 10 languages and its script carrying the +500 ATK and the
any-material wrap; Fusion Weapon (fusion_insignia) is retired (old saves still load it) and offered nowhere: shop
categories, Draft, choice relics, hidden loadout relics, Deck weighting, random relic picks. Duel rules:
android/test_fusion_gate_dec13.mjs."""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import choice_relics
import draft_relics
import relic_affinity
import relic_fusions as rf
import shop_rewards as s
import storage
from content import ARTIFACTS, PLAYABLE_IDS, RETIRED_ARTIFACTS

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


PIECES = ("fusion_chamber", "fusion_time", "machine_foundry")
ok(rf.RECIPES["fusion_gate"] == PIECES, rf.RECIPES["fusion_gate"])
ok(
    ARTIFACTS["fusion_gate"][1] == sum(ARTIFACTS[p][1] for p in PIECES) == 290,
    ARTIFACTS["fusion_gate"],
)
text = ARTIFACTS["fusion_gate"][2]
ok(
    text.startswith(
        "Fusion Monsters you control gain 500 ATK. Any monster can be used as any Fusion Material for your Fusion Summons."
    ),
    text,
)
script = rf.effect("fused_fusion_gate")
ok(
    "EFFECT_UPDATE_ATTACK" in script
    and "ConditionFilterMix" in script
    and "SelectMixRep" in script,
    "script",
)
for lang in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"):
    table = json.loads(
        (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf-8-sig")
    )
    ok(text in table and "500" in table[text], (lang, "Fusion Gate text"))
# Fusion Weapon: retired, so a save that owns it still has its definition, but nothing offers it.
W = "fusion_insignia"
ok(W in RETIRED_ARTIFACTS and W in ARTIFACTS, "retired, definition kept for old saves")
ok(not any(W in pieces for pieces in rf.RECIPES.values()), "in no recipe")
ok(W not in set().union(*s.CATEGORY_RELICS.values()), "no shop category")
ok(
    not any(W in tier for tiers in s.CATEGORY_TIERS.values() for tier in tiers),
    "no category tier",
)
ok(W not in draft_relics.eligible(), "not in Draft")
loadouts = json.loads(
    (ROOT / "data/loadout-relics.json").read_text(encoding="utf-8-sig")
)
ok(
    not any(W in v for v in loadouts.values() if isinstance(v, list)),
    "no hidden loadout relic",
)
ok(
    W not in relic_affinity.__dict__.get("THEMES", {})
    and "'fusion_insignia'"
    not in (ROOT / "game/relic_affinity.py").read_text(encoding="utf-8"),
    "no Deck weighting",
)
(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="fusion-gate-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    rng = random.Random(13)
    for _ in range(40):
        run = g.new_run(0, rng)
        run.update(stage="shop", round=1, gold=5000)
        g.restock(run, rng)
        ok(
            not any(
                i.get("kind") == "artifact" and i.get("id") == W for i in run["shop"]
            ),
            "never in a shop",
        )
    run = g.new_run(0, rng)
    run.update(stage="shop", round=1, gold=5000, artifacts=list(PIECES[:-1]))
    g.restock(run, rng)
    run["shop"].append(dict(kind="artifact", id=PIECES[-1], price=10, sold=False))
    g.buy(run, len(run["shop"]) - 1, rng)
    ok(W not in choice_relics.relic_pool(run), "never a Relic Picker choice")
    ok(
        "fusion_gate" in run["artifacts"] and not set(PIECES) & set(run["artifacts"]),
        run["artifacts"],
    )
print(
    f"PASS Fusion Gate Dec 13: 3-piece recipe, price 290, new text in 10 languages, Fusion Weapon retired and offered nowhere ({checks} checks)"
)
