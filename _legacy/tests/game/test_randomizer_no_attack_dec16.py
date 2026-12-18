"""Randomized Summons that leave the monster unable to attack say so (Discord #bugs-and-glitches, Dec 16: a randomized
card "has the same effect as Silent Doom without the 'can't attack' clause, however the monster I summoned with it still
cannot attack").

Silent Doom's real use of the ss_target block (data/randomizer-templates.json) carries no_attack, so randomizer.lua gives
the Summoned monster EFFECT_CANNOT_ATTACK, but its filter text ("Normal Monster in your GY") has no clause and the block's
text is only "Special Summon it{position}". The text now adds Silent Doom's "but it cannot declare an attack" (for good)
or "it cannot attack this turn" (ss_filtered, until the End Phase), and cards dealt before keep their effect and get the
clause in their saved text (randomizer.say_no_attack, run by random_cards._register).

  python/python.exe -B tests/game/test_randomizer_no_attack_dec16.py"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import randomizer as R

fails = []


def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        fails.append(what)


SILENT_DOOM = {
    "k": "ss_target",
    "side": "you",
    "zone": "gy",
    "kind": "monster",
    "normal": True,
    "position": "defense",
    "no_attack": True,
    "n": 1,
    "filter": "Normal Monster in your GY",
}


def rolled(*acts):
    return {
        "id": R.FIRST_ID + 999001,
        "name": "No Attack Test",
        "kind": "spell",
        "slot": "s_normal",
        "frame": "",
        "sub": "Normal",
        "parts": {
            "conds": [],
            "costs": [],
            "acts": list(acts),
            "limits": [],
            "others": [],
        },
    }


# The reported card: Silent Doom's template as a rolled Normal Spell.
t = R.effect_text(rolled(SILENT_DOOM))
check(
    t
    == "Target 1 Normal Monster in your GY; Special Summon it in Defense Position, but it cannot declare an attack.",
    f"Silent Doom copy: {t}",
)
t = R.effect_text(rolled(dict(SILENT_DOOM, n=2, filter="Normal Monsters in your GY")))
check(
    t.endswith(
        "Special Summon them in Defense Position, but they cannot declare an attack."
    ),
    f"two targets: {t}",
)
t = R.effect_text(rolled(dict(SILENT_DOOM, no_attack=False)))
check("attack" not in t, f"without no_attack nothing is added: {t}")
# A dealt card (R.BuildReal) writes the same piece the same way.
t = R._deal_text(
    {
        "slot": "s_normal",
        "name": "No Attack Test",
        "effects": [
            {
                "kind": "activated",
                "conds": [],
                "costs": [],
                "acts": [SILENT_DOOM],
                "limits": [],
                "others": [],
            }
        ],
    }
)
check("but it cannot declare an attack" in t, f"dealt card: {t}")
# ss_filtered's no_attack lasts until the End Phase (RESETS_STANDARD_PHASE_END); its real filter already says so once.
LEVEL7 = {
    "k": "ss_filtered",
    "zone": "hand",
    "level_eq": 7,
    "normal_summonable": True,
    "no_attack": True,
    "filter": "Level 7 monster that can be Normal Summoned/Set; it cannot attack this turn",
}
t = R.effect_text(rolled(LEVEL7))
check(
    t.count("cannot attack") == 1 and t.endswith("It cannot attack this turn."),
    f"ss_filtered with the clause in its filter, said once: {t}",
)
t = R.effect_text(rolled(dict(LEVEL7, filter="1 Level 7 monster")))
check(t.endswith("It cannot attack this turn."), f"ss_filtered without it: {t}")

# Every real use of a block whose Lua applies no_attack says that the monster cannot attack.
lua = (ROOT / "data" / "randomizer" / "randomizer.lua").read_text(encoding="utf8")
for key in sorted(R.NO_ATTACK_FOR_GOOD | R.NO_ATTACK_THIS_TURN):
    check(
        "p.no_attack" in lua
        and re.search(r"^(?:R\.Act\.|\t)" + key + r"=\{", lua, re.M) is not None,
        f"{key} is a randomizer.lua block",
    )
templates = json.loads(
    (ROOT / "data" / "randomizer-templates.json").read_text(encoding="utf8")
)["templates"]
for key, uses in templates.items():
    for slot, params, *_ in uses:
        if isinstance(params, dict) and params.get("no_attack") and key in R.ACTS:
            p = dict(params, k=key)
            out = R._act_text(p, {"slot": slot, "name": "No Attack Test"})
            check(
                bool(re.search(r"cannot (?:declare an )?attack", out)),
                f"template {key} on {slot}: {out}",
            )

# A card dealt before this fix keeps its effect and gets the clause in its saved text.
old = dict(
    rolled(SILENT_DOOM),
    desc="Target 1 Normal Monster in your GY; Special Summon it in Defense Position.",
)
R.say_no_attack([old])
check(
    old["desc"]
    == "Target 1 Normal Monster in your GY; Special Summon it in Defense Position, but it cannot declare an attack.",
    f"saved card text: {old['desc']}",
)
again = dict(old)
R.say_no_attack([again])
check(again["desc"] == old["desc"], "running it twice changes nothing")
plain = dict(
    rolled(dict(SILENT_DOOM, no_attack=False)),
    desc="Target 1 Normal Monster in your GY; Special Summon it in Defense Position.",
)
R.say_no_attack([plain])
check(
    plain["desc"].endswith("Defense Position."),
    "a card without no_attack keeps its text",
)
import random_cards

check(
    "say_no_attack" in (ROOT / "game/random_cards.py").read_text(encoding="utf8"),
    "random_cards._register runs it for saved runs",
)

print(
    f"\n{len(fails)} failure(s)"
    if fails
    else "\nPASS randomized no-attack Summons say so"
)
sys.exit(1 if fails else 0)
