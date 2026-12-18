"""Randomized-card text audit of Dec 13 (user: "test every one ... does the written effect text match what the card
actually does"; "make effects and cards that target specific monsters a lot rarer"). The engine side is
tests/frontend/test_randomizer_audit.mjs (it plays a fixed-seed batch); this checks the generator side in seconds:

  - named cards are rare: a fixed-seed 500-card batch, made the way a run makes it, has under 6% of its cards with
    effects or materials naming a specific card (12.4% before Dec 13; NAMED_KEEP)
  - a lasting card's activation cost is in its text ("Activate this card by paying 800 LP, then target ...")
  - "Cannot be Normal Summoned/Set." stays beside a hand Summon with a condition
  - riders that refer to a step the effect does not have are refused (ORPHANS)
  - an always-on rule is never left on a Normal Spell/Trap that does not stay on the field
  - an action with its own timing gets no second timing
  - no effect pays LP twice, no cost sends this card away from its own action ("discard this card; Special Summon this
    card"), no card that cannot be Special Summoned keeps an "If this card is Special Summoned" timing
  - every Lua action that reads its target as it resolves also chooses one as it is activated (6 never did)
  - second audit (Dec 14): no timing with a condition from another phase, no "Flip Summoned, if this card was not
    Summoned this turn", no two Tribute or two discard costs, no lock beside another cost, no Equip Spell with two stat
    lines

  python/python.exe -B tests/game/test_randomizer_audit_dec13.py"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "tools"))
import randomizer as R
import randomizer_audit_cards as A

fails = []


def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        fails.append(what)


eff = lambda kind, **o: {
    "kind": kind,
    "conds": [],
    "costs": [],
    "acts": [],
    "limits": [],
    "others": [],
    **o,
}
card = lambda slot, *effects: {
    "slot": slot,
    "name": "Audit Test",
    "effects": list(effects),
}

# 1. the batch: named cards are rare
cards = [A.entry(c) for c in A.batch(500, 20261213)]
hit, with_effects, total, hits = A.named_share(cards)
check(
    hit / with_effects < 0.06,
    f"{hit} of {with_effects} cards with effects or materials name a specific card ({hit / with_effects:.1%}, under 6%)",
)

# 2. the activation cost of a lasting card is written ("Dragged Down into the Grave": 800 LP taken, not in its text)
premature = card(
    "s_equip",
    eff(
        "activated",
        whole=True,
        costs=[{"k": "equip_lp", "n": 800}],
        acts=[
            {
                "k": "ss_target",
                "kind": "monster",
                "zone": "gy",
                "side": "you",
                "n": 1,
                "filter": "1 Ritual Monster in your GY",
            },
            {"k": "equip_self_to_target"},
            {"k": "banish_target_if_this_destroyed"},
        ],
    ),
)
text = R._deal_text(premature)
check(
    text.startswith(
        "Activate this card by paying 800 LP, then target 1 Ritual Monster in your GY;"
    ),
    f"Equip Spell cost in its text: {text}",
)

# 3. "Cannot be Normal Summoned/Set." beside "If ..., you can Special Summon this card from your hand by Tributing ..."
eldeen = card(
    "m_main",
    eff(
        "rule",
        conds=[{"k": "field_named", "name": "Talisman of Trap Sealing", "code": 1}],
        acts=[
            {
                "k": "ss_tribute_named_hand_if",
                "names": ["Gravekeeper's Curse"],
                "codes": [2],
            }
        ],
        limits=[{"k": "cannot_normal"}],
    ),
)
text = R._deal_text(eldeen)
check(
    text.startswith(
        'Cannot be Normal Summoned/Set. If a face-up "Talisman of Trap Sealing" is on the field'
    ),
    f"summoning limit kept: {text}",
)

# 4. riders with nothing to refer to
for t in [
    "If this card is destroyed by battle and sent to the GY, during your next Standby Phase: You can discard cards from your hand at random equal to the number of cards you drew by this effect.",
    "Once per turn: You can destroy it during the End Phase of this turn.",
    "Once per turn: You can inflict 1000 damage to the controller of the monster that attacked this card.",
    "During your End Phase: You can discard 1 card of the same type (Monster, Spell, or Trap) as that card; this card permanently gains 200 ATK.",
    "If this card is destroyed and sent to the GY, return the monsters banished by its effect to the field in the same battle positions.",
]:
    check(bool(R._orphan(t)), f"refused: {t[:70]}...")
check(
    not R._orphan("Halve the Battle Damage this card inflicts to your opponent."),
    'kept: "Halve the Battle Damage this card inflicts"',
)

# 5. an always-on rule on a card used once
log = []
lambs = [
    eff("continuous", acts=[{"k": "opp_monsters_cannot_attack"}]),
    eff("activated", acts=[{"k": "draw", "n": 1}]),
]
check(
    len(R._one_shot_rules(lambs, "s_normal", log)) == 1,
    'a Normal Spell loses "Monsters your opponent controls cannot declare an attack."',
)
check(
    len(
        R._one_shot_rules(
            lambs
            + [eff("activated", acts=[{"k": "stay_until_opp_nth_end_phase", "n": 3}])],
            "s_normal",
            log,
        )
    )
    == 3,
    "... unless it stays on the field",
)
check(len(R._one_shot_rules(lambs, "s_cont", log)) == 2, "a Continuous Spell keeps it")

# 6. two timings
shape = {
    "conds": [{"k": "battled"}],
    "costs": [],
    "acts": [{"k": "delayed_battle_destroy", "n": 5}],
    "limits": [],
    "others": [],
}
check(
    bool(R._text_problem(shape, "m_main")),
    f"two timings refused: {R.effect_text({'slot': 'm_main', 'name': 'X', 'parts': shape})}",
)

# 7. none of the batch's dealt effects has a problem the deal refuses
bad = []
for c in cards:
    for e in c["effects"]:
        parts = {k: e.get(k, []) for k in R.CATEGORIES}
        if (
            parts["acts"]
            and not e.get("whole")
            and (p := R._text_problem(parts, c["slot"]))
            and p.startswith(("refers to", "two timings"))
        ):
            bad.append(f"{c['card']['name']}: {p}")
check(
    not bad,
    f"no dealt effect of the batch refers to nothing or has two timings {bad[:3]}",
)

# 8. an always-on effect is built with no cost and no count limit (R.Build's aura), so none is dealt to it
# ("Once per turn: You can pay 300 LP; target 1 face-up Spell Card" on Dragonic Attack applied without either)
bad = [
    c["card"]["name"]
    for c in cards
    for e in c["effects"]
    if e.get("kind") == "continuous"
    and (
        e.get("costs")
        or any(R.LIMITS.get(p["k"], {}).get("once") for p in e.get("limits", []))
    )
]
check(not bad, f'no always-on effect has a cost or "Once per turn" {bad[:3]}')

# 9. deal refusals of the second audit round (Dec 13)
two_lp = {
    "conds": [],
    "costs": [{"k": "lp", "n": 800}, {"k": "lp_half"}],
    "acts": [{"k": "skip_phase", "side": "opp", "phase": "battle"}],
    "limits": [],
    "others": [],
}
check(
    not R._deal_ok(two_lp, "m_main", "activated"),
    'refused: "pay 800 LP and pay half your LP"',
)
check(
    R._deal_ok({**two_lp, "costs": two_lp["costs"][:1]}, "m_main", "activated"),
    "... one LP cost is fine",
)
gone = {
    "conds": [],
    "costs": [{"k": "discard_self_hand"}],
    "acts": [{"k": "ss_self_hand"}],
    "limits": [],
    "others": [],
}
check(
    not R._deal_ok(gone, "m_main", "activated"),
    'refused: "discard this card from your hand; Special Summon this card from your hand"',
)
check(
    R._deal_ok({**gone, "acts": [{"k": "draw", "n": 1}]}, "m_main", "activated"),
    "... a discard cost with another action is fine",
)
text = R.effect_text(
    {
        "slot": "m_main",
        "name": "X",
        "parts": {
            "conds": [{"k": "standby_mandatory"}],
            "costs": [],
            "acts": [
                {
                    "k": "destroy_sel_end_phase",
                    "filter": "face-up Level 1 Normal Monsters you control",
                }
            ],
            "limits": [{"k": "opt"}],
            "others": [],
        },
    }
)
check(
    text.count("During") + text.count("during") == 2
    and text.endswith("during the End Phase of this turn."),
    f"the End Phase delay comes after the action: {text}",
)
bad = [
    c["card"]["name"]
    for c in cards
    if any(p["k"] == "cannot_ss" for e in c["effects"] for p in e.get("limits", []))
    and any(
        re.search(
            r"(?i)this card is (?:[\w-]+ )?Special Summoned",
            R.CONDS.get(R._event(e), {}).get("text", ""),
        )
        for e in c["effects"]
        if R._event(e)
    )
]
check(
    not bad,
    f"no card that cannot be Special Summoned has a Special Summoned timing {bad[:3]}",
)

# 10. a Lua action marked target=true that reads its target in op must choose it (SelectTarget, targeted(), SetTargetCard):
# Dust Tornado's, Acid Trap Hole's and 4 others chose none and did nothing (audit of 500 cards, Dec 13)
lua = (ROOT / "data/randomizer/randomizer.lua").read_text(encoding="utf-8")
starts = list(re.finditer(r"(?m)^R\.Act\.(\w+)\s*=", lua))
bad = []
for i, m in enumerate(starts):
    body = lua[m.start() : starts[i + 1].start() if i + 1 < len(starts) else len(lua)]
    if (
        "target=true" in body[:400]
        and re.search(r"GetFirstTarget|GetTargetCards|CHAININFO_TARGET_CARDS", body)
        and not re.search(r"SelectTarget|targeted\(|SetTargetCard", body)
    ):
        bad.append(m.group(1))
check(not bad, f"every targeting Lua action chooses its target {bad[:6]}")

# 11. second audit (Dec 14): conditions that can never hold together, costs that read as nonsense
P = lambda conds, acts=None, costs=None: {
    "conds": conds,
    "costs": costs or [],
    "acts": acts or [{"k": "draw", "n": 1}],
    "limits": [],
    "others": [],
}
never = [
    (
        "During your Standby Phase, if it is your Main Phase or your opponent's Battle Phase",
        P([{"k": "standby_mandatory"}, {"k": "ultimate_offering_window"}]),
        "t_cont",
    ),
    (
        "ATK changing during the Damage Step and it is your Standby Phase",
        P([{"k": "metalmorph_damage_step"}, {"k": "your_standby_phase_state"}]),
        "t_normal",
    ),
    (
        "After this card battles, if it is not the Battle Phase",
        P([{"k": "battled"}, {"k": "not_battle_phase"}]),
        "m_main",
    ),
    (
        "destroys a monster by battle, if during the Battle Step",
        P([{"k": "battle_destroying"}, {"k": "battle_step"}]),
        "m_main",
    ),
    (
        "Flip Summoned, if this card was not Summoned this turn",
        P([{"k": "flip_summoned"}, {"k": "not_summoned_this_turn"}]),
        "m_main",
    ),
    (
        "FLIP: if this card was destroyed by battle during the previous turn",
        P([{"k": "flip"}, {"k": "battle_destroyed_last_turn"}]),
        "m_main",
    ),
    (
        "While it is the Battle Phase, no Standby Phase costs",
        P(
            [{"k": "battle_phase"}],
            [{"k": "archetype_no_standby_cost", "setcode": 69, "filter": "Archfiend"}],
        ),
        "s_cont",
    ),
]
for what, parts, slot in never:
    check(bool(R._phase_contradiction(parts, slot)), f'refused: "{what}"')
for what, parts, slot in [
    (
        "When an opponent's monster declares an attack, if it is the Battle Phase",
        P([{"k": "opp_attack"}, {"k": "battle_phase"}]),
        "t_normal",
    ),
    (
        "During your Standby Phase, if it is your Standby Phase",
        P([{"k": "standby"}, {"k": "your_standby_phase_state"}]),
        "m_main",
    ),
]:
    check(not R._phase_contradiction(parts, slot), f'kept: "{what}"')
check(
    not R._deal_ok(
        P(
            [{"k": "covering_fire_window"}],
            [{"k": "covering_fire"}],
            [{"k": "tribute_recover_stat", "mode": "choose"}, {"k": "tribute_other"}],
        ),
        "t_normal",
        "activated",
    ),
    "refused: two Tribute costs",
)
check(
    not R._deal_ok(
        P(
            [],
            [{"k": "ss_fusion_same_level"}],
            [{"k": "tribute_level_for_fusion"}, {"k": "stray_lambs_lock"}],
        ),
        "s_normal",
        "activated",
    ),
    'refused: "Tribute 1 monster and You cannot Normal Summon ..."',
)
check(
    not R._deal_ok(
        {
            **P([], [{"k": "united_we_stand"}, {"k": "equip_atk", "n": 800}]),
            "limits": [
                {
                    "k": "equip_only",
                    "filter": "an Insect monster",
                    "kind": "monster",
                    "race": "Insect",
                }
            ],
        },
        "s_equip",
        "continuous",
    ),
    "refused: an Equip Spell with two stat lines",
)
bad = [
    c["card"]["name"]
    for c in cards
    for e in c["effects"]
    if e.get("acts")
    and R._phase_contradiction({k: e.get(k, []) for k in R.CATEGORIES}, c["slot"])
]
check(
    not bad,
    f"no effect of the batch has a timing and a condition that cannot meet {bad[:3]}",
)

# 12. second audit, engine round (Dec 14): a semicolon only follows a cost or a target; riders need what they follow
check(
    R._orphan(
        "At the start of your Draw Phase: discard cards from your hand at random equal to the number of cards you drew by this effect"
    ),
    'refused: "cards you drew by this effect" when only "Draw Phase" was said',
)
check(
    R._orphan(
        "you can Special Summon WATER monsters from your hand, up to the number of monsters destroyed"
    ),
    'refused: "the number of monsters destroyed" with nothing destroyed',
)
check(
    not R._orphan(
        "destroy all monsters, then you can Special Summon WATER monsters from your hand, up to the number of monsters destroyed"
    ),
    'kept: a destroy before "the number of monsters destroyed"',
)
t = R._tidy(
    "Special Summon 1 Level 7 monster that can be Normal Summoned/Set from your hand; it cannot attack this turn, then gain 1500 LP."
)
check(
    "; it cannot" not in t and ". It cannot attack this turn" in t,
    f'"Special Summon ...; it cannot attack this turn" becomes two sentences ({t})',
)
check(
    "Target 1 monster; it cannot attack this turn."
    == R._tidy("Target 1 monster; it cannot attack this turn."),
    'kept: a target before "; it cannot attack this turn"',
)
for k in ("magic_drain", "sixth_sense", "sacred_phoenix_nephthys"):
    d = R.ACTS.get(k) or R.AURAS.get(k)
    check(
        ";" not in d["text"],
        f"{k}: no semicolon inside what it does ({d['text'][:60]})",
    )

check(
    R._orphan("You can pay 1000 LP; inflict damage to your opponent equal to its ATK"),
    'refused: "equal to its ATK" with no monster',
)
check(
    R._drawback_only({"k": "give_control_target", "side": "you"}),
    "giving your own monster to the opponent is only a drawback",
)
check(
    not R._deal_ok(
        P([{"k": "end_phase"}], [{"k": "maharaghi_next_draw"}]), "m_main", "activated"
    ),
    'refused: "During your End Phase, during your next Draw Phase: ..."',
)
check(
    not R._deal_ok(
        P([], [{"k": "discard_opp"}, {"k": "secret_of_bandit"}]),
        "s_normal",
        "activated",
    ),
    'refused: "Your opponent discards 1 random card, then target 1 face-up monster; ..."',
)
for k in ("witch_search_lock", "maharaghi_next_draw", "illusionist_fusion"):
    check(";" not in R.ACTS[k]["text"], f"{k}: no semicolon inside what it does")

# Lua rules are known to the generator (the R.Rule={...} table too) and never dealt as loose pieces
lua = (ROOT / "data/randomizer/randomizer.lua").read_text(encoding="utf8")
check(
    {
        "ss_chaos_light_dark",
        "lava_golem_procedure",
        "mask_of_dispel",
        "victory_dragon_tribute",
    }
    <= R.LUA_RULES,
    "the R.Rule={...} table entries are Lua rules",
)
check(
    not R._deal_ok(
        {
            "conds": [],
            "costs": [
                {
                    "k": "tribute_sel",
                    "n": 1,
                    "side": "you",
                    "zone": "mzone",
                    "kind": "monster",
                    "filter": "1 monster you control",
                }
            ],
            "acts": [{"k": "ss_chaos_light_dark"}],
            "limits": [{"k": "opt"}],
            "others": [],
        },
        "m_main",
        "activated",
    ),
    "refused: a Summoning procedure dealt as an activated effect",
)
check(
    not R._deal_ok(
        P([], [{"k": "maharaghi_next_draw"}, {"k": "draw", "n": 1}]),
        "m_main",
        "activated",
    ),
    "refused: an action after a two-sentence action",
)
# a plain once per turn shares its count with the clones of a second timing ("Normal, Flip or Special Summons")
check(
    "local clones=evt and ((evt.codes and #evt.codes>1)" in lua
    and "e:SetCountLimit(1,0,EFFECT_COUNT_CODE_SINGLE)" in lua
    and "if limit(rand,'opt') then soft()" in lua,
    "once per turn is shared by the clones of a multi-timing effect",
)

print(f"{len(fails)} FAILED" if fails else "all passed")
sys.exit(1 if fails else 0)
