"""flag/Discord Nov 30b checks on the Python side.
 python/python.exe -B tests/game/test_discord_nov30b.py
- randomizer: a monster whose own effect sets its ATK and DEF (goblin_king_stats, self_stats_per_banished) prints ?/?
  (-2/-2), one whose ATK is set by its Tribute Summon (great_maju_garzett) prints ? ATK, in the content entry and the
  engine data alike (Voda, Discord 2026-11-30: a 2900/1600 card whose ATK and DEF become banished cards x 400)
- other monsters keep their donors' stats"""

import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import randomizer as R

FAILS = []


def check(ok, what):
    if not ok:
        FAILS.append(what)


def keys(card):
    return {p["k"] for c in R.CATEGORIES for p in (card.get("parts") or {}).get(c, [])}


def unknown_stats():
    # Built cards: the wrapper turns the printed stats into '?' whatever path made the card.
    card = {
        "kind": "monster",
        "atk": 2900,
        "defense": 1600,
        "log": [],
        "parts": {c: [] for c in R.CATEGORIES},
    }
    card["parts"]["acts"] = [{"k": "self_stats_per_banished", "n": 400}]
    R._unknown_stats([card])
    check(
        card["atk"] == -2 and card["defense"] == -2,
        f"self_stats_per_banished printed {card['atk']}/{card['defense']}",
    )
    garzett = {
        "kind": "monster",
        "atk": 1800,
        "defense": 900,
        "log": [],
        "parts": {c: [] for c in R.CATEGORIES},
    }
    garzett["parts"]["acts"] = [{"k": "great_maju_garzett"}]
    R._unknown_stats([garzett])
    check(
        garzett["atk"] == -2 and garzett["defense"] == 900,
        f"great_maju_garzett printed {garzett['atk']}/{garzett['defense']}",
    )
    plain = {
        "kind": "monster",
        "atk": 1500,
        "defense": 1200,
        "log": [],
        "parts": {c: [] for c in R.CATEGORIES},
    }
    R._unknown_stats([plain])
    check(
        plain["atk"] == 1500 and plain["defense"] == 1200,
        "a monster without a stat-setting effect lost its stats",
    )
    # Generated cards, many seeds: every one with such a piece prints '?', in content and engine data.
    seen = 0
    for seed in range(1, 9):
        rng = random.Random(seed)
        ids = iter(range(R.FIRST_ID, R.FIRST_ID + 900000))
        used = set()
        for _ in range(400):
            for card in R.make_card(
                random.Random(rng.random()), lambda: next(ids), used
            ):
                hit = keys(card) & set(R.STAT_DEFINING)
                if not hit or card.get("kind") != "monster":
                    continue
                seen += 1
                game = R.as_game_card(card)["card"]
                for k in hit:
                    for stat, data in (("atk", "attack"), ("defense", "defense")):
                        if stat in R.STAT_DEFINING[k]:
                            check(
                                game[stat] == -2 and game["data"][data] == -2,
                                f"{game['name']} ({k}) printed {stat} {game[stat]} / data {game['data'][data]}",
                            )
    print(f"{seen} generated cards with a stat-setting effect")


unknown_stats()
if FAILS:
    print("FAIL\n - " + "\n - ".join(FAILS))
    sys.exit(1)
print("OK test_discord_nov30b")
