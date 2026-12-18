"""The 2026-12-08 boss curses on the campaign side: Time Limit is as rare as Relic Seal in boss curse offers and never
stacks, Junk and Tribute Payment stack, Junk's cards come from the Stinkers pack, and the texts follow the curse pattern.
The duel rules themselves are checked in the real core by android/test_curses_dec8.mjs.

  python/python.exe tests/game/test_curses_dec8.py
"""

import random
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import approved_relic_effects as a  # noqa: E402
import challenge_levels as c
import content
import feedback_update as f
import passives

NEW = ("time_limit", "junk", "tribute_payment")
assert all(k in content.CURSES for k in NEW)

# Rarity: the same half weight as Relic Seal, in the same draw every boss offer uses.
assert f.RARE_CURSES == {"relic_seal", "time_limit"}
rng = random.Random(11)
counts = Counter()
for _ in range(120000):
    counts.update(f.draw_curses(rng, 1))
common = [n for k, n in counts.items() if k not in f.RARE_CURSES]
mean = sum(common) / len(common)
for key in ("relic_seal", "time_limit"):
    assert 0.45 < counts[key] / mean < 0.55, (key, counts[key] / mean)
assert 0.85 < counts["time_limit"] / counts["relic_seal"] < 1.15, counts
for key in ("junk", "tribute_payment"):
    assert 0.9 < counts[key] / mean < 1.1, (key, counts[key] / mean)

# Stacking: Time Limit applies once, like Relic Seal and Miller; the other two add up (Challenge Level 6).
for level in (0, 2, 6):
    assert "time_limit" in f.nonstackable_curses(level)
    assert f.dedupe_curses(["time_limit", "time_limit"], level) == ["time_limit"]
    assert f.dedupe_curses(
        ["junk", "junk", "tribute_payment", "tribute_payment"], level
    ) == ["junk", "junk", "tribute_payment", "tribute_payment"]
for seed in range(200):
    assert f.draw_curses(random.Random(seed), 80, 6).count("time_limit") <= 1
    assert "time_limit" not in f.draw_curses(
        random.Random(seed), 3, 6, existing=["time_limit"]
    )

# Texts: amplified (Challenge Level 2+) differs from the base text; stacked copies use the game's ×N pattern.
for key in NEW:
    assert (
        c.curse_description(dict(challenge_level=2), key, content.CURSES[key][1])
        != content.CURSES[key][1]
    ), key
    assert (
        c.curse_description(dict(challenge_level=1), key, content.CURSES[key][1])
        == content.CURSES[key][1]
    ), key
row = [
    r
    for r in c.active_modifiers(dict(curses=["junk", "junk"], challenge_level=6))
    if r.get("key") == "junk"
][0]
assert row["name"] == "Junk ×2" and row["description"].endswith(" Applies 2 times."), (
    row
)

# Junk's cards: Stinkers pack cards, 5 per copy (10 amplified), the same for every attempt at one duel.
pack = content.PACK_BY_ID[a.JUNK_PACK]
stinkers = set(pack["common"]) | set(pack["rare"])
run = dict(
    curses=["junk"], artifacts=[], challenge_level=0, started_at=42, round=5, loop=0
)
for curses, level, n in (
    (["junk"], 0, 5),
    (["junk"], 2, 10),
    (["junk", "junk"], 0, 10),
    (["junk", "junk"], 6, 20),
):
    lua = a.junk(
        dict(run, curses=curses, challenge_level=level), 2 if level >= 2 else 1
    )
    codes = [int(x) for x in lua.split("ipairs({")[1].split("})")[0].split(",")]
    assert len(codes) == n and set(codes) <= stinkers and len(set(codes)) == n, (
        curses,
        level,
        codes,
    )
assert a.junk_cards(run, 5) == a.junk_cards(dict(run), 5)
assert a.junk(dict(run, curses=[]), 1) == ""

# The duel script carries each curse only when it is active.
plain = passives.script(dict(run, curses=[]))
for key, marker in (
    ("time_limit", "95308449"),
    ("junk", "SEQ_DECKSHUFFLE"),
    ("tribute_payment", "GetTributeRequirement"),
):
    assert (
        marker not in plain
        or key == "junk"
        and "Duel.SendtoDeck(g,nil,SEQ_DECKSHUFFLE" not in plain
    )
    assert marker in passives.script(dict(run, curses=[key])), key
assert "EFFECT_CANNOT_SUMMON" in passives.script(
    dict(run, curses=["tribute_payment"], challenge_level=2)
)
print(
    "PASS Time Limit as rare as Relic Seal and once only; Junk and Tribute Payment stack; Junk draws Stinkers cards"
)
