"""Starting choice relics in solo and Tag runs (KooriJoufu on Discord, Dec 14: with Relic Picker as the starting relic in a
Tag run, the first shop softlocked). A choice relic a run starts with (a mod's loadout, a random starting relic) asks for
its pick as when bought; in Tag the player who brought it answers through the room, the team gets the relic, and the
shop's Next duel waits for the pick."""

import random
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "game"))
import campaign as g
import content
import storage
from tag_campaign import TagCampaign

HOST, GUEST = 0, 1
original = [content.CHARACTERS[i]["starting_relic"] for i in (HOST, GUEST)]


def starting(host, guest=None):
    content.CHARACTERS[HOST]["starting_relic"] = host
    content.CHARACTERS[GUEST]["starting_relic"] = guest or original[1]


def room(seed=7):
    p = storage.profile()
    p["unlocked"] = [HOST, GUEST]
    p["character_levels"] = {str(HOST): 2}
    return TagCampaign([HOST, GUEST], [p, p], level=0, seed=seed)


def command(s, seat, action, value=None, stale=False):
    return s.command(
        seat,
        {
            "id": uuid.uuid4().hex,
            "revision": s.revision - (1 if stale and s.revision else 0),
            "action": action,
            "value": value,
        },
    )


def first_duel(s):
    for seat in (0, 1):
        command(s, seat, "auto")
        choice = next(
            x for x in s.players[seat]["routes"] if x != s.players[1 - seat]["opponent"]
        )
        command(s, seat, "choose", choice)
        command(s, seat, "ready")
    assert s.phase == "duel"
    s.finish(0, 7000, [])
    assert s.phase == "shop"


def leave(s):
    command(s, 0, "shop-lock", {"intent": "next"})
    command(s, 1, "shop-lock", {"intent": "next"})


try:
    # Solo: a starting choice relic asks for its pick (it sat unused before).
    starting("relic_picker")
    r = g.new_run(HOST, random.Random(1), 0, 0)
    assert (
        "relic_picker" not in r["artifacts"]
        and len(r["relic_offer"]["options"]) == 3
        and r["relic_picks"] == 1
    ), (r["artifacts"], r.get("relic_offer"))
    starting("card_picker")
    r = g.new_run(HOST, random.Random(1), 0, 0)
    assert "card_picker" not in r["artifacts"] and r["card_picks"] == 1
    starting("name_changer")
    r = g.new_run(HOST, random.Random(1), 0, 0)
    assert r["artifacts"] == ["name_changer"] and r["name_change_picks"] == 1
    starting("weighted_coins")
    r = g.new_run(HOST, random.Random(1), 0, 0)
    assert r["weight_picks"] == ["weighted_coins"]
    print(
        "PASS solo: a starting Relic Picker, Card Picker, Name Changer or weighted relic asks for its pick"
    )

    # Tag, the report: the host starts with Relic Picker and plays into the first shop without picking.
    starting("relic_picker")
    s = room()
    host, guest = s.players
    offer = host["relic_offer"]["options"]
    assert offer and not set(offer) & set(s.shared["artifacts"]), (
        "the offer never holds a relic the team already has"
    )
    assert not guest.get("relic_offer"), (
        "only the player who brought the Relic Picker picks"
    )
    assert "relic_picker" not in s.shared["artifacts"]
    first_duel(s)
    assert s.shopping_view()["choosing"] == [
        True,
        False,
    ], "the partner sees the host choosing"
    command(s, 1, "shop-lock", {"intent": "next"})
    try:
        command(s, 0, "shop-lock", {"intent": "next"})
        raise AssertionError("left the shop with the pick waiting")
    except ValueError:
        pass
    # The answer reaches the room (it was "Unknown tag action." before, so the required window never closed).
    command(
        s, 1, "shop-cart", {"items": []}
    )  # the teammate acts meanwhile: the pick is an independent command
    command(s, 0, "relic-pick-reroll", stale=True)
    host = s.players[
        0
    ]  # a refused command restores the room from its checkpoint: new run objects
    offer = host["relic_offer"]["options"]
    assert host["relic_offer"]["rerolls_left"] == 0
    command(s, 0, "relic-pick", offer[0])
    assert offer[0] in s.shared["artifacts"] and all(
        offer[0] in p["artifacts"] for p in s.players
    ), "the picked relic is the team's"
    assert not s.choice_waiting(0)
    command(s, 0, "shop-lock", {"intent": "next"})
    assert s.phase == "draft"
    print(
        "PASS tag: a starting Relic Picker asks its owner, blocks Next duel until picked, and the team gets the relic"
    )

    # Picked in the draft, before the first duel (the Tag screen asks there first).
    starting("relic_picker")
    s = room(seed=11)
    pick = s.players[0]["relic_offer"]["options"][1]
    command(s, 0, "relic-pick", pick)
    assert pick in s.players[1]["artifacts"] and not s.choice_waiting(0)
    first_duel(s)
    leave(s)
    assert s.phase == "draft"
    print("PASS tag: the starting pick can be made in the draft before the first duel")

    # Both players start with Relic Picker: one pick each; the second offer drops a relic the first one took.
    starting("relic_picker", "relic_picker")
    s = room(seed=3)
    assert s.shared["gold"] == 40, "a consumed Relic Picker is no duplicate relic"
    a, b = (
        s.players[0]["relic_offer"]["options"],
        s.players[1]["relic_offer"]["options"],
    )
    shared = next((k for k in a if k in b), None)
    if shared is None:
        s.players[1]["relic_offer"]["options"][0] = shared = a[0]
    command(s, 0, "relic-pick", shared)
    assert shared not in s.players[1]["relic_offer"]["options"], (
        "the guest is never offered a relic the team now has"
    )
    command(s, 1, "relic-pick", s.players[1]["relic_offer"]["options"][0])
    assert not any(s.choice_waiting(x) for x in (0, 1))
    print(
        "PASS tag: two starting Relic Pickers give one pick each, never the same relic"
    )

    # Card Picker: the guest's own pool.
    starting(original[0], "card_picker")
    s = room()
    assert s.players[1]["card_picks"] == 1 and not s.players[0].get("card_picks")
    pools = [len(p["pool"]) for p in s.players]
    card = next(c["id"] for c in g.CARDS if c["name"] == "Dark Magician")
    command(s, 1, "card-pick", card)
    assert (
        s.players[1]["pool"][-1] == card
        and len(s.players[0]["pool"]) == pools[0]
        and not s.choice_waiting(1)
    )
    print("PASS tag: a starting Card Picker adds the card to its owner's pool")

    # Name Changer and weighted relics are team relics: one copy, the host chooses, both runs use the choice.
    import choice_relics

    starting("name_changer", "name_changer")
    s = room()
    assert (
        s.shared["artifacts"].count("name_changer") == 1
        and s.players[0]["name_change_picks"] == 1
        and not s.players[1]["name_change_picks"]
    )
    setcode = next(
        a["setcode"] for a in choice_relics.archetypes() if a.get("name_changer", True)
    )
    command(s, 0, "name-change", setcode)
    assert all(p["name_changes"] == [setcode] for p in s.players)
    starting("weighted_coins")
    s = room()
    command(s, 0, "weight-pick", 1)
    assert all(p.get("weighted_coin") == 1 for p in s.players) and not s.choice_waiting(
        0
    )
    print(
        "PASS tag: a starting Name Changer or weighted relic is chosen once for both players"
    )
finally:
    (
        content.CHARACTERS[HOST]["starting_relic"],
        content.CHARACTERS[GUEST]["starting_relic"],
    ) = original
