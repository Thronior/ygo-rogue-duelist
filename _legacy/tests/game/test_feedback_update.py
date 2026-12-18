import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import challenge_levels as cl
import content
import feedback_update as f
import storage

base = Path(tempfile.mkdtemp(prefix="feedback-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"
g.RUNTIME = base / "runtime"
g.RUNTIME.mkdir()
p = storage.profile()
p["unlocked"] = list(content.PLAYABLE_IDS)
p["character_levels"] = {"0": 6}
storage.write(base / "profile.json", p)
assert cl.unlocked(p, 0) == 6
q = {"character": 0, "challenge_level": 5}
cl.award({"character_levels": {"0": 4}}, q)
assert q["level_unlocked"] == 6
r = g.new_run(0, random.Random(2), 6)
r["pool"] = [
    c["id"] for c in g.CARDS if c["data"]["type"] & 1 and not c["data"]["type"] & 64
][:40]
r["selected"] = list(range(40))
for round_, expected in [(0, 1), (1, 1), (2, 2), (3, 2), (5, 3), (8, 4)]:
    r["round"] = round_
    r["stage"] = "draft"
    r["lp"] = 4000
    g.routes(r, random.Random(round_))
    r["opponent"] = r["routes"][0]
    g.prepare_duel(r, random.Random(round_))
    assert len(r["curses"]) == expected, (round_, r["curses"])
    assert r["opponent_relic"] in content.ART_INFO
    g.prepare_duel(r, random.Random(round_))
    assert len(r["curses"]) == expected, "duplicate curse"
    assert r["new_cards_from"] == len(r["pool"])
print(
    "PASS persistent curses across ordinary and boss duels, no double commit; Level 6 and opponent relic"
)
# Level 5 adds the opponent relic; curses persist only from Level 6 (swapped 2026-10-29).
r = g.new_run(0, random.Random(3), 5)
r["pool"] = [
    c["id"] for c in g.CARDS if c["data"]["type"] & 1 and not c["data"]["type"] & 64
][:40]
r["selected"] = list(range(40))
for round_, expected in [(0, 0), (1, 0), (2, 1), (3, 0)]:
    r["round"] = round_
    r["stage"] = "draft"
    r["lp"] = 4000
    g.routes(r, random.Random(round_))
    r["opponent"] = r["routes"][0]
    g.prepare_duel(r, random.Random(round_))
    assert len(r["curses"]) == expected, (round_, r["curses"])
    assert r["opponent_relic"] in content.ART_INFO
assert "persistent_curses" not in r
assert f.opponent_relic({"challenge_level": 4, "opponent": r["opponent"]}) is None
print("PASS Level 5 opponent relic without persistent curses")
r["artifacts"] = ["dna_rewrite"]
r.pop("monster_type", None)
try:
    f.require_type_choice(r)
except ValueError:
    pass
else:
    raise AssertionError("Type choice missing")
f.choose_type(r, "Divine-Beast")
f.require_type_choice(r)
assert "2097152" in f.type_script(r)
# Selling DNA Rewrite forgets the Type, so buying it again asks again (Discord, 2026-10-31).
held = dict(r, stage="shop", gold=0, artifacts=["dna_rewrite", "dna_rewrite"])
g.sell_relic(held, "dna_rewrite")
assert held["monster_type"] == "Divine-Beast", "a second copy keeps the Type"
g.sell_relic(held, "dna_rewrite")
assert "monster_type" not in held, "the last copy forgets it"
held["artifacts"].append("dna_rewrite")
try:
    f.require_type_choice(held)
except ValueError:
    pass
else:
    raise AssertionError("Buying it again must ask for a Type")
try:
    f.choose_type(r, "Dragon")
except ValueError:
    pass
else:
    raise AssertionError("choice changed")
from collections import Counter

rng = random.Random(7)
counts = Counter()
for _ in range(50000):
    counts.update(f.draw_curses(rng, 1))
mean = sum(n for k, n in counts.items() if k != "relic_seal") / (len(counts) - 1)
assert 0.45 < counts["relic_seal"] / mean < 0.55
for seed in range(40):
    curses = f.draw_curses(random.Random(seed), 40)
    assert curses.count("mercy") <= 1, (
        "Dulled Edge repeated within one opponent",
        seed,
        curses,
    )
assert f.dedupe_curses(["mercy", "mercy"], per_encounter=True) == ["mercy"]
assert f.dedupe_curses(["mercy", "mercy"]) == [
    "mercy",
    "mercy",
], "Dulled Edge may reappear on a later opponent"
mercy_seed = next(
    seed for seed in range(500) if f.draw_curses(random.Random(seed), 1) == ["mercy"]
)
assert f.draw_curses(random.Random(mercy_seed), 1, existing=["mercy"]) == ["mercy"], (
    "previous encounters must not block Dulled Edge"
)
print(
    "PASS Type choice validation, half-weight Relic Seal, and one Dulled Edge per opponent"
)
