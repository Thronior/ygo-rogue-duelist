"""Deck-based relic and card weighting: which relics a Deck can use (details), theme chances, single-card and category
weights. Relic offer weights themselves live in archetype_relics.offer_weights.

How it fits together: the "Deck" here is the run's selected cards (deck_cards). Every card gets tags (card_tags: Type,
Attribute, Level, Spirit, burn, heal...). A relic names the tags it likes (RULES, EXTRA_RULES), so the more of them the
Deck holds, the better its chance. archetype_relics, shop_rewards and campaign_expansion call into this when they
build shops, relic offers and the encounter screen. The ceilings come from data/*.json files written by the build
(write_ceilings), so phones never scan every card at start.
"""

import re
from collections import Counter

import game_path
from game_types import Run

# Single cards and shop categories gain more the more specific their feature is (user, 2026-11-13): a ceiling from the share
# of the game's cards with that feature (monster-only tags such as Types and Attributes are measured among monsters): 30%
# of cards gives x2, every halving adds CEILING_SLOPE, clamped to CEILING_MIN..CEILING_MAX.
# EDOPro TYPE_ bits of a card record's c['data']['type'] (card_tags).
TYPE_MONSTER = 0x1
TYPE_TRAP = 0x4
TYPE_NORMAL = 0x10
TYPE_FUSION = 0x40
TYPE_RITUAL = 0x80
TYPE_SPIRIT = 0x200
TYPE_UNION = 0x400
TYPE_TOKEN = 0x4000
TYPE_CONTINUOUS = 0x20000
TYPE_EQUIP = 0x40000
TYPE_FIELD = 0x80000
TYPE_FLIP = 0x200000
TYPE_TOON = 0x400000
SETCODE_ARCHETYPE_BITS = 0xFFF  # the low 12 bits of a set code name the archetype, higher bits a sub-archetype
CEILING_MIN, CEILING_MAX, CEILING_BASE_SHARE, CEILING_SLOPE = 2.0, 8.0, 0.30, 1.0
# Archetype features (set codes, archetype categories) share Amazoness's ceiling (user, 2026-11-13).
ARCHETYPE_CEILING = 7.5
# Tags only monsters have: a theme made only of them is measured against the Deck's monsters (theme_chances).
MONSTER_TAGS = ("race:", "attr:", "level:", "normal", "spirit", "union", "flip")
import json


def write_ceilings() -> None:
    """Build step: writes the card-tag ceilings, category ceilings and theme card lists to their data/*.json files."""
    CARD_CEILINGS_FILE.write_text(
        json.dumps(compute_card_ceilings(), indent=0) + chr(10),
        encoding="utf8",
        newline=chr(10),
    )
    CATEGORY_CEILINGS_FILE.write_text(
        json.dumps(compute_category_ceilings(), indent=0) + chr(10),
        encoding="utf8",
        newline=chr(10),
    )
    THEMES_FILE.write_text(
        json.dumps(compute_theme_card_lists(), separators=(",", ":")) + chr(10),
        encoding="utf8",
        newline=chr(10),
    )


# Weights come from the current Deck only (user, 2026-11-13): cards that only sit in the collection count for nothing, so
# a feature the Deck lacks makes its relics and singles x0.4 (archetype_relics.DEAD_RELIC).
# Narrow themes (archetypes and effect tags) count cards rather than deck share (user, 2026-11-13): 2 cards reach half the
# boost and 5 cards the full boost in a 20-card Deck (1 card a quarter), scaled with the run's Deck minimum (4 and 10 at 40).
# (Counts are for a 20-card baseline Deck; narrow_progress scales them to the run's real Deck minimum.)
NARROW_HALF, NARROW_FULL, NARROW_BASE_DECK = 2, 5, 20


def narrow_progress(count: int, run: Run):
    """0..1 progress of a card-count theme: 0.5 at NARROW_HALF cards, 1.0 at NARROW_FULL (scaled by Deck minimum)."""
    try:
        import approved_relics

        minimum = max(1, int(approved_relics.minimum(run)))
    except Exception:
        minimum = NARROW_BASE_DECK
    scaled_count = count * NARROW_BASE_DECK / minimum
    if scaled_count <= NARROW_HALF:
        return 0.5 * scaled_count / NARROW_HALF
    return min(
        1.0, 0.5 + 0.5 * (scaled_count - NARROW_HALF) / (NARROW_FULL - NARROW_HALF)
    )


# Tag (user, 2026-11-13): the shared shop weighs both Decks, each adding half of the change its Deck alone would make.
# tag_campaign.scope sets TAG_PARTNER to the teammate's run while the host's run rolls the shop.
TAG_PARTNER = None


def tag_partner(run: Run):
    """In a Tag run: a copy of the teammate's run that shares this run's relics and round; otherwise None."""
    other = TAG_PARTNER
    if other is None or other is run or run.get("history_mode") != "tag":
        return None
    return dict(
        other,
        artifacts=run.get("artifacts", []),
        round=run.get("round", 0),
        loop=run.get("loop", 0),
        history_mode="tag",
    )


# Tag relic weights for both players (DwayneHardt on itch, user 2026-12-07: a Yugi + Seto team never saw a Blue-Eyes
# relic). Code that rolls relics outside tag_campaign.scope (the encounter screen's guaranteed relics) sets the partner here.
from contextlib import contextmanager

# The teammate's profile while tag_campaign.scope runs (random_cards.team_allowed reads it); None outside Tag.
TAG_PARTNER_PROFILE = None


def team(run: Run):
    """[run] alone, or [run, teammate] in Tag: everything the shared shop offers counts both players (user, 2026-12-07)."""
    other = tag_partner(run)
    return [run] if other is None else [run, other]


@contextmanager
def partnered(other):
    """Context manager: while inside, `other` is the Tag partner (None leaves the current partner unchanged)."""
    global TAG_PARTNER
    old = TAG_PARTNER
    TAG_PARTNER = other if other is not None else old
    try:
        yield
    finally:
        TAG_PARTNER = old


# Card marks (user, 2026-11-16; changed 2026-11-17): for weighting only, a card marked Yes that is not in the Deck counts
# as MARK_YES_COPIES copies of it; a Yes card already in the Deck counts as its usual copies, and No changes nothing
# (it only greys the card out and sorts it last). run['card_marks'] = {id: 1 or -1}.
# Only owned cards count (user, 2026-11-18): a Yes mark adds weight only for a card the collection holds at least 1 copy of
# 1 since 2026-12-23 (user): a Yes-marked card counts as 1 copy whether it is in the Deck or not, so marking a card never
# adds more than having it in the Deck (it was 2 for a marked card outside the Deck).
MARK_YES_COPIES = 1


def deck_cards(run: Run):
    """Counter of card ids in the run's current Deck (Main and Extra) as the weighting sees it: its selected pool indices,
    plus the run's Yes marks on owned cards outside the Deck."""
    import campaign as g

    pool = run.get("pool", [])
    out = Counter()
    owned = set(pool)
    for index in run.get("selected", []):
        cid = pool[index] if isinstance(index, int) and 0 <= index < len(pool) else None
        if cid in g.BY_ID:
            out[cid] += 1
    for key, mark in (run.get("card_marks") or {}).items():
        try:
            cid = int(key)
        except (TypeError, ValueError):
            continue
        if mark == 1 and cid in owned and cid in g.BY_ID and not out[cid]:
            out[cid] = MARK_YES_COPIES
    return out


# Share of the card pool that earns the full multiplier. Narrow themes need fewer cards to count as a plan.
# Lowered 30% on 2026-11-13 so each matching card adds more (an all-X deck reaches the full boost sooner).
BROAD, COMMON, NARROW = 0.245, 0.175, 0.07
WEAK_ATK_GROUP = 1000  # the 'weak_atk' tag: monsters with 1 to this much ATK


def _races(*names):
    """Tag names for monster Types (a relic's wanted tags look like 'race:Dragon')."""
    return tuple("race:" + name for name in names)


# relic key -> (tags the Deck's cards must have, how common that kind of card is: BROAD, COMMON or NARROW). The more matching
# cards in the Deck, the better the relic's chance (details, theme_chances). EXTRA_RULES below adds more groups.
RULES = {
    "dragon": (_races("Dragon"), BROAD),
    "mage": (_races("Spellcaster"), BROAD),
    "blade": (_races("Warrior", "Beast-Warrior"), BROAD),
    "wing": (_races("Winged Beast"), BROAD),
    "gear": (_races("Machine"), BROAD),
    "shell": (_races("Aqua", "Fish", "Sea Serpent"), BROAD),
    "fossil": (_races("Dinosaur", "Reptile"), BROAD),
    "hive": (_races("Insect", "Plant"), BROAD),
    "bone": (_races("Zombie"), BROAD),
    "halo": (_races("Fairy"), BROAD),
    "fang": (_races("Beast", "Beast-Warrior"), BROAD),
    "horn": (_races("Fiend"), BROAD),
    "storm_core": (_races("Pyro", "Thunder"), BROAD),
    "chitin_carapace": (_races("Insect"), BROAD),
    "moth_brood": (_races("Insect"), BROAD),
    "photosynthesis": (_races("Plant"), BROAD),
    "sanctuary_hymn": (_races("Fairy"), COMMON),
    "parasite_infestation": (_races("Insect"), COMMON),
    "spring_growth": (_races("Plant"), BROAD),
    "pollinator": (_races("Plant"), BROAD),
    "dragon_triumph": (_races("Dragon"), BROAD),
    "stampede": (_races("Dinosaur"), BROAD),
    "mimicry": (_races("Reptile"), BROAD),
    "cold_blood": (_races("Reptile"), BROAD),
    "stone": (_races("Rock"), BROAD),
    "restless_stone": (_races("Rock"), COMMON),
    # The user's relic picks of 2026-12-09 (relics_dec9.py).
    "infernal_tithe": (_races("Fiend"), BROAD),
    "infernal_recruiter": (_races("Fiend"), BROAD),
    "vanguard_call": (_races("Warrior"), BROAD),
    "inherited_blade": (("equip",), NARROW),
    # The second batch (relics_dec9b.py); the Ninja, Knight and Agent relics weigh by their cards (archetype_relics.CARD_THEMES).
    "substitution_jutsu": (("flip",), NARROW),
    "feral_instinct": (_races("Beast", "Beast-Warrior", "Winged Beast"), BROAD),
    "territory": (_races("Beast", "Beast-Warrior"), BROAD),
    "court_audience": (_races("Warrior"), COMMON),
    "tainted_goddess_blessing": (("fusion",), NARROW),
    "fusion_rescue": (("fusion",), NARROW),
    "silent_rite": (("ritual",), NARROW),
    "ritual_archive": (("ritual",), NARROW),
    "divine_knowledge": (_races("Fairy"), COMMON),
    "blessing_of_mars": (_races("Fairy"), COMMON),
    "funeral_pyre": (("attr:FIRE",), BROAD),
    "riptide": (("attr:WATER",), BROAD),
    "tailwind": (("attr:WIND",), BROAD),
    "bedrock": (("attr:EARTH",), BROAD),
    "overcharge": (_races("Thunder"), COMMON),
    "restless_dead": (_races("Zombie"), COMMON),
    "divine_might": (_races("Divine-Beast"), NARROW),
    "desert_sunlight": (_races("Divine-Beast"), NARROW),
    "seal_of_the_sun": (_races("Divine-Beast"), NARROW),
    "ember": (("attr:FIRE",), BROAD),
    "tide": (("attr:WATER",), BROAD),
    "gale": (("attr:WIND",), BROAD),
    "earth": (("attr:EARTH",), BROAD),
    "light": (("attr:LIGHT",), BROAD),
    "dark": (("attr:DARK",), BROAD),
    # Eclipse Locket follows the Chaos monsters that banish a LIGHT and a DARK, not the Attributes almost every Deck has
    # (user, Discord 2026-11-15: it came up nearly every second reroll).
    "eclipse": (("chaos",), NARROW),
    "normal": (("normal",), COMMON),
    "epitaph": (("normal",), COMMON),
    "underdog_clause": (("level:low",), COMMON),
    "cursed_commoners_chain": (("normal",), COMMON),
    "cursed_iron_silence": (("normal",), COMMON),
    "tribute": (("level:high",), COMMON),
    "tribute_dividend": (("level:high",), COMMON),
    "waning_star": (("level:high",), COMMON),
    "cursed_giants_oath": (("level:high",), COMMON),
    "tribute_free": (("level:7+",), NARROW),
    "boss_monster": (("level:7+",), NARROW),
    "small": (("level:low",), COMMON),
    "cursed_ashen_nursery": (("level:low",), COMMON),
    "village_banner": (("level:4",), BROAD),
    "ritual_vestment": (("ritual",), NARROW),
    "corpse_ritual": (("ritual",), NARROW),
    "ritual_incense": (("ritual",), NARROW),
    "ritual_dagger": (("ritual",), NARROW),
    "ten_thousand_hands": (("ritual",), NARROW),
    "cursed_ritual_scar": (("ritual",), NARROW),
    "fusion_time": (("fusion",), NARROW),
    "machine_foundry": (("fusion",), NARROW),
    "cursed_fusion_fever": (("fusion",), NARROW),
    "trap_weaver": (("trap_monster",), NARROW),
    "cursed_trapbound_idol": (("trap_monster",), NARROW),
    "good_spirits": (("spirit",), NARROW),
    "union_hangar": (("union",), NARROW),
    "jar_of_echoes": (("flip",), NARROW),
    "armory_crest": (("equip",), NARROW),
    "field_amplifier": (("field",), NARROW),
    "terraforming_relic": (("field",), NARROW),
    "toon_premiere": (("toon",), NARROW),
    "sealed_fate": (("destiny",), NARROW),
    "arcane_resonance": (("continuous",), COMMON),
    "counterweight": (("spell_counter",), NARROW),
    "burn_proficiency": (("burn",), NARROW),
    "static_coil": (("burn",), NARROW),
    "healing_echo": (("heal",), NARROW),
    "this_life_mine": (("lp_cost",), NARROW),
    "sun_judgment": (("lp_cost",), NARROW),
    "exile_standard": (("banish",), NARROW),
    "token_regiment": (("token",), NARROW),
    "token_resonance": (("token",), NARROW),
    "token_martyrs": (("token",), NARROW),
    "token_defender": (("token",), NARROW),
    "tenacity_of_the_weak": (("normal:small",), NARROW),
    "normal_barrier": (("normal",), COMMON),
    "lets_go_gambling": (("coin", "dice"), NARROW),
    "weighted_coins": (("coin",), NARROW),
    "weighted_dice": (("dice",), NARROW),
    # Relic weight review (user, 2026-11-13): relics that clearly lean on a card feature but had no weight source.
    "machine_duplication": (_races("Machine"), COMMON),
    "spell_provider": (("spell_counter",), NARROW),
    "unionize": (("union",), NARROW),
    "omni_banishment": (("banish",), NARROW),
    "ghost_destruction": (("banish",), NARROW),
    "dimensional_rift": (("banish",), NARROW),
    "illusionary_tribute": (("level:high",), COMMON),
    "cursed_anime_rule_3": (("level:high",), COMMON),
    "cursed_jesters_coin": (("coin",), NARROW),
    # 2026-11-13 Discord relics.
    "disturbed_sleep": (("flip",), NARROW),
    "gadget_call": (("gadget",), NARROW),
    "gadget_stronghold": (("gadget",), NARROW),
    # 2026-11-14 Discord relics.
    "guardians_call": (("guardian",), NARROW),
    "soul_fusion": (("fusion",), NARROW),
    "gate_calling": (("gate_trio",), NARROW),
    "jin_trio": (("gate_trio",), NARROW),
    "ring_of_defense": (("lp_cost",), NARROW),
    "dark_lotus": (("level:7+",), COMMON),
    "ultimate_armory": (("equip",), NARROW),
    # Deck-style relics that had no weight (user, 2026-11-14: only where the relic suits a kind of deck; coin, shop and plain
    # stat relics stay unweighted).
    "cursed_scorched_clock": (("burn",), NARROW),
    "cursed_scorching_strikes": (("burn",), NARROW),
    "cursed_ominous_clock": (("burn",), NARROW),
    "no_pain_no_gain": (("lp_cost",), NARROW),
    "solo": (("level:7+",), COMMON),
    "cursed_solitary_tyrant": (("level:7+",), COMMON),
    "stars_aligned": (("level:4",), COMMON),
    "cursed_conscription_drum": (("level:low",), COMMON),
    "cursed_brittle_armor": (("wall",), COMMON),
    "cursed_nocturnal_guard": (("wall",), COMMON),
    "cursed_shield_bash": (("wall",), COMMON),
    "sword_and_shield": (("wall",), COMMON),
    "cursed_defense_proficiency": (("wall",), COMMON),
    "cursed_crowded_crypt": (("graveyard",), COMMON),
    "cursed_golden_grave": (("graveyard",), COMMON),
    # Attribute Surgery shares its Attribute's theme with the matching Orb (an all-EARTH Deck: Earth Orb or EARTH Surgery).
    **{
        f"attribute_{a.lower()}": ((f"attr:{a}",), BROAD)
        for a in ("LIGHT", "DARK", "FIRE", "WATER", "WIND", "EARTH")
    },
    "armory_aid": (("equip",), NARROW),
    "spiritual_retribution": (("spirit",), NARROW),
    "cursed_vampiric_contact": (("heal",), NARROW),
    # 2026-11-15 Discord relics (the Dark Magician, Blue-Eyes and Red-Eyes ones weigh as archetypes: archetype_relics.CARD_THEMES).
    "dragon_lords_decree": (("level:7+dragon",), NARROW),
    "titans_charge": (("level:7+",), NARROW),
    "cursed_poison_of_the_old_man": (("coin",), NARROW),
    "cursed_graceful_skull_dice": (("dice",), NARROW),
    # Relic weight review (user, 2026-11-29): relics that only help one kind of Deck but had no weight source. Each joins the
    # theme its cards already share: Chaos Orb the LIGHT/DARK one (damped like Eclipse Locket), Grave Lantern the GY one,
    # The Third Gate the banish one, Herald of Heaven the Fairy one, and the two Defense Position relics the wall one.
    "chaos_orb": (("attr:LIGHT", "attr:DARK"), BROAD),
    "grave_lantern": (("graveyard",), COMMON),
    "third_gate": (("banish",), NARROW),
    "herald_of_heaven": (_races("Fairy"), COMMON),
    "patient_guardian": (("wall",), COMMON),
    "anime_rule": (("wall",), COMMON),
    # The weak-monster relics of relics_dec24b (user, 2026-12-24: "a new weight category for the materials for this that is
    # all monsters with 1000 or less ATK but more than 0").
    "revenge_of_the_mokey_mokey": (("weak_atk",), COMMON),
    "hearts_and_wings": (("weak_atk",), COMMON),
    "blissfully_unaware": (("weak_atk",), COMMON),
}
# Further weight groups for relics that suit more than one kind of deck (user, 2026-11-14). Each group is weighed on its own
# and the relic takes the strongest one: a relic in two groups is never boosted by both at once (theme rolls: since
# 2026-12-19 only the theme the Deck fits best may offer it, archetype_relics.theme_owners).
# DEF relics also follow the Deck's high-DEF monsters (user, 2026-12-01), counted like the other card-count themes.
HIGH_DEF_RELICS = (
    "cursed_shield_bash",
    "buckler",
    "gaia_plate",
    "labyrinth_bastion",
    "cursed_brittle_armor",
    "cursed_nocturnal_guard",
    "anime_rule",
    "sword_and_shield",
    "patient_guardian",
    "cursed_defense_proficiency",
)
# relic key -> [(tags, BROAD/COMMON/NARROW)]: groups weighed besides its RULES entry.
EXTRA_RULES = {
    **{key: [(("high_def",), NARROW)] for key in HIGH_DEF_RELICS},
    "ring_of_defense": [(("burn",), NARROW)],
    # Eclipse Locket still follows LIGHT and DARK Decks too, damped in THEME_DAMPEN (user, 2026-11-15).
    "eclipse": [(("attr:LIGHT", "attr:DARK"), BROAD)],
    "dark_lotus": [(("fusion",), NARROW)],
    "guardians_call": [(("equip",), NARROW)],
    # The small Fusion relics of relics_dec24b follow Fusion Decks.
    "rapid_morph": [(("fusion",), NARROW)],
    "instant_morph": [(("fusion",), NARROW)],
}

# Guardian's Call: the six Guardians with a dedicated Equip Spell.
# Eclipse Locket: the monsters Special Summoned by banishing a LIGHT and a DARK monster from the GY.
CHAOS_NAMES = frozenset(
    {
        "Chaos Sorcerer",
        "Black Luster Soldier - Envoy of the Beginning",
        "Chaos Emperor Dragon - Envoy of the End",
    }
)
# The 'guardian' tag (Guardian's Call, see above).
GUARDIAN_NAMES = frozenset(
    {
        "Guardian Baou",
        "Guardian Ceal",
        "Guardian Elma",
        "Guardian Grarl",
        "Guardian Kay'est",
        "Guardian Tryce",
    }
)
_tags = {}


def card_tags(c):
    """Every feature a relic can ask for, cached because a shop scores the whole pool."""
    cached = _tags.get(c["id"])
    if cached is not None:
        return cached
    card_type = c["data"]["type"]
    desc = c.get("desc", "")
    tags = set()
    if card_type & TYPE_MONSTER:
        level = c.get("level", 0)
        tags |= {"race:" + c.get("race", ""), "attr:" + c.get("attribute", "")}
        if level <= 3:
            tags.add("level:low")
        if level == 4:
            tags.add("level:4")
        if level >= 5:
            tags.add("level:high")
        if level >= 7:
            tags.add("level:7+")
        # Dragon Lord's Decree: Level 7 or higher Dragons (a "level:" tag, so single-card weights skip it).
        if level >= 7 and c.get("race") == "Dragon":
            tags.add("level:7+dragon")
        if card_type & TYPE_NORMAL:
            tags.add("normal")
            if level <= 3:
                tags.add("normal:small")
        if card_type & TYPE_SPIRIT:
            tags.add("spirit")
        if card_type & TYPE_UNION:
            tags.add("union")
        if card_type & TYPE_FLIP:
            tags.add("flip")
    if card_type & TYPE_FUSION or c["name"] == "Polymerization":
        tags.add("fusion")
    if card_type & TYPE_RITUAL:
        tags.add("ritual")
    if "Gadget" in c["name"] or c["name"] == "Stronghold the Moving Fortress":
        tags.add("gadget")
    if c["name"] in GUARDIAN_NAMES:
        tags.add("guardian")
    if c["name"] in ("Sanga of the Thunder", "Kazejin", "Suijin"):
        tags.add("gate_trio")
    if c["name"] in CHAOS_NAMES:
        tags.add("chaos")
    if card_type & TYPE_TOON or c["name"] == "Toon World":
        tags.add("toon")
    if c["name"] == "Destiny Board" or c["name"].startswith('Spirit Message "'):
        tags.add("destiny")
    # Walls: monsters built to defend (DEF 1500+ and above their ATK).
    if (
        card_type & TYPE_MONSTER
        and int(c.get("defense") or 0) >= 1500
        and int(c.get("defense") or 0) > int(c.get("atk") or 0)
    ):
        tags.add("wall")
    # High DEF (user, 2026-12-01): DEF 2000+ at Level 4 or lower, DEF 2500+ at Level 5 or higher, whatever the ATK. The DEF
    # relics (Shield Bash and the like, HIGH_DEF_RELICS) scale with how many of these the Deck holds.
    if card_type & TYPE_MONSTER and not card_type & TYPE_TOKEN:
        monster_level, defense = int(c.get("level") or 0), int(c.get("defense") or 0)
        if (monster_level <= 4 and defense >= 2000) or (
            monster_level >= 5 and defense >= 2500
        ):
            tags.add("high_def")
        # Weak monsters (relics_dec24b's weight group): 1 to WEAK_ATK_GROUP ATK.
        if 0 < int(c.get("atk") or 0) <= WEAK_ATK_GROUP:
            tags.add("weak_atk")
    if not card_type & TYPE_NORMAL and re.search(r"\bGraveyard\b|\bGY\b", desc):
        tags.add("graveyard")
    if card_type & TYPE_EQUIP:
        tags.add("equip")
    if card_type & TYPE_FIELD:
        tags.add("field")
    if card_type & TYPE_CONTINUOUS:
        tags.add("continuous")
    if card_type & TYPE_TRAP and re.search(
        r"this card[^.]{0,60}\bas an? [^.]{0,20}Monster", desc
    ):
        tags.add("trap_monster")
    # Normal Monster flavor text is not an effect ("rolls up to form a dice-like shape").
    if not card_type & TYPE_NORMAL:
        if re.search(r"\b(?:inflict|deal)s?\b[^.]{0,60}\bdamage\b", desc, re.I):
            tags.add("burn")
        if re.search(
            r"\b(?:gain|increase|recover)s?\b[^.]{0,40}\b(?:LP|Life Points)\b", desc
        ):
            tags.add("heal")
        if re.search(r"\bpay(?:ing)? \d[\d,]* (?:LP|Life Points)\b", desc, re.I):
            tags.add("lp_cost")
        if re.search(r"\bbanish|\bremoved? [^.]{0,30}from play\b", desc, re.I):
            tags.add("banish")
        if "Spell Counter" in desc:
            tags.add("spell_counter")
        if re.search(r"\bTokens?\b", desc):
            tags.add("token")
        if re.search(r"\bcoin\b", desc, re.I):
            tags.add("coin")
        if re.search(r"\bsix-sided\b|\bdice\b|\ba die\b", desc, re.I):
            tags.add("dice")
    if _mods:
        _mod_weights.adjust_tags(c, tags)
    result = frozenset(tags)
    _tags[c["id"]] = result
    return result


def details(keys, run: Run):
    """Per relic: (whether the run's cards can matter to it at all, how many Deck cards match it). A relic in several weight
    groups (EXTRA_RULES) counts its best group."""
    import archetype_relics
    import campaign as g

    pool = deck_cards(run)
    tags = Counter()
    for cid, copies in pool.items():
        for tag in card_tags(g.BY_ID[cid]):
            tags[tag] += copies

    def count(wanted):
        return (
            tags[wanted[0]]
            if len(wanted) == 1
            else sum(
                copies
                for cid, copies in pool.items()
                if card_tags(g.BY_ID[cid]).intersection(wanted)
            )
        )

    def one(key: str):
        test = archetype_relics.weight_test(key, run)
        # Name Changer already makes every monster a member.
        if test is True:
            return (True, sum(pool.values()))
        counts = []
        if test is not None:
            counts.append(
                sum(copies for cid, copies in pool.items() if test(g.BY_ID[cid]))
            )
        elif key in RULES:
            counts.append(count(RULES[key][0]))
        counts += [count(wanted) for wanted, _ in EXTRA_RULES.get(key, ())]
        return (bool(counts), max(counts, default=0))

    return {key: one(key) for key in keys}


# General stock singles use the same deck weighting as relics (user, 2026-11-13). A card's weight givers are its Type,
# Attribute, archetype (set code) and effect features; the strongest one the run's cards share decides its boost, with the
# same specificity ceilings (archetypes ARCHETYPE_CEILING, Types/Attributes by how common they are) and thresholds.
# Cards with no feature at all (plain Spells/Traps) take the boosted cards' average, each counted at most
# NEUTRAL_CARD_CAP, so a themed deck does not make general removal and staples rare. Level and Normal tags are left out:
# they cover a third of all cards and would only add noise.
CARD_TAG_SKIP = (
    "level:",
    "normal",
    "continuous",
    "wall",
    "high_def",
    "graveyard",
    "gate_trio",
    "guardian",
    "chaos",
)
NEUTRAL_CARD_CAP = 2.0  # see above: each boosted card counts at most this in the featureless cards' average
DEAD_CARD = (
    0.4  # multiplier for a card/category/relic none of whose features is in the Deck
)
CARD_BOOST_CAP = 10.0  # a single's multiplier never exceeds this (also caps the related-cards doubling)
# Written by write_ceilings at build time; computed on first use when the file is missing.
CARD_CEILINGS_FILE = game_path.DATA / "card-tag-ceilings.json"
try:
    _card_ceilings = {
        k: float(v)
        for k, v in json.loads(CARD_CEILINGS_FILE.read_text(encoding="utf8")).items()
    }
except (OSError, ValueError):
    _card_ceilings = None
# Support cards that weigh with an archetype they don't belong to: Limiter Removal follows Harpie Decks, so Mai
# Valentine's Harpie loadout finds it more easily (user, Discord 2026-11-15).
# Red-Eyes (user, 2026-12-07): every Red-Eyes monster weighs with the Red-Eyes archetype (0x3b), including Red-Eyes Black
# Dragon, Red-Eyes Black Metal Dragon and its Fusions (Black Skull Dragon, Meteor Black Dragon), which this card data
# gives no Red-Eyes set code.
RED_EYES = 0x3B
# card id -> extra archetype set codes it weighs with.
CARD_EXTRA_SETS = {
    23171610: (100,),  # Limiter Removal -> Harpie
    74677422: (RED_EYES,),  # Red-Eyes B. Dragon
    64335804: (RED_EYES,),  # Red-Eyes Black Metal Dragon
    11901678: (RED_EYES,),  # Black Skull Dragon
    90660762: (RED_EYES,),  # Meteor Black Dragon
}
_wtags = {}  # (card id, raw) -> tags (card_weight_tags cache)


def card_weight_tags(c, raw: bool = False):
    """The tags a shop single gains weight from (raw: every tag, before CARD_TAG_SKIP and the mods' "boost_cards")."""
    key = (c["id"], raw)
    cached = _wtags.get(key)
    if cached is not None:
        return cached
    tags = [
        tag for tag in card_tags(c) if raw or _mods or not tag.startswith(CARD_TAG_SKIP)
    ]
    tags += [
        "set:" + str(int(x) & 0xFFF)
        for x in c.get("data", {}).get("setcodes", [])
        if int(x) & 0xFFF and "set:" + str(int(x) & 0xFFF) not in tags
    ]
    tags += [
        "set:" + str(extra_set)
        for extra_set in CARD_EXTRA_SETS.get(c.get("id"), ())
        if "set:" + str(extra_set) not in tags
    ]
    # Mods (mod_weights.py) may change archetype membership and which categories boost singles.
    if _mods:
        tags = _mod_weights.adjust_set_tags(c, tags)
        if not raw:
            tags = [
                tag
                for tag in tags
                if _mod_weights.boosts_cards(tag, not tag.startswith(CARD_TAG_SKIP))
            ]
    _wtags[key] = tags
    return tags


def _tag_threshold(tag):
    """The Deck share (BROAD/COMMON) or card-count rule (NARROW) at which a tag earns its full multiplier."""
    kind = _mod_weights.kind_of(tag) if _mods else None
    if kind:
        return BROAD if kind == "broad" else COMMON if kind == "common" else NARROW
    if tag.startswith("set:"):
        return NARROW
    if tag.startswith(("race:", "attr:")):
        return BROAD
    return NARROW


def compute_card_ceilings():
    """{tag: ceiling} for every single-card weight tag, from how common it is (monster tags among monsters)."""
    import math

    import campaign as g

    monsters = [card for card in g.CARDS if card["data"]["type"] & TYPE_MONSTER]
    counts = {}
    for card in g.CARDS:
        for tag in set(card_weight_tags(card)):
            counts[tag] = counts.get(tag, 0) + 1
    out = {}
    for tag, count in counts.items():
        if tag.startswith("set:"):
            out[tag] = ARCHETYPE_CEILING
            continue
        base = (
            len(monsters)
            if tag.startswith(("race:", "attr:", "spirit", "union", "flip"))
            else len(g.CARDS)
        )
        share = count / max(1, base)
        out[tag] = round(
            min(
                CEILING_MAX,
                max(
                    CEILING_MIN,
                    2
                    + CEILING_SLOPE * math.log2(CEILING_BASE_SHARE / max(share, 1e-4)),
                ),
            ),
            3,
        )
    return dict(sorted(out.items()))


def card_multipliers(cards, run: Run, memo=None):
    """{card id: offer multiplier} for general stock singles; in Tag, half of each Deck's change.
    memo: a dict shared by calls with the same run and Deck (one restock): the Deck's tags and each card's own multiplier
    are worked out once (shop stutter, 2026-12-09: a reroll weighed the whole card list twice). Results are unchanged.
    """
    mine = _card_multipliers_one(
        cards, run, None if memo is None else memo.setdefault("mine", {})
    )
    other = tag_partner(run)
    if other is None:
        return mine
    theirs = _card_multipliers_one(
        cards, other, None if memo is None else memo.setdefault("theirs", {})
    )
    return {k: 1 + 0.5 * (mine[k] - 1) + 0.5 * (theirs[k] - 1) for k in mine}


def _card_multipliers_one(cards, run: Run, memo=None):
    """card_multipliers for one player's Deck; `memo` keeps the Deck's tag gains and each card's result for the restock."""
    global _card_ceilings, _mod_ceilings
    import campaign as g

    if _card_ceilings is None:
        _card_ceilings = compute_card_ceilings()
    # Mods that change card categories: their ceilings follow the new membership once (or their own "ceiling").
    if _mods and not _mod_ceilings:
        _card_ceilings = dict(
            compute_card_ceilings()
            if _mod_weights.card_category_specs()
            else _card_ceilings
        )
        for tag in _mod_weights.card_category_specs():
            if _mod_weights.ceiling_of(tag) is not None:
                _card_ceilings[tag] = _mod_weights.ceiling_of(tag)
        _mod_ceilings = True
    if memo and "pool" in memo:
        pool, total, gain, related, raw = (
            memo["pool"],
            memo["total"],
            memo["gain"],
            memo["related"],
            memo["raw"],
        )
    else:
        pool = deck_cards(run)
        total = sum(pool.values())
        have = Counter()
        if total:
            for cid, copies in pool.items():
                for tag in set(card_weight_tags(g.BY_ID[cid])):
                    have[tag] += copies
        # What each of the Deck's tags gives a card that has it, worked out once per tag instead of once per card and tag.
        gain = {
            tag: 1
            + (_card_ceilings.get(tag, CEILING_MIN) - 1)
            * (
                narrow_progress(count, run)
                if _tag_threshold(tag) == NARROW
                else min(1, count / total / _tag_threshold(tag))
            )
            for tag, count in have.items()
            if count
        }
        # Related cards (user, 2026-11-16): a single whose text names a Deck or Yes-marked card, or that one of them names, is
        # RELATED_BOOST times as likely, so combo pieces (rituals, fusions) turn up for the cards the player builds around.
        related = related_ids(pool) if total else set()
        raw = {}
        if memo is not None:
            memo.update(pool=pool, total=total, gain=gain, related=related, raw=raw)
    if not total:
        return {card["id"]: 1.0 for card in cards}
    out, boosted = {}, []
    for card in cards:
        # Each card's own multiplier (None: no weight tags) depends only on the card and the Deck.
        cid = card["id"]
        if cid in raw:
            multiplier = raw[cid]
        else:
            tags = card_weight_tags(card)
            if not tags:
                multiplier = None
            else:
                # A card none of whose features is in the Deck counts DEAD_CARD, like a relic for cards the Deck lacks.
                best = DEAD_CARD if not any(tag in gain for tag in tags) else 1.0
                for tag in tags:
                    if tag in gain:
                        best = max(best, gain[tag])
                multiplier = min(CARD_BOOST_CAP, best)
            raw[cid] = multiplier
        out[cid] = multiplier
        if multiplier is not None:
            boosted.append(multiplier)
    average = (
        sum(min(NEUTRAL_CARD_CAP, multiplier) for multiplier in boosted) / len(boosted)
        if boosted
        else 1.0
    )
    out = {
        k: (average if multiplier is None else multiplier)
        for k, multiplier in out.items()
    }
    for card in cards:
        if canonical_id(card["id"]) in related:
            out[card["id"]] = min(CARD_BOOST_CAP, out[card["id"]] * RELATED_BOOST)
    return out


# The same links as the Related Cards tab (android/web/src/cards/related-cards.js): a quoted card name, or a quoted archetype name
# standing for its every member; alternate arts count as one card.
RELATED_BOOST = 2.0
_related_index = None


def _inset(setcode, code: int):
    """Whether set code `code` belongs to archetype `setcode` (same low 12 bits, and all of its subset bits)."""
    return (code & SETCODE_ARCHETYPE_BITS) == (setcode & SETCODE_ARCHETYPE_BITS) and (
        code & setcode
    ) == setcode


def related_index():
    """(canonical id per card id, {canonical id: related canonical ids}); built once from the quoted names in card texts."""
    global _related_index
    if _related_index is not None:
        return _related_index
    import re

    import campaign as g

    by_name = {}
    canon = {}
    for card in g.CARDS:
        by_name.setdefault(card["name"].strip().lower(), card["id"])
    for card in g.CARDS:
        canon[card["id"]] = by_name[card["name"].strip().lower()]
    # The archetype list choice_relics.py reads (data/archetypes.json, shipped with the campaign files).
    try:
        sets = {
            row["name"].strip().lower(): int(row["setcode"])
            for row in json.loads(
                (game_path.DATA / "archetypes.json").read_text(encoding="utf8")
            )["archetypes"]
        }
    except (OSError, ValueError, KeyError):
        sets = {}
    members = {}

    def archetype(code: int):
        if code not in members:
            members[code] = [
                canon[card["id"]]
                for card in g.CARDS
                if any(
                    _inset(code, int(setcode))
                    for setcode in card["data"].get("setcodes", [])
                )
            ]
        return members[code]

    links = {}

    def link(a, b) -> None:
        if a != b:
            links.setdefault(a, set()).add(b)
            links.setdefault(b, set()).add(a)

    for card in g.CARDS:
        canonical = canon[card["id"]]
        for quoted in re.findall(r'["“”]([^"“”]{2,60})["“”]', card.get("desc") or ""):
            name = quoted.strip().lower()
            if name in by_name:
                link(canonical, by_name[name])
            elif name in sets:
                for other in archetype(sets[name]):
                    link(canonical, other)
    _related_index = (canon, links)
    return _related_index


def canonical_id(cid: int):
    """The first card id with the same name, so alternate arts count as one card."""
    return related_index()[0].get(cid, cid)


def related_ids(deck):
    """Canonical ids related to any card in `deck` (a deck_cards Counter)."""
    canon, links = related_index()
    out = set()
    for cid in deck:
        out |= links.get(canon.get(cid, cid), set())
    return out


# Opponent-screen categories (user, 2026-11-14): same deck weighting as relics. A category's ceiling comes from the share of
# cards it covers (Types/Attributes among monsters; archetype themes use ARCHETYPE_CEILING); Types and Attributes follow
# their share of the Deck, every other theme counts cards (narrow_progress). A category the Deck lacks counts DEAD_CARD.
ARCHETYPE_CATEGORIES = frozenset(
    {
        "amazoness",
        "archfiend",
        "darkmagician",
        "darkscorpion",
        "exodia",
        "gravekeeper",
        "guardian",
        "harpie",
        "toon",
        "blueeyes",
        "chaos",
        "ninja",
        "ojama",
        "lv",
    }
)
# Written by write_ceilings at build time; computed on first use when the file is missing.
CATEGORY_CEILINGS_FILE = game_path.DATA / "category-ceilings.json"
try:
    _category_ceilings = {
        k: float(v)
        for k, v in json.loads(
            CATEGORY_CEILINGS_FILE.read_text(encoding="utf8")
        ).items()
    }
except (OSError, ValueError):
    _category_ceilings = None


def _broad_category(key: str) -> bool:
    """Type and Attribute categories are measured against the Deck's share; every other category counts cards."""
    import shop_rewards

    return key in shop_rewards.MONSTER_TYPES or key in shop_rewards.ATTRIBUTES


def compute_category_ceilings():
    """{category key: ceiling} for every reward category, from how many cards it covers (archetypes: ARCHETYPE_CEILING)."""
    import math

    import campaign as g
    import shop_rewards

    monsters = [card for card in g.CARDS if card["data"]["type"] & TYPE_MONSTER]
    out = {}
    for key in shop_rewards.reward_keys():
        if key in ARCHETYPE_CATEGORIES:
            out[key] = ARCHETYPE_CEILING
            continue
        base = monsters if _broad_category(key) else g.CARDS
        share = sum(1 for card in base if shop_rewards.matches(card, key)) / max(
            1, len(base)
        )
        out[key] = round(
            min(
                CEILING_MAX,
                max(
                    CEILING_MIN,
                    2
                    + CEILING_SLOPE * math.log2(CEILING_BASE_SHARE / max(share, 1e-4)),
                ),
            ),
            3,
        )
    return dict(sorted(out.items()))


def category_multipliers(keys, run: Run):
    """{category key: deck multiplier} for one run."""
    global _category_ceilings
    import campaign as g
    import shop_rewards

    if _category_ceilings is None:
        _category_ceilings = compute_category_ceilings()
    deck = deck_cards(run)
    total = sum(deck.values())
    if not total:
        return {category: 1.0 for category in keys}
    out = {}
    for category in keys:
        count = sum(
            copies
            for cid, copies in deck.items()
            if shop_rewards.matches(g.BY_ID[cid], category)
        )
        if not count:
            out[category] = DEAD_CARD
            continue
        progress = (
            min(1, count / total / BROAD)
            if _broad_category(category)
            else narrow_progress(count, run)
        )
        out[category] = (
            1 + (_category_ceilings.get(category, CEILING_MIN) - 1) * progress
        )
    return out


# Theme chances (user, 2026-11-14). Deck weighting no longer multiplies relic weights: each theme group (relics that suit
# the same kind of deck) gets a chance, on every shop stock or relic offer, that at least one of its relics is offered:
# - Attribute / Type groups (BROAD): 25% for a Deck whose monsters are all of it, less for a partial share.
# - COMMON groups (Levels, walls, GY...): like Attributes and Types, 25% for a Deck made only of them.
# - Card-count groups (NARROW: gambling, burn, equips...): 25% at a quarter of the Deck minimum (5, 8 or 10 cards), almost
#   50% at double that.
# - Archetype groups (an archetype relic's card list): 25% when the archetype is the majority of the Deck's monsters (or a
#   quarter of the minimum in cards), almost 50% for an all-archetype Deck.
# Owning a relic only takes that relic out of its group (user, 2026-11-17); the group keeps its chance for the rest. The shop category picked after a Duel lifts a group it shares a
# relic with to almost 90% for that stock, when the Deck fits the theme (archetype_relics.themed_picks).
THEME_START, THEME_TOP, THEME_CATEGORY = 0.25, 0.48, 0.88
# A shop category's medium relics (shop_rewards.CATEGORY_TIERS, user 2026-12-07) lift their theme less; light ones not at all.
THEME_CATEGORY_MEDIUM = 0.70
# Specific themes come first (user, 2026-11-14): archetypes, then card-count themes (gambling, burn...), then the broad ones
# (Attributes, Types, Levels, walls, GY). When a stock's relic slots run short, Archfiend beats DARK and Fiend.
THEME_RANK = {"set": 0, "narrow": 1, "common": 2, "broad": 2}
# Themes almost every Deck fits gain far less (user, 2026-11-15): most monsters people play are Level 4, so the Level 4
# relics (Stars Aligned, Village Banner) top out at 7.5% instead of 25%.
# Normal Monster relics (Normal Barrier, Epitaph...) came up too often (user, Discord 2026-11-15): they top out at 12.5%.
# Eclipse Locket's LIGHT-or-DARK theme fits almost every Deck, so it gains little from it (key: its tags joined with +).
THEME_DAMPEN = {"level:4": 0.3, "normal": 0.5, "attr:DARK+attr:LIGHT": 0.3}


def theme_chance(x):
    """Chance (0..THEME_TOP) for a theme of strength x: THEME_START at x = 1, rising slowly to THEME_TOP."""
    return (
        THEME_START * x
        if x <= 1
        else min(THEME_TOP, THEME_START + (THEME_TOP - THEME_START) * (x - 1))
    )


_groups = None


def theme_groups():
    """{theme id: ({group id: (kind, spec)}, [relic keys])}, built once. kind is broad/common/narrow (spec = tags) or set
    (spec = card ids)."""
    global _groups
    if _groups is not None:
        return _groups
    import archetype_relics
    import campaign as g
    from content import ARTIFACTS, RETIRED_ARTIFACTS

    out = {}
    empty = {"artifacts": [], "pool": []}
    lists = theme_card_lists()
    for key in ARTIFACTS:
        if key in RETIRED_ARTIFACTS:
            continue
        entries = []
        ids = lists.get(key)
        if ids:
            entries.append((("set", ids), "set", ids))
        for wanted, share in ([RULES[key]] if key in RULES else []) + list(
            EXTRA_RULES.get(key, ())
        ):
            kind = (
                "broad" if share == BROAD else "common" if share == COMMON else "narrow"
            )
            entries.append((("rule", tuple(sorted(wanted)), kind), kind, tuple(wanted)))
        for group, kind, spec in entries:
            out.setdefault(group, (kind, spec, []))[2].append(key)
    # One theme rolls once: card-count groups sharing a card feature (coin, dice and coin-or-dice are all gambling) and
    # archetype lists with mostly the same cards (two Amazoness lists) merge. A relic in two themes (Dark Lotus: Level 7+ and
    # Fusion) can be offered by either. A theme is {component group id: (kind, spec)} plus its relics.
    ids = list(out)
    parent = {group: group for group in ids}

    def root(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for i, first in enumerate(ids):
        for second in ids[i + 1 :]:
            kind_a, kind_b = out[first][0], out[second][0]
            if kind_a == "set" and kind_b == "set":
                same = len(out[first][1] & out[second][1]) * 2 >= min(
                    len(out[first][1]), len(out[second][1])
                )
            else:
                same = (
                    kind_a == "narrow"
                    and kind_b == "narrow"
                    and bool(set(out[first][1]) & set(out[second][1]))
                )
            if same:
                parent[root(first)] = root(second)
    merged = {}
    for group in ids:
        theme = merged.setdefault(root(group), ({}, []))
        theme[0][group] = out[group][:2]
        theme[1].extend(k for k in out[group][2] if k not in theme[1])
    _groups = {key: (parts, members) for key, (parts, members) in merged.items()}
    return _groups


# Each archetype relic's card list, written by the build (write_ceilings) so a phone never scans every card for it.
THEMES_FILE = game_path.DATA / "relic-theme-cards.json"


def compute_theme_card_lists():
    """{relic key: sorted card ids} for every archetype relic with a member test (the file written by write_ceilings)."""
    import archetype_relics
    import campaign as g
    from content import ARTIFACTS

    out = {}
    empty = {"artifacts": [], "pool": []}
    for key in ARTIFACTS:
        test = archetype_relics.member_test(key, empty)
        if test is not None and test is not True:
            ids = sorted(card["id"] for card in g.CARDS if test(card))
            if ids:
                out[key] = ids
    return out


def theme_card_lists():
    """{relic key: frozenset of card ids}: each archetype relic's card list, merged across its archetype family and
    adjusted by mods; cached."""
    global _lists
    if _lists is not None:
        return _lists
    global _families
    try:
        base = {
            k: frozenset(v)
            for k, v in json.loads(THEMES_FILE.read_text(encoding="utf8")).items()
        }
    except (OSError, ValueError):
        base = {k: frozenset(v) for k, v in compute_theme_card_lists().items()}
    # All the relics of one archetype weigh with one list of cards (user, 2026-12-07): the relics whose own lists share at least
    # half of the smaller one (the theme_groups rule: Dark Magician x3, Blue-Eyes/Red-Eyes x3, Sphinx x3, Harpie x3, LV x4,
    # Archfiend x3, Amazoness, Dark Scorpion, Gravekeeper) each get the union, Harpie's Call all Harpie cards and not only
    # "Harpie Lady". Whether a relic is offered at all still needs a card it helps (archetype_relics.has_member).
    keys = sorted(base)
    parent = {k: k for k in keys}

    def root(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for i, first in enumerate(keys):
        for second in keys[i + 1 :]:
            if len(base[first] & base[second]) * 2 >= min(
                len(base[first]), len(base[second])
            ):
                parent[root(first)] = root(second)
    families = {}
    for k in keys:
        families.setdefault(root(k), []).append(k)
    _families = {k: tuple(members) for members in families.values() for k in members}
    stacked = {
        k: frozenset().union(*(base[member] for member in _families[k])) for k in keys
    }
    # Mods (mod_weights.py) may edit an archetype list ("relic:<key>", any relic of the archetype) or give a relic "set"
    # themes. An edited list goes to the whole archetype.
    if _mods:
        edited = _mod_weights.theme_lists(stacked)
        for family in set(_families.values()):
            changed = [k for k in family if edited.get(k) != stacked.get(k)]
            if changed:
                for k in family:
                    if edited.get(changed[0]):
                        edited[k] = edited[changed[0]]
                    else:
                        edited.pop(k, None)
        stacked = edited
    _lists = stacked
    return _lists


# Caches of theme_card_lists() (it assigns them when it first runs).
_lists = None
_families = None


def relic_families():
    """{relic key: the archetype relics it shares its card list with, itself included}."""
    theme_card_lists()
    return _families


# Randomized cards (user, 2026-12-19: "automatically add them to the correct weight categories when they are generated"):
# the archetype lists above are built from the real cards, so a randomized "Harpie" or "Archfiend" card (its name and set
# codes, randomizer._archetype_name) never counted for its archetype's relics. random_cards registers each dealt card here:
# a card any relic of an archetype family accepts joins that family's list. Types, Attributes, Levels, effect tags and the
# shop categories already read the card itself.
RANDOM_LIST_EXTRA = {}


def add_random_members(cards) -> None:
    """Put randomized game cards into the archetype relic lists they belong to (in_list)."""
    import archetype_relics

    lists = theme_card_lists()
    fams = relic_families() or {}
    empty = {"artifacts": [], "pool": []}
    tests = [(k, archetype_relics.member_test(k, empty)) for k in lists]
    tests = [(k, t) for k, t in tests if t is not None and t is not True]
    for c in cards:
        for k, t in tests:
            try:
                hit = t(c)
            except (KeyError, TypeError, ValueError):
                hit = False
            if hit:
                for m in fams.get(k, (k,)):
                    if m in lists:
                        RANDOM_LIST_EXTRA.setdefault(lists[m], set()).add(c["id"])


def clear_random_members() -> None:
    RANDOM_LIST_EXTRA.clear()


def in_list(cid: int, ids):
    """Whether a card is in an archetype relic list, randomized members included."""
    return cid in ids or (
        bool(RANDOM_LIST_EXTRA) and cid in RANDOM_LIST_EXTRA.get(ids, ())
    )


def mod_theme_test(key: str):
    """The card test of a relic whose themes or list a mod changed (None: no list), or False when no mod touched it."""
    if not _mods or not (
        _mod_weights.has_relic_theme(key)
        or "relic:" + key in _mod_weights.card_category_specs()
    ):
        return False
    ids = theme_card_lists().get(key)
    return (lambda c: c["id"] in ids) if ids else None


def theme_chances(run: Run):
    """{theme id: (chance, [relic keys], strength, rank)} for the run's current Deck (rank: THEME_RANK, lower is more specific);
    owned relics are left out of their theme, and a theme with none left is skipped."""
    import campaign as g

    pool = deck_cards(run)
    total = sum(pool.values())
    if not total:
        return {}
    try:
        import approved_relics

        minimum = max(1, int(approved_relics.minimum(run)))
    except Exception:
        minimum = NARROW_BASE_DECK * 2
    monsters = sum(
        copies
        for cid, copies in pool.items()
        if g.BY_ID[cid]["data"]["type"] & TYPE_MONSTER
    )
    cards = [(g.BY_ID[cid], copies) for cid, copies in pool.items()]
    owned = set(run.get("artifacts", [])) | set(run.get("cursed_artifacts", []))
    out = {}

    def strength(kind: str, spec):
        if kind == "set":
            count = sum(copies for card, copies in cards if in_list(card["id"], spec))
            monster_count = sum(
                copies
                for card, copies in cards
                if in_list(card["id"], spec) and card["data"]["type"] & TYPE_MONSTER
            )
            return max(
                monster_count / (monsters * 0.5) if monsters else 0,
                count / (minimum / 4),
            )
        else:
            wanted = set(spec)
            monsters_only = all(tag.startswith(MONSTER_TAGS) for tag in wanted)
            count = sum(copies for card, copies in cards if card_tags(card) & wanted)
            if kind == "narrow":
                return count / (minimum / 4)
            share = (
                count
                / max(1, monsters if monsters_only else total)
                * THEME_DAMPEN.get(
                    "+".join(sorted(wanted)),
                    min(THEME_DAMPEN.get(tag, 1) for tag in wanted),
                )
            )
            # Broad themes (Attributes, Types, Levels, walls, GY) top out at 25% for a Deck made only of them.
            return share

    for theme, (parts, members) in theme_groups().items():
        members = [k for k in members if k not in owned]
        if not members:
            continue
        # A theme is as strong as its best-fitting part (the strongest group applies, never several at once).
        theme_strength = max(strength(kind, spec) for kind, spec in parts.values())
        chance = theme_chance(theme_strength)
        if chance > 0:
            out[theme] = (
                chance,
                members,
                theme_strength,
                min(THEME_RANK[kind] for kind, _ in parts.values()),
            )
    return out


# Mods (weights.json, mod_weights.py): tuning, relic themes and card categories. With no mods nothing changes.
import mod_weights as _mod_weights

_mods = _mod_weights.active()
_mod_ceilings = False
_mod_weights.install_affinity(__import__(__name__))
