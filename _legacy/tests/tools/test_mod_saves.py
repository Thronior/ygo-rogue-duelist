"""Mod duelists keep their progress when their numbers change (mod_saves.py, user 2026-12-12).

  python/python.exe -B tools/tests/test_mod_saves.py
Saves in a temporary folder; content is a stand-in with the game's duelists first, then mod duelists by key.
"""

import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
os.chdir(ROOT)
import mod_saves
import storage  # noqa: E402

BASE = 5


class Content:
    def __init__(self, keys, base=BASE):
        self.CHARACTERS = [dict(name=f"Base {i}") for i in range(base)] + [
            dict(name=k, mod_key=k) for k in keys
        ]


def write(name, value):
    storage.write(storage.ROOT / name, value)


def read(name):
    return storage.read(storage.ROOT / name, None)


def check(condition, message):
    if not condition:
        raise AssertionError(message)


with tempfile.TemporaryDirectory() as folder:
    storage.ROOT = Path(folder)

    # Mods off and nothing remembered: the saves stay byte for byte.
    write("profile.json", dict(unlocked=[0, 1, 6], won_as=[6]))
    before = (storage.ROOT / "profile.json").read_bytes()
    mod_saves.remap(Content([]))
    check(
        (storage.ROOT / "profile.json").read_bytes() == before,
        "no mod duelists, nothing remembered: no write",
    )

    # First start with mods: the numbers are remembered, nothing moves.
    mod_saves.remap(Content(["jaden", "syrus", "chazz"]))
    p = read("profile.json")
    check(p[mod_saves.NUMBERS] == dict(jaden=5, syrus=6, chazz=7), p)
    check(
        p["unlocked"] == [0, 1, 6] and p["won_as"] == [6],
        "nothing moved on the first start",
    )

    # Syrus' progress everywhere, then the mod order changes: syrus first, jaden and chazz swap places too.
    p.update(
        character_levels={"0": 1, "6": 3},
        character_last_levels={"6": 2},
        synced_achievements=["character:6", "character:2"],
        achievement_notices=[dict(id="character:6", name="Syrus")],
        run_history=[
            dict(character=6, finished_at="2026-12-01", result="complete"),
            dict(character=0, finished_at="2026-12-02", result="lost"),
        ],
    )
    write("profile.json", p)
    write(
        "settings.json",
        dict(
            characterSettings={"6": dict(marks={"1": 1}), "5": dict(marks={"2": -1})},
            characterMusic={"7": ["t1"]},
            sleeve=6,
            volume=50,
        ),
    )
    write("run-2.json", dict(character=6, round=3))
    write("run.json", dict(character=5, round=1))
    mod_saves.remap(Content(["syrus", "chazz", "jaden"]))
    p, s = read("profile.json"), read("settings.json")
    check(p[mod_saves.NUMBERS] == dict(syrus=5, chazz=6, jaden=7), p[mod_saves.NUMBERS])
    check(
        sorted(p["unlocked"]) == [0, 1, 5] and p["won_as"] == [5],
        (p["unlocked"], p["won_as"]),
    )
    check(
        p["character_levels"] == {"0": 1, "5": 3}
        and p["character_last_levels"] == {"5": 2},
        p["character_levels"],
    )
    check(
        sorted(p["synced_achievements"]) == ["character:2", "character:5"],
        p["synced_achievements"],
    )
    check(
        p["achievement_notices"] == [dict(id="character:5", name="Syrus")],
        p["achievement_notices"],
    )
    check(
        [r["character"] for r in p["run_history"]] == [5, 0],
        "run history keeps its order, Syrus is 5",
    )
    check(
        s["characterSettings"]
        == {"5": dict(marks={"1": 1}), "7": dict(marks={"2": -1})},
        s["characterSettings"],
    )
    check(
        s["characterMusic"] == {"6": ["t1"]} and s["sleeve"] == 5 and s["volume"] == 50,
        s,
    )
    check(
        read("run-2.json")["character"] == 5 and read("run.json")["character"] == 7,
        "runs continue as their duelist",
    )

    # The same start again: nothing to do, no write.
    before = (storage.ROOT / "profile.json").read_bytes()
    mod_saves.remap(Content(["syrus", "chazz", "jaden"]))
    check(
        (storage.ROOT / "profile.json").read_bytes() == before, "same numbers: no write"
    )

    # Syrus' mod is off: the others move up, Syrus' progress is put aside (5 is chazz's now).
    mod_saves.remap(Content(["chazz", "jaden"]))
    p, s = read("profile.json"), read("settings.json")
    check(p[mod_saves.NUMBERS] == dict(chazz=5, jaden=6), p[mod_saves.NUMBERS])
    check(
        "syrus" in p[mod_saves.PARKED]
        and 5 not in p["unlocked"]
        and "5" not in p["character_levels"],
        "Syrus put aside",
    )
    check(
        s["characterSettings"] == {"6": dict(marks={"2": -1})}
        and s["characterMusic"] == {"5": ["t1"]}
        and s["sleeve"] == -1,
        s,
    )
    check(
        read("run.json")["character"] == 6 and read("run-2.json")["character"] == 5,
        "a run of a duelist whose mod is off stays",
    )

    # A game update adds a duelist of its own and Syrus' mod is back: everyone gets their own progress.
    mod_saves.remap(Content(["syrus", "chazz", "jaden"], base=BASE + 1))
    p, s = read("profile.json"), read("settings.json")
    check(p[mod_saves.NUMBERS] == dict(syrus=6, chazz=7, jaden=8), p[mod_saves.NUMBERS])
    check(mod_saves.PARKED not in p, "nothing left aside")
    check(
        sorted(p["unlocked"]) == [0, 1, 6]
        and p["character_levels"] == {"0": 1, "6": 3},
        (p["unlocked"], p["character_levels"]),
    )
    check(
        s["characterSettings"]
        == {"6": dict(marks={"1": 1}), "8": dict(marks={"2": -1})}
        and s["characterMusic"] == {"7": ["t1"]},
        s,
    )
    check(s["sleeve"] == 6, "the duelist sleeve comes back with its duelist")
    check(read("run.json")["character"] == 8, "Jaden's run follows Jaden")

    # A mod duelist removed while its number stays free keeps its progress where it is.
    mod_saves.remap(Content(["syrus", "chazz"], base=BASE + 1))
    p = read("profile.json")
    check(
        p[mod_saves.NUMBERS] == dict(syrus=6, chazz=7, jaden=8)
        and mod_saves.PARKED not in p,
        p[mod_saves.NUMBERS],
    )

print(
    "PASS mod saves: first start remembered, reorder and swaps, runs and settings follow, a mod turned off is put aside, "
    "a game update adding a duelist, a mod coming back, mods off and repeats write nothing"
)
