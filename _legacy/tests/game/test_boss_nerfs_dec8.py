"""Opponent nerfs (user, 2026-12-08: "bring every opponent under 30% winrate in the stats window").
Live CPU Stats on Dec 8: Yami Marik T3 42.8% / T2 35.5%, Strings T2 34.1% / T3 30.6%, Odion T1 31.2%, Noah T1 30.2%.
Strings won by decking players out, so his draw/mill cards went; Yami Marik won by burn, so the stall and lock cards
that buy it time went (his burn stays); Odion lost some of his biggest beaters; Noah lost some stall.
Each deck still plays 40 legal cards. Old vs new sim rates: memory note boss-nerfs-dec8.md.
"""

import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "game"))
import content

ROUND = {1: 1, 2: 4, 3: 7}  # a duel of each tier (rounds count from 0)


def deck(opponent, tier):
    return Counter(content.opponent_record(ROUND[tier], opponent, 0)["main"])


MORPHING_JAR, HIROS_SCOUT, NEEDLE_WORM, GRAVEKEEPERS_SERVANT = (
    33508719,
    81863068,
    81843628,
    16762927,
)
MESSENGER_OF_PEACE, LEVEL_LIMIT_B, SWORDS, STEELCAGE, WABOKU, NEGATE_ATTACK = (
    44656491,
    3136426,
    72302403,
    58775978,
    12607053,
    14315573,
)
BLAZING_INPACHI, DARKFIRE_SOLDIER_1 = 5464695, 5388481
SUMMONED_SKULL, SLATE_WARRIOR, SERKET, WIDESPREAD_RUIN, AZTECS = (
    70781052,
    78636495,
    89194033,
    77754944,
    31812496,
)
GRAVITY_BIND, CREATURE_SWAP = 85742772, 31036355

checks = 0


def check(condition, message):
    global checks
    assert condition, message
    checks += 1


for opponent, tier in ((60, 2), (60, 3), (11, 2), (11, 3), (15, 1), (20, 1)):
    d = deck(opponent, tier)
    check(sum(d.values()) == 40, f"{opponent} T{tier} has {sum(d.values())} cards")
    check(max(d.values()) <= 3, f"{opponent} T{tier} has more than 3 copies of a card")

s2, s3 = deck(60, 2), deck(60, 3)
check(
    s2[MORPHING_JAR] == 0 and s2[HIROS_SCOUT] == 0,
    "Strings T2 still makes the opponent draw",
)
check(
    s3[MORPHING_JAR] == 0 and s3[NEEDLE_WORM] == 0 and s3[GRAVEKEEPERS_SERVANT] == 2,
    "Strings T3 mill cards are back",
)

m2, m3 = deck(11, 2), deck(11, 3)
check(
    m2[WABOKU] == 0 and m2[NEGATE_ATTACK] == 1 and m2[STEELCAGE] == 1,
    "Yami Marik T2 stall cards are back",
)
check(
    m3[MESSENGER_OF_PEACE] == 0
    and m3[LEVEL_LIMIT_B] == 0
    and m3[SWORDS] == 0
    and m3[STEELCAGE] == 0,
    "Yami Marik T3 lock cards are back",
)
check(
    m2[BLAZING_INPACHI] == 2
    and m2[DARKFIRE_SOLDIER_1] == 2
    and m3[BLAZING_INPACHI] == 2
    and m3[DARKFIRE_SOLDIER_1] == 2,
    "Yami Marik fillers missing",
)

o1 = deck(15, 1)
check(
    o1[SUMMONED_SKULL] == 0
    and o1[SLATE_WARRIOR] == 0
    and o1[SERKET] == 1
    and o1[WIDESPREAD_RUIN] == 1
    and o1[AZTECS] == 2,
    "Odion T1 nerf undone",
)

n1 = deck(20, 1)
check(
    n1[GRAVITY_BIND] == 1 and n1[WABOKU] == 2 and n1[CREATURE_SWAP] == 1,
    "Noah T1 nerf undone",
)

print(f"PASS boss nerfs Dec 8 ({checks} checks)")
