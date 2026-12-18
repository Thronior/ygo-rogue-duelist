"""Dec 11 fused relic picks, part C, outside the duel (relics_dec10_c.py): Thousand-Hand Rite leaves the saved Deck and the
Duel's card lists as they are (its duel script sets the Ritual Monsters aside); Sudden Death starts both players at
exactly 2,000 LP whatever the boss, curses and Challenge Level, and pays x3 (x6 by turn 6, one turn more going second).
Duel rules: android/test_relics_dec10_c.mjs."""

import copy
import random
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import passives
import relic_fusions as rf
import relics_dec10_c as c
import storage
from content import PLAYABLE_IDS

sys.stdout.reconfigure(encoding="utf8")

SOLDIER, RITUAL_SPELL, RELINQUISHED = (
    g.BY_NAME[n]["id"]
    for n in ("Black Luster Soldier", "Black Luster Ritual", "Relinquished")
)
assert rf.effect("fused_thousand_hand_rite") and rf.effect("fused_sudden_death")
assert passives.acts_in_duel("thousand_hand_rite") and passives.acts_in_duel(
    "sudden_death"
)

(ROOT / "temp").mkdir(exist_ok=True)
base = Path(tempfile.mkdtemp(prefix="relics-dec10-c-", dir=ROOT / "temp"))
storage.ROOT = base
g.SAVE = base / "run.json"
g.RUNTIME = base / "runtime"
g.RUNTIME.mkdir()
profile = storage.profile()
profile["unlocked"] = list(PLAYABLE_IDS)
storage.write(base / "profile.json", profile)


def duel(artifacts, level=0, round_=2, curses=(), seed=11, extra_cards=()):
    run = g.new_run(1, random.Random(seed))
    run.update(stage="shop", round=round_, challenge_level=level)
    g.auto_deck(run)
    for cid in extra_cards:
        run["pool"].append(cid)
        run["selected"].append(len(run["pool"]) - 1)
    run["artifacts"] = list(artifacts)
    run.pop("cursed_offer", None)
    g.routes(run)
    run["opponent"] = (
        run["routes"][0]
        if isinstance(run["routes"][0], int)
        else run["routes"][0]["id"]
    )
    run["route_curses"][str(run["opponent"])] = list(curses)
    saved = copy.deepcopy((run["pool"], run["selected"]))
    g.prepare_duel(run, random.Random(seed))
    lua = (g.RUNTIME / "puzzles/shadow-run.lua").read_text(encoding="utf8")
    info = re.findall(r"Debug.SetPlayerInfo\((\d),(\d+),(\d+),1\)", lua)
    cards = {}
    for code, team, loc in re.findall(
        r"Debug.AddCard\((\d+),(\d),\d,(LOCATION_\w+),", lua
    ):
        cards.setdefault((int(team), loc), []).append(int(code))
    assert (run["pool"], run["selected"]) == saved, "the saved Deck never changes"
    return run, int(info[0][1]), int(info[1][1]), cards, lua


# 1. Thousand-Hand Rite: the Duel's lists are the same as without it (the core would put a Ritual Monster added to the Extra
# Deck back in the Deck; the script sets them aside at the start of the Duel instead), and the script is in the Duel.
rituals = (SOLDIER, SOLDIER, RELINQUISHED, RITUAL_SPELL)
_, _, _, plain, _ = duel([], extra_cards=rituals)
run, _, _, rite, lua = duel(["thousand_hand_rite"], extra_cards=rituals)
assert (
    plain[(0, "LOCATION_DECK")].count(SOLDIER) >= 2
    and RELINQUISHED in plain[(0, "LOCATION_DECK")]
)
assert sorted(rite[(0, "LOCATION_DECK")]) == sorted(
    plain[(0, "LOCATION_DECK")]
) and rite.get((0, "LOCATION_EXTRA")) == plain.get((0, "LOCATION_EXTRA"))
assert (
    "EVENT_STARTUP" in lua and "RemoveCards" in lua and "ReleaseRitualMaterial" in lua
)

# 2. Sudden Death: 2,000 LP for both, whatever lowers or raises them (boss LP, Challenge Level, curses, run LP).
cases = [
    dict(round_=2),
    dict(round_=5),
    dict(round_=2, level=1),
    dict(round_=5, level=6),
    dict(round_=2, curses=("drain",)),
    dict(round_=5, curses=("relic_mirror",)),
]
for case in cases:
    _, lp, enemy, _, _ = duel([], **case)
    run, lp2, enemy2, _, _ = duel(["sudden_death"], **case)
    assert (lp2, enemy2) == (c.SUDDEN_LP, c.SUDDEN_LP), (
        case,
        lp2,
        enemy2,
        "without it",
        lp,
        enemy,
    )
# Its pieces' own LP rules do not stack on top (Glass Shard's 2,000 and Broken Seal's -500 would leave 1,500).
_, lp, enemy, _, _ = duel(["sudden_death", "seal", "cursed_loaded_purse"])
assert (lp, enemy) == (2000, 2000), (lp, enemy)

# 3. Sudden Death's coins: x3, x6 by turn 6 (turn 7 when going second); a Magic Mirror copy multiplies again.
r = g.new_run(0, random.Random(7))
r.update(stage="shop", gold=0)
metrics = lambda n: [dict(kind="duel_metrics", turns=n)]
assert [c.coin_factor({}, metrics(n)) for n in (3, 6, 7, 12)] == [
    6,
    6,
    3,
    3,
] and c.coin_factor({}, []) == 3
assert [c.coin_factor({"first_player": 1}, metrics(n)) for n in (7, 8)] == [6, 3]


def pay(relics, events, **extra):
    run = copy.deepcopy(r)
    run.update(artifacts=relics, challenge_level=0, **extra)
    tally, total = g.rewards(run, events)
    return tally, total, run["last_reward_notes"]


_, plain_total, _ = pay([], metrics(10))
tally, total, notes = pay(["sudden_death"], metrics(10))
assert (
    notes["Sudden Death"] == ["×3", ""]
    and total == plain_total * 3
    and tally["Sudden Death"] == plain_total * 2
), (tally, total, plain_total)
tally, total, notes = pay(["sudden_death"], metrics(5))
assert notes["Sudden Death"] == ["×6", ""] and total >= plain_total * 5, (tally, total)
tally, total, notes = pay(
    ["sudden_death", "magic_mirror"], metrics(10), mirror_copy="sudden_death"
)
assert notes["Sudden Death"] == ["×9", "Magic Mirror"], notes
print(
    "PASS Dec 11 part C: Thousand-Hand Rite keeps the Deck lists, Sudden Death 2,000 LP (6 setups) and x3/x6 coins"
)
