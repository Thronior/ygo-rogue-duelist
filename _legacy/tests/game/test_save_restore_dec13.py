"""A damaged save never stops the game from starting (itch.io, 2026-12-13: a power cut on a duel's reward screen, then
"Cannot convert undefined or null to object" at "restoring the campaign" on every start). 'init' falls back to the
run's .bak copy, sets aside a run it still cannot load (kept in run-unreadable.json, slot cleared, {'runSetAside': True}),
and a profile with missing or null parts starts from their defaults. Profile, unlocks and collection survive.
The page side (save-files.js, python-core.js, pwa-storage.js) is android/test_save_restore_dec13.mjs.
"""

import contextlib
import io
import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "android"))
import campaign as g
import storage

(ROOT / "temp").mkdir(exist_ok=True)

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


with tempfile.TemporaryDirectory(prefix="save-restore-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    import mobile_backend as mb

    def fresh(profile=None):
        for f in base.iterdir():
            shutil.rmtree(f) if f.is_dir() else f.unlink()
        storage._checked.clear()
        storage._written.clear()
        storage._registration_migrated = None
        storage.write(
            base / "profile.json",
            profile
            or {
                "unlocked": [0, 1, 5, 9],
                "wins": 7,
                "runs": 12,
                "character_levels": {"0": 3},
            },
        )
        storage.write(
            base / "registered-cards.json",
            {"cards": [g.BY_NAME["Dark Magician"]["id"]]},
        )

    def raw_write(path, value):
        # As a save written before the damage was noticed: a valid envelope, no collection registration.
        path.write_bytes(storage._envelope(storage.encoded(value)))

    def init():
        mb.run = None
        with contextlib.redirect_stderr(
            io.StringIO()
        ):  # the set-aside tracebacks go to stderr on purpose
            state = json.loads(mb.dispatch(json.dumps({"action": "init"})))
        return state, state.get("result")

    def profile_survives(state):
        p = state["profile"]
        return (
            p["wins"] == 7
            and {5, 9} <= set(p["unlocked"])
            and p["character_levels"].get("0") == 3
            and g.BY_NAME["Dark Magician"]["id"] in state["registeredCards"]
        )

    good = g.new_run(0)
    good["_save_slot"] = 1

    # 1. A run that passes the checks but breaks its loading (a null part) and has no .bak: set aside, slot cleared.
    fresh()
    raw_write(base / "run.json", dict(good, guaranteed=None))
    state, result = init()
    ok(result == {"runSetAside": True}, f"the player is told: {result}")
    ok(state["run"] is None and mb.run is None, "the broken run is not loaded")
    ok(profile_survives(state), "profile, unlocks and collection survive")
    kept = json.loads((base / "run-unreadable.json").read_text(encoding="utf8"))
    ok(
        kept["file"] == "run.json" and '"guaranteed":null' in kept["text"],
        "the broken run text is kept as JSON",
    )
    ok(
        storage.read(base / "run.json") is None
        and storage.read(base / "run.bak") is None,
        "the slot is cleared",
    )
    state, result = init()
    ok(result is None and state["run"] is None, "the next start is a normal start")

    # 2. The same broken run with a good .bak: the .bak run is loaded, nothing to tell.
    fresh()
    storage.write(base / "run.json", good)
    storage.write(base / "run.json", good)
    raw_write(base / "run.json", dict(good, guaranteed=None))
    ok(
        storage.read(base / "run.bak")["guaranteed"] == good["guaranteed"],
        "the .bak holds the run before",
    )
    state, result = init()
    ok(
        result is None
        and state["run"]
        and state["run"]["character"] == good["character"],
        "the .bak run is loaded",
    )
    ok(profile_survives(state), "profile survives")

    # 3. A run file cut short (not JSON) with a good .bak: storage.read already falls back.
    fresh()
    storage.write(base / "run.json", good)
    storage.write(base / "run.json", good)
    text = (base / "run.json").read_text(encoding="utf8")
    (base / "run.json").write_text(text[: len(text) // 2], encoding="utf8")
    state, result = init()
    ok(
        result is None
        and state["run"]
        and state["run"]["character"] == good["character"],
        "cut short: the .bak run is loaded",
    )

    # 4. Cut short with no .bak: set aside and told, not silently dropped.
    fresh()
    storage.write(base / "run.json", good)
    (base / "run.json").write_text(text[: len(text) // 3], encoding="utf8")
    state, result = init()
    ok(
        result == {"runSetAside": True} and state["run"] is None,
        "cut short without .bak: set aside",
    )
    ok(
        json.loads((base / "run-unreadable.json").read_text(encoding="utf8"))["text"]
        == text[: len(text) // 3],
        "its text is kept",
    )
    ok(profile_survives(state), "profile survives")

    # 5. A readable run that fails the checks (a card from a mod that is off now) is left alone and not reported.
    fresh()
    storage.write(base / "run.json", dict(good, pool=good["pool"] + [999999999]))
    state, result = init()
    ok(
        result is None and state["run"] is None,
        "unloadable but readable: not loaded, not reported",
    )
    ok(
        storage.read(base / "run.json")["pool"][-1] == 999999999,
        "and kept for when the mod is back",
    )

    # 6. A profile with null or wrong parts: defaults for those, the rest kept.
    fresh(
        {
            "unlocked": None,
            "wins": 7,
            "runs": None,
            "run_history": None,
            "character_levels": None,
            "won_as": "x",
            "achievement_notices": [None, {"id": "a1"}],
            "sleeves_earned": None,
        }
    )
    state, result = init()
    p = state["profile"]
    ok(
        p["wins"] == 7
        and p["runs"] == 0
        and p["unlocked"][:2] == [0, 1]
        and p["won_as"] == [],
        "null parts start from defaults",
    )
    ok(
        state["history"] == [] and isinstance(p["character_levels"], dict),
        "history and levels readable",
    )
    ok(
        p["achievement_notices"] == [{"id": "a1"}],
        "a null notice is dropped, the rest kept",
    )

    # 7. An unreadable Ultimate Collector file does not stop the start.
    fresh()
    storage.write(base / "collector.json", ["not", "a", "roster"])
    storage.write(base / "run.json", good)
    state, result = init()
    ok(
        result is None and state["run"] and profile_survives(state),
        "the start goes on with the run",
    )

    # 8. The state built from a loaded run fails: that run is set aside too.
    fresh()
    storage.write(base / "run.json", good)
    original = mb.state
    calls = []

    def failing_state():
        calls.append(1)
        if mb.run:
            raise TypeError("'NoneType' object is not iterable")
        return original()

    mb.state = failing_state
    try:
        state, result = init()
    finally:
        mb.state = original
    ok(
        result == {"runSetAside": True} and state["run"] is None and len(calls) == 2,
        "state failure: run set aside",
    )
    ok(profile_survives(state), "profile survives")

print(
    f"PASS {checks} checks: damaged runs load their .bak or are set aside with a notice, damaged profiles start from defaults, profile data survives"
)
