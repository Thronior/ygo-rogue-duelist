"""Discord fixes, 2026-11-30 (Python side).
1. Tag Duel: buying Harpies of a Feather next to Harpie's Feather (they fuse into Harpie Lady Sisters' Nest) failed with
   "'NoneType' object has no attribute 'extend'" (Pakei): the shared 'fusion_events' copied back to the seat was None.
2. Gadget Gadget (fused Gadget Call + Gadget Stronghold) still puts a Stronghold the Moving Fortress in a Deck without one
   (KooriJoufu): its Normal Summon effect searches it from the Deck.
3. Field of Attraction's text names Valkyrion the Magna Warrior (JadeTakesNaps; user: "fair point, will do"), in 8 languages.
4. A dealt Fairy Box shell keeps its 500 LP upkeep in the text (Dennis: a randomized Soul Rope charged it silently), and
   older saved cards get the sentence when loaded."""

import json
import sys
import tempfile
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))  # tools/ helpers (source_text, ...)
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import storage

(ROOT / "temp").mkdir(exist_ok=True)
storage.ROOT = Path(tempfile.mkdtemp(prefix="discord-nov30-", dir=ROOT / "temp"))
import content
import relic_fusions
from tag_campaign import TagCampaign

# 1. The fusion itself with a None list, then the real Tag purchase.
# Harpie's Call is the Nest's third piece since 2026-12-01 (user).
run = {
    "artifacts": ["harpie_feather", "harpies_call", "harpies_of_a_feather"],
    "fusion_events": None,
    "history_mode": "tag",
}
made = relic_fusions.fuse(run)
assert (
    [m["relic"] for m in made] == ["harpie_nest"]
    and run["fusion_events"] == made
    and "harpie_nest" in run["artifacts"]
)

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


routes = s.players[0]["routes"]
for seat in (0, 1):
    command(seat, "auto")
command(0, "ready", {"opponent": routes[0], "selected": s.players[0]["selected"]})
command(1, "ready", {"opponent": routes[1], "selected": s.players[1]["selected"]})
s.finish(0, 7000, [])
assert s.phase == "shop"
s.shared["gold"] = 900
s.shared["artifacts"] = ["harpie_feather", "harpies_call"]
s.shared["fusion_events"] = None
s.shared["shop"][0] = dict(
    kind="artifact", id="harpies_of_a_feather", price=90, sold=False
)
s.sync()
command(0, "shop-cart", {"items": [0]})
rev = s.shopping["cart_rev"]
command(0, "shop-lock", {"intent": "buy", "cartRev": rev})
event = command(1, "shop-lock", {"intent": "buy", "cartRev": rev})
assert event["kind"] == "buy", event
assert (
    "harpie_nest" in s.shared["artifacts"]
    and "harpie_feather" not in s.shared["artifacts"]
), s.shared["artifacts"]
assert [m["relic"] for m in s.shared["fusion_events"]] == ["harpie_nest"]
print("PASS Tag: Harpies of a Feather buys and fuses with no fusion events yet")

# 2. The duel Deck gets a Stronghold for Gadget Gadget as it did for Gadget Stronghold.
import inspect

import campaign_expansion
from source_text import has

src = inspect.getsource(campaign_expansion)
assert has(
    src,
    "(owns(duel_run,'gadget_stronghold') or owns(duel_run,'gadget_gadget')) and STRONGHOLD not in main",
)
import approved_relics as ar

assert not ar.has({"artifacts": ["gadget_gadget"]}, "gadget_stronghold"), (
    "the piece effect itself is gone (the fused relic searches instead)"
)
print("PASS Gadget Gadget: a Deck without Stronghold gets one to search")
# 2b. ...and it starts in the hand (user, 2026-11-30) through the piece's own startup effect, once: the effect skips when a
# Stronghold is already in the hand, so a Magic Mirror copy of Gadget Stronghold next to it adds no second one.
import approved_relic_effects
import passives

hand = "LOCATION_HAND,0,1,nil,13955608) then return end"
assert hand in approved_relic_effects.effect("approved_gadget_stronghold")
lua = lambda arts: passives.script(
    {"artifacts": arts, "cursed_artifacts": [], "curses": [], "challenge_level": 0},
    telemetry=False,
)
assert lua(["gadget_gadget"]).count(hand) == 1, (
    "Gadget Gadget runs the starting-hand effect once"
)
assert hand not in lua(["gadget_call"]), "Gadget Call alone does not"
text = content.ARTIFACTS["gadget_gadget"][2]
assert text.startswith(
    'Add 1 "Stronghold the Moving Fortress" to your starting hand. "Gadget" monsters you control gain 500 ATK.'
), text
assert "Gadget Call" not in text and "Gadget Stronghold" not in text, (
    "the text never names the pieces"
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    assert table.get(text), lang
print(
    "PASS Gadget Gadget: the Stronghold starts in the hand, once (text in 8 languages)"
)

# 3. Field of Attraction.
import variant_relics

src = inspect.getsource(variant_relics)
assert (
    'or 1 "Valkyrion the Magna Warrior", from your Deck to your hand.' in src
    and "c:IsCode(75347539)" in src
)
key = 'Each time you Normal Summon a "Magnet Warrior" monster, add 1 "Magnet Warrior" monster with a different name, or 1 "Valkyrion the Magna Warrior", from your Deck to your hand.'
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    assert table.get(key), lang
print("PASS Field of Attraction: Valkyrion in the search and the text (8 languages)")

# 4. Randomized Fairy Box shell: the upkeep is in the text, old cards get it on load.
# Since the block split (Nov 30, data/randomizer-splits.json) Fairy Box is dealt as pieces: its timing, a 'coin' wrapper,
# 'attacker_zero' and the 'upkeep' each go to any card. Every dealt upkeep is written in the text, and a dealt coin is
# tossed for Heads (the wrapper's Lua), never called.
import randomizer

split = json.loads((ROOT / "data/randomizer-splits.json").read_text(encoding="utf8"))[
    "splits"
]["fairy_box"]["Fairy Box"]
assert [p["k"] for p in split[0]["acts"]] == ["attacker_zero"] and {
    p["k"] for p in split[0]["others"]
} == {"coin", "upkeep"}, split
seen = coins = 0
for seed in range(40):
    for c in randomizer.make_cards(seed, [("trap", "Continuous")] * 30):
        for e in c.get("effects") or []:
            n = [p.get("n", 500) for p in e.get("others", []) if p.get("k") == "upkeep"]
            if n:
                seen += 1
                assert (
                    f"During your Standby Phase, pay {n[0]} LP or destroy this card."
                    in c["desc"]
                ), c["desc"]
            if any(
                p.get("k") == "coin" and (p.get("coins") or 1) == 1
                for p in e.get("others", [])
            ):
                coins += 1
                assert "oss a coin. Heads:" in c["desc"], c["desc"]
    if seen >= 3 and coins >= 3:
        break
assert seen, "no dealt upkeep"
assert coins, "no dealt coin toss"
old = [
    {
        "id": 1,
        "desc": "When your opponent's monster declares an attack, toss a coin; if it is Heads, the attacking monster's ATK becomes 0 until the end of the Battle Phase.",
        "effects": [
            {
                "kind": "continuous",
                "whole": True,
                "acts": [{"k": "fairy_box"}],
                "others": [{"k": "upkeep", "n": 500}],
            }
        ],
    }
]
randomizer.add_missing_upkeep(old)
randomizer.add_missing_upkeep(old)
assert old[0]["desc"].endswith(
    "Battle Phase. During your Standby Phase, pay 500 LP or destroy this card."
), old[0]["desc"]
lua = (ROOT / "data/randomizer/randomizer.lua").read_text(encoding="utf8")
body = lua[lua.index("R.Aura.fairy_box=") : lua.index("R.Aura.tiki_soul_protect=")]
assert "Duel.TossCoin(tp,1)==COIN_HEADS" in body and "CallCoin" not in body, (
    "heads, as the text says, not a call"
)
wrap = lua[lua.index("elseif w.k=='coin'") : lua.index("elseif w.k=='call'")]
assert "TossCoin" in wrap and "CallCoin" not in wrap, (
    "a dealt coin is tossed, not called"
)
print(
    "PASS randomized Fairy Box shell: upkeep in the text, a plain coin toss like the text"
)
