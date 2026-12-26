"""Shared rules for the desktop usability and challenge-six update.

Despite the name this is the curse and opponent-relic rulebook: which boss curses may be drawn together
(draw_curses, dedupe_curses), the monster Type chosen for DNA Rewrite, and the combat relic opponents get from
Challenge Level 5. campaign_expansion.py, boss_preview.py and challenge_levels.py call into it.
"""

from game_types import Rng, Run

# EDOPro RACE_ bit flags: the n-th race in this list is 1 << n (RACE_WARRIOR = 0x1, RACE_SPELLCASTER = 0x2, ...).
RACE_VALUES = dict(
    zip(
        [
            "Warrior",
            "Spellcaster",
            "Fairy",
            "Fiend",
            "Zombie",
            "Machine",
            "Aqua",
            "Pyro",
            "Rock",
            "Winged Beast",
            "Plant",
            "Insect",
            "Thunder",
            "Dragon",
            "Beast",
            "Beast-Warrior",
            "Dinosaur",
            "Fish",
            "Sea Serpent",
            "Reptile",
            "Psychic",
            "Divine-Beast",
            "Creator God",
            "Wyrm",
            "Cyberse",
            "Illusion",
        ],
        [1 << i for i in range(26)],
    )
)
# EDOPro ATTRIBUTE_ bit flags.
ATTRIBUTE_VALUES = {
    "EARTH": 1,
    "WATER": 2,
    "FIRE": 4,
    "WIND": 8,
    "LIGHT": 16,
    "DARK": 32,
    "DIVINE": 64,
}


# EDOPro type bits: TYPE_MONSTER 0x1; a Ritual Spell has TYPE_SPELL 0x2 + TYPE_RITUAL 0x80.
TYPE_MONSTER = 0x1
RITUAL_SPELL = 0x82
OPPONENT_RELIC_LEVEL = 5  # from this Challenge Level opponents get a combat relic


def nonstackable_curses(challenge_level=0):
    """Curse keys that may be held only once; two more join the set from Challenge Level 2."""
    keys = {
        "relic_seal",
        "mirror_stats",
        "effect_reverser",
        "shield_breaker",
        "relic_mirror",
        "no_specials",
        "miller",
        "time_limit",
        "ashen_droll",
        "blindfold",
    }
    if challenge_level >= 2:
        keys |= {"no_recovery", "fireproof_vest"}
    return keys


def dedupe_curses(curses, challenge_level=0, per_encounter: bool = False):
    """Return curses without repeats of the non-stackable ones (per_encounter also treats 'mercy' as one-only)."""
    unique = nonstackable_curses(challenge_level)
    if per_encounter:
        unique.add("mercy")
    seen = set()
    out = []
    for key in curses:
        if key in unique:
            if key in seen:
                continue
            seen.add(key)
        out.append(key)
    return out


def ritual_curse_block(deck, challenge_level=0):
    """Curses a boss with this deck never rolls. Below LVL 2 No Specials Allowed stops both players, so a deck holding
    Ritual Spells could never use them (Discord 2026-11-06, Kemo; user's call). From LVL 2 it only stops the player.
    """
    if challenge_level >= 2:
        return set()
    import campaign

    ritual_spell = lambda cid: (
        campaign.BY_ID.get(cid, {}).get("data", {}).get("type", 0) & RITUAL_SPELL
        == RITUAL_SPELL
    )
    return {"no_specials"} if any(ritual_spell(cid) for cid in deck) else set()


# Rare curses roll half as often as the others: Relic Seal, and Time Limit the same way (user, 2026-12-08).
RARE_CURSES = frozenset({"relic_seal", "time_limit"})
RARE_CURSE_WEIGHT = 0.5

# Curses that never roll together: Effect Reverser would turn Rain of Mercy's healing into damage (2026-11-13); Ojamagic's
# Tokens cannot be Special Summoned under No Specials Allowed or amplified Shield Breaker (2026-12-09).
CLASHES = {
    "rain_of_mercy": {"effect_reverser"},
    "effect_reverser": {"rain_of_mercy"},
    "ojamagic": {"no_specials", "shield_breaker"},
    "no_specials": {"ojamagic"},
    "shield_breaker": {"ojamagic"},
}


def draw_curses(
    rng: Rng,
    count: int,
    challenge_level=0,
    existing=(),
    distinct: bool = False,
    excluded=(),
):
    """Up to `count` random curse keys besides `existing`: never excluded, mod-removed or clashing ones, no second
    copy of a non-stackable curse (distinct: no repeats at all); rare curses are weighted RARE_CURSE_WEIGHT.
    """
    # Curses a mod removes are never drawn (mod_hooks.REMOVED_CURSES); mod curses are in CURSES like the game's.
    import mod_hooks
    from content import CURSES

    if mod_hooks.REMOVED_CURSES:
        excluded = set(excluded) | mod_hooks.REMOVED_CURSES
    # Challenge Level curse pools of mods (challenges.json "curses": add / remove from a level up; mod_events, 2026-12-09).
    if mod_hooks.enabled():
        import mod_events

        excluded = set(excluded) | mod_events.curse_block(challenge_level)
    unique = nonstackable_curses(challenge_level)
    encounter_unique = unique | {"mercy"}
    blocked = set(existing) if distinct else set(existing) & unique
    out = []
    for _ in range(count):
        held = set(existing) | set(out)
        pool = [
            curse
            for curse in CURSES
            if curse not in excluded
            and (curse not in encounter_unique or curse not in blocked)
            and (not distinct or curse not in blocked)
            and not CLASHES.get(curse, set()) & held
        ]
        if not pool and not distinct:
            pool = [
                curse
                for curse in CURSES
                if curse not in unique
                and curse not in excluded
                and not CLASHES.get(curse, set()) & held
            ]
        if not pool:
            break
        key = rng.choices(
            pool,
            weights=[
                RARE_CURSE_WEIGHT if curse in RARE_CURSES else 1 for curse in pool
            ],
            k=1,
        )[0]
        out.append(key)
        if distinct or key in encounter_unique:
            blocked.add(key)
    return out


def require_type_choice(run: Run):
    """Raise ValueError while DNA Rewrite is owned (outside Level -1) but its monster Type is not chosen yet."""
    if (
        run.get("challenge_level") != -1
        and "dna_rewrite" in run.get("artifacts", [])
        and run.get("monster_type") not in RACE_VALUES
    ):
        raise ValueError("Choose a monster Type for DNA Rewrite first.")


def choose_type(run: Run, value):
    """Store the monster Type (a RACE_VALUES name) picked for DNA Rewrite; raises ValueError if none is pending or it is invalid."""
    if (
        "dna_rewrite" not in run.get("artifacts", [])
        or run.get("monster_type") in RACE_VALUES
    ):
        raise ValueError("No Type choice is pending.")
    if value not in RACE_VALUES:
        raise ValueError("Choose a valid monster Type.")
    run["monster_type"] = value


def type_script(run: Run) -> str:
    """Lua for the duel: makes the player's monsters in every location the chosen Type (EFFECT_CHANGE_RACE); '' if unused."""
    if (
        "dna_rewrite" not in run.get("artifacts", [])
        or run.get("monster_type") not in RACE_VALUES
    ):
        return ""
    # EFFECT_FLAG_SET_AVAILABLE: the core skips face-down cards without it, and "all your monsters" includes Set ones.
    return f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_CHANGE_RACE) e:SetProperty(EFFECT_FLAG_SET_AVAILABLE)
e:SetTargetRange(LOCATION_ALL,0) e:SetTarget(function(e,c) return c:IsMonster() end)
e:SetValue({RACE_VALUES[run["monster_type"]]}) Duel.RegisterEffect(e,0) end"""


def opponent_relic(run: Run):
    """Key of the combat relic this run's opponent has (Challenge Level 5 and up), picked from their deck's most common
    monster Type; None below Level 5 or when no opponent is chosen yet."""
    if run.get("challenge_level", 0) < OPPONENT_RELIC_LEVEL:
        return None
    if run.get("opponent_relic") and "opponent_cards" not in run:
        return run["opponent_relic"]
    # No opponent chosen yet (a Tag room being created, the opponent screen): there is no relic to show. CHARACTERS[None]
    # below raised "list indices must be integers or slices, not NoneType" for Tag rooms at LVL 5+ (Tobias, 2026-11-27).
    if (
        run.get("opponent") is None
        and not run.get("encore_active")
        and "opponent_cards" not in run
    ):
        return None
    from collections import Counter

    import campaign as g
    from content import ART_INFO, CHARACTERS

    # Use the opponent's actual deck, including opponents without playable variants.
    try:
        import endless
        from content import opponent_record

        deck = (
            endless.encore_record(run)
            if run.get("encore_active")
            else opponent_record(
                __import__("content").deck_round(run) if "round" in run else 0,
                run["opponent"],
                run.get("loop", 0),
            )
        )
        races = Counter(
            g.BY_ID[cid]["race"]
            for cid in run.get("opponent_cards", deck["main"] + deck.get("extra", []))
            if cid in g.BY_ID and g.BY_ID[cid]["data"]["type"] & TYPE_MONSTER
        )
    except (KeyError, IndexError, TypeError):
        races = Counter(
            {CHARACTERS[run.get("opponent", 0)].get("race", "Spellcaster"): 1}
        )
    # Monster Type -> relic key (ART_INFO in content.py); the most common Type in the opponent's deck decides.
    mapping = {
        "Warrior": "blade",
        "Beast-Warrior": "blade",
        "Spellcaster": "mage",
        "Dragon": "dragon",
        "Winged Beast": "wing",
        "Machine": "gear",
        "Aqua": "shell",
        "Fish": "shell",
        "Sea Serpent": "shell",
        "Dinosaur": "fossil",
        "Reptile": "fossil",
        "Insect": "hive",
        "Plant": "hive",
        "Zombie": "bone",
        "Fairy": "halo",
        "Beast": "fang",
        "Fiend": "horn",
        "Pyro": "storm_core",
        "Thunder": "storm_core",
        "Divine-Beast": "divine_might",
    }
    return mapping.get(races.most_common(1)[0][0] if races else "", "sword")


def opponent_script(run: Run) -> str:
    """Lua for the duel: the opponent's matching Types gain the relic's ATK (registered for player 1); '' if no relic."""
    key = opponent_relic(run)
    if not key:
        return ""
    from content import ART_INFO

    info = ART_INFO[key]
    races = info["filter"].split("/") if info["filter"] else []
    if races and races[0] in ("Warrior", "Beast"):
        races.append("Beast-Warrior")
    mask = sum(RACE_VALUES[race] for race in set(races) if race in RACE_VALUES)
    condition = f"c:IsRace({mask})" if mask else "true"
    return f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK)
e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return {condition} end)
e:SetValue({info["amount"]}) Duel.RegisterEffect(e,1) end"""
