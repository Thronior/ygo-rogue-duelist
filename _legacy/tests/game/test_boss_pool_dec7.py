"""Every opponent of a tier is as likely in a boss duel as in any other (user, 2026-12-07). Boss duels drew from fixed lists
(ten duelists, six for the final boss) plus the tier's own opponents, so the other duelists got about half as many duels
in the worldwide CPU stats. This checks that route_choices offers the same pool in a tier's boss and ordinary duels.
"""

import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import content

checks = 0
for character in (0, 4, 13):
    for boss_round, ordinary in ((2, 1), (5, 4), (8, 7)):
        boss = set(
            g.route_choices(
                {
                    "round": boss_round,
                    "loop": 0,
                    "character": character,
                    "defeated_opponents": [],
                },
                random.Random(1),
            )
        )
        plain = set(
            g.route_choices(
                {
                    "round": ordinary,
                    "loop": 0,
                    "character": character,
                    "defeated_opponents": [],
                },
                random.Random(1),
            )
        )
        assert boss == plain, (character, boss_round, sorted(boss ^ plain))
        missing = [i for i in content.GAME_DECKS if i != character and i not in boss]
        assert not missing, (boss_round, missing)
        checks += 2
print("PASS boss duels offer the whole tier:", checks, "checks")
