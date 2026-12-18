"""Saved decks within a run (user, 2026-11-27): the backend stores 3 slots of [pool index, card id] pairs in the run,
refuses anything that doesn't match the pool, loads a slot as a deck (trimmed to the copy limit), refuses fixed decks,
and Tag stores each player's own slots in any phase. Nothing is written to the real saves.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "game"), str(ROOT), str(ROOT / "android")]
import campaign as g
import content
import deck_slots
import mobile_backend as mb

g.save = lambda run: None
mon = next(c["id"] for c in g.CARDS if g.normal_starter(c["id"]))
others = [c["id"] for c in g.CARDS if not g.is_extra(c["id"]) and c["id"] != mon][:40]
pool = [mon] * 4 + others
char = next(
    i
    for i, c in enumerate(content.CHARACTERS)
    if not c.get("copycat") and not c.get("engine_deck")
)
run = {
    "character": char,
    "guaranteed": [],
    "pool": pool,
    "selected": list(range(4, 24)),
    "artifacts": [],
    "curses": [],
    "loop": 0,
    "round": 0,
    "challenge_level": 0,
    "stage": "draft",
}
mb.run = run


def call(action, value=None):
    return json.loads(mb.dispatch(json.dumps({"action": action, "value": value})))


slot = [[i, pool[i]] for i in run["selected"]]
out = call("deck-slots", [slot, None, None])
assert (
    out["runPatch"]["deck_slots"] == [slot, None, None] and run["deck_slots"][0] == slot
)

for bad in (
    [slot, None],
    [[[0, others[0]]], None, None],
    [[[0, pool[0]], [0, pool[0]]], None, None],
    [[[99, 1]], None, None],
    [[["0", pool[0]]], None, None],
):
    try:
        call("deck-slots", bad)
    except ValueError:
        continue
    raise AssertionError(f"accepted a bad slot list: {bad}")
assert run["deck_slots"][0] == slot, "a refused save leaves the slots as they were"

out = call("deck-load", [0, 1, 2, 3])
assert run["selected"] == [0, 1, 2] or sorted(run["selected"])[:3] == [0, 1, 2], run[
    "selected"
]
assert sum(pool[i] == mon for i in run["selected"]) == 3, (
    "a fourth copy is trimmed on load"
)
assert out["runPatch"]["selected"] == run["selected"]
for bad in ([0, 0], [len(pool)], ["1"], list(range(101))):
    try:
        call("deck-load", bad)
    except ValueError:
        continue
    raise AssertionError(f"accepted a bad deck: {bad}")

copycat = next(i for i, c in enumerate(content.CHARACTERS) if c.get("copycat"))
mb.run = dict(run, character=copycat)
try:
    call("deck-load", [4, 5])
except ValueError:
    pass
else:
    raise AssertionError("a fixed deck cannot load a slot")

# Tag: each player's own slots, accepted in any phase.
from tag_campaign import TagCampaign

tag = TagCampaign.__new__(TagCampaign)
tag.players = [dict(run, deck_slots=None), dict(run, pool=pool[:10], selected=[0, 1])]
tag.phase = "duel"
tag.apply(1, "deck-slots", [None, [[0, pool[0]], [1, pool[1]]], None])
assert (
    tag.players[1]["deck_slots"] == [None, [[0, pool[0]], [1, pool[1]]], None]
    and tag.players[0]["deck_slots"] is None
)
try:
    tag.apply(1, "deck-slots", [[[20, pool[20]]], None, None])
except ValueError:
    pass
else:
    raise AssertionError("Tag checks the slots against that player's own pool")
print(
    "PASS saved decks: slots stored and checked, load trims copies, fixed decks refused, Tag slots per player in any phase"
)
