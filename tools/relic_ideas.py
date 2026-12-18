"""100 relic ideas made of the Mod Maker's relic blocks (user, Dec 12: "think of 100 creative relic ideas and see which
would be doable with the existing relic maker blocks, and for those that wouldn't be possible add more blocks so that it
would be possible").

Each idea is a relic's "blocks" (mod_relic_blocks). This script checks every one with mod_relic_blocks.check, writes its
text with mod_relic_blocks.text, and tells which ideas the blocks of before Dec 12 (evening) could not make: those use a
block from NEW_BLOCKS, a monster kind ("kind:..."), or an "it" block at a moment that had no "it" before.

    python tools/relic_ideas.py            # check all, write docs/modding/RELIC_IDEAS.md
    python tools/relic_ideas.py --check    # check only (_legacy/tests/tools/test_relic_ideas.mjs)
    python tools/relic_ideas.py --json     # the ideas as JSON (name, blocks) for the duel test
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import mod_relic_blocks as m  # noqa: E402

# The blocks added for these ideas.
NEW_BLOCKS = {
    "destroys_by_battle",
    "coin_heads",
    "dice_at_least",
    "it_level_at_least",
    "it_atk_at_least",
    "it_is",
    "it_move",
    "it_to_defense",
    "it_negate",
    "it_lose_atk",
    "it_cannot_attack",
    "it_damage",
    "it_gain_lp",
    "it_copy_from_deck",
    "foe_move",
    "gain_lp_event",
    "damage_event",
    "boost_atk_per",
    "weaken_atk_per",
    "gain_lp_difference",
    "hand_refresh",
    "double_battle_damage_taken",
    "indestructible_spell_trap",
    "double_effect_damage",
}
OLD_IT_WHENS = {
    "summon_procedure",
    "summon_procedure_ignoring",
    "summon",
    "normal_summon",
    "special_summon",
    "tribute_summon",
    "fusion_summon",
    "ritual_summon",
    "flipped",
}


def W(k, **p):
    return dict(k=k, **p)


def E(when, do, *ifs):
    return dict(when=when, **({"if": list(ifs)} if ifs else {}), do=do)


YOU, OPP = dict(side="you"), dict(side="opponent")
MY_TURN, OPP_TURN = dict(whose="you"), dict(whose="opponent")
OPT, OPD = W("once_per_turn"), W("once_per_duel")
ALWAYS = W("always")

IDEAS = [
    ("Phoenix Feather", [E(W("battle_destroyed", **YOU), [W("gain_lp", n=500)])]),
    ("Vampire Fang", [E(W("battle_damage", **YOU), [W("gain_lp_event", mult="half")])]),
    ("Thorned Mail", [E(W("damage_taken"), [W("damage_event", mult="equal")], OPT)]),
    (
        "Gambler's Coin",
        [E(W("turn_start", **MY_TURN), [W("draw", n=1)], W("coin_heads"))],
    ),
    (
        "Loaded Die",
        [E(W("standby", **MY_TURN), [W("destroy_random")], W("dice_at_least", n=5))],
    ),
    ("Echo Chamber", [E(W("spell_activated", **OPP), [W("draw", n=1)], OPT)]),
    (
        "Glass Cannon",
        [E(ALWAYS, [W("boost_atk", n=1000), W("double_battle_damage_taken")])],
    ),
    ("Iron Wall", [E(ALWAYS, [W("boost_def", n=1000)])]),
    ("Last Stand", [E(ALWAYS, [W("boost_atk", n=1500)], W("lp_at_most", n=2000))]),
    ("Bounty Board", [E(W("destroys_by_battle", **YOU), [W("damage", n=300)])]),
    (
        "Grave Lantern",
        [E(W("standby", **MY_TURN), [W("recover_gy")], W("gy_monsters_at_least", n=5))],
    ),
    (
        "Overgrowth",
        [
            E(
                W("normal_summon", side="you", monster="Plant"),
                [
                    W(
                        "token",
                        n=1,
                        race="Plant",
                        attr="EARTH",
                        level=2,
                        atk_from="number",
                        atk=800,
                        def_from="number",
                        **{"def": 800},
                    )
                ],
            )
        ],
    ),
    (
        "Mirror Shield",
        [E(W("attack_declared", **OPP), [W("it_move", dest="destroy")], OPT)],
    ),
    ("Sacrificial Altar", [E(W("tributed", **YOU), [W("draw", n=1)])]),
    ("Dragon Scale", [E(ALWAYS, [W("indestructible_effect", monster="Dragon")])]),
    (
        "Witching Hour",
        [E(W("end_phase", **MY_TURN), [W("draw", n=2)], W("c:hand_empty"))],
    ),
    (
        "Pressure Point",
        [
            E(
                W("turn_start", **OPP_TURN),
                [W("opponent_discard_random")],
                W("opponent_hand_at_least", n=6),
            )
        ],
    ),
    (
        "Counterfeit Coin",
        [E(W("shop_rerolled"), [W("gain_coins", n=5)], W("chance", n=50))],
    ),
    ("Soul Lantern", [E(W("banished", **YOU), [W("gain_lp", n=300)])]),
    (
        "Twin Souls",
        [
            E(
                W("normal_summon", side="you"),
                [W("it_copy_from_deck")],
                OPT,
                W("you_choose"),
            )
        ],
    ),
    (
        "Echo of Kings",
        [
            E(
                W("summon", side="you"),
                [W("weaken_atk_turn", n=500)],
                W("it_level_at_least", n=7),
            )
        ],
    ),
    (
        "Hourglass of Ages",
        [E(W("turn_start", **MY_TURN), [W("c:win")], W("turn_at_least", n=40))],
    ),
    ("Lucky Clover", [E(W("drawn", **YOU), [W("draw", n=1)], W("chance", n=20))]),
    ("Pickpocket", [E(W("battle_damage", **YOU), [W("opponent_discard_random")])]),
    (
        "Reaper's Scythe",
        [E(W("battle_destroyed", **OPP), [W("it_move", dest="banish")])],
    ),
    ("Frost Crown", [E(W("summon", side="opponent"), [W("it_to_defense")])]),
    ("Silence Bell", [E(W("special_summon", side="opponent"), [W("it_negate")], OPT)]),
    ("Chain Link", [E(W("trap_activated", **OPP), [W("damage", n=500)])]),
    ("Overcharge", [E(ALWAYS, [W("boost_atk_per", n=100, count="hand")])]),
    (
        "Necromancer's Tome",
        [E(ALWAYS, [W("boost_atk_per", n=100, count="gy_monster", monster="Zombie")])],
    ),
    ("Hollow Crown", [E(ALWAYS, [W("weaken_atk_per", n=200, count="opp_hand")])]),
    ("Tall Order", [E(ALWAYS, [W("cannot_be_targeted", monster="kind:high")])]),
    (
        "Blood Pact",
        [
            E(
                W("turn_start", **MY_TURN),
                [W("lose_lp", n=500), W("draw", n=1)],
                W("you_choose"),
            )
        ],
    ),
    (
        "Phantom Step",
        [E(ALWAYS, [W("direct_attack_all")], W("opponent_monsters_at_least", n=3))],
    ),
    ("Merchant's Seal", [E(ALWAYS, [W("shop_discount", n=15)])]),
    ("Collector's Eye", [E(ALWAYS, [W("extra_reward_card", n=1)])]),
    ("Spirit Ward", [E(W("attack_targeted", **YOU), [W("negate_attack")], OPT)]),
    ("Battle Hymn", [E(W("battle_phase", **MY_TURN), [W("boost_atk_turn", n=300)])]),
    ("Starfall", [E(W("special_summon", side="opponent"), [W("damage", n=300)])]),
    ("Field Medic", [E(W("end_phase", **MY_TURN), [W("gain_lp_per_monster", n=200)])]),
    (
        "Equalizer",
        [E(W("turn_start", **MY_TURN), [W("gain_lp_difference")], W("lp_lower"), OPD)],
    ),
    ("Quick Draw", [E(W("duel_start"), [W("draw", n=1)])]),
    (
        "Storm Front",
        [
            E(
                W("battle_phase", **OPP_TURN),
                [W("c:end_battle_phase_now")],
                W("chance", n=25),
            )
        ],
    ),
    ("Warlord's Banner", [E(ALWAYS, [W("boost_atk", n=300, monster="Warrior")])]),
    ("Ritual Candle", [E(W("ritual_summon", **YOU), [W("draw", n=1)])]),
    ("Fusion Core", [E(W("fusion_summon", **YOU), [W("gain_lp", n=1000)])]),
    (
        "Smoke Bomb",
        [
            E(
                W("direct_attack", **OPP),
                [
                    W(
                        "token",
                        n=1,
                        position="defense",
                        atk_from="number",
                        atk=0,
                        def_from="number",
                        **{"def": 2000},
                    )
                ],
                OPT,
            )
        ],
    ),
    (
        "Copycat Mask",
        [
            E(
                W("normal_summon", side="opponent"),
                [
                    W(
                        "token",
                        n=1,
                        position="attack",
                        atk_from="event",
                        def_from="event",
                    )
                ],
                OPT,
            )
        ],
    ),
    ("Graverot", [E(W("standby", **OPP_TURN), [W("mill_opponent", n=1)])]),
    ("Paranoia", [E(W("card_set", **OPP), [W("damage", n=200)])]),
    ("Mana Leak", [E(W("spell_activated", **OPP), [W("damage", n=300)])]),
    (
        "Long Game",
        [E(W("turn_start", **MY_TURN), [W("draw", n=1)], W("turn_at_least", n=10))],
    ),
    ("Sprinter's Boots", [E(ALWAYS, [W("boost_atk", n=500)], W("turn_at_most", n=4))]),
    ("Deep Roots", [E(ALWAYS, [W("indestructible_effect")], W("gy_at_least", n=10))]),
    ("Burning Ledger", [E(ALWAYS, [W("double_effect_damage")])]),
    ("Recycler", [E(W("end_phase", **MY_TURN), [W("gy_to_deck", n=2)])]),
    (
        "Mimic Ring",
        [E(W("spell_activated", **YOU), [W("draw", n=1)], W("chance", n=25))],
    ),
    (
        "Overlord's Edict",
        [E(W("turn_start", **OPP_TURN), [W("c:opp_cannot_summon_turn")], OPD)],
    ),
    ("Cursed Doll", [E(ALWAYS, [W("lower_atk", n=300), W("extra_draw", n=1)])]),
    ("Hunter's Mark", [E(W("summon", side="opponent"), [W("it_lose_atk", n=500)])]),
    (
        "Martyr's Chain",
        [E(W("battle_destroyed", **YOU), [W("it_damage", mult="half")])],
    ),
    ("Pyre", [E(W("battle_destroyed", **YOU), [W("foe_move", foe="destroy")], OPT)]),
    (
        "Second Wind",
        [E(W("damage_taken"), [W("gain_lp", n=2000)], W("lp_at_most", n=1000), OPD)],
    ),
    (
        "Rebirth Egg",
        [
            E(
                W("battle_destroyed", **YOU),
                [W("it_move", dest="summon")],
                OPT,
                W("chance", n=50),
            )
        ],
    ),
    (
        "Grave Return",
        [
            E(
                W("sent_to_gy", **YOU),
                [W("it_move", dest="add_hand")],
                W("it_is", monster="kind:normal"),
                OPT,
            )
        ],
    ),
    (
        "Six-Sided Fate",
        [
            E(
                W("battle_phase", **MY_TURN),
                [W("boost_atk_turn", n=1000)],
                W("dice_at_least", n=6),
            )
        ],
    ),
    ("Golden Touch", [E(ALWAYS, [W("interest", n=10)])]),
    (
        "Anti-Magic Lens",
        [E(W("summon", side="opponent", monster="kind:effect"), [W("it_negate")], OPT)],
    ),
    ("Tribute Tax", [E(W("tribute_summon", **OPP), [W("draw", n=1)])]),
    ("Hymn of Light", [E(ALWAYS, [W("boost_def", n=500, monster="LIGHT")])]),
    (
        "Darkness Rising",
        [
            E(
                ALWAYS,
                [W("weaken_atk", n=500)],
                W("control_monsters_of", n=3, monster="DARK"),
            )
        ],
    ),
    ("Wind Walker", [E(ALWAYS, [W("extra_attack", monster="WIND")])]),
    (
        "Tidecaller",
        [E(W("summon", side="you", monster="WATER"), [W("bounce_choose")], OPT)],
    ),
    (
        "Fire Starter",
        [E(W("destroys_by_battle", side="you", monster="FIRE"), [W("damage", n=500)])],
    ),
    (
        "Earthquake",
        [E(W("summon", side="you", monster="EARTH"), [W("opponent_defense")], OPT)],
    ),
    ("Library Card", [E(W("added_to_hand", **YOU), [W("gain_lp", n=200)])]),
    ("Hand Trap Kit", [E(W("discarded", **YOU), [W("damage", n=300)])]),
    ("Spell Shield", [E(ALWAYS, [W("cannot_be_targeted")])]),
    (
        "Lightning Rod",
        [
            E(
                W("attack_declared", **OPP),
                [W("it_move", dest="destroy")],
                W("it_atk_at_least", n=2500),
                OPT,
            )
        ],
    ),
    ("Banisher's Oath", [E(W("banished", **OPP), [W("draw", n=1)], OPT)]),
    (
        "Ghost Train",
        [E(W("leaves_field", **YOU), [W("damage", n=400)], W("chance", n=50))],
    ),
    ("Hoarder", [E(ALWAYS, [W("boost_atk", n=500)], W("hand_at_least", n=6))]),
    ("Lone Wolf", [E(ALWAYS, [W("boost_atk", n=1000)], W("monsters_at_most", n=1))]),
    ("Underdog", [E(ALWAYS, [W("boost_atk", n=800)], W("opponent_more_monsters"))]),
    (
        "Silent Night",
        [E(W("battle_phase", **MY_TURN), [W("c:opp_cannot_activate_traps_turn")], OPT)],
    ),
    (
        "Doppelganger",
        [
            E(
                W("main_phase", **MY_TURN),
                [
                    W(
                        "token",
                        n=1,
                        position="attack",
                        atk_from="opp_highest",
                        def_from="opp_highest",
                    )
                ],
                W("opponent_monsters_at_least", n=1),
                OPD,
            )
        ],
    ),
    ("Fusion Fanatic", [E(ALWAYS, [W("boost_atk", n=600, monster="kind:fusion")])]),
    ("Sealed Vault", [E(ALWAYS, [W("indestructible_spell_trap")])]),
    ("Steel Curtain", [E(W("summon", side="opponent"), [W("it_cannot_attack")])]),
    ("Bleeding Edge", [E(ALWAYS, [W("pierce")])]),
    ("Treasure Map", [E(W("pack_bought"), [W("gain_coins", n=15)])]),
    ("Haggler", [E(W("shop_rerolled"), [W("reset_reroll")], W("chance", n=25))]),
    ("Retirement Fund", [E(W("duel_lost"), [W("gain_coins", n=40)])]),
    ("Boss Slayer", [E(W("boss_won"), [W("heal_run", n=1000)])]),
    (
        "Hourglass of Fate",
        [E(ALWAYS, [W("weaken_atk", n=800)], W("turn_at_least", n=6))],
    ),
    ("Level Up", [E(W("destroys_by_battle", **YOU), [W("it_gain_atk", n=300)])]),
    (
        "Archive",
        [E(W("spell_activated", **YOU), [W("recover_spell")], OPT, W("chance", n=50))],
    ),
    ("Mulligan Charm", [E(W("duel_start"), [W("hand_refresh")], W("you_choose"))]),
    ("Small Fry Union", [E(ALWAYS, [W("boost_atk", n=400, monster="kind:low")])]),
    (
        "Normal Pride",
        [
            E(
                ALWAYS,
                [
                    W("boost_atk", n=700, monster="kind:normal"),
                    W("indestructible_battle", monster="kind:normal"),
                ],
            )
        ],
    ),
]


def needed(blocks):
    """The new blocks an idea needed (empty: the blocks before could make it)."""
    out = []
    for e in blocks:
        k = e["when"]["k"]
        for b in [e["when"], *e.get("if", []), *e.get("do", [])]:
            if b["k"] in NEW_BLOCKS:
                out.append(b["k"])
            if str(b.get("monster", "")).startswith("kind:"):
                out.append("monster kind " + m.MONSTER_KINDS[b["monster"]][0])
            if (
                b["k"] in m.IT_ACTIONS
                and b["k"] not in NEW_BLOCKS
                and k not in OLD_IT_WHENS
            ):
                out.append(f'"it" at {k}')
    return list(dict.fromkeys(out))


def check_all():
    assert len(IDEAS) == 100, len(IDEAS)
    assert len({name for name, _ in IDEAS}) == 100, "two ideas share a name"
    rows = []
    for name, blocks in IDEAS:
        m.check(blocks)
        m.lua(blocks)
        rows.append((name, blocks, m.text(blocks), needed(blocks)))
    return rows


def write_doc(rows):
    before = [r for r in rows if not r[3]]
    lines = [
        "# 100 relic ideas made of blocks",
        "",
        "Generated by `tools/relic_ideas.py`, which checks every recipe with the game's relic block checker and writes",
        "its text. Copy a recipe into a relic's `\"blocks\"` in `relics.json`, or build it in the Mod Maker's block editor.",
        "",
        f"{len(before)} of these ideas could be made with the relic blocks before Dec 12, 2026. The other {len(rows) - len(before)} needed",
        "new blocks, which are now in the game and the Mod Maker:",
        "",
        "- **Moment:** a monster destroys a monster by battle.",
        '- **Conditions:** a coin toss, a die roll, and conditions on "it" (its Level, its ATK, what kind of monster it is).',
        '- **"It" at more moments:** the attacking or attacked monster, the monster in a battle, and the card that was',
        '  destroyed, sent to the GY, banished, Tributed or left the field. New "it" actions: destroy / banish / return / shuffle',
        "  / Special Summon / send it, change it to Defense Position, negate its effects, it loses ATK, it cannot attack, damage",
        "  or LP equal to (half / double) its ATK, Special Summon a monster with its name from the Deck.",
        "- **Battle:** do something to the opposing monster in the battle.",
        "- **Amounts:** gain LP or inflict damage equal to (half / double) the damage of the moment; gain LP equal to half the",
        "  LP difference; ATK that rises or falls for each card in a place.",
        "- **Lasting:** battle damage you take is doubled, your Spells and Traps cannot be destroyed by your opponent's card",
        "  effects, effect damage your opponent takes is doubled.",
        "- **Monster kinds** for every monster choice: Normal, Effect, Fusion, Ritual, Token, Level 4 or lower, Level 5 or",
        "  higher.",
        "- **Other:** shuffle your hand into the Deck and draw that many.",
        "",
    ]
    for i, (name, blocks, text, new) in enumerate(rows, 1):
        lines.append(f"## {i}. {name}")
        lines.append("")
        lines.append(text)
        lines.append("")
        lines.append(
            "Could be made before: "
            + (
                "yes."
                if not new
                else "no. It needed: "
                + ", ".join(f"`{x}`" if " " not in x else x for x in new)
                + "."
            )
        )
        lines.append("")
        lines.append("```json")
        lines.append(json.dumps(blocks, ensure_ascii=False))
        lines.append("```")
        lines.append("")
    out = ROOT / "docs/modding/RELIC_IDEAS.md"
    out.write_text("\n".join(lines), encoding="utf-8", newline="\r\n")
    return out, len(before)


if __name__ == "__main__":
    rows = check_all()
    if "--json" in sys.argv:
        print(
            json.dumps(
                [dict(name=n, blocks=b, text=t, new=x) for n, b, t, x in rows],
                ensure_ascii=False,
            )
        )
    elif "--check" in sys.argv:
        print(
            f"{len(rows)} ideas pass; {sum(1 for r in rows if not r[3])} could be made before"
        )
    else:
        path, before = write_doc(rows)
        print(
            f"{len(rows)} ideas pass; {before} could be made before; wrote {path.relative_to(ROOT)}"
        )
