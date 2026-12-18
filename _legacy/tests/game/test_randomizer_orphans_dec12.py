"""Randomized cards reported on Discord, 2026-12-12 (the dev answered "will fix" / "gotta fix that"):

1. "Protector of the Sanctuary": "If this card is sent from the field to the GY: This card gains 300 ATK for each card
   destroyed by this effect." Nothing is destroyed, and the card has left the field.
2. "Toon Table of Contents": "During the End Phase of this turn, destroy it." There is no "it".
3. "Autonomous Action Unit": a Normal Spell whose whole effect was "Return this card to your hand." It went to the GY and
   did nothing.
All three are riders of real cards' effects dealt without the action they follow. randomizer._text_problem now refuses them,
so a new deal tries again. Cards already dealt keep their text.
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import randomizer as R

checks = 0
P = lambda acts, conds=(): {
    "conds": list(conds),
    "costs": [],
    "acts": acts,
    "limits": [],
    "others": [],
}
text = lambda parts, slot: R.effect_text({"slot": slot, "name": "X", "parts": parts})


def refused(parts, slot, reason):
    global checks
    why = R._text_problem(parts, slot)
    assert why and reason in why, (text(parts, slot), why)
    checks += 1


def not_for(parts, slot, reason):
    global checks
    why = R._text_problem(parts, slot) or ""
    assert reason not in why, (text(parts, slot), why)
    checks += 1


sent = next(
    k
    for k, v in R.CONDS.items()
    if v.get("kind") == "event"
    and v.get("text", "").startswith("If this card is sent from the field to the GY")
)
fire = "your_faceup_fire_destroyed"
# 1. Protector of the Sanctuary
refused(
    P([{"k": "self_atk_per_destroyed", "n": 300}], [{"k": sent}]),
    "m_main",
    "destroyed by this effect",
)
refused(
    P([{"k": "self_atk_per_destroyed", "n": 300}], [{"k": fire}]),
    "m_main",
    "destroyed by this effect",
)  # "is destroyed" in the timing is not an action
not_for(
    P([{"k": "destroy_weak"}, {"k": "self_atk_per_destroyed", "n": 300}]),
    "m_main",
    "destroyed by this effect",
)
# 2. Toon Table of Contents
refused(P([{"k": "destroy_target_end_phase"}]), "s_normal", "destroy it")
# 3. Autonomous Action Unit
refused(P([{"k": "self_gy_to_hand"}]), "s_normal", "only returns this card")
not_for(
    P([{"k": "destroy_weak"}, {"k": "self_gy_to_hand"}]),
    "s_normal",
    "only returns this card",
)

# Dealing still works, and no dealt card carries these texts.
bad, dealt = [], 0
for seed in range(40):
    for c in R.make_cards(seed, [("spell", "Normal")] * 8 + [("monster", None)] * 8):
        t = str(c.get("desc") or "")
        assert t, c.get("name")
        dealt += 1
        if (
            "destroyed by this effect" in t
            and not __import__("re").search(
                r"(?i)\bdestroy\b", t.split("destroyed by this effect")[0]
            )
            or t.strip() == "Return this card to your hand."
            or t.startswith("During the End Phase of this turn, destroy it")
        ):
            bad.append((seed, c.get("name"), t))
assert dealt >= 600 and not bad, (dealt, bad[:3])
checks += 1
print(
    f'PASS randomizer orphans dec12 ({checks} checks): no "destroyed by this effect" without a destroy, no lone "destroy it", no Spell that only returns itself'
)
