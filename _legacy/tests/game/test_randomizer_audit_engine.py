"""Regression test for the Dec 13 text-versus-engine audit of randomized cards: a fixed-seed batch, made the way a run
makes it (tools/randomizer_audit_cards.py), is played in the real duel engine by tests/frontend/test_randomizer_audit.mjs, and
every effect must do what its text says (cost, amounts, sides, zones, timing, conditions, once per turn, summoning
limits, no Lua errors). Duels are seeded, so the result is the same each run. About 2.5 s a card.

  python/python.exe -B tests/game/test_randomizer_audit_engine.py [count=80] [seed=20261213]

The full audit is the same with count 500 (about 20 minutes)."""

import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

count = int(sys.argv[1]) if len(sys.argv) > 1 else 80
seed = int(sys.argv[2]) if len(sys.argv) > 2 else 20261213
with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp) / "cards.json"
    subprocess.run(
        [
            sys.executable,
            "-B",
            str(ROOT / "tools" / "randomizer_audit_cards.py"),
            str(out),
            str(count),
            str(seed),
        ],
        check=True,
    )
    node = ROOT / "runtime" / "ai" / "node.exe"
    r = subprocess.run(
        [
            str(node),
            str(ROOT / "tests/frontend" / "test_randomizer_audit.mjs"),
            str(out),
        ],
        cwd=ROOT,
    )
print(
    "all passed"
    if r.returncode == 0
    else "FAILED: a randomized card does not do what its text says (FAIL lines above)"
)
sys.exit(r.returncode)
