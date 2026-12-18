"""Every relic that acts in a duel sends its relic hint, so the duel screen shows its picture each time (user, 2026-12-12:
"make every relic that "activates" display it's image when it activates. Make this a rule for all relics that activate").
A relic acts when its script runs code at a moment of the duel (SetOperation); a relic that only changes rules or stats
(field effects) has nothing to show. The few with an operation that is not an activation are listed with the reason.
A new relic that acts without the hint fails here: mark it with --[[relic-hint]], or name it below with a reason.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..") + "/game")
import passives
from passives import ART_INFO

NOT_ACTIVATIONS = {
    "ring_of_defense": "its operations only count the LP lost; it pays out after the Duel",
    "cursed_conscription_drum": "its operation marks Normal Summoned monsters for the attack rule",
    "tribute_free": "its operation only gives the Gods' 3-Tribute procedure the lower count; the Summon is the player's",
    "titans_covenant": "Tribute Free inside it: the same rule as above",
    # The user, 2026-12-13: "just consider it an 'always active' relic".
    "cursed_defense_proficiency": "it halves every hit, so it counts as always active and its picture would pop up constantly",
}
keys = list(ART_INFO)
base = dict(
    artifacts=[], curses=[], challenge_level=0, round=2, loop=0, lp=8000, character=0
)
plain = set(passives.script(base).splitlines())
silent = []
for i, key in enumerate(keys):
    text = "\n".join(
        l
        for l in passives.script(dict(base, artifacts=[key])).splitlines()
        if l not in plain and not l.startswith("-- SHADOW_RUN_AI")
    )
    if "SetOperation" not in text or key in NOT_ACTIVATIONS:
        continue
    if str(1800000000 + i) not in text and str(1850000000 + i) not in text:
        silent.append(key)
assert not silent, f"relics that act without showing their picture: {silent}"
assert not set(NOT_ACTIVATIONS) - set(keys), "an exempt relic no longer exists"
print(f"PASS every acting relic shows its picture ({len(keys)} relics checked)")
