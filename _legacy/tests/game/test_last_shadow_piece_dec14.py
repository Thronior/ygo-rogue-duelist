"""Every fused relic's last missing shadow relic is lifted x LAST_PIECE_BOOST in shadow relic offers (FartGoing, itch Dec 14:
Duke Devlin's Divine Gambler never got its 4th piece, Jester's Coin, in 10+ runs). Before, only Barbarian's Rage was.
"""

import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import archetype_relics as a
import cursed_relics as cr
import draft_relics
import relic_fusions
from content import ARTIFACTS

JC = "cursed_jesters_coin"


def weight(owned):
    run = draft_relics._base(0)
    run.update(artifacts=list(owned), round=4)
    choices = [k for k in cr.approved() if k in ARTIFACTS and k not in run["artifacts"]]
    w = a.offer_weights(choices, run)
    return run, choices, w[JC][0] * w[JC][1]


_, _, two = weight(["lets_go_gambling", "weighted_coins"])
run, choices, three = weight(["lets_go_gambling", "weighted_coins", "weighted_dice"])
assert a.last_piece(JC, run) and abs(three / two - a.LAST_PIECE_BOOST) < 1e-9, (
    two,
    three,
)
assert not a.last_piece(JC, {"artifacts": ["lets_go_gambling", "weighted_coins"]}), (
    "not the last piece yet"
)
assert not a.last_piece(JC, {"artifacts": ["second_coin_toss"]}), "already fused"
assert not a.last_piece(
    "weighted_dice", {"artifacts": ["lets_go_gambling", "weighted_coins", JC]}
), "normal relics come from the shop"
# Every recipe with a shadow piece gets it.
for fused, pieces in relic_fusions.RECIPES.items():
    for p in pieces:
        if p.startswith("cursed_"):
            assert a.last_piece(p, {"artifacts": [q for q in pieces if q != p]}), (
                fused,
                p,
            )


def share(run, choices):
    rng = random.Random(7)
    n = 2000
    return sum(JC in a.sample(choices, 3, run, rng) for _ in range(n)) / n


before = share(*weight(["lets_go_gambling", "weighted_coins"])[:2])
after = share(run, choices)
# Jester's Coin is a narrow coin relic, so it stays below Barbarian's Rage (62%), but went from about 3% to about 22%.
assert after > 0.15 and after > 5 * before, (before, after)
print(
    f"PASS last shadow piece: Jester's Coin offered in {after:.0%} of shadow relic offers once Divine Gambler's other 3 are owned ({before:.0%} with 2)"
)
