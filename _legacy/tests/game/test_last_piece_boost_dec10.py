"""Barbarian's Rage, the last piece of Gaia's Bulwark (user, 2026-12-10: "make sure that barbarian's rage gains a lot of
weight if you own the other 2 relics in the fusion"): x LAST_PIECE_BOOST in shadow relic offers once Earth Orb and Bedrock are
both owned, and only then."""

import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import archetype_relics as a
import campaign
import cursed_relics as cr
import draft_relics
from content import ARTIFACTS

BR = "cursed_barbarians_rage"


def weight(owned):
    run = draft_relics._base(0)
    run.update(artifacts=list(owned), round=4)
    choices = [k for k in cr.approved() if k in ARTIFACTS and k not in run["artifacts"]]
    w = a.offer_weights(choices, run)
    return run, choices, w[BR][0] * w[BR][1]


_, _, one = weight(["earth"])
_, _, other = weight(["bedrock"])
run, choices, both = weight(["earth", "bedrock"])
assert (
    a.last_piece(BR, run)
    and not a.last_piece(BR, {"artifacts": ["earth"]})
    and not a.last_piece(BR, {"artifacts": ["gaias_bulwark"]})
)
assert abs(both / one - a.LAST_PIECE_BOOST) < 1e-9 and one == other, (one, other, both)
assert not a.last_piece("earth", {"artifacts": ["bedrock", BR]}), (
    "only the listed last piece is boosted"
)
rng = random.Random(7)
n = 2000
share = sum(BR in a.sample(choices, 3, run, rng) for _ in range(n)) / n
assert share > 0.4, share
print(
    f"PASS last piece boost: Barbarian's Rage x{a.LAST_PIECE_BOOST:g} with Earth Orb + Bedrock, offered in {share:.0%} of shadow relic offers"
)
