"""Stall opponents appear half as often (user, Dec 15). python/python.exe -B tests/game/test_stall_weights_dec15.py"""

import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))  # tools/ helpers (source_text, ...)
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import content
import stall_weights as sw

failed = 0


def check(ok, label):
    global failed
    print(("PASS " if ok else "FAIL ") + label)
    failed += not ok


data = json.loads((ROOT / "data/stall-opponents.json").read_text(encoding="utf8"))
check(sw.WEIGHT == 0.5, "the weight is 0.5")
# Every listed deck exists: the opponent plays that tier.
for row in data["decks"]:
    check(
        content.CHARACTERS[row["opponent"]]["name"] == row["name"],
        f"#{row['opponent']} is {row['name']}",
    )
    for tier in row["tiers"]:
        rd, loop = (7, 1) if tier == 4 else ((tier - 1) * 3 + 1, 0)
        try:
            content.opponent_record(rd, row["opponent"], loop)
            ok = True
        except Exception as e:
            ok = False
        check(ok, f"{row['name']} has a Tier {tier} deck")
check(
    sw.weight(27, 3) == 1.0 and sw.weight(27, 4) == 0.5,
    "Marik Ishtar's Tier 3 deck is not stall, Tier 4 is",
)
check(sw.weight(162, 3) == 0.5, "Dandylion is a stall deck (user, Dec 15)")

# No stall deck among the choices: the very same draws as before.
plain = [1, 2, 3, 4, 5, 6, 7, 8]
check(
    all(
        sw.sample(random.Random(s), plain, 5, 2) == random.Random(s).sample(plain, 5)
        for s in range(50)
    ),
    "unchanged draws without a stall deck",
)
check(
    all(
        sw.choice(random.Random(s), plain, 2) == random.Random(s).choice(plain)
        for s in range(50)
    ),
    "unchanged boss draws without a stall deck",
)

# Half as often: one stall deck (Yami Marik at Tier 2) among three.
rng = random.Random(7)
n = 30000
picks = [sw.choice(rng, [11, 1, 2], 2) for _ in range(n)]
ratio = picks.count(11) / ((picks.count(1) + picks.count(2)) / 2)
check(0.46 < ratio < 0.54, f"a stall boss is drawn half as often ({ratio:.3f})")
shown = sum(11 in sw.sample(rng, [11] + list(range(1, 10)), 5, 2) for _ in range(n)) / n
check(
    0.25 < shown < 0.40,
    f"a stall deck is on fewer opponent screens ({shown:.3f} against 0.5 before)",
)
draw = sw.sample(random.Random(3), [11, 1, 2, 3], 4, 2)
check(sorted(draw) == [1, 2, 3, 11], "a full draw still holds every choice once")

# Tiers: tutorial 0, rounds 1-3 tier 1 ... later loops 4.
check(
    [sw.tier({"round": r, "character": 0}) for r in (0, 1, 3, 6, 9)] == [0, 1, 2, 3, 3],
    "tiers by round",
)
check(sw.tier({"round": 2, "loop": 1, "character": 0}) == 4, "later loops are tier 4")

# Every opponent draw goes through it.
from source_text import has

src = lambda p: (ROOT / p).read_text(encoding="utf8")
check(
    has(
        src("game/campaign_expansion.py"),
        "run['routes']=stall_weights.sample(rng,choices,",
    ),
    "the opponent screen draws with the weights",
)
check(
    has(
        src("game/boss_preview.py"),
        "opponent=stall_weights.choice(rng,choices,stall_weights.tier(boss))",
    ),
    "the next boss draws with the weights",
)
check(
    has(src("game/tag_campaign.py"), "stall_weights.sample(self.rng,choices,"),
    "Tag's fill-ups draw with the weights",
)
print("all passed" if not failed else f"{failed} failed")
sys.exit(1 if failed else 0)
