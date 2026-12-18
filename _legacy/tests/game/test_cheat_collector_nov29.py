"""Cheat mode and Ultimate Collector (user, 2026-11-29): any cheat menu action marks the run cheated, and a cheated run
can never be imported into Ultimate Collector. Duel-side cheats (life points, hand, field) send the 'mark' action.
"""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import debug_codes
import storage

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


run = g.new_run(0, random.Random(7))
ok(not run.get("cheated"), "a fresh run is clean")
try:
    debug_codes.cheat_run(run, {"kind": "nonsense"})
except ValueError:
    pass
ok(not run.get("cheated"), "a refused action does not mark the run")
debug_codes.cheat_run(run, {"kind": "mark"})
ok(run.get("cheated") is True, "a duel-side cheat marks the run")
other = g.new_run(0, random.Random(8))
debug_codes.cheat_run(other, {"kind": "coins", "amount": 5})
ok(other.get("cheated") is True, "a run-side cheat marks the run")

# The import refuses it with a plain sentence, and the save list carries the mark so the slot is greyed out.
with tempfile.TemporaryDirectory() as tmp:
    old = storage.ROOT
    storage.ROOT = Path(tmp)
    try:
        import collector

        run["stage"] = "routes"
        storage.write(storage.run_path(1), run)
        slot = next(s for s in storage.run_slots() if s["slot"] == 1)
        ok(slot["run"]["cheated"] is True, "the save list summary shows the mark")
        try:
            collector.dispatch("import", {"source": 1, "slot": 1, "name": "Cheater"})
            ok(False, "a cheated run is refused")
        except ValueError as error:
            ok(
                str(error) == collector.CHEATED,
                "a cheated run is refused: " + str(error),
            )
    finally:
        storage.ROOT = old

ui = (ROOT / "android/web/collector-ui.js").read_text(encoding="utf8")
ok(
    "!r.cheated;" in ui and "Changed with cheats: cannot be imported" in ui,
    "the import list greys a cheated run out",
)
mobile = (ROOT / "android/web/mobile.js").read_text(encoding="utf8")
ok(
    "render();await command('cheat-run',{kind:'mark'})}" in mobile,
    "solo duel cheats mark the run",
)
print(f"PASS cheated runs stay out of Ultimate Collector ({checks} checks)")
