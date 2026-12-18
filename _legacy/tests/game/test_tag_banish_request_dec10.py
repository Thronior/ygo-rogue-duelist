"""Tag banish requests (Ago on Discord, user 2026-12-10, option B): one player's banish only asks; the relic is banished and
paid for when the teammate agrees, at the team's price of that moment (20, +10 per banish, at most 60). The asker can
withdraw, the teammate can decline. A waiting relic cannot be picked or asked again; a reroll or leaving the shop clears
requests. Both seats see the same state, a retried confirm never pays twice, and old saves load.

python tests/game/test_tag_banish_request_dec10.py [views.json]  (the optional path receives views for the UI test)
"""

import json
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
with tempfile.TemporaryDirectory(
    prefix="tag-banish-request-", dir=ROOT / "temp"
) as tmp:
    storage.ROOT = Path(tmp)
    game.SAVE = Path(tmp) / "run.json"
    from tag_campaign import TagCampaign

    p = storage.profile()
    p["unlocked"] = list(range(len(content.CHARACTERS)))
    s = TagCampaign([0, 1], [p, p], seed=31)
    for r in s.players:
        game.auto_deck(r)
    s.phase = "shop"
    s.shared["gold"] = 500
    for r in s.players:
        r.update(opponent=2, stage="shop")
    with s.scope(0):
        game.restock(s.players[0], s.rng)
    s.shared["shop"] = s.players[0]["shop"]
    s.sync()

    def cmd(seat, action, value=None, id=None, revision=None):
        return s.command(
            seat,
            {
                "id": id or uuid.uuid4().hex,
                "revision": s.revision if revision is None else revision,
                "action": action,
                "value": value,
            },
        )["result"]

    def refused(seat, action, value, match):
        before = s.checkpoint()
        try:
            cmd(seat, action, value)
        except ValueError as error:
            assert match in str(error), (match, str(error))
            assert s.checkpoint() == before, "a refused command changes nothing"
            return
        raise AssertionError(f"{action} {value} was accepted")

    relics = lambda: [
        i
        for i, x in enumerate(s.shared["shop"])
        if x["kind"] == "artifact" and not x.get("sold")
    ]
    at = lambda i: {"index": i, "id": s.shared["shop"][i]["id"]}
    both = lambda key: [s.view(seat)["shopping"][key] for seat in (0, 1)]
    a, b, c = relics()[:3]
    ka = s.shared["shop"][a]["id"]
    views = {}

    # 1. Seat 0 asks. Nothing is paid or banished; both seats see the request; the relic left both carts; buy locks reset.
    cmd(1, "shop-cart", {"items": [a]})
    cmd(0, "shop-lock", {"intent": "buy", "cartRev": s.shopping["cart_rev"]})
    old = s.revision
    cmd(
        1, "mark", [s.players[1]["pool"][0], 1]
    )  # the teammate acts in between: requests are independent commands
    assert cmd(0, "relic-banish", at(a), revision=old) == {"requested": ka}
    assert (
        s.shared["gold"] == 500
        and s.shared.get("relic_banishes") in (None, [])
        and not s.shared["shop"][a].get("sold")
    )
    assert both("banishes") == [[{"index": a, "id": ka, "seat": 0}]] * 2, both(
        "banishes"
    )
    assert s.shopping["carts"] == [[], []] and s.shopping["locks"] == [None, None]
    views["requested"] = [s.view(0), s.view(1)]
    # While it waits: nobody can pick it, the asker cannot ask again, Buy needs a cart without it.
    refused(1, "shop-cart", {"items": [a]}, "waiting for a banish answer")
    refused(0, "shop-cart", {"items": [a]}, "waiting for a banish answer")
    refused(0, "relic-banish", at(a), "already asked")
    # 2. Seat 1 agrees (the Banish button sends relic-banish): paid once, 20 coins, sold out and banished for both seats.
    confirm = uuid.uuid4().hex
    result = cmd(1, "relic-banish", at(a), id=confirm)
    assert (
        result["banished"] == ka and result["price"] == 20 and s.shared["gold"] == 480
    ), (result, s.shared["gold"])
    for seat in (0, 1):
        v = s.view(seat)
        assert (
            v["run"]["gold"] == 480
            and v["run"]["relic_banishes"] == [ka]
            and v["run"]["shop"][a]["sold"]
        ), seat
        assert v["shopping"]["banishes"] == [], seat
    views["confirmed"] = [s.view(0), s.view(1)]
    # No double pay: the same command again returns its receipt, a fresh one finds the relic gone.
    assert (
        cmd(1, "relic-banish", at(a), id=confirm) == result and s.shared["gold"] == 480
    )
    refused(1, "relic-banish", {"index": a, "id": ka}, "Only relics in stock")
    refused(0, "relic-banish-cancel", {"index": a, "id": ka}, "Only relics in stock")

    # 3. Decline: seat 1 asks, seat 0 says no. Nothing paid; the relic can be picked again.
    kb = s.shared["shop"][b]["id"]
    assert cmd(1, "relic-banish", at(b)) == {"requested": kb}
    views["partner-asked"] = [s.view(0), s.view(1)]
    assert cmd(0, "relic-banish-cancel", at(b)) == {"declined": kb}
    assert (
        both("banishes") == [[], []]
        and s.shared["gold"] == 480
        and not s.shared["shop"][b].get("sold")
    )
    cmd(0, "shop-cart", {"items": [b]})
    cmd(0, "shop-cart", {"items": []})
    refused(0, "relic-banish-cancel", at(b), "already ended")

    # 4. Withdraw: seat 0 asks, then takes it back. A late "yes" from a stale screen then only asks (it never pays alone).
    assert cmd(0, "relic-banish", at(b)) == {"requested": kb}
    assert (
        cmd(0, "relic-banish-cancel", at(b)) == {"withdrawn": kb}
        and s.shared["gold"] == 480
    )
    assert (
        cmd(1, "relic-banish", at(b)) == {"requested": kb} and s.shared["gold"] == 480
    )
    cmd(1, "relic-banish-cancel", at(b))

    # 5. Price at agreement time: two requests wait at once; each agreement pays the price of its moment (30, then 40).
    kc = s.shared["shop"][c]["id"]
    cmd(0, "relic-banish", at(b))
    cmd(1, "relic-banish", at(c))
    assert len(s.view(0)["shopping"]["banishes"]) == 2
    assert (
        cmd(0, "relic-banish", at(c))["price"] == 30
        and cmd(1, "relic-banish", at(b))["price"] == 40
    )
    assert s.shared["gold"] == 480 - 30 - 40 and s.shared["relic_banishes"] == [
        ka,
        kc,
        kb,
    ], s.shared["relic_banishes"]
    # Both players tapping the same relic at once: the second tap is the agreement.
    s.shared["gold"] = 9999
    s.sync()
    cmd(0, "shop-lock", {"intent": "reroll"})
    cmd(1, "shop-lock", {"intent": "reroll"})
    d = relics()[0]
    kd = s.shared["shop"][d]["id"]
    old = s.revision
    cmd(0, "relic-banish", at(d), revision=old)
    assert cmd(1, "relic-banish", at(d), revision=old)["price"] == 50

    # 6. A team that cannot pay is refused when asking, and again when agreeing (coins spent in between).
    s.shared["gold"] = 59
    s.sync()
    e = relics()[0]
    refused(0, "relic-banish", at(e), "Not enough coins for a banish")
    s.shared["gold"] = 60
    s.sync()
    cmd(0, "relic-banish", at(e))
    s.shared["gold"] = 10
    s.sync()
    refused(1, "relic-banish", at(e), "Not enough coins for a banish")
    assert len(s.banish_requests()) == 1, (
        "the request still waits after a refused agreement"
    )

    # Cards and packs cannot be asked about.
    card = next(i for i, x in enumerate(s.shared["shop"]) if x["kind"] != "artifact")
    refused(0, "relic-banish", at(card), "Only relics in stock")

    # 7. A reroll clears requests, and so does leaving the shop.
    s.shared["gold"] = 9999
    s.sync()
    cmd(0, "shop-lock", {"intent": "reroll"})
    cmd(1, "shop-lock", {"intent": "reroll"})
    assert both("banishes") == [[], []] and s.shopping["banishes"] == []
    f = relics()[0]
    cmd(1, "relic-banish", at(f))
    # Saves keep a waiting request; saves from before requests load without one.
    r = TagCampaign.restore(json.loads(json.dumps(s.checkpoint())))
    assert r.view(0)["shopping"]["banishes"] == s.banish_requests()
    legacy = s.checkpoint()
    legacy["shopping"].pop("banishes")
    assert (
        TagCampaign.restore(json.loads(json.dumps(legacy))).view(1)["shopping"][
            "banishes"
        ]
        == []
    )
    cmd(0, "shop-lock", {"intent": "next"})
    cmd(1, "shop-lock", {"intent": "next"})
    assert (
        s.phase == "draft"
        and s.shopping["banishes"] == []
        and kd in s.shared["relic_banishes"]
    )
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(json.dumps(views), encoding="utf8")
    print(
        "PASS Tag banish requests: ask without paying, teammate agrees (paid once at that moment's price, gone for both seats), decline, withdraw, no picking or asking twice while waiting, reroll and leaving clear requests, saves"
    )
