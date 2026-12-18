"""Withering Soul (boss curse 'drain') keeps its floor when copies stack (Discord, 2026-11-27: 4 copies in a loop
started the duel at 1 LP). Each copy takes 1000 LP (2000 from LVL 2); the result never goes below 2000 (1000 from
LVL 2), and LP already below the floor stay put. Wounded Merchant's 1000 LP and a mirrored Broken Seal are taken before
the curse, so they cannot push the start under its floor; without the curse they keep their own minimum of 1.
"""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import campaign_expansion as ce
import challenge_levels as cl
import content
import storage

base = Path(tempfile.mkdtemp(prefix="withering-soul-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"
profile = storage.profile()
profile["unlocked"] = list(content.PLAYABLE_IDS)
profile["character_levels"] = {"0": 6}
storage.write(base / "profile.json", profile)
checks = 0


def same(a, b, why):
    global checks
    assert a == b, f"{why}: {a!r} != {b!r}"
    checks += 1


# The rule itself.
drained = lambda level, n, start: cl.drained_lp(
    {"challenge_level": level, "curses": ["drain"] * n}, start
)
for n, want in ((1, 7000), (2, 6000), (3, 5000), (4, 4000), (6, 2000), (9, 2000)):
    same(drained(0, n, 8000), want, f"LVL 0, {n} copies")
for n, want in ((1, 6000), (2, 4000), (3, 2000), (4, 1000), (8, 1000)):
    same(drained(2, n, 8000), want, f"LVL 2, {n} copies")
same(drained(4, 4, 4000), 1000, "LVL 4 (4000 LP start), 4 copies")
same(drained(2, 4, 500), 500, "LP already under the floor stay put")
same(drained(0, 0, 8000), 8000, "no curse, no change")
same(
    cl.curse_description({"challenge_level": 2}, "drain", ""),
    "Start this duel with 2000 fewer LP, minimum 1000.",
    "LVL 2 text",
)
same(
    content.CURSES["drain"][1],
    "Start this boss duel with 1000 fewer LP, minimum 2000.",
    "LVL 0 text",
)


# Real duel preparation: a loop boss with 4 copies (3 per loop + the round's 1).
def start_lp(level, lp, copies, artifacts=(), boss=True):
    run = g.new_run(0, random.Random(2), level)
    run["artifacts"] += list(artifacts)
    normals = [cid for cid, c in g.BY_ID.items() if c["data"]["type"] == 0x11][:20]
    first = len(run["pool"])
    run["pool"] += normals + normals
    run["selected"] = list(range(first, len(run["pool"])))
    run.update(
        stage="draft",
        loop=1 if boss else 0,
        round=ce.BOSS_EVERY - 1 if boss else 0,
        lp=lp,
    )
    g.routes(run, random.Random(3))
    run["opponent"] = run["routes"][0]
    if boss:
        count = (
            1
            if level >= 6
            else min(3, (run["round"] + 1) // ce.BOSS_EVERY) + 3 * run["loop"]
        )
        run.setdefault("route_curses", {})[str(run["opponent"])] = [
            "drain"
        ] * copies + ["frailty"] * (count - copies)
    g.prepare_duel(run, random.Random(4))
    return run["duel"]["lp"]


M = "cursed_wounded_merchant"
same(start_lp(2, 8000, 4), 1000, "LVL 2, 4 copies: 1000")
same(start_lp(4, 4000, 4), 1000, "LVL 4, 4 copies: 1000")
same(start_lp(0, 8000, 4), 4000, "LVL 0, 4 copies: 4000")
same(
    start_lp(2, 8000, 4, [M]),
    1000,
    "LVL 2, 4 copies and Wounded Merchant: still 1000 (was 1)",
)
same(start_lp(2, 8000, 4, [M, M]), 1000, "two Merchants: still 1000")
same(
    start_lp(0, 8000, 4, [M]),
    3000,
    "LVL 0: the Merchant and the curse both take their LP",
)
same(start_lp(0, 8000, 4, [M] * 4), 2000, "LVL 0: the floor holds against 4 Merchants")
same(start_lp(2, 8000, 1, [M]), 5000, "1 copy and the Merchant: 8000-1000-2000")
same(
    start_lp(2, 8000, 4, ["glass_shard"]),
    1000,
    "Glass Shard (2000 LP) with 4 copies: 1000",
)
same(
    start_lp(0, 8000, 1, ["glass_shard", M]),
    1000,
    "Glass Shard and the Merchant under the LVL 0 floor: 1000 stays",
)
same(
    start_lp(2, 1500, 4, [M]),
    500,
    "1500 LP and the Merchant: 500, under the floor already",
)
same(start_lp(2, 8000, 0, [M]), 7000, "no Withering Soul: the Merchant alone")
same(
    start_lp(2, 800, 0, [M]),
    1,
    "no Withering Soul: the Merchant keeps its minimum of 1",
)
same(start_lp(2, 8000, 0, [M], boss=False), 7000, "a normal duel with the Merchant")
print("PASS Withering Soul floor:", checks, "checks")
