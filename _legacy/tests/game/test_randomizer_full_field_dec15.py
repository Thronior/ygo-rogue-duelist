"""Randomized summon effects need a free Main Monster Zone and a monster to Summon to be activated (ManDeDeDe, Discord
#feedback Dec 14: "able to activate this card from hand while having a full field", a randomized "Gravity Axe - Grarl"
turned Normal Spell: "You can Special Summon 1 DARK Spellcaster monster from your Deck or GY.").

Official rule: a card or effect whose effect is to Special Summon cannot be activated when it could not Summon (no
usable Monster Zone, or no monster it could Summon), as Monster Reborn or Ancient Rules (their Lua checks both in the
target with chk==0). "You can" at the start of an effect only says activating it is your choice; only a "you can"
after another step ("destroy it, then you can Special Summon ...") is a choice as it resolves.

This file checks the generator side (seconds) and writes the cards for the engine test:
  - the "you can Special Summon 1 ..." block (ss_optional) as the whole effect reads like a real summon Spell, without
    the "you can"; after another step, after a coin, or on a Ritual Spell it keeps it
  - every randomizer.lua summon action that is the first step of a dealt effect has an activation check (check=) with
    a free zone in it (the ones that are not: delayed Summons, "each player may", "your opponent may", mandatory die rolls)

  python/python.exe -B tests/game/test_randomizer_full_field_dec15.py
  python/python.exe -B tests/game/test_randomizer_full_field_dec15.py --engine-cards <out.json>   (for the .mjs engine test)
  runtime/ai/node.exe tests/frontend/test_randomizer_full_field_dec15.mjs"""

import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import randomizer as R

E = lambda acts, costs=(), others=(), conds=(): {
    "kind": "activated",
    "conds": list(conds),
    "costs": list(costs),
    "acts": list(acts),
    "limits": [],
    "others": list(others),
}
DARK_CASTER = {
    "zone": "deck_gy",
    "kind": "monster",
    "race": "Spellcaster",
    "attr": "DARK",
    "filter": "DARK Spellcaster monster",
}
OPTIONAL = {"k": "ss_optional", **DARK_CASTER}


def text(slot, effect):
    return R._deal_text({"slot": slot, "name": "Full Field Test", "effects": [effect]})


fails = []


def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        fails.append(what)


def generator_checks():
    t = text("s_normal", E([OPTIONAL]))
    check(
        t == "Special Summon 1 DARK Spellcaster monster from your Deck or GY.",
        f"the reported Normal Spell: {t}",
    )
    t = text("s_normal", E([OPTIONAL], costs=[{"k": "lp", "n": 2000}]))
    check(
        t
        == "Pay 2000 LP; Special Summon 1 DARK Spellcaster monster from your Deck or GY.",
        f"with a cost: {t}",
    )
    t = text("m_main", E([OPTIONAL]))
    check(
        t == "You can Special Summon 1 DARK Spellcaster monster from your Deck or GY.",
        f"a monster ignition: {t}",
    )
    t = text("s_normal", E([{"k": "draw", "n": 1}, OPTIONAL]))
    check(
        t.endswith(
            "then you can Special Summon 1 DARK Spellcaster monster from your Deck or GY."
        ),
        f'a later step keeps "you can": {t}',
    )
    t = text("s_normal", E([OPTIONAL], others=[{"k": "coin", "tails": "none"}]))
    check("Heads: You can Special Summon" in t, f'after a coin it keeps "you can": {t}')

    # randomizer.lua: a summon action that is the first step of an activated effect checks its activation
    lua = (ROOT / "data" / "randomizer" / "randomizer.lua").read_text(encoding="utf8")
    check(
        lua
        == (ROOT / "mod-maker" / "game" / "lua" / "randomizer.lua").read_text(
            encoding="utf8"
        ),
        "the Mod Maker copy of randomizer.lua is the same",
    )
    blocks = {}
    for m in re.finditer(r"^R\.Act\.(\w+)=\{(.*?)(?=^\S)", lua, re.M | re.S):
        blocks[m.group(1)] = m.group(2)
    room = re.compile(
        r"ss_room\(|GetLocationCount|GetMZoneCount|GetLocationCountFromEx|\.tributable\("
    )  # tributable: a zone for the Fusion
    for key in (
        "ss_optional",
        "ss_any_filtered",
        "ss_filtered",
        "ss_up_to_n_filtered",
        "ss_filtered_proc",
        "ss_target",
        "ss_tribute_materials",
        "ss_skull_knight_copy",
        "enchanting_fitting_room",
        "contract_with_exodia",
        "illusionist_fusion",
    ):
        b = blocks.get(key, "")
        chk = re.search(r"check=function(.*?)\n\t(?:prep|op)=", b, re.S)
        check(
            bool(chk)
            and bool(room.search(chk.group(1)))
            and "return true end" not in chk.group(1).split("\n")[0],
            f"{key}: its activation check looks for a free zone",
        )
    check(
        "c:IsCode(15653824)" not in blocks.get("ss_skull_knight_copy", ""),
        '"another copy of this card" is this card, not Skull Knight #2',
    )


def base_spell():
    rng = random.Random(3)
    ids = iter(range(R.FIRST_ID + 500000, R.FIRST_ID + 900000))
    while True:
        for c in R.make_card(
            random.Random(rng.random()), lambda: next(ids), set(), kind="spell"
        ):
            if c.get("slot") == "s_normal":
                return c


def engine_cards():
    """Normal Spells for tests/frontend/test_randomizer_full_field_dec15.mjs: the reported one, "any number of", and a Tribute cost
    before a Special Summon (the Tribute empties a zone, so a full field does not stop it, as on real cards).
    """
    base = base_spell()
    cases = (
        ("optional", E([OPTIONAL])),
        (
            "any",
            E(
                [
                    {
                        "k": "ss_any_filtered",
                        "zone": "deck",
                        "kind": "monster",
                        "race": "Spellcaster",
                        "attr": "DARK",
                        "filter": "DARK Spellcaster monsters",
                    }
                ]
            ),
        ),
        (
            "tribute",
            E(
                [
                    {
                        "k": "ss_filtered",
                        "zone": "deck",
                        "kind": "monster",
                        "race": "Spellcaster",
                        "attr": "DARK",
                        "filter": "DARK Spellcaster monster",
                    }
                ],
                costs=[{"k": "tribute_one"}],
            ),
        ),
    )
    out = []
    for i, (name, effect) in enumerate(cases):
        a = json.loads(json.dumps(base))
        a["id"] = R.FIRST_ID + 995000 + i
        a["effects"] = [effect]
        a["desc"] = R._deal_text(a)
        a["strings"] = R._strings(a)
        g = R.as_game_card(a)
        g["case"] = name
        out.append(g)
    return out


if __name__ == "__main__":
    if sys.argv[1:2] == ["--engine-cards"]:
        Path(sys.argv[2]).write_text(
            json.dumps(engine_cards(), ensure_ascii=False), encoding="utf8"
        )
        sys.exit(0)
    generator_checks()
    if fails:
        print(f"{len(fails)} failed")
        sys.exit(1)
    print(
        "PASS: summon effects read as their activation rule and check for a free zone"
    )
