"""Deds' second sleeve batch (2026-12-07): 121 sleeves, five unlocked from the start, the rest on new counters that start
at that update (opponent wins/losses, bosses beaten, runs lost before the first boss).
"""

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import importlib.util
import json

import sleeve_progress
from content import CHARACTERS

spec = importlib.util.spec_from_file_location(
    "batch", ROOT / "tools/add_dec7_deds_sleeves.py"
)
batch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)
by_id = {s["id"]: s for s in sleeve_progress.SLEEVES}
new = [by_id[r[0]] for r in batch.ROWS]
assert len(new) == 121
names = {c["name"] for c in CHARACTERS}
for s in new:
    assert (ROOT / f"assets/sleeves/cards/{s['id']}.jpg").exists(), s["id"]
    key = s["rule"].get("key", "")
    if key.startswith(("oppWin:", "oppLoss:")):
        assert key.split(":", 1)[1] in names, key
    # Counters start at the update: none of the new keys existed before.
    assert not key.startswith(("beat:", "wins:")), key
defaults = [s["id"] for s in new if s["rule"]["kind"] == "default"]
assert defaults == [
    "rogue-duelist-purple",
    "rogue-duelist-logo",
    "rogue-duelist-logo-pikeru",
    "rogue-duelist-red",
    "rogue-duelist-checkered",
]
ids = [s["id"] for s in sleeve_progress.SLEEVES]
assert ids.index("millennium-trials") + 1 == ids.index("rogue-duelist-purple") and ids[
    -2:
] == ["solid-gold", "rainbow"]

# An old profile gets the five defaults and nothing else from this batch.
profile = {"sleeve_stats": {"beat:PaniK": 9, "coins": 10**9}}
sleeve_progress.evaluate(profile)
earned = set(profile["sleeves_earned"]) & {s["id"] for s in new}
assert earned == set(defaults), earned


def play(run, round_, won, opponent, loop=0, encore=False):
    run.update(round=round_, loop=loop, encore_active=encore)
    result = {"lp": 8000 if won else 0, "events": [{"kind": "sleeve_metrics"}]}
    sleeve_progress.duel(
        run,
        result,
        won,
        {"fusion": 0, "ritual": 0},
        boss=(round_ + 1) % 3 == 0,
        opponent=opponent,
    )
    sleeve_progress.observe(profile, run)


stats = profile["sleeve_stats"]
# A run: wins against PaniK and the three bosses, then a loss on loop 2's first boss (not an early loss).
run = {}
play(run, 0, True, "PaniK")
play(run, 2, True, "Seto Kaiba")
play(run, 5, True, "Bonz")
play(run, 8, True, "Yami Yugi")
play(run, 8, True, "World Champion", encore=True)
assert (
    stats["oppWin:PaniK"] == 1
    and stats["oppWin:Seto Kaiba"] == 1
    and stats["oppWin:Yami Yugi"] == 1
)
assert (
    stats["boss1"] == stats["boss2"] == stats["boss3"] == 1 and "lostEarly" not in stats
), stats
assert "oppWin:Kemo" not in stats and "oppWin:World Champion" not in stats
assert {"barox", "book-of-eclipse", "armed-dragon-lv3", "obelisk-card-back"} <= set(
    profile["sleeves_earned"]
)
assert "reaper-of-the-cards" not in profile["sleeves_earned"]
play(run, 2, False, "Kemo", loop=1)
assert "lostEarly" not in stats and "oppLoss:Kemo" not in stats
sleeve_progress.observe(profile, run)  # saving again never counts twice
assert stats["boss1"] == 1

# Runs lost before the first boss: a loss on round 0, 1 or 2 of the first loop; losses also count per opponent.
for round_, who in ((0, "Bonz"), (2, "PaniK")):
    run = {}
    if round_:
        play(run, 0, True, "Tea Gardner")
    play(run, round_, False, who)
assert (
    stats["lostEarly"] == 2
    and stats["oppLoss:Bonz"] == 1
    and stats["oppLoss:PaniK"] == 1
)
assert {"manga-back-blue", "manga-back-magenta", "dark-attribute", "yami"} <= set(
    profile["sleeves_earned"]
)
run = {}
play(run, 3, False, "Bonz")
assert stats["lostEarly"] == 2

# Achievements show the new counters as progress.
row = next(
    r
    for r in sleeve_progress.achievements(profile)
    if r["id"] == "sleeve:reaper-of-the-cards"
)
assert (
    row["value"] == 1 and row["target"] == 2 and row["cumulative"] and not row["done"]
), row
assert not any(
    r["id"] == "sleeve:rogue-duelist-red" for r in sleeve_progress.achievements(profile)
)
print(
    "PASS Deds Dec 7 sleeves: 121 rows, 5 defaults, opponent/boss/early-loss counters start at the update"
)
