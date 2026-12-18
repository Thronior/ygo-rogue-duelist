"""Nov 28 game-logic fixes (dev's answers on Discord), campaign side:
- Kaiba's pack gives a 2-piece XYZ fusion in his two starting packs almost always (TRUANT).
- "Dimension Fusion" is no longer a Staple (Nori).
- Black Tyranno carries Drillago's dev note (CITYDRIVER).
- Duke Devlin has no name line: boss-19.mp3 says "Noah Kaiba".
- Final Message: Destiny Board to the hand; Destiny Board and Spirit Messages untargetable, no longer indestructible.
- Copycat's secret duel never overwrites a saved run (Teq lost slot 1 at loop 5).
- Tag with a Dueling Engine (Deck Assembler) host: the victory deck choice holds the shop instead of blocking the next
  duel for both players, and a room already stuck that way starts its duel (IceRain).
"""

import json
import random
import sys
import tempfile
import uuid
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import card_rarity
import content
import cursed_relics
import relic_fusions
import secret_challenge
import shop_rewards
import storage

(ROOT / "temp").mkdir(exist_ok=True)
base = Path(tempfile.mkdtemp(prefix="logic-nov28-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"
checks = 0

# Kaiba's pack: the premium slot of each of his two DRAFT-SETO-KAIBA packs.
pack = content.PACK_BY_ID["DRAFT-SETO-KAIBA"]
w = pack.get("rarity_weights", {})
two_piece = [
    g.BY_NAME[n]["id"] for n in ("XY-Dragon Cannon", "XZ-Tank Cannon", "YZ-Tank Dragon")
]
assert all(c in pack["rare"] for c in two_piece)
weight = lambda c: card_rarity.weight(c) * float(w.get(str(c), 1))
per_pack = sum(weight(c) for c in two_piece) / sum(weight(c) for c in pack["rare"])
assert content.DRAFTS[str(1)].count("DRAFT-SETO-KAIBA") == 2
start = 1 - (1 - per_pack) ** 2
assert 0.8 <= start < 0.95, start
checks += 1
print(
    f"  Kaiba: {per_pack:.0%} per pack, {start:.0%} for at least one 2-piece fusion in his starting packs"
)

# Dimension Fusion is not a Staple.
assert "Dimension Fusion" not in shop_rewards.STAPLE_SPELLS
checks += 1

# Black Tyranno's dev note, as Drillago's.
notes = json.loads((ROOT / "data/card-dev-notes.json").read_text(encoding="utf8"))[
    "cards"
]
assert notes["38670435"]["en"] == notes["99050989"]["en"] and all(
    notes["38670435"].get(l) for l in ("de", "es", "fr", "it", "ja", "ko", "pt", "zh")
)
checks += 1
assert notes["38670435"]["en"] in g.BY_ID[38670435]["desc"], g.BY_ID[38670435]["desc"]
checks += 1

# Duke Devlin plays no name line (content.json is built by tools/build_android.py --sync-only).
meta = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf-8-sig"))
assert (
    content.CHARACTERS[19]["name"] == "Duke Devlin"
    and "boss-19.mp3" not in meta["bossVoices"]
    and "boss-0.mp3" in meta["bossVoices"]
)
checks += 1

# Final Message text and script.
assert (
    content.ARTIFACTS["final_message"][2]
    == 'When acquired, add each "Destiny Board" and "Spirit Message" card your card pool is missing to your card pool. At the start of each Duel, add 1 "Destiny Board" from your Deck to your hand. "Destiny Board" and "Spirit Message" cards you control cannot be targeted by card effects.'
)
checks += 1
import passives

lua = passives.script(
    {
        "artifacts": ["final_message"],
        "curses": [],
        "round": 1,
        "character": 0,
        "lp": 8000,
    },
    telemetry=False,
)
assert (
    "SendtoHand(tc,0,REASON_RULE)" in lua
    and "EFFECT_CANNOT_BE_EFFECT_TARGET" in lua
    and "EFFECT_INDESTRUCTABLE_EFFECT" not in lua
    and "MoveToField(tc,0,0,LOCATION_SZONE" not in lua
)
checks += 1

# Copycat's secret duel and save slots.
p = storage.profile()
p["unlocked"] = list(content.PLAYABLE_IDS)
storage.write(base / "profile.json", p)


def fill(slot, character):
    r = g.new_run(character, random.Random(slot))
    r["_save_slot"] = slot
    g.save(r)
    return r


storage.select_slot(1)
fill(1, 0)
fill(2, 1)
made = secret_challenge.create(g)
assert made["_save_slot"] == 3 and storage.active_slot() == 3, (
    "the free slot, not the active run"
)
assert (
    storage.read(storage.run_path(1))["character"] == 0
    and storage.read(storage.run_path(2))["character"] == 1
)
checks += 1
# A second secret duel reuses the slot holding the first one.
storage.select_slot(3)
again = secret_challenge.create(g)
assert again["_save_slot"] == 3
checks += 1
storage.select_slot(1)
fill(3, 2)
before = [storage.read(storage.run_path(s)) for s in (1, 2, 3)]
try:
    secret_challenge.create(g)
    raise AssertionError("all three slots hold runs")
except ValueError as e:
    assert str(e) == secret_challenge.NO_FREE_SLOT
assert [
    storage.read(storage.run_path(s)) for s in (1, 2, 3)
] == before and storage.active_slot() == 1
checks += 1
# An empty active slot is used first.
storage.clear_run(2)
storage.select_slot(2)
assert secret_challenge.create(g)["_save_slot"] == 2
checks += 1

# Tag: Deck Assembler host.
from tag_campaign import TagCampaign

p["variants_unlocked"] = True
ENGINE = next(i for i, c in enumerate(content.CHARACTERS) if c.get("engine_deck"))


def tag():
    s = TagCampaign([ENGINE, 0], [p, p], seed=5, variants=(1, 0))
    cmd = lambda seat, action, value=None: s.command(
        seat,
        {
            "id": uuid.uuid4().hex,
            "revision": s.revision,
            "action": action,
            "value": value,
        },
    )
    return s, cmd


def play(s, cmd):
    taken = []
    for seat in (0, 1):
        draft = deepcopy(s.players[seat])
        g.auto_deck(draft)
        opponent = next(i for i in s.players[seat]["routes"] if i not in taken)
        taken.append(opponent)
        cmd(seat, "ready", {"selected": draft["selected"], "opponent": opponent})
    assert s.phase == "duel"
    s.finish(0, 7000, [])
    if cursed_relics.pending(s.players[0]):
        cmd(0, "cursed-choose", s.players[0]["cursed_offer"]["options"][0])
    if cursed_relics.pending(s.players[0]):
        cmd(0, "cursed-skip")


s, cmd = tag()
for rd in range(3):
    play(s, cmd)
    assert s.phase == "shop" and s.players[0]["reward_slots"]["kind"] == "deck"
    cmd(1, "reward-accept", 0)
    cmd(1, "shop-lock", {"intent": "next"})
    # The host has not picked the deck: Next duel is refused for them, and the teammate's lock waits.
    try:
        cmd(0, "shop-lock", {"intent": "next"})
        raise AssertionError("Next duel with a deck still to choose")
    except ValueError as e:
        assert str(e) == "Choose your reward deck first."
    assert s.phase == "shop"
    size = len(s.players[0]["pool"])
    cmd(0, "reward-accept", 0)
    assert (
        not s.players[0]["reward_slots"]["pending"] and len(s.players[0]["pool"]) > size
    )
    cmd(0, "shop-lock", {"intent": "next"})
    assert s.phase == "draft", s.phase
checks += 1
# The teammate's Next duel already waiting: the host's pick moves the team on by itself.
play(s, cmd)
cmd(1, "reward-accept", 0)
cmd(1, "shop-lock", {"intent": "next"})
s.shopping["locks"][0] = (
    "next"  # an older client's lock, taken before this check existed
)
cmd(0, "reward-accept", 0)
assert s.phase == "draft"
checks += 1
# A room saved stuck (deck choice pending in the opponent screen) starts its duel: the first deck is taken.
s.players[0]["reward_slots"] = dict(
    kind="deck",
    duel=None,
    pending=True,
    choices=deepcopy(s.players[0]["reward_slots"].get("choices") or []),
)
assert s.players[0]["reward_slots"]["choices"]
stuck = TagCampaign.restore(deepcopy(s.checkpoint()))
cmd = lambda seat, action, value=None: stuck.command(
    seat,
    {
        "id": uuid.uuid4().hex,
        "revision": stuck.revision,
        "action": action,
        "value": value,
    },
)
size = len(stuck.players[0]["pool"])
play(stuck, cmd)
assert (
    not stuck.players[0]["reward_slots"].get("pending")
    or stuck.players[0]["reward_slots"].get("duel") == stuck.players[0]["duel"]["id"]
)
assert len(stuck.players[0]["pool"]) > size
checks += 1
# Tag rooms at LVL 5+ (Tobias): the view lists the opponent relic, and with no opponent chosen yet it raised
# "list indices must be integers or slices, not NoneType" (CHARACTERS[None]) as the room was created.
import feedback_update

assert (
    feedback_update.opponent_relic(
        {"challenge_level": 6, "opponent": None, "round": 3, "loop": 0}
    )
    is None
)
checks += 1
p6 = deepcopy(p)
p6["character_levels"] = {str(i): 6 for i in content.PLAYABLE_IDS}
p6.pop("variants_unlocked", None)
for lobby in (True, False):
    room = TagCampaign([0, 1], [p6, p6], seed=3, level=6, lobby=lobby)
    for seat in (0, 1):
        assert room.view(seat)["run"]["challenge_level"] == 6
checks += 1
assert feedback_update.opponent_relic(
    {"challenge_level": 6, "opponent": 1, "round": 3, "loop": 0}
), "a chosen opponent still has its relic"
checks += 1
print(
    f"PASS Nov 28 logic: Kaiba fusions, Dimension Fusion, Black Tyranno note, Duke voice, Final Message, Copycat slots, Tag reward deck, Tag LVL 5+ rooms ({checks} checks)"
)
