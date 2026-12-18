"""Pure Chaos, the user's randomized relic (2026-12-14): "Randomly generates an effect that works with your current deck. The
effect of this relic changes after every duel."

Every effect is built from the relic blocks the Mod Maker uses (mod_relic_blocks.py), so the game writes its Lua the same
way and nothing here is a new effect engine. The user's rules:
  - each effect touches at least one card of the run's CURRENT Deck (Main and Extra): a Type, Attribute, archetype (set
    code, checked as c:IsSetCard does), card kind, Level or one named card that is really in it;
  - each effect only helps its owner: no drawbacks, costs, or help for the opponent (only the blocks in GOOD);
  - a new effect after every duel (after_duel), kept in the run (run['pure_chaos']), so a reload never rolls again;
  - the relic shows the current effect's text, written as card text (TEMPLATES' patterns; official rulings).
If the Deck changes in the shop so the effect no longer touches it, the next duel rolls a new one first (before_duel).

The user approved the sample effects (D:/Codex Exports/Pure Chaos/2026-12-14/samples.md, tools/pure_chaos_samples.py) on
2026-12-14. Every run keeps an effect even before it owns the relic, so a shop offer or relic choice already shows it.
"""

import math
import random

KEY = "pure_chaos"
NAME = "Pure Chaos"
TEXT = "Randomly generates an effect that works with your current Deck. The effect of this relic changes after every Duel."
# Art for now: "Chaos Emperor Dragon - Envoy of the End" is a card illustration no other relic uses (tools check in tests).
ART = "Chaos Emperor Dragon - Envoy of the End"
PRICE = 90

# The only blocks an effect may use: none of them hurts their owner or helps the opponent (tests check every roll).
GOOD = {
    "when": {
        "always",
        "duel_start",
        "standby",
        "main_phase",
        "end_phase",
        "summon",
        "normal_summon",
        "tribute_summon",
        "flipped",
        "destroys_by_battle",
        "battle_destroyed",
    },
    "if": {
        "control_card",
        "control_monster",
        "gy_monsters_at_least",
        "card_in_gy",
        "it_is",
        "once_per_turn",
        "once_per_duel",
        "you_choose",
    },
    "do": {
        "boost_atk",
        "boost_def",
        "boost_atk_per",
        "weaken_atk",
        "pierce",
        "indestructible_battle",
        "indestructible_effect",
        "cannot_be_targeted",
        "extra_normal_summon",
        "extra_attack",
        "search_choose",
        "search_spell_choose",
        "search_trap_choose",
        "set_spell_trap",
        "named_from_deck",
        "named_from_gy",
        "draw",
        "gain_lp",
        "damage",
        "it_gain_atk",
        "it_pierce",
        "it_indestructible_battle",
        "revive_choose",
        "summon_from_deck",
        "recover_spell",
    },
}

TYPE_MONSTER, TYPE_SPELL, TYPE_TRAP, TYPE_NORMAL, TYPE_EFFECT = (
    0x1,
    0x2,
    0x4,
    0x10,
    0x20,
)
TYPE_FUSION, TYPE_RITUAL, TYPE_FLIP, TYPE_FIELD = 0x40, 0x80, 0x200000, 0x80000


# ---- The Deck ----------------------------------------------------------------------------------------------------------
def deck_ids(run):
    """Card ids of the run's current Deck (Main and Extra), one per copy: its selected pool indices."""
    import campaign as g

    pool = run.get("pool", [])
    return [
        pool[i]
        for i in run.get("selected", [])
        if isinstance(i, int) and 0 <= i < len(pool) and pool[i] in g.BY_ID
    ]


def _card(cid):
    import campaign as g

    return g.BY_ID[cid]


def _type(c):
    return int((c.get("data") or {}).get("type") or 0)


def _monster(c):
    return bool(_type(c) & TYPE_MONSTER)


def _extra(c):
    import campaign as g

    return g.is_extra(c["id"])


def _nomi(c):
    """Cannot be Normal Summoned/Set (Special Summon only, or Ritual/Fusion): not for "Normal Summon" effects or revives."""
    return bool(
        _type(c) & (TYPE_FUSION | TYPE_RITUAL)
    ) or "Cannot be Normal Summoned" in (c.get("desc") or "")


def _set_codes(c):
    return [int(s) for s in (c.get("data") or {}).get("setcodes") or [] if s]


def is_set(c, code):
    """c:IsSetCard(code): the base archetype matches and every sub-archetype bit of code is on the card's code."""
    return any(
        (s & 0xFFF) == (code & 0xFFF) and (s & code & 0xF000) == (code & 0xF000)
        for s in _set_codes(c)
    )


_archetype_names = None


def archetype_names():
    """{set code: name} for the relic blocks' "set:<name>", the game's own names first."""
    global _archetype_names
    if _archetype_names is None:
        import mod_relic_blocks as mrb

        every = mrb.archetypes()
        out = {}
        for name in mrb._game_archetypes():
            if name in every:
                out.setdefault(every[name], name)
        for name, code in every.items():
            out.setdefault(code, name)
        _archetype_names = out
    return _archetype_names


# ---- Subjects: what part of the Deck an effect is about --------------------------------------------------------------
class Subject:
    """A "monster" choice of the relic blocks (Type, Attribute, "set:<name>", "kind:<x>") and the Deck cards it covers."""

    def __init__(self, param, plural, single, test, deck):
        self.param, self.plural, self.single, self.test = param, plural, single, test
        self.members = [
            cid for cid in deck if _monster(_card(cid)) and test(_card(cid))
        ]

    def cards(self, where=lambda c: True):
        return [cid for cid in self.members if where(_card(cid))]


def _a(word):
    return ("an " if word.lstrip('"')[:1].upper() in "AEIOU" else "a ") + word


KINDS = {
    "kind:normal": (
        "Normal Monsters",
        "a Normal Monster",
        lambda c: bool(_type(c) & TYPE_NORMAL),
    ),
    "kind:effect": (
        "Effect Monsters",
        "an Effect Monster",
        lambda c: bool(_type(c) & TYPE_EFFECT),
    ),
    "kind:fusion": (
        "Fusion Monsters",
        "a Fusion Monster",
        lambda c: bool(_type(c) & TYPE_FUSION),
    ),
    "kind:ritual": (
        "Ritual Monsters",
        "a Ritual Monster",
        lambda c: bool(_type(c) & TYPE_RITUAL),
    ),
    "kind:low": (
        "Level 4 or lower monsters",
        "a Level 4 or lower monster",
        lambda c: 0 < int(c.get("level") or 0) <= 4,
    ),
    "kind:high": (
        "Level 5 or higher monsters",
        "a Level 5 or higher monster",
        lambda c: int(c.get("level") or 0) >= 5,
    ),
}


def subjects(deck):
    """Every subject at least one monster of the Deck belongs to."""
    import mod_relic_blocks as mrb

    monsters = [_card(cid) for cid in dict.fromkeys(deck) if _monster(_card(cid))]
    out = []
    for race in sorted(
        {c["race"] for c in monsters if c.get("race") in mrb.RACE_CONST}
    ):
        out.append(
            Subject(
                race,
                f"{race} monsters",
                _a(f"{race} monster"),
                lambda c, r=race: c.get("race") == r,
                deck,
            )
        )
    for attr in sorted(
        {c["attribute"] for c in monsters if c.get("attribute") in mrb.ATTRIBUTES}
    ):
        out.append(
            Subject(
                attr,
                f"{attr} monsters",
                _a(f"{attr} monster"),
                lambda c, a=attr: c.get("attribute") == a,
                deck,
            )
        )
    names = archetype_names()
    codes = {}
    # An archetype only where a Deck card carries its name in its English name: the game still counts every member, as
    # the official rules do, but '"Prophecy" monsters' on a Deck of Dark Paladin and Breaker (Japanese 魔導 cards, members
    # by their Japanese names) would read as a mistake.
    for c in monsters:
        for s in _set_codes(c):
            if s in names and names[s].casefold() in c["name"].casefold():
                codes.setdefault(names[s], s)
    for name, code in sorted(codes.items()):
        out.append(
            Subject(
                f"set:{name}",
                f'"{name}" monsters',
                _a(f'"{name}" monster'),
                lambda c, k=code: is_set(c, k),
                deck,
            )
        )
    for param, (plural, single, test) in KINDS.items():
        out.append(Subject(param, plural, single, test, deck))
    return [s for s in out if s.members]


def _share(subject, deck):
    """How much of the Deck's monsters (copies) the subject covers: 0..1."""
    monsters = sum(1 for cid in deck if _monster(_card(cid)))
    return len(subject.members) / monsters if monsters else 0


def _amount(rng, share, narrow, mid, broad):
    """A number for a narrow (30% of the monsters or less), middling or broad subject: the narrower, the stronger."""
    return rng.choice(narrow if share <= 0.3 else mid if share <= 0.6 else broad)


# ---- Templates ---------------------------------------------------------------------------------------------------------
# Each template: (weight, needs, build). needs(deck, the Deck's subjects) -> the candidates it can use (subjects, named cards...), or []; build
# (rng, deck, pick) -> (effects as relic blocks, card text, Deck card ids it touches). Text follows card templating.
MAIN = lambda c: not _extra(c)
SUMMONABLE = lambda c: MAIN(c) and not _nomi(c)
LOW_SUMMON = lambda c: (
    SUMMONABLE(c)
    and 0 < int(c.get("level") or 0) <= 4
    and "Cannot be Special Summoned" not in (c.get("desc") or "")
)
REVIVABLE = lambda c: (
    not _nomi(c)
    or bool(_type(c) & TYPE_FUSION)
    and "must first be Fusion Summoned" not in (c.get("desc") or "")
)
TEMPLATES = {}


def template(key, weight, needs):
    def put(build):
        TEMPLATES[key] = (weight, needs, build)
        return build

    return put


def _subjects(where=lambda c: True, most=1.0, exclude=()):
    """needs(): subjects with a Deck card matching `where`, covering at most `most` of the Deck's monsters."""

    def needs(deck, subs):
        return [
            s
            for s in subs
            if s.cards(where) and _share(s, deck) <= most and s.param not in exclude
        ]

    return needs


def _named(where):
    def needs(deck, subs):
        return [cid for cid in dict.fromkeys(deck) if where(_card(cid))]

    return needs


def _kind_count(flag, least, where=lambda c: True):
    def needs(deck, subs):
        cards = [cid for cid in deck if _type(_card(cid)) & flag and where(_card(cid))]
        return [cards] if len(cards) >= least else []

    return needs


def _name(cid):
    return f'"{_card(cid)["name"]}"'


@template("atk", 6, _subjects())
def _atk(rng, deck, s):
    n = _amount(rng, _share(s, deck), (500, 600, 700), (300, 400), (200, 300))
    return (
        [{"do": [{"k": "boost_atk", "monster": s.param, "n": n}]}],
        f"{s.plural} you control gain {n} ATK.",
        s.members,
    )


@template("def", 2, _subjects())
def _def(rng, deck, s):
    n = _amount(rng, _share(s, deck), (600, 800, 1000), (400, 500), (300, 400))
    return (
        [{"do": [{"k": "boost_def", "monster": s.param, "n": n}]}],
        f"{s.plural} you control gain {n} DEF.",
        s.members,
    )


@template("pierce", 2, _subjects(lambda c: int(c.get("atk") or 0) >= 1000))
def _pierce(rng, deck, s):
    return (
        [{"do": [{"k": "pierce", "monster": s.param}]}],
        f"If {s.single} you control attacks a Defense Position monster, inflict piercing battle damage to your opponent.",
        s.members,
    )


@template("battle_proof", 2, _subjects(most=0.6))
def _battle_proof(rng, deck, s):
    return (
        [{"do": [{"k": "indestructible_battle", "monster": s.param}]}],
        f"{s.plural} you control cannot be destroyed by battle.",
        s.members,
    )


@template("effect_proof", 2, _subjects(most=0.6))
def _effect_proof(rng, deck, s):
    return (
        [{"do": [{"k": "indestructible_effect", "monster": s.param}]}],
        f"{s.plural} you control cannot be destroyed by card effects.",
        s.members,
    )


@template("untargetable", 2, _subjects(most=0.6))
def _untargetable(rng, deck, s):
    return (
        [{"do": [{"k": "cannot_be_targeted", "monster": s.param}]}],
        f"{s.plural} you control cannot be targeted by your opponent's card effects.",
        s.members,
    )


@template(
    "extra_summon", 2, _subjects(SUMMONABLE, exclude=("kind:fusion", "kind:ritual"))
)
def _extra_summon(rng, deck, s):
    return (
        [{"do": [{"k": "extra_normal_summon", "monster": s.param}]}],
        f"You can Normal Summon 1 {s.single[s.single.index(' ') + 1 :]} in addition to your Normal Summon/Set. "
        "(You can only gain this effect once per turn.)",
        s.cards(SUMMONABLE),
    )


@template("second_attack", 1, _subjects(most=0.3))
def _second_attack(rng, deck, s):
    return (
        [{"do": [{"k": "extra_attack", "monster": s.param}]}],
        f"{s.plural} you control can make a second attack during each Battle Phase.",
        s.members,
    )


@template("while_card", 2, _named(_monster))
def _while_card(rng, deck, cid):
    n = rng.choice((300, 400, 500))
    return (
        [
            {
                "if": [{"k": "control_card", "card": _card(cid)["name"]}],
                "do": [{"k": "boost_atk", "monster": "any", "n": n}],
            }
        ],
        f"While you control a face-up {_name(cid)}, monsters you control gain {n} ATK.",
        [cid],
    )


@template("while_weaken", 2, _subjects())
def _while_weaken(rng, deck, s):
    n = _amount(rng, _share(s, deck), (400, 500), (300, 400), (200, 300))
    return (
        [
            {
                "if": [{"k": "control_monster", "monster": s.param}],
                "do": [{"k": "weaken_atk", "n": n}],
            }
        ],
        f"While you control a face-up {s.single[s.single.index(' ') + 1 :]}, monsters your opponent controls lose {n} ATK.",
        s.members,
    )


@template("per_gy", 2, _subjects())
def _per_gy(rng, deck, s):
    n = _amount(rng, _share(s, deck), (100,), (100, 50), (50,))
    return (
        [
            {
                "do": [
                    {
                        "k": "boost_atk_per",
                        "monster": s.param,
                        "n": n,
                        "count": "gy_monster",
                    }
                ]
            }
        ],
        f"{s.plural} you control gain {n} ATK for each monster in your GY.",
        s.members,
    )


@template("open_search", 3, _subjects(MAIN, most=0.8))
def _open_search(rng, deck, s):
    return (
        [
            {
                "when": {"k": "duel_start"},
                "do": [{"k": "search_choose", "monster": s.param}],
            }
        ],
        f"At the start of the Duel: Add 1 {s.single[s.single.index(' ') + 1 :]} from your Deck to your hand.",
        s.cards(MAIN),
    )


@template("open_named", 3, _named(MAIN))
def _open_named(rng, deck, cid):
    return (
        [
            {
                "when": {"k": "duel_start"},
                "do": [
                    {"k": "named_from_deck", "card": _card(cid)["name"], "to": "hand"}
                ],
            }
        ],
        f"At the start of the Duel: Add 1 {_name(cid)} from your Deck to your hand.",
        [cid],
    )


@template("open_spell", 2, _kind_count(TYPE_SPELL, 3))
def _open_spell(rng, deck, cards):
    return (
        [{"when": {"k": "duel_start"}, "do": [{"k": "search_spell_choose"}]}],
        "At the start of the Duel: Add 1 Spell from your Deck to your hand.",
        cards,
    )


@template("open_trap", 2, _kind_count(TYPE_TRAP, 3))
def _open_trap(rng, deck, cards):
    return (
        [{"when": {"k": "duel_start"}, "do": [{"k": "search_trap_choose"}]}],
        "At the start of the Duel: Add 1 Trap from your Deck to your hand.",
        cards,
    )


@template(
    "open_set",
    1,
    _kind_count(TYPE_SPELL | TYPE_TRAP, 4, lambda c: not _type(c) & TYPE_FIELD),
)
def _open_set(rng, deck, cards):
    return (
        [{"when": {"k": "duel_start"}, "do": [{"k": "set_spell_trap"}]}],
        "At the start of the Duel: Set 1 random Spell/Trap from your Deck, except a Field Spell.",
        cards,
    )


@template("standby_draw", 2, _subjects(most=0.6))
def _standby_draw(rng, deck, s):
    return (
        [
            {
                "when": {"k": "standby"},
                "if": [{"k": "control_monster", "monster": s.param}],
                "do": [{"k": "draw", "n": 1}],
            }
        ],
        f"During your Standby Phase, if you control a face-up {s.single[s.single.index(' ') + 1 :]}: Draw 1 card.",
        s.members,
    )


@template(
    "summon_draw", 3, _subjects(SUMMONABLE, exclude=("kind:fusion", "kind:ritual"))
)
def _summon_draw(rng, deck, s):
    return (
        [
            {
                "when": {"k": "normal_summon", "monster": s.param},
                "if": [{"k": "once_per_turn"}],
                "do": [{"k": "draw", "n": 1}],
            }
        ],
        f"Once per turn, when {s.single} is Normal Summoned to your field: Draw 1 card.",
        s.cards(SUMMONABLE),
    )


@template("summon_atk", 3, _subjects())
def _summon_atk(rng, deck, s):
    n = _amount(rng, _share(s, deck), (600, 800), (400, 500), (300,))
    return (
        [
            {
                "when": {"k": "summon", "monster": s.param},
                "do": [{"k": "it_gain_atk", "n": n}],
            }
        ],
        f"Each time {s.single} is Summoned to your field: That monster gains {n} ATK.",
        s.members,
    )


@template("summon_guard", 2, _subjects(most=0.6))
def _summon_guard(rng, deck, s):
    pierce = rng.random() < 0.5
    act, words = (
        ("it_pierce", "inflicts piercing battle damage to your opponent")
        if pierce
        else ("it_indestructible_battle", "cannot be destroyed by battle")
    )
    return (
        [{"when": {"k": "summon", "monster": s.param}, "do": [{"k": act}]}],
        f"Each time {s.single} is Summoned to your field: That monster {words}.",
        s.members,
    )


@template("battle_burn", 2, _subjects())
def _battle_burn(rng, deck, s):
    n = _amount(rng, _share(s, deck), (500, 600), (400,), (300,))
    return (
        [
            {
                "when": {"k": "destroys_by_battle", "monster": s.param},
                "do": [{"k": "damage", "n": n}],
            }
        ],
        f"Each time {s.single} you control destroys an opponent's monster by battle: Inflict {n} damage to your opponent.",
        s.members,
    )


@template("battle_draw", 2, _subjects(most=0.6))
def _battle_draw(rng, deck, s):
    return (
        [
            {
                "when": {"k": "destroys_by_battle", "monster": s.param},
                "if": [{"k": "once_per_turn"}],
                "do": [{"k": "draw", "n": 1}],
            }
        ],
        f"Once per turn, if {s.single} you control destroys an opponent's monster by battle: Draw 1 card.",
        s.members,
    )


@template("fallen_draw", 2, _subjects())
def _fallen_draw(rng, deck, s):
    return (
        [
            {
                "when": {"k": "battle_destroyed"},
                "if": [{"k": "it_is", "monster": s.param}, {"k": "once_per_turn"}],
                "do": [{"k": "draw", "n": 1}],
            }
        ],
        f"Once per turn, if {s.single} you control is destroyed by battle: Draw 1 card.",
        s.members,
    )


@template("revive", 2, _subjects(REVIVABLE))
def _revive(rng, deck, s):
    return (
        [
            {
                "when": {"k": "main_phase"},
                "if": [
                    {"k": "gy_monsters_at_least", "monster": s.param, "n": 1},
                    {"k": "once_per_duel"},
                    {"k": "you_choose"},
                ],
                "do": [{"k": "revive_choose", "monster": s.param}],
            }
        ],
        f"Once per Duel, at the start of your Main Phase 1, if {s.single} is in your GY: You can Special Summon 1 "
        f"{s.single[s.single.index(' ') + 1 :]} from your GY.",
        s.cards(REVIVABLE),
    )


@template(
    "deck_summon",
    2,
    _subjects(
        LOW_SUMMON,
        most=0.8,
        exclude=("kind:low", "kind:high", "kind:fusion", "kind:ritual"),
    ),
)
def _deck_summon(rng, deck, s):
    single = s.single[s.single.index(" ") + 1 :]
    return (
        [
            {
                "when": {"k": "standby"},
                "if": [{"k": "once_per_duel"}, {"k": "you_choose"}],
                "do": [{"k": "summon_from_deck", "monster": s.param}],
            }
        ],
        f"Once per Duel, during your Standby Phase: You can Special Summon 1 random Level 4 or lower {single} from your Deck.",
        s.cards(LOW_SUMMON),
    )


def _tributes(deck, subs):
    cards = [
        cid
        for cid in deck
        if _monster(_card(cid))
        and SUMMONABLE(_card(cid))
        and int(_card(cid).get("level") or 0) >= 5
    ]
    return [cards] if cards else []


@template("tribute_draw", 2, _tributes)
def _tribute_draw(rng, deck, cards):
    return (
        [{"when": {"k": "tribute_summon"}, "do": [{"k": "draw", "n": 1}]}],
        "Each time you Tribute Summon a monster: Draw 1 card.",
        cards,
    )


@template("tribute_atk", 1, _tributes)
def _tribute_atk(rng, deck, cards):
    n = rng.choice((500, 700))
    return (
        [{"when": {"k": "tribute_summon"}, "do": [{"k": "it_gain_atk", "n": n}]}],
        f"Each time you Tribute Summon a monster: That monster gains {n} ATK.",
        cards,
    )


@template("flip_draw", 2, _kind_count(TYPE_FLIP, 1))
def _flip_draw(rng, deck, cards):
    return (
        [
            {
                "when": {"k": "flipped"},
                "if": [{"k": "once_per_turn"}],
                "do": [{"k": "draw", "n": 1}],
            }
        ],
        "Once per turn, if a monster you control is flipped face-up: Draw 1 card.",
        cards,
    )


@template("gy_named", 2, _named(MAIN))
def _gy_named(rng, deck, cid):
    return (
        [
            {
                "when": {"k": "main_phase"},
                "if": [
                    {"k": "card_in_gy", "card": _card(cid)["name"]},
                    {"k": "once_per_duel"},
                    {"k": "you_choose"},
                ],
                "do": [
                    {"k": "named_from_gy", "card": _card(cid)["name"], "to": "hand"}
                ],
            }
        ],
        f"Once per Duel, at the start of your Main Phase 1, if {_name(cid)} is in your GY: You can add 1 {_name(cid)} from your GY to your hand.",
        [cid],
    )


@template("spell_recover", 1, _kind_count(TYPE_SPELL, 4))
def _spell_recover(rng, deck, cards):
    return (
        [
            {
                "when": {"k": "end_phase"},
                "if": [{"k": "once_per_duel"}, {"k": "you_choose"}],
                "do": [{"k": "recover_spell"}],
            }
        ],
        "Once per Duel, during your End Phase: You can add 1 random Spell from your GY to your hand.",
        cards,
    )


@template("end_heal", 1, _subjects())
def _end_heal(rng, deck, s):
    n = rng.choice((300, 500, 700))
    return (
        [
            {
                "when": {"k": "end_phase"},
                "if": [{"k": "control_monster", "monster": s.param}],
                "do": [{"k": "gain_lp", "n": n}],
            }
        ],
        f"During your End Phase, if you control a face-up {s.single[s.single.index(' ') + 1 :]}: Gain {n} LP.",
        s.members,
    )


# ---- Rolling -----------------------------------------------------------------------------------------------------------
def _weight(pick, deck):
    """A candidate's chance: more copies in the Deck, more often (a square root, so one big group never takes all).
    Archetypes say most about a Deck, so they come up most; card kinds ("Effect Monsters") least.
    """
    if isinstance(pick, Subject):
        kind = (
            2.5
            if pick.param.startswith("set:")
            else 0.6
            if pick.param.startswith("kind:")
            else 1.0
        )
        return kind * math.sqrt(len(pick.members))
    if isinstance(pick, list):
        return 1.0
    return math.sqrt(deck.count(pick))


def _worthwhile(picks):
    """Subjects with 2 or more Deck cards when there are any: an effect for a whole group should find more than 1 card.
    Named cards keep any count (an effect about one card is about that card)."""
    groups = [p for p in picks if isinstance(p, Subject)]
    if not groups:
        return picks
    strong = [p for p in groups if len(p.members) >= 2]
    return strong or picks


def generate(deck, rng=random, avoid=None):
    """A new effect for this Deck (card ids, one per copy): {template, blocks, text, touches}. None for a Deck with nothing
    to build on (an empty Deck). `avoid`: the template of the last effect, rolled again only when nothing else fits.
    """
    import mod_relic_blocks as mrb

    if not deck:
        return None
    options, subs = [], subjects(deck)
    for key, (weight, needs, build) in TEMPLATES.items():
        picks = _worthwhile(needs(deck, subs))
        if picks:
            options.append((key, weight * (0.15 if key == avoid else 1), picks, build))
    while options:
        i = _choose(rng, [w for _, w, _, _ in options])
        key, _, picks, build = options.pop(i)
        pick = picks[_choose(rng, [_weight(p, deck) for p in picks])]
        blocks, text, touches = build(rng, deck, pick)
        mrb.check(blocks)
        if touches:
            return dict(
                template=key, blocks=blocks, text=text, touches=sorted(set(touches))
            )
    return None


def _choose(rng, weights):
    total = sum(weights)
    x = rng.random() * total
    for i, w in enumerate(weights):
        x -= w
        if x < 0:
            return i
    return len(weights) - 1


def touches(effect, deck):
    """The Deck cards (ids) the saved effect still touches: its subject's or named cards that are in the Deck now."""
    return [
        cid for cid in dict.fromkeys(deck) if cid in set(effect.get("touches") or [])
    ]


# ---- The run -----------------------------------------------------------------------------------------------------------
def owns(run):
    import approved_relics as ar

    return ar.has(run, KEY)


def current(run):
    return run.get(KEY) if isinstance(run.get(KEY), dict) else None


def roll(run, rng=random):
    """Rolls and keeps a new effect for the run's current Deck."""
    last = current(run)
    effect = generate(deck_ids(run), rng, avoid=(last or {}).get("template"))
    if effect is None:
        run.pop(KEY, None)
    else:
        run[KEY] = effect
    return effect


def _stale(run):
    """No effect yet, or the kept one no longer touches any card of the run's Deck (a Deck edit in the shop)."""
    kept = current(run)
    return kept is None or not touches(kept, deck_ids(run))


def ensure(run):
    """campaign_expansion.save: every run with a Deck keeps an effect, owned or not, so the relic shows it wherever it is
    seen (owned, on a shop shelf, in a relic choice) and a player knows what it will do before buying it or the next Duel
    (user, 2026-12-14). A Deck edit that leaves the effect with no card rolls a new one at once, so the shop already shows
    it. Rolled from the run's own seed, so the same save always gets the same one."""
    if deck_ids(run) and _stale(run):
        roll(
            run,
            random.Random(
                f"{run.get('started_at')}:{run.get('loop', 0)}:{run.get('round', 0)}:{len(run.get('selected', []))}:{KEY}"
            ),
        )


def before_duel(run, rng=random):
    """campaign_expansion.prepare_duel: the same check as ensure, for a run that reaches a duel without a save first."""
    if _stale(run):
        roll(run, rng)


def after_duel(run, rng=random):
    """campaign_expansion.finish_duel: the effect changes after every duel (also before the relic is owned, so an offer in
    the next shop shows the effect it would have)."""
    roll(run, rng)


def lua(run):
    """The current effect's Lua (passives.py runs it inside mod_hooks.relic_block, so its ATK/DEF changes are credited)."""
    effect = current(run)
    if not effect:
        return ""
    import mod_relic_blocks as mrb

    return mrb.lua(effect["blocks"])
