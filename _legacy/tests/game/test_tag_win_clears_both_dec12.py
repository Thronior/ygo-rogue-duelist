"""A Tag win counts the level just played as a clear for the character each player played as (Ago on Discord; user, 2026-12-12:
"It should unlock it, not raise it" / "it should count the one they just did as a clear"). The clear is the level played,
never +1 on top of what a character already had, and a higher earlier clear stays."""

import copy
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "game"))
import campaign as g
import campaign_expansion as ce
import challenge_levels as cl
import storage
from tag_campaign import TagCampaign


def play(host_levels, guest_levels, level):
    host = storage.profile()
    host["unlocked"] = list(range(10))
    host["character_levels"] = dict(host_levels)
    guest = copy.deepcopy(host)
    guest["character_levels"] = dict(guest_levels)
    s = TagCampaign([0, 1], [host, guest], level=level, seed=7)

    def command(seat, action, value=None):
        return s.command(
            seat,
            {
                "id": uuid.uuid4().hex,
                "revision": s.revision,
                "action": action,
                "value": value,
            },
        )

    for seat in (0, 1):
        command(seat, "auto")
        choice = next(
            x for x in s.players[seat]["routes"] if x != s.players[1 - seat]["opponent"]
        )
        command(seat, "choose", choice)
        command(seat, "ready")
    for r in s.players:
        r["round"] = ce.RUN_LENGTH - 1
    s.shared["round"] = s.players[0]["round"]
    s.finish(0, 7000, [])
    assert all(r["stage"] == "complete" for r in s.players), [
        r["stage"] for r in s.players
    ]
    return [s.profiles[seat]["character_levels"] for seat in (0, 1)]


# The host (character 0) cleared Level 1, guest never cleared anything with character 1: both now cleared Level 2.
host, guest = play({"0": 1}, {"1": -1}, 2)
assert host["0"] == 2 and guest["1"] == 2, (host, guest)
# Only the character each player played as (user, 2026-12-12: "for the character they played as"): not the partner's.
assert "1" not in host and "0" not in guest, (host, guest)
assert (
    cl.unlocked({"character_levels": host}, 0) == 3
    and cl.unlocked({"character_levels": guest}, 1) == 3
)
# Not a raise: a character that already cleared Level 4 keeps 4 after a Level 2 Tag win (no 5).
host, guest = play({"0": 2}, {"1": 4}, 2)
assert host["0"] == 2 and guest["1"] == 4, (host, guest)
print("PASS Tag win counts the level played as a clear for both characters, never more")
