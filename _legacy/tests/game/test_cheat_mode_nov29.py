"""Cheat mode (testing code "wieniehutjunior", user 2026-11-28/29): debug_codes.cheat_run applies the room tool's run
actions to a solo run, and the backend only accepts them while the profile has cheat mode on.
"""

import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))  # tools/ helpers (source_text, ...)
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import content
import debug_codes

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


run = g.new_run(0, random.Random(5))
gold, lp = run["gold"], run["lp"]
debug_codes.cheat_run(run, {"kind": "coins", "amount": 100})
ok(run["gold"] == gold + 100, "coins go up")
debug_codes.cheat_run(run, {"kind": "coins", "amount": -(10**6)})
ok(run["gold"] == 0, "coins never below 0")
debug_codes.cheat_run(run, {"kind": "run-lp", "amount": -(10**6)})
ok(run["lp"] == 1, "run LP never below 1")
debug_codes.cheat_run(run, {"kind": "run-lp", "amount": 999})
ok(run["lp"] == 1000, "run LP goes up")

relic = next(
    k
    for k in content.ARTIFACTS
    if k not in run["artifacts"]
    and not k.startswith("cursed_")
    and k in content.ART_INFO
)
debug_codes.cheat_run(run, {"kind": "relic-add", "key": relic})
ok(relic in run["artifacts"], "relic added")
try:
    debug_codes.cheat_run(run, {"kind": "relic-add", "key": relic})
    ok(False, "a second copy is refused")
except ValueError:
    ok(True, "a second copy is refused")
debug_codes.cheat_run(run, {"kind": "relic-remove", "key": relic})
ok(relic not in run["artifacts"], "relic removed")

shadow = next(
    k
    for k in content.ARTIFACTS
    if k.startswith("cursed_") and k not in run["artifacts"]
)
debug_codes.cheat_run(run, {"kind": "relic-add", "key": shadow})
ok(
    shadow in run.get("cursed_artifacts", []),
    "a shadow relic is marked like a bought one",
)
debug_codes.cheat_run(run, {"kind": "relic-remove", "key": shadow})
ok(shadow not in run.get("cursed_artifacts", []), "and unmarked when removed")

curse = next(iter(content.CURSES))
debug_codes.cheat_run(run, {"kind": "curse-add", "key": curse})
ok(curse in run["curses"], "curse added")
debug_codes.cheat_run(run, {"kind": "curse-remove", "key": curse})
ok(curse not in run["curses"], "curse removed")

card = next(iter(g.BY_ID))
before = run["pool"].count(card)
debug_codes.cheat_run(run, {"kind": "pool", "code": card, "count": 3})
ok(run["pool"].count(card) == before + 3, "3 copies added to the pool")
for bad in (
    {"kind": "pool", "code": card, "count": 4},
    {"kind": "pool", "code": -1},
    {"kind": "curse-add", "key": "nope"},
    {"kind": "text"},
):
    try:
        debug_codes.cheat_run(run, bad)
        ok(False, f"refused {bad}")
    except (ValueError, KeyError):
        ok(True, f"refused {bad}")

from source_text import has

backend = (ROOT / "android/mobile_backend.py").read_text(encoding="utf8")
ok(
    has(
        backend,
        "elif action=='cheat-run':",
        "if not storage.profile().get('cheat_mode'):raise ValueError('Cheat mode is off.')",
    ),
    "the backend checks cheat mode first",
)
ok(
    has(backend, "elif value=='wieniehutjunior':"),
    "the testing code toggles cheat mode",
)
web = (ROOT / "android/web/mobile.js").read_text(encoding="utf8")
ok(
    "const CHEAT_SCREENS=new Set(['draft','shop','routes','duel','ending','tag']);"
    in web,
    "only on run screens",
)
ok(
    "if(tag){const result=await tagUI.session.admin(act)" in web,
    "the Tag host goes through TagSession.admin",
)
ok(
    "adminApply(op){" in (ROOT / "android/web/duel.js").read_text(encoding="utf8"),
    "solo duels can apply duel changes",
)
print(f"PASS cheat mode Nov 29: {checks} checks")
