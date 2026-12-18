"""Dec 11 player review, online items (Discord Dec 11).

1. MasterC0re: in a Tag loop's first shop, the second player's Reroll lock failed with "list indices must be integers or
   slices, not NoneType" (TagCampaign.next_loop draws the new routes, which clears each run's opponent, and restock read
   reward_for(run['opponent']) as a .get default even when the run had a shop_reward).
2. totoye: after turning off a mod (GX cards), the app could not start: load_run read g.BY_ID[...] for a shop single the
   card pool no longer has (KeyError 86229493). Now such a shop is restocked.

python -B tests/game/test_online_dec11.py"""

import random
import sys
import tempfile
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as game
import content
import storage

(ROOT / "temp").mkdir(exist_ok=True)

with tempfile.TemporaryDirectory(prefix="online-dec11-", dir=ROOT / "temp") as tmp:
    storage.ROOT = Path(tmp)
    game.SAVE = Path(tmp) / "run.json"
    from tag_campaign import TagCampaign

    p = storage.profile()
    p["unlocked"] = list(range(len(content.CHARACTERS)))
    storage.write(storage.ROOT / "profile.json", p)

    # 1. Discord Dec 11, MasterC0re: Tag loop, first shop, both players lock Reroll (either one first).
    s = TagCampaign([0, 1], [p, p], seed=12)
    for r in s.players:
        game.auto_deck(r)
    s.shared["round"] = content.RUN_LENGTH
    s.shared["gold"] = 900
    s.sync()
    s.phase = "complete"
    for r in s.players:
        r.update(
            stage="complete",
            opponent=2,
            shop_reward=dict(key="DRAW", label="Draw", pack="EN-LOB"),
        )
    s.finale["status"] = "finished"

    def cmd(seat, action, value=None):
        return s.command(
            seat,
            {
                "id": uuid.uuid4().hex,
                "revision": s.revision,
                "action": action,
                "value": value,
            },
        )["result"]

    cmd(0, "loop-vote", True)
    cmd(1, "loop-vote", True)
    assert (
        s.phase == "shop"
        and s.shared["loop"] == 1
        and [r["opponent"] for r in s.players] == [None, None]
    ), "the loop opens on its shop with fresh routes"
    for first in (0, 1):
        gold = s.shared["gold"]
        assert cmd(first, "shop-lock", {"intent": "reroll"}) == {
            "kind": "locked",
            "intent": "reroll",
        }
        result = cmd(1 - first, "shop-lock", {"intent": "reroll"})
        assert (
            result["kind"] == "reroll" and s.shared["gold"] == gold - result["price"]
        ), result
        assert s.shared["shop"] and all(
            r["shop"] == s.shared["shop"] for r in s.players
        )
    # A run with no saved shop_reward and no opponent still restocks (the opponent's pack falls back to a starter pack).
    solo = game.new_run(0, random.Random(4))
    game.auto_deck(solo)
    solo.update(stage="shop", opponent=None, gold=500)
    solo.pop("shop_reward", None)
    game.restock(solo, random.Random(1))
    assert any(x["kind"] == "pack" for x in solo["shop"])
    print("PASS MasterC0re: Tag loop first-shop reroll works for both lock orders")

    # 2. Discord Dec 11, totoye: a saved shop holding a card from a mod that is now off still loads, restocked.
    for sold in (False, True):
        r = game.new_run(1, random.Random(3))
        game.auto_deck(r)
        r.update(stage="shop", gold=200)
        game.restock(r, random.Random(2))
        missing = 86229493 if 86229493 not in game.BY_ID else max(game.BY_ID) + 1
        assert missing not in game.BY_ID
        r["shop"][0] = dict(kind="single", id=missing, price=15, sold=sold)
        game.save(r)
        loaded = game.load_run()
        assert loaded and loaded["stage"] == "shop", "the run still loads"
        assert all(
            x["id"] in game.BY_ID for x in loaded["shop"] if x["kind"] == "single"
        ), "the shop was restocked from cards that exist"
    print(
        "PASS totoye: a shop single from a turned-off mod no longer stops the game from starting"
    )
