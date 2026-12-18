"""The Solid Gold card sleeve (user, 2026-12-01: "Add a full gold sleeve and lock it behind making 100T in shadowbetting").
Shadow Betting reports the money earned across every run (its save's 'lifetime'); sleeve_progress.shadow_betting keeps the
highest report in profile.shadow_betting_stats and the 'shadow_betting' rule unlocks the sleeve at exactly 100T (1e14).
"""

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "game"), str(ROOT), str(ROOT / "android")]
(ROOT / "temp").mkdir(exist_ok=True)
import campaign as g
import storage

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="gold-sleeve-"))
g.SAVE = storage.ROOT / "run.json"
import mobile_backend
import sleeve_progress as sp

row = next(s for s in sp.SLEEVES if s["id"] == "solid-gold")
assert row["rule"] == {
    "kind": "shadow_betting",
    "key": "lifetime",
    "min": 10**14,
}, row["rule"]
assert (
    row["text"] == "Earn 100T in Shadow Betting."
    and row["art"] == "Solid Gold"
    and row.get("prebuilt")
    and row.get("tier") == "gold"
)
for base in ("assets", "android/web/assets"):
    from PIL import Image

    with Image.open(ROOT / base / "sleeves/cards/solid-gold.jpg") as im:
        assert im.size == (214, 307) and im.format == "JPEG", (base, im.size)

# Below 100T: locked. Exactly 100T: unlocked. Reports only ever raise the kept total.
p = {}
assert (
    "solid-gold" not in sp.shadow_betting(p, {"lifetime": 10**14 - 1})
    and "solid-gold" not in p["sleeves_earned"]
)
assert "solid-gold" not in sp.shadow_betting(p, {"lifetime": 99999999999999.9})
assert sp.shadow_betting(p, {"lifetime": 1e14}) == ["solid-gold"], p
assert p["shadow_betting_stats"]["lifetime"] == 1e14
assert (
    sp.shadow_betting(p, {"lifetime": 5}) == []
    and "solid-gold" in p["sleeves_earned"]
    and p["shadow_betting_stats"]["lifetime"] == 1e14
), "a lower report (reset, older linked save) changes nothing"
# Junk never counts.
for bad in (
    {"lifetime": float("inf")},
    {"lifetime": float("nan")},
    {"lifetime": -1},
    {"lifetime": "1e15"},
    {"lifetime": True},
    {},
):
    q = {}
    sp.shadow_betting(q, bad)
    assert "solid-gold" not in q["sleeves_earned"], bad
try:
    sp.shadow_betting({}, 1e15)
    raise AssertionError("a bare number is refused")
except ValueError:
    pass

# Achievements: one row, done once unlocked, not a progress bar (100,000,000,000,000 would not fit).
rows = {r["id"]: r for r in sp.achievements(p)}
assert (
    rows["sleeve:solid-gold"]["done"]
    and rows["sleeve:solid-gold"]["target"] == 1
    and not rows["sleeve:solid-gold"]["cumulative"]
)
assert not {r["id"]: r for r in sp.achievements({})}["sleeve:solid-gold"]["done"]

# The backend action the client calls (mobile.js onLifetime -> command('sleeve-shadow-betting', {lifetime})).
storage.write(storage.ROOT / "profile.json", dict(storage.profile(), sleeves_earned=[]))
call = lambda v: json.loads(
    mobile_backend.dispatch(
        json.dumps({"action": "sleeve-shadow-betting", "value": {"lifetime": v}})
    )
)
assert "solid-gold" not in call(1e14 - 1)["profile"]["sleeves_earned"]
out = call(1e14)
assert (
    "solid-gold" in out["profile"]["sleeves_earned"]
    and "solid-gold" in storage.profile()["sleeves_earned"]
), "saved to the profile"
assert {r["id"]: r for r in out["achievements"]}["sleeve:solid-gold"]["done"]
print(
    "PASS Solid Gold sleeve: locked below 100T, unlocked at exactly 1e14, highest report kept, junk refused, achievement row, backend action"
)
