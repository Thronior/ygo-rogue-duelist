"""Copycat Mirror and Destiny Draw (relics_dec10_b.py) in the campaign: the copy choice (asked, checked, taken alone when
only one relic can be copied, random without an answer, cleared after the Duel), the copy counting like Magic Mirror's
and running in the duel script, Relic Seal keeping it, the pick before the Duel, and Destiny Draw's 2 opening cards.
Duel rules: android/test_relics_dec10_b.mjs."""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import approved_relics as ar
import campaign as g
import passives
import relics_dec10_b as b
import storage
from content import ART_INFO

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="relics-dec10-b-"))
g.SAVE = storage.ROOT / "run.json"


def fresh(artifacts, seed=7):
    run = g.new_run(0, random.Random(seed))
    g.auto_deck(run)
    run["artifacts"] = list(artifacts)
    return run


# 1. The choice: other relics once each, never a mirror, Blank Relic or a choice relic.
run = fresh(["copycat_mirror", "sword", "relic_picker", "urn", "sword", "blank_relic"])
assert b.options(run) == ["sword", "urn"], b.options(run)
assert b.pending(run) == {"kind": "copycat_mirror", "relics": ["sword", "urn"]}
for bad in ("copycat_mirror", "blank_relic", "relic_picker", "ankh", ""):
    try:
        b.choose(run, {"kind": "copycat_mirror", "relic": bad})
        raise AssertionError(bad)
    except ValueError:
        pass
b.choose(run, {"kind": "copycat_mirror", "relic": "urn"})
assert b.pending(run) is None and run["copycat_choice"] == "urn"
assert b.pending(fresh(["copycat_mirror", "sword"])) is None, (
    "one option needs no question"
)
assert (
    b.pending(fresh(["sword", "urn"])) is None
    and b.pending(dict(run, challenge_level=-1)) is None
)

# 2. A real Duel: the chosen relic is this Duel's copy, counted like Magic Mirror's, and runs in the duel script.
run["opponent"] = run["routes"][0]
g.prepare_duel(run)
assert (
    run["mirror_copy"] == "urn"
    and ar.copies(run, "urn") == 2
    and ar.copies(run, "sword") == 2
)
plain = passives.script(
    dict(run, artifacts=["copycat_mirror"], mirror_copy=None), telemetry=False
)
copied = passives.script(
    dict(
        run,
        artifacts=["copycat_mirror"],
        mirror_copy="burn_relic" if "burn_relic" in ART_INFO else "sword",
    ),
    telemetry=False,
)
assert plain != copied and "IsSummonPlayer(1)" in plain, (
    "the copy adds its effect to Copycat Mirror's own"
)
hint = (
    f"Duel.Hint(HINT_MESSAGE,0,{1800000000 + list(ART_INFO).index('copycat_mirror')})"
)
assert hint in plain
g.finish_duel(
    run, dict(protocol=1, id=run["duel"]["id"], winner=0, lp=8000, reason=0, events=[])
)
assert run.get("mirror_copy") is None and "copycat_choice" not in run, (
    "the choice holds for one Duel"
)
assert b.pending(run) is not None, "asked again before the next Duel"

# 3. One option is taken alone; no answer picks at random among the options.
one = fresh(["copycat_mirror", "sword"])
one["opponent"] = one["routes"][0]
g.prepare_duel(one)
assert one["mirror_copy"] == "sword"
many = fresh(["copycat_mirror", "sword", "urn"])
many["opponent"] = many["routes"][0]
g.prepare_duel(many)
assert many["mirror_copy"] in ("sword", "urn")
none = fresh(["copycat_mirror"])
none["opponent"] = none["routes"][0]
g.prepare_duel(none)
assert none["mirror_copy"] is None

# 4. Relic Seal keeps the copy while Copycat Mirror is unsealed (approved_relics.duel_run); Relic Mirror's view too.
sealed = dict(
    run,
    curses=["relic_seal"],
    artifacts=["copycat_mirror", "sword"],
    mirror_copy="sword",
    challenge_level=0,
)
kept = [
    k for i, k in enumerate(sealed["artifacts"]) if i not in ar.sealed_relics(sealed)
]
assert ar.duel_run(sealed).get("mirror_copy") == (
    "sword" if "copycat_mirror" in kept else None
)
view = ar.mirror_view(
    dict(
        run,
        curses=["relic_mirror"],
        mirrored_relics=["copycat_mirror"],
        mirror_copy="sword",
    )
)
assert view["mirror_copy"] == "sword"

# 5. Both mirrors: one copy field, Magic Mirror runs it (no double copy).
both = passives.script(
    dict(run, artifacts=["magic_mirror", "copycat_mirror"], mirror_copy="sword"),
    telemetry=False,
)
single = passives.script(
    dict(run, artifacts=["magic_mirror"], mirror_copy="sword"), telemetry=False
)
assert both.count("EFFECT_UPDATE_ATTACK") == single.count("EFFECT_UPDATE_ATTACK"), (
    "the copy runs once"
)

# 6. Destiny Draw: 2 more opening cards (5 -> 7), and its script.
import re


def opening(artifacts):
    r = fresh(artifacts)
    r["opponent"] = r["routes"][0]
    g.prepare_duel(r)
    lua = (g.RUNTIME / "puzzles/shadow-run.lua").read_text(encoding="utf8")
    return int(re.search(r"Debug\.SetPlayerInfo\(0,\d+,(\d+),", lua).group(1))


assert opening(["destiny_draw"]) == opening([]) + 2 == 7, (
    opening(["destiny_draw"]),
    opening([]),
)
assert opening(["destiny_draw", "eye"]) == 8
assert "EVENT_PREDRAW" in passives.script(
    dict(run, artifacts=["destiny_draw"]), telemetry=False
)

# 7. Tag: the shop no longer waits for the choice: it is asked once the opponent is picked, before 'ready' (user, Dec 11:
# "let it make you choose after you select your opponent before the duel starts"; client mobile.js askCopycat).
import tag_campaign

waiting = tag_campaign.TagCampaign.choice_waiting


class Room:
    players = [fresh(["copycat_mirror", "sword", "urn"]), fresh(["sword"])]


assert not waiting(Room, 0) and not waiting(Room, 1)
web = (ROOT / "android/web/mobile.js").read_text(encoding="utf-8")
assert (
    "if(!resume)await askCopycat(state.run)" in web
    and "askCopycat:run=>askCopycat(run)" in web
), "asked before the Duel loads"
assert "await this.askCopycat(" in (ROOT / "android/web/tag-ui.js").read_text(
    encoding="utf-8"
), "Tag asks before ready"
print(
    "PASS Copycat Mirror choice, copy and the pick before the Duel (solo and Tag); Destiny Draw script"
)
