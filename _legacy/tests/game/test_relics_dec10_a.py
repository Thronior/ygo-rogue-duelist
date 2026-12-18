"""Campaign side of three Dec 11 fused relic picks (relics_dec10_a.py): Retribution Ward's 7 coins per LP loss and halved
battle damage taken (battle rules + Nutrient Z's scale), Royal Guard's 2 lifted curses, and each one's duel script.
Duel rules in the real core: android/test_relics_dec10_a.mjs."""

import random
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import content as c
import passives
import relic_fusions as rf
import storage
from approved_relic_effects import battle_damage_scale, battle_rules

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="relics-dec10-a-"))
g.SAVE = storage.ROOT / "run.json"
profile = storage.profile()
profile["unlocked"] = list(c.PLAYABLE_IDS)
storage.write(storage.ROOT / "profile.json", profile)
base = {"curses": [], "challenge_level": 0, "character": 0}

# 1. Every one has a duel script that passives.py turns into Lua.
for key in ("retribution_ward", "royal_guard", "spell_ambush"):
    assert rf.effect("fused_" + key), key
    lua = passives.script(dict(base, artifacts=[key]), telemetry=False)
    assert lua != passives.script(dict(base, artifacts=[]), telemetry=False), key

# 2. Retribution Ward: 7 coins per LP loss (No Pain No Gain pays 5), nothing without a loss, nothing in challenge level -1.
run = {
    "artifacts": ["retribution_ward"],
    "curses": [],
    "gold": 0,
    "lp": 4000,
    "round": 1,
    "selected": [],
    "pool": [],
    "character": 0,
    "challenge_level": 0,
    "guaranteed": [],
}
tally = g.rewards(
    run, [{"kind": "lp_lost"}] * 3 + [{"kind": "recover", "amount": 500}]
)[0]
assert tally.get("Retribution Ward") == 21 and "No Pain No Gain" not in tally, tally
assert "Retribution Ward" not in g.rewards(run, [{"kind": "recover", "amount": 500}])[0]
assert (
    "Retribution Ward"
    not in g.rewards({**run, "artifacts": ["no_pain_no_gain"]}, [{"kind": "lp_lost"}])[
        0
    ]
)

# 3. It halves the battle damage you take, not the battle damage your opponent takes (Defense Proficiency halves both).
assert battle_damage_scale({"artifacts": ["retribution_ward"], "curses": []}) == (
    0.5,
    1,
)
assert battle_damage_scale(
    {"artifacts": ["cursed_defense_proficiency"], "curses": []}
) == (0.5, 0.5)
rules = battle_rules({"artifacts": ["retribution_ward"], "curses": []})
assert "EVENT_PRE_BATTLE_DAMAGE" in rules and "(ep==0 and 0.5 or 1.0)" in rules, rules
assert battle_rules({"artifacts": [], "curses": []}) == ""

# 4. Royal Guard lifts 2 random curses for the duel (Protection Charm lifts 1), never with Relic Seal, and only 1 if that is
# all there is.
FILLER = [
    n
    for n in (
        "Blue-Eyes White Dragon",
        "Dark Magician",
        "Celtic Guardian",
        "Mystical Elf",
        "Feral Imp",
        "Giant Soldier of Stone",
        "Gaia The Fierce Knight",
        "Summoned Skull",
        "Curse of Dragon",
        "Baby Dragon",
        "Kuriboh",
        "Silver Fang",
    )
    if n in g.BY_NAME
]


def boss(artifacts, curses, seed=7):
    # The boss of loop 0 round n*BOSS_EVERY draws n curses (up to 3), so the route's own n curses are kept.
    r = g.new_run(1, random.Random(seed))
    r.update(stage="shop", round=c.BOSS_EVERY * len(curses) - 1, challenge_level=0)
    r["pool"] += [g.BY_NAME[n]["id"] for n in FILLER for _ in range(3)]
    g.auto_deck(r)
    r["artifacts"] = list(artifacts)
    r.pop("cursed_offer", None)
    g.routes(r)
    r["opponent"] = (
        r["routes"][0] if isinstance(r["routes"][0], int) else r["routes"][0]["id"]
    )
    r["route_curses"][str(r["opponent"])] = list(curses)
    g.prepare_duel(r, random.Random(seed))
    return r


THREE = ("frailty", "relic_mirror", "exposed")
plain = boss([], THREE)
assert set(THREE) <= set(plain["duel_curses"]), plain["duel_curses"]
r = boss(["royal_guard"], THREE)
assert len(r["guarded_curses"]) == 2 and set(r["guarded_curses"]) <= set(THREE), r.get(
    "guarded_curses"
)
assert (
    not set(r["guarded_curses"]) & set(r["duel_curses"])
    and len(r["duel_curses"]) == len(plain["duel_curses"]) - 2
), r["duel_curses"]
one = boss(["royal_guard"], ("frailty",))
assert one["guarded_curses"] == ["frailty"] and "frailty" not in one["duel_curses"]
sealed = boss(["royal_guard"], ("relic_seal", "frailty"))
assert "guarded_curses" not in sealed and "frailty" in sealed["duel_curses"], (
    "Relic Seal stops it"
)
both = boss(["royal_guard", "protection_charm"], THREE)
assert (
    len(both["guarded_curses"]) == 2
    and both["charmed_curse"] not in both["guarded_curses"]
    and not set(THREE) & set(both["duel_curses"])
)
assert "guarded_curses" not in boss([], THREE)

print(
    "PASS Dec 11 fused relics A: Retribution Ward, Royal Guard, Spell Ambush (campaign)"
)
