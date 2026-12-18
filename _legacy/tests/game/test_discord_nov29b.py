"""Discord fixes, 2026-11-29 (second batch), game rules side:
2. Buying a locked relic ends its lock, solo and Tag (Prunk44, MonkehestMan, IceRain: Card Picker came back locked forever).
3. Tag's boss preview gets the teammate's planned boss too (Teq).
6. Encounter relic previews drop relics the shop can no longer offer, however they were gained (Chai).
7. The Attribute relics are "<Attribute> Transplant"; their ids stay attribute_<attr> (Sigma).
"""

import random
import sys
import tempfile
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "android"))
import campaign as g
import content
import shop_rewards
import storage
from content import PLAYABLE_IDS

(ROOT / "temp").mkdir(exist_ok=True)


def shop_with(run, key):
    """Puts relic `key` in the first relic slot of the stock and returns its index."""
    i = next(i for i, x in enumerate(run["shop"]) if x["kind"] == "artifact")
    run["shop"][i] = dict(kind="artifact", id=key, price=10, sold=False)
    return i


with tempfile.TemporaryDirectory(prefix="discord-nov29b-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)

    # 2. Solo: a used-up relic (Card Picker) stays in the pool, so restock used to keep its lock forever.
    rng = random.Random(4)
    run = g.new_run(0, rng)
    run.update(stage="shop", round=2, gold=5000)
    g.restock(run, rng)
    i = shop_with(run, "card_picker")
    assert g.lock_relic(run, i) == {"locked": True} and run["relic_locks"] == [
        "card_picker"
    ]
    g.buy(run, i, random.Random(1))
    assert "card_picker" not in run["artifacts"], "Card Picker is used up on purchase"
    assert run["relic_locks"] == [], run["relic_locks"]
    for seed in range(30):
        run["gold"] = 10**6
        g.reroll_shop(run, random.Random(seed))
        assert [x["id"] for x in run["shop"] if x["kind"] == "artifact"][:1] != [
            "card_picker"
        ] or "card_picker" not in run["relic_locks"]
    assert "card_picker" not in (run.get("relic_locks") or [])
    # A second locked relic keeps its lock when another is bought.
    g.restock(run, random.Random(8))
    i = shop_with(run, "card_picker")
    j = next(k for k, x in enumerate(run["shop"]) if x["kind"] == "artifact" and k != i)
    other = run["shop"][j]["id"]
    g.lock_relic(run, i)
    g.lock_relic(run, j)
    g.buy(run, i, random.Random(2))
    assert run["relic_locks"] == [other], run["relic_locks"]
    # A non-stackable relic is owned after buying and is never stocked again.
    g.buy(run, j, random.Random(3))
    assert other in run["artifacts"] and run["relic_locks"] == []
    for seed in range(30):
        run["gold"] = 10**6
        g.reroll_shop(run, random.Random(seed))
        assert other not in [x["id"] for x in run["shop"] if x["kind"] == "artifact"]
    print(
        "PASS solo: buying a locked relic ends its lock (Card Picker no longer returns locked); other locks stay"
    )

    # 6. Encounter previews: a relic gained outside a purchase leaves its preview when the client next gets the state.
    import mobile_backend as mb

    rng = random.Random(11)
    run = g.new_run(0, rng)
    run.update(stage="shop", round=1, gold=500)
    g.restock(run, rng)
    g.routes(run, rng)
    rewards = run["route_rewards"]
    shown = [v["relic"] for v in rewards.values() if v.get("relic")]
    assert shown, "opponents show guaranteed relics"
    gained = shown[0]
    run["artifacts"].append(gained)
    mb.run = run
    mb.state()
    now = [v.get("relic") for v in run["route_rewards"].values()]
    assert gained not in now, (gained, now)
    pool = set(g.shop_relic_pool(run))
    assert all(r in pool for r in now if r), "every preview passes the shop roll rules"
    assert all(r not in run["artifacts"] or r == "golden_sleeve" for r in now if r)
    # Locked relics are not previewed either.
    run["relic_locks"] = [now[0]] if now[0] else []
    mb.state()
    assert not set(run["relic_locks"]) & {
        v.get("relic") for v in run["route_rewards"].values()
    }
    print(
        "PASS previews: an owned relic leaves the encounter screen and is replaced by one the shop can offer"
    )

    # 7. Renamed relics keep their ids.
    for attr in ("light", "dark", "fire", "water", "wind", "earth"):
        name, _, text = content.ARTIFACTS["attribute_" + attr]
        assert name == attr.capitalize() + " Transplant", name
        assert "Transplant relics" in text and "Surgery" not in text, text
    print(
        "PASS names: Light/Dark/Fire/Water/Wind/Earth Transplant, ids attribute_<attr> unchanged"
    )

    # 2 + 3 in Tag.
    from tag_campaign import TagCampaign

    p = storage.profile()
    p["unlocked"] = [0, 1]
    p["character_levels"] = {"0": 2}
    s = TagCampaign([0, 1], [p, p], level=0, seed=21)

    def command(seat, action, value=None):
        return s.command(
            seat,
            {
                "id": uuid.uuid4().hex,
                "revision": s.revision,
                "action": action,
                "value": value,
            },
        )["result"]

    # 3. Both seats plan a boss; each view carries the teammate's plan.
    plans = [r.get("next_boss") for r in s.players]
    assert all(plans) and plans[0]["opponent"] != plans[1]["opponent"], plans
    for seat in (0, 1):
        v = s.view(seat)["run"]
        assert (
            v["next_boss"] == plans[seat] and v["partner_next_boss"] == plans[1 - seat]
        )
    assert "partner_next_boss" not in s.players[0], (
        "the view adds it; saved runs do not keep it"
    )
    print("PASS Tag: each seat's view has its own and its teammate's next boss")
    routes = s.players[0]["routes"]
    for seat in (0, 1):
        command(seat, "auto")
    command(
        0, "ready", {"opponent": routes[0], "selected": s.players[0]["selected"][:]}
    )
    command(
        1, "ready", {"opponent": routes[1], "selected": s.players[1]["selected"][:]}
    )
    s.finish(0, 7000, [])
    assert s.phase == "shop"
    s.shared["gold"] = 5000
    i = shop_with(s.shared, "card_picker")
    s.sync()
    assert command(1, "relic-lock", i) == {"locked": True} and s.shared[
        "relic_locks"
    ] == ["card_picker"]
    command(1, "shop-cart", {"items": [i]})
    command(0, "shop-lock", {"intent": "buy", "cartRev": s.shopping["cart_rev"]})
    command(1, "shop-lock", {"intent": "buy", "cartRev": s.shopping["cart_rev"]})
    assert s.shared["shop"][i]["sold"], "bought"
    assert not s.shared.get("relic_locks") and all(
        not r.get("relic_locks") for r in s.players
    ), (s.shared.get("relic_locks"), [r.get("relic_locks") for r in s.players])
    print("PASS Tag: buying a locked relic ends the shared lock for both players")
print("PASS test_discord_nov29b.py")
