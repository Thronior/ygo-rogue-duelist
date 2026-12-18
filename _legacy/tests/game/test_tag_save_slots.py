# Tag save slots (user, 2026-11-29): the host picks a slot for a new Tag run, the run is saved there for both players,
# and hosting "Resume" moves it into a new room where whoever joins plays seat 2.
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "game"), str(ROOT), str(ROOT / "android")]
(ROOT / "temp").mkdir(exist_ok=True)
import campaign as g
import mobile_backend as b
import storage

base = Path(tempfile.mkdtemp(prefix="tag-slots-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"
g.RUNTIME = base / "runtime"
g.RUNTIME.mkdir()


def call(action, value=None):
    try:
        return json.loads(b.dispatch(json.dumps(dict(action=action, value=value))))
    except ValueError as error:
        return {"error": str(error)}


def result(action, value=None):
    out = call(action, value)
    assert "error" not in out, out
    return out.get("result")


host = storage.profile()
guest = dict(storage.profile(), marker="first-guest")

# A lobby never replaces what the chosen slot holds.
storage.write(
    storage.tag_slot_path(2),
    {"phase": "shop", "players": [{"character": 5}, {"character": 6}], "shared": {}},
)
view = result(
    "tag-create",
    {
        "code": "AAAAA",
        "characters": [0, 1],
        "variants": [0, 0],
        "profiles": [host, guest],
        "level": 0,
        "lobby": True,
        "slot": 2,
    },
)
assert (
    view["phase"] == "lobby"
    and storage.read(storage.tag_slot_path(2))["players"][0]["character"] == 5
)
# Starting the run writes it to the slot, with both players' runs and the room code.
result(
    "tag-command",
    {
        "seat": 0,
        "request": {
            "id": "start-1",
            "revision": b.tag_session.revision,
            "action": "start",
        },
    },
)
saved = storage.read(storage.tag_slot_path(2))
assert (
    saved["phase"] != "lobby"
    and saved["room_code"] == "AAAAA"
    and saved["save_slot"] == 2
    and saved["saved_at"] > 0
)
assert [p["character"] for p in saved["players"]] == [0, 1] and all(
    p["pool"] for p in saved["players"]
)
assert not (base / "tag-host.json").exists(), (
    "a slotted run never writes the old single save"
)
slots = result("tag-slots")
assert [s["run"] is not None for s in slots] == [False, True, False]
assert (
    slots[1]["run"]["characters"] == [0, 1]
    and slots[1]["run"]["phase"] == saved["phase"]
)
print(
    "PASS lobby keeps the slot, started run saved in the chosen slot with both players"
)

# Rejoining the same room restores from the slot.
b.tag_session = None
view = result("tag-restore", {"code": "AAAAA", "optional": False})
assert view["phase"] == saved["phase"] and b.tag_session.save_slot == 2
assert result("tag-restore", {"code": "ZZZZZ", "optional": True}) is None
assert "error" in call("tag-restore", {"code": "ZZZZZ", "optional": False})
print("PASS same-room rejoin restores from the slot")

# Resume: a new room, current profiles, the joiner is seat 2, and the slot follows the new code.
b.tag_session = None
newcomer = dict(storage.profile(), marker="new-guest")
view = result("tag-resume", {"code": "BBBBB", "slot": 2, "profiles": [host, newcomer]})
assert (
    view["phase"] == saved["phase"]
    and b.tag_session.room_code == "BBBBB"
    and b.tag_session.profiles[1]["marker"] == "new-guest"
    and not b.tag_session.paused
)
again = storage.read(storage.tag_slot_path(2))
assert (
    again["room_code"] == "BBBBB"
    and again["players"][1]["pool"] == saved["players"][1]["pool"]
)
b.tag_session = None
assert result("tag-restore", {"code": "BBBBB"})["phase"] == saved["phase"]
assert "error" in call(
    "tag-resume", {"code": "CCCCC", "slot": 3, "profiles": [host, guest]}
), "an empty slot cannot be resumed"
assert "error" in call(
    "tag-resume", {"code": "CCCCC", "slot": 4, "profiles": [host, guest]}
)
print(
    "PASS resume moves the run to a new room code; joiner takes seat 2 with their own profile"
)

# A lost run frees its slot.
data = storage.read(storage.tag_slot_path(2))
data["phase"] = "gameover"
storage.write(storage.tag_slot_path(2), data)
assert (
    result("tag-slots")[1]["run"] is None
    and storage.read(storage.tag_slot_path(2)) is None
)
print("PASS a lost Tag run empties its slot")

# Pre-slot runs (no slot) keep the old single save.
b.tag_session = None
result(
    "tag-create",
    {
        "code": "DDDDD",
        "characters": [0, 1],
        "variants": [0, 0],
        "profiles": [host, guest],
        "level": 0,
        "lobby": True,
    },
)
assert storage.read(base / "tag-host.json")["room_code"] == "DDDDD"
b.tag_session = None
assert (
    result("tag-restore", {"code": "DDDDD"})["phase"] == "lobby"
    and b.tag_session.save_slot is None
)
print("PASS runs without a slot still use tag-host.json")
