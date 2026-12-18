"""Final Message (dev on Discord, Dec 13: "I'll make it give you the full set on fusion instead"): when the fused relic is
made, every "Destiny Board" and "Spirit Message" card the card pool is missing joins it at once, through the shop
purchase's cards. Pieces already held are not added again, and nothing comes when no fusion happens. Fails on the old
code."""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import content as c
import relic_fusions
import storage

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="final-message-"))
g.SAVE = storage.ROOT / "run.json"
profile = storage.profile()
profile["unlocked"] = list(c.PLAYABLE_IDS)
storage.write(storage.ROOT / "profile.json", profile)
PIECES = [
    "Destiny Board",
    'Spirit Message "I"',
    'Spirit Message "N"',
    'Spirit Message "A"',
    'Spirit Message "L"',
]
ID = {n: g.BY_NAME[n]["id"] for n in PIECES}
pieces = relic_fusions.RECIPES["final_message"]


def shop_run(owned, pool_names):
    r = g.new_run(1, random.Random(1))
    g.auto_deck(r)
    r.update(stage="shop", round=1, challenge_level=0, gold=999)
    r["pool"] = [cid for cid in r["pool"] if g.BY_ID[cid]["name"] not in PIECES] + [
        ID[n] for n in pool_names
    ]
    r["selected"] = [i for i in r["selected"] if i < len(r["pool"])]
    r["artifacts"] = list(owned)
    return r


def names(r):
    return [g.BY_ID[cid]["name"] for cid in r["pool"]]


# The last piece arrives from the shop: the fusion is made and the missing pieces join the pool with the purchase.
for held in ([], ["Destiny Board"], ["Destiny Board", 'Spirit Message "N"']):
    r = shop_run(pieces[:-1], held)
    r["shop"] = [dict(kind="artifact", id=pieces[-1], price=1, sold=False)]
    got = g.buy(r, 0, random.Random(5))
    assert "final_message" in r["artifacts"], r["artifacts"]
    for n in PIECES:
        assert names(r).count(n) >= 1, (n, held, names(r))
    # Held pieces are not added twice (a bonus-stock relic's own card may bring one piece, counted once too).
    for n in held:
        assert names(r).count(n) == 1, (n, names(r))
    assert all(g.BY_ID[cid]["name"] in PIECES for cid in got), got
    assert sorted(names(r).count(n) for n in PIECES) == [1] * 5, [
        (n, names(r).count(n)) for n in PIECES
    ]

# A pool that already holds the full set gets nothing more.
r = shop_run(pieces[:-1], PIECES)
r["shop"] = [dict(kind="artifact", id=pieces[-1], price=1, sold=False)]
g.buy(r, 0, random.Random(5))
assert [names(r).count(n) for n in PIECES] == [1] * 5, [
    (n, names(r).count(n)) for n in PIECES
]

# No fusion, no cards.
assert g.fusion_cards(shop_run([], []), []) == []
assert g.fusion_cards(shop_run([], []), [dict(relic="toon_kingdom", pieces=[])]) == []
assert [
    g.BY_ID[cid]["name"]
    for cid in g.fusion_cards(
        shop_run([], ['Spirit Message "A"']),
        [dict(relic="final_message", pieces=list(pieces))],
    )
] == ["Destiny Board", 'Spirit Message "I"', 'Spirit Message "N"', 'Spirit Message "L"']

# Its text says so, in real card templating.
text = {key: t for key, _, t, _, _ in relic_fusions.FUSED}["final_message"]
assert c.ARTIFACTS["final_message"][2] == text
assert text.startswith(
    'When acquired, add each "Destiny Board" and "Spirit Message" card your card pool is missing to your card pool.'
), text
print(
    "PASS Final Message: the full Destiny Board set joins the card pool when the relic is made"
)
