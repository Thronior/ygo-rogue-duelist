"""Curated bonus-stock relics; weights are relative to an ordinary relic.

Two jobs. (1) Defines the archetype relics (Fusion Chamber, Ninja Scroll ...) that add one extra card from their pool to
every shop. (2) Holds how likely each relic is to be offered: offer_weights / sample / shop_sample are used by the shop and
every other relic offer (campaign_expansion.py, shop_rewards.py, draft_relics.py); relic_affinity.py supplies the Deck
matching they read. Mods change the numbers through mod_weights.py (last lines of this file).
"""

import re

import game_path
from game_types import Rng, Run

# One row per archetype relic: (relic id, name, what its extra card pool holds (shown in the text), card name whose art it uses).
# EDOPro TYPE_ bits of a card record's c['data']['type'].
TYPE_MONSTER = 0x1
TYPE_FUSION = 0x40
TYPE_RITUAL = 0x80
TYPE_UNION = 0x400
# EDOPro set codes of the archetypes some relics follow.
ARCHFIEND_SETCODE = 0x45
DARK_SCORPION_SETCODE = 0x1A
LV_SETCODE = 0x41
NINJA_SETCODE = 0x2B  # also given by house rule to Nin-Ken Dog, the Assailants and Ansatsu (card-archetype-rules.json)
SPHINX_SETCODE = 0x5C
MAGNET_WARRIOR_SETCODE = 0x3066  # "Magnet Warrior" (Alpha, Beta, Gamma, Valkyrion)
MAGNA_WARRIOR_SETCODE = 0x1066  # "Magna Warrior"
SETCODE_ARCHETYPE_BITS = 0xFFF  # the low 12 bits of a set code name the archetype, higher bits a sub-archetype
DEFINITIONS = [
    (
        "fusion_chamber",
        "Fusion Chamber",
        "Fusion support cards, and Fusion Monsters you own at least 1 Fusion Material for",
        "Polymerization",
    ),
    (
        "amazoness_standard",
        "Amazoness Standard",
        '"Amazoness" cards and support',
        "Amazoness Archers",
    ),
    (
        "necrovalley_tablet",
        "Necrovalley Tablet",
        '"Gravekeeper\'s" cards and "Necrovalley" support',
        "Necrovalley",
    ),
    (
        "harpie_feather",
        "Harpie Feather",
        '"Harpie" cards and support',
        "Harpie's Feather Duster",
    ),
    (
        "scorpion_emblem",
        "Scorpion Emblem",
        '"Dark Scorpion" cards and "Don Zaloog"',
        "Mustering of the Dark Scorpions",
    ),
    (
        "ninja_scroll",
        "Ninja Scroll",
        '"Ninja" monsters and "Ninjitsu Art" support',
        "Ninjitsu Art of Transformation",
    ),
    (
        "guardian_arsenal",
        "Guardian Arsenal",
        '"Guardian" monsters and their dedicated equipment',
        "Arsenal Summoner",
    ),
    (
        "union_dock",
        "Union Dock",
        "Union monsters, Union support, and XYZ Fusion Monsters",
        "Union Rider",
    ),
    (
        "ocean_relic",
        "Ocean Relic",
        '"Umi" cards and dedicated support',
        "A Legendary Ocean",
    ),
    (
        "evolution_tablet",
        "Evolution Tablet",
        '"LV" monsters and dedicated support',
        "Level Up!",
    ),
    (
        "destiny_hourglass",
        "Destiny Hourglass",
        '"Destiny Board", "Spirit Message" cards, or "Final Countdown"',
        "Final Countdown",
    ),
    (
        "ritual_dagger",
        "Ritual Dagger",
        "Ritual Monsters and Ritual Spells",
        "Curse of the Masked Beast",
    ),
]
# The keys of the DEFINITIONS relics.
NEW_IDS = {x[0] for x in DEFINITIONS}
# The six Guardians' dedicated Equip Spells, shared with the Guardian shop category (shop_rewards.py).
GUARDIAN_EQUIPS = {
    "Wicked-Breaking Flamberge - Baou",
    "Shooting Star Bow - Ceal",
    "Butterfly Dagger - Elma",
    "Gravity Axe - Grarl",
    "Rod of Silence - Kay'est",
    "Twin Swords of Flashing Light - Tryce",
}
# Guardian Arsenal's extra card pool (matches): Arsenal Summoner, the six Guardians and their Equip Spells.
GUARDIAN_ARSENAL = {
    "Arsenal Summoner",
    "Guardian Baou",
    "Guardian Ceal",
    "Guardian Elma",
    "Guardian Grarl",
    "Guardian Kay'est",
    "Guardian Tryce",
} | GUARDIAN_EQUIPS
# Metalmorph and the monsters it is played with (Metal Coating, Bandit Keith's loadout).
METALMORPH_CARDS = {
    "Metalmorph",
    "Zoa",
    "Metalzoa",
    "Red-Eyes Black Dragon",
    "Red-Eyes Black Metal Dragon",
}
# Relics whose weight follows how many matching cards are in the Deck (see family_weight).
FAMILY = NEW_IDS | {"toon_world", "legendary_shackles", "archfiend_contract"}
# Rarely bought archetype relics (2026-11-16 balance picks): 60 coins, and buying one adds 1 random card from its pool
# to the card pool (campaign_expansion.acquire_relic). A starting relic does not add one.
# Destiny Hourglass (user, 2026-11-24, after CITYDRIVER on Discord): like Legendary Shackles, the pieces the card pool is
# missing come first, in the shop and when acquired (campaign_expansion.destiny_stock).
DESTINY_PIECES = {
    "Destiny Board",
    'Spirit Message "I"',
    'Spirit Message "N"',
    'Spirit Message "A"',
    'Spirit Message "L"',
}
# The rarely bought relics described above (one card from their pool when acquired), and the prices in coins that
# differ from the 85 every other DEFINITIONS relic costs (install).
STARTER_CARD = {
    "ninja_scroll",
    "destiny_hourglass",
    "guardian_arsenal",
    "scorpion_emblem",
}
PRICES = {"fusion_chamber": 80, "ritual_dagger": 80} | {key: 60 for key in STARTER_CARD}


def install(artifact) -> None:
    """Register the DEFINITIONS relics with content.artifact(); their effect key 'archetype_stock' adds the extra card."""
    for key, name, label, art in DEFINITIONS:
        text = f"Every shop and reroll offers 1 additional random card from this pool: {label}."
        if key in STARTER_CARD:
            text += " When you acquire this relic: Add 1 random card from this pool to your card pool."
        if key == "destiny_hourglass":
            text += ' "Destiny Board" and "Spirit Message" cards your card pool is missing come first.'
        artifact(
            key, name, PRICES.get(key, 85), text, art, "archetype_stock", 1, "economy"
        )


# Family relics (user, 2026-11-18): never offered before the card pool holds one of their cards (has_member, in
# campaign_expansion.shop_relic_eligible); after that FAMILY_BASE plus FAMILY_PER_CARD for every matching Deck card (a Yes
# mark on an owned card outside the Deck counts as relic_affinity.MARK_YES_COPIES cards), up to FAMILY_CAP.
# Weight cleanup (user, 2026-12-19): the per-card climb (up to x10) counted the Deck's archetype cards a second time, on top
# of the archetype's theme roll, which already grows with every card. Now x0.25 with none of their cards in the Deck and x1
# from the first one; the theme roll alone follows how many you play. Mods can still tune all three.
FAMILY_BASE, FAMILY_PER_CARD, FAMILY_CAP = 0.25, 0.75, 1.0
# Fused relics that took in a bonus-stock relic (Eriko and Lexi, Discord 2026-11-22; user's call): no extra slot, but their
# pool's cards weigh FUSED_STOCK_BOOST times more in general stock, multiplied on top of the deck weighting
# (relic_affinity.card_multipliers), the product capped at FUSED_STOCK_CAP.
FUSED_STOCK = {
    "harpie_nest": "harpie_feather",
    "zaloog_hideout": "scorpion_emblem",
    "amazoness_village": "amazoness_standard",
    "necrovalley_throne": "necrovalley_tablet",
    "fusion_gate": "fusion_chamber",
    "union_buster": "union_dock",
    "guardians_armory": "guardian_arsenal",
    "terrorking_magnus": "archfiend_contract",
    "toon_kingdom": "toon_world",
    "final_message": "destiny_hourglass",
    "ocean_dominion": "ocean_relic",
    "oblivion_fusion_destruction": "fusion_chamber",
    "thousand_hand_rite": "ritual_dagger",
    "grandmasters_scroll": "ninja_scroll",
}  # Dec 9/11 fused relics follow the Nov 22 rule; Ocean Dominion (user, 2026-11-29): Umi cards weigh more, not said in its text
FUSED_STOCK_BOOST, FUSED_STOCK_CAP = 4.0, 30.0


def is_archfiend(c):
    """Whether card record c is an Archfiend card (by name or set code)."""
    return "archfiend" in c["name"].lower() or _setcode(c, ARCHFIEND_SETCODE)


def fused_stock_test(run: Run):
    """The card test for the run's fused bonus-stock relics, or None when it owns none."""
    owned = set(run.get("artifacts", [])) | {run.get("mirror_copy")}
    pieces = [FUSED_STOCK[fused] for fused in FUSED_STOCK if fused in owned]
    if not pieces:
        return None
    import campaign as g
    import relic_affinity

    # Tag: a material in either player's card pool counts (user, 2026-12-07).
    pool = (
        [
            (g.BY_ID[cid])
            for cid in set().union(
                *(player_run.get("pool", []) for player_run in relic_affinity.team(run))
            )
            if cid in g.BY_ID
        ]
        if "fusion_chamber" in pieces
        else []
    )

    def test(c) -> bool:
        for piece in pieces:
            if piece == "archfiend_contract":
                if is_archfiend(c):
                    return True
            elif piece == "toon_world":
                # Toon Kingdom keeps Toon World's stock: cards with "Toon" in their name, and Comic Hand (2026-11-23).
                if "toon" in c["name"].lower() or c["name"] == "Comic Hand":
                    return True
            elif matches(piece, c) and (
                piece != "fusion_chamber" or fusion_offerable(c, pool)
            ):
                return True
        return False

    return test


def fused_stock_boost(boost, cards, run: Run):
    """boost ({card id: deck multiplier}) with the fused bonus-stock relics' x4 applied, capped at x30 in all."""
    test = fused_stock_test(run)
    if not test:
        return boost
    out = dict(boost)
    for card in cards:
        if test(card):
            out[card["id"]] = min(
                FUSED_STOCK_CAP, out.get(card["id"], 1.0) * FUSED_STOCK_BOOST
            )
    return out


def family_weight(matches):
    """Weight of a family relic with `matches` matching Deck cards: 0.25 with none, +1 per card, at most 10."""
    return min(FAMILY_CAP, FAMILY_BASE + FAMILY_PER_CARD * max(0, matches))


def weight(key: str, run: Run):
    """A relic's base weight before rarity and the shop modifiers: 1, or the family weight for its matching Deck cards."""
    if key not in FAMILY:
        return 1.0
    import relic_affinity

    return family_weight(relic_affinity.details([key], run)[key][1])


# Offer weights (user, 2026-11-13). Every relic offer (shop, Relic Picker, cursed and choice offers) goes through offer_weights:
# - weight(): family relics by their matching Deck cards, and RARITY, the relics that appear less often by design.
# - The Deck: since 2026-11-14 its themes no longer multiply weights; each theme gets a chance per stock or offer instead
#   (relic_affinity.theme_chances, themed_picks below). A relic whose cards are missing from the Deck still counts DEAD_RELIC.
# - In the shop, the category picked after the Duel (x5, capped at BOOST_CAP) and the hidden loadout lists (x2).
# - Plain relics (Merchant Urn, Demonic Sword...) count 1.
# - Shop only: a relic offered and not bought counts SKIPPED for the next SKIP_VISITS stocks, and in the first
#   EARLY_SHOPS shops a relic costing more than the player's coins plus EARLY_SLACK counts PRICEY.
# Bad Reaction to Simochi (cursed_reversed_remedy): x.5 and in no theme since 2026-11-23 (user; Discord called it broken
# with burn and LP costs). Its weight no longer follows the Deck: the burn/LP-cost theme chance used to push it to those decks.
# Berserker's Pact: x.5, about half as likely to appear (user, 2026-12-01).
# Multiplier on a relic's weight; below 1 = appears less often by design.
RARITY = {
    "traps_no_more": 0.25,
    "spells_no_more": 0.25,
    "cursed_reversed_remedy": 0.5,
    "cursed_berserkers_pact": 0.5,
    "almighty": 0.1,
    "the_creator": 0.1,
    "dimensional_rift": 0.1,
    "dark_lotus": 0.1,
    "gun": 0.5,  # relics_dec24b (user, 2026-12-24: "make the relic rare but only 0.5x")
}
BOOST_CAP = 10.0
# The last missing piece of a recipe that needs it (user, 2026-12-10: "make sure that barbarian's rage gains a lot of weight
# if you own the other 2 relics in the fusion"): Barbarian's Rage, the shadow relic Gaia's Bulwark needed since Dec 10, weighs
# x LAST_PIECE_BOOST more (on top of FUSION_PIECE_BOOST) once Earth Orb and Bedrock are both owned: offered in about 2 of 3
# shadow relic offers instead of 1 in 8.
# Every recipe's last missing shadow relic gets the same lift (FartGoing, itch Dec 14: Duke Devlin's Divine Gambler never got
# its 4th piece, Jester's Coin, in 10+ runs). Shadow relics come only from boss offers, 3 out of 56, so without it the last piece
# showed up about once in 10 offers. Normal relics are not lifted: the shop restocks them every visit.
LAST_PIECE_BOOST = 10.0


def last_piece(key: str, run: Run):
    """Whether shadow relic `key` is the only piece still missing from a fused relic's recipe the run has not made."""
    owned = run.get("artifacts") or []
    if not key.startswith("cursed_") or key in owned:
        return False
    import relic_fusions

    return any(
        key in pieces
        and not relic_fusions.have(owned, fused)
        and all(piece in owned for piece in pieces if piece != key)
        for fused, pieces in relic_fusions.RECIPES.items()
    )


# Relics that name specific cards and do nothing without them (user, 2026-11-18): x NOT_OWNED in every offer while the
# run's card pool lacks them. (names, how many different ones are needed). Archetype relics and relics that hand you the
# card themselves (Final Hour, Level Up!, Metal Coating, Gadget Stronghold) are not listed.
SPECIFIC_CARDS = {
    "gate_calling": (("Sanga of the Thunder", "Kazejin", "Suijin"), 2),
    "jin_trio": (("Sanga of the Thunder", "Kazejin", "Suijin"), 1),
    "blue_eyes_radiance": (("Blue-Eyes White Dragon", "Blue-Eyes Shining Dragon"), 2),
    "black_chaos_rite": (("Dark Magician", "Dark Magician of Chaos"), 2),
    "all_for_one_terrorking": (("Terrorking Archfiend",), 1),
    "toon_premiere": (("Toon World",), 1),
    # Pyramid of Lightning and Shadow of Anubis do nothing without Andro Sphinx or Sphinx Teleia; Bond of Egypt needs any Sphinx.
    "pyramid_of_lightning": (("Andro Sphinx", "Sphinx Teleia"), 1),
    "shadow_of_anubis": (("Andro Sphinx", "Sphinx Teleia"), 1),
    "bond_of_egypt": (
        (
            "Andro Sphinx",
            "Sphinx Teleia",
            "Guardian Sphinx",
            "Criosphinx",
            "Hieracosphinx",
        ),
        1,
    ),
    "sealed_fate": (("Destiny Board",), 1),
    # Herald of Heaven only works while The Sanctuary in the Sky is face-up (relic weight review, user 2026-11-29).
    "herald_of_heaven": (("The Sanctuary in the Sky",), 1),
    # Sanctuary Hymn likewise only works while The Sanctuary in the Sky is face-up (relic category audit, user 2026-12-07).
    "sanctuary_hymn": (("The Sanctuary in the Sky",), 1),
}
NOT_OWNED = 0.3
# SPECIFIC_CARDS entries whose card list is really an archetype (see owns_named_cards).
ARCHETYPE_NAMED = frozenset({"bond_of_egypt"})


def owns_named_cards(key: str, run: Run):
    """False when a SPECIFIC_CARDS relic's cards are missing from the run's card pool."""
    need = SPECIFIC_CARDS.get(key)
    if not need:
        return True
    # Bond of Egypt's list is the "Sphinx" archetype: Name Changer's "Sphinx" covers it. Single-card lists are never covered.
    if key in ARCHETYPE_NAMED and name_changed(key, run):
        return True
    import campaign as g

    names, count = need
    owned = {g.BY_ID[cid]["name"] for cid in set(run.get("pool", [])) if cid in g.BY_ID}
    # Mods may list cards by id (mod_weights.py named_cards).
    names = {  # type: ignore[assignment]
        (
            g.BY_ID[int(name)]["name"]
            if (isinstance(name, int) or str(name).isdigit()) and int(name) in g.BY_ID
            else name
        )
        for name in names
    }
    return len(owned.intersection(names)) >= count


# Multiplier for a relic whose Deck cards are all missing (it would do nothing).
DEAD_RELIC = 0.4
# LP-recovery relics (Thronior, Discord 2026-11-20; curve and list picked 2026-11-21): in every relic offer they weigh
# 1 + LOW_LP_SLOPE x the share of the healing limit the player is missing (x1 at full LP, x2 at half, x3 at 0). Relics that
# heal between Duels skip it while Glass Treasury blocks that healing; every healer skips it while Zombie's Bargain blocks all.
LOW_LP_SLOPE = 2.0
# The LP-recovery relics: those that heal between Duels, those that heal in the Duel, and the last-stand ones that
# bring the player back from 0 LP.
HEAL_BETWEEN = {"scarab", "chalice", "bandage", "ankh"}
HEAL_IN_DUEL = {"spring", "patient_guardian", "quiet_library", "healing_echo"}
LAST_STAND = {"phoenix_rebirth", "sacred_phoenix"}
LP_RECOVERY = HEAL_BETWEEN | HEAL_IN_DUEL | LAST_STAND


def healing_limit(run: Run):
    """The most LP the run can heal up to between duels: 8000 (4000 from Challenge Level 4), +2000 per Diamond Ankh."""
    import approved_relics as ar

    return (
        4000 if int(run.get("challenge_level", 0) or 0) >= 4 else 8000
    ) + 2000 * ar.copies(run, "ankh")


def low_lp_factor(key: str, run: Run):
    """The LP-recovery relics' weight factor at the player's current LP."""
    if key not in LP_RECOVERY:
        return 1.0
    import approved_relics as ar

    if key not in LAST_STAND and not ar.can_heal(run):
        return 1.0
    if key in HEAL_BETWEEN and not ar.can_heal(run, between=True):
        return 1.0
    # No LP recorded (a run that hasn't started, or a test's bare dict): no boost.
    if run.get("lp") is None:
        return 1.0
    try:
        lp = int(run.get("lp", 0) or 0)
    except (TypeError, ValueError):
        return 1.0
    limit = healing_limit(run)
    return 1.0 + LOW_LP_SLOPE * max(0.0, min(1.0, (limit - lp) / limit))


# Broken Limiter (user, 2026-11-21): the more copies of one card the run's card pool holds, the likelier it is offered.
# The most copies of any single card sets it: 4 copies x2, 5 x3, 6 x4 ... (copies - 2), capped at BOOST_CAP. Tokens never
# reach the pool; randomized cards count like any other card.
def copies_factor(key: str, run: Run):
    """Broken Limiter's weight factor from the highest copy count of one card in the card pool."""
    if key != "broken_limiter":
        return 1.0
    from collections import Counter

    most_copies = max(Counter(run.get("pool") or []).values(), default=0)
    return 1.0 if most_copies < 4 else min(BOOST_CAP, float(most_copies - 2))


# Shop only: weight x0.5 for 2 shop visits after a relic was offered and not bought; x0.5 in the first 3 shops for a relic
# priced over the player's coins + 50.
SKIPPED, SKIP_VISITS = 0.5, 2
PRICEY, EARLY_SHOPS, EARLY_SLACK = 0.5, 3, 50

# Loadout relics (user, 2026-11-13; hidden, never shown or announced): each loadout has 5 relics that suit it in
# data/loadout-relics.json. Their deck gain is doubled and at least x2, and a Deck without their cards never makes them x0.4.
_loadout_relics = None


def loadout_relics(run: Run):
    global _loadout_relics
    if _loadout_relics is None:
        import json

        try:
            _loadout_relics = {
                k: set(v)
                for k, v in json.loads(
                    (game_path.DATA / "loadout-relics.json").read_text(encoding="utf8")
                ).items()
                if not k.startswith("_")
            }
        except (OSError, ValueError):
            _loadout_relics = {}
        import mod_weights

        _loadout_relics = mod_weights.loadout_relics(_loadout_relics)
    try:
        key = f"{int(run.get('character'))}:{int(run.get('variant') or 0)}"
    except (TypeError, ValueError):
        return set()
    return _loadout_relics.get(key, set())


LOADOUT_MIN = 2.0
# Shop relics (user, 2026-11-29): relics that work on the shop itself (prices, extra stock, rerolls, packs, refunds) and the
# two pickers always weigh x2 in every relic roll: the weighted shop slots, the random shop slots, Relic Picker's choices and
# any other offer. Nothing about the Deck, the card pool, the category picked after a Duel, themes, skips or prices changes
# them (a Discord player bought 105 relics before Card Picker came up).
SHOP_RELICS = frozenset(
    {
        "bargain",
        "map",
        "receipt",
        "stamp",
        "faulty_printer",
        "carbon_copy",
        "dice_jar",
        "morphing_jar_2",
        "duelist_catalogue",
        "booster_shelf",
        "prospector_lens",
        "relic_picker",
        "card_picker",
        # The Dec 24 picks (relics_dec24): they change the shop's packs.
        "x_ray_glasses",
        "cursed_mystery_party",
        "deal_with_the_devil",  # relics_dec24b: shadow relics in the shop
    }
)
SHOP_RELIC_WEIGHT = 2.0
# 50K survey, Dec 10 (user: "boost economy relics' weight in the first 3 shops by 3x"): relics whose main job is coins
# (victory coins, coin bounties, discounts, refunds) weigh x3 in the shop stock of the first ECONOMY_SHOPS shops of a run
# (round 1-3 of the first loop; rerolls in those shops too). A relic can sit here and in its Deck/category groups as well.
ECONOMY_RELICS = frozenset(
    {
        "urn",
        "interest",
        "bounty_list",
        "golden_sleeve",
        "underdog_clause",
        "glass_shard",
        "overkill_bounty",
        "phoenix_debt",
        "razor",
        "tribute_dividend",
        "no_pain_no_gain",
        "machine_foundry",
        "bargain",
        "receipt",
    }
)
ECONOMY_BOOST, ECONOMY_SHOPS = 3.0, 3


def economy_factor(key: str, run: Run, shop):
    """ECONOMY_BOOST for an economy relic in one of the run's first ECONOMY_SHOPS shops, else 1."""
    if not shop or key not in ECONOMY_RELICS or int(run.get("loop", 0) or 0) > 0:
        return 1.0
    return ECONOMY_BOOST if 1 <= int(run.get("round", 0) or 0) <= ECONOMY_SHOPS else 1.0


# 50K survey, Dec 10 (user: "increase the weight of fusion relic materials but not for archetype relics that already have
# similar weight modifiers"): while the run owns a piece of a fused relic's recipe (shadow relic pieces too) that it has not
# fused yet, the recipe's missing pieces weigh x FUSION_PIECE_BOOST in every relic offer. Pieces the Deck already weighs
# (family/archetype relics, relics with a Deck-theme rule), pieces this offer already lifts (the picked shop category, hidden
# loadout relics) and the shop relics' fixed x2 are left alone. SECRET like the recipes: never named in player text.
FUSION_PIECE_BOOST = 2.0


def wanted_pieces(run: Run):
    """Relic keys missing from recipes (relic_fusions.RECIPES) the run owns at least one piece of and has not fused."""
    import relic_fusions

    owned = run.get("artifacts") or []
    out = set()
    for fused, pieces in relic_fusions.RECIPES.items():
        if any(p in owned for p in pieces) and not relic_fusions.have(owned, fused):
            out.update(p for p in pieces if p not in owned)
    return out


# Shop category tiers (user, 2026-12-07): `favored` is the picked category's {relic: tier} (shop_rewards.category_tiers), or a
# plain set of relics that are all strong (older callers). `favor` is the strong boost (CATEGORY_RELIC_BOOST); medium and light
# relics take their share of its gain (shop_rewards.CATEGORY_TIERS_SHARE: x3 and x2 at x5).
def favor_tiers(favored):
    """{relic: tier} for a {relic: tier} map or a plain set of strong relics."""
    if isinstance(favored, dict):
        return favored
    return {k: "strong" for k in favored or ()}


def tier_boost(tier, favor):
    import shop_rewards

    return 1 + (favor - 1) * shop_rewards.CATEGORY_TIERS_SHARE.get(tier, 1.0)


def offer_weights(
    options, run: Run, favored=(), favor=1, prices=None, shop: bool = False
):
    """{key:(base,boost,giver)}; in Tag each player's Deck (and hidden loadout list) adds half of its boost change."""
    import relic_affinity

    mine = _offer_weights_one(options, run, favored, favor, prices, shop)
    other = relic_affinity.tag_partner(run)
    import mod_hooks

    # Weight categories and rules from mods (mod_hooks.py weights.json) apply last.
    if other is None:
        return mod_hooks.relic_weights(mine, run)
    theirs = _offer_weights_one(options, other, favored, favor, None, False)
    # Family relics: each Deck adds half of its family weight (the rest of the base, rarity and shop modifiers, is the host's).
    family = [k for k in mine if k in FAMILY]
    if family:
        own_details, partner_details = (
            relic_affinity.details(family, run),
            relic_affinity.details(family, other),
        )
        # A fixed-Deck player (flat_weights) adds no family weight of its own: x1 for its half.
        fw = lambda r, d, k: 1.0 if flat_weights(r) else family_weight(d[k][1])
        share = {
            k: (0.5 * fw(run, own_details, k) + 0.5 * fw(other, partner_details, k))
            / fw(run, own_details, k)
            for k in family
        }
    # The card pool's factors (named cards missing, Broken Limiter's copies) likewise take half from each player (DwayneHardt on
    # itch, user 2026-12-07: they were the host's alone).
    pf = lambda k, r: 1.0 if flat_weights(r) else pool_factor(k, r)
    pool = {
        k: (0.5 * pf(k, run) + 0.5 * pf(k, other)) / pf(k, run)
        for k in mine
        if k not in SHOP_RELICS
    }
    return mod_hooks.relic_weights(
        {
            k: (
                mine[k][0] * (share[k] if k in FAMILY else 1) * pool.get(k, 1),
                1 + 0.5 * (mine[k][1] - 1) + 0.5 * (theirs[k][1] - 1),
                mine[k][2] or theirs[k][2],
            )
            for k in mine
        },
        run,
    )


def pool_factor(key: str, run: Run):
    """The weight factors that follow one player's card pool: NOT_OWNED for missing named cards, and copies_factor."""
    return (1.0 if owns_named_cards(key, run) else NOT_OWNED) * copies_factor(key, run)


# Fixed-Deck loadouts (user, 2026-12-19, Nazz on Discord): Copycat and the Dueling Engine's first loadout play a Deck they
# cannot edit, so the Deck-based weighting only pushed relics for a Deck they are about to lose. For them every relic weighs 1
# except: the "appears less often" RARITY (kept, user's call), archetype and named-card relics x FLAT_ARCHETYPE (rare, not
# gone), the shop category picked after a Duel, and the fused relic set boosts (FUSION_PIECE_BOOST, LAST_PIECE_BOOST). No
# Deck themes, loadout lists, shop relic x2, economy, low LP, skips, prices or card pool factors. Deck Assembler and Copycat's
# Randomizer build their Decks and keep the normal weights.
FLAT_ARCHETYPE = 0.4
FLAT_NAMED_TAGS = frozenset(
    {"gate_trio", "guardian", "chaos", "gadget", "toon", "destiny"}
)


def flat_weights(run: Run):
    """True for a fixed-Deck run (content.fixed_deck): Copycat and the Dueling Engine's first loadout."""
    try:
        from content import fixed_deck

        return "character" in run and fixed_deck(run)
    except (IndexError, KeyError, TypeError, ValueError):
        return False


def archetype_relic(key: str, run: Run):
    """Whether a relic is for one archetype or named cards: an archetype list, named cards, or a rule on named cards."""
    test = member_test(key, run)
    if test is True:
        return False
    if test is not None or key in SPECIFIC_CARDS:
        return True
    import relic_affinity

    rule = relic_affinity.RULES.get(key)
    return bool(rule and set(rule[0]) & FLAT_NAMED_TAGS)


# The Dueling Engine's first loadout swaps his whole Deck after every Duel and never edits it (user, 2026-12-19: "take out
# any relic that can't be used effectively since it in some way involves editing your deck or having a specific number of
# cards in your deck"; Nazz named Final Hour). campaign_expansion.shop_relic_eligible and approved_relics.eligible skip them.
ENGINE_UNUSABLE = frozenset(
    {
        "final_hour",
        "broken_limiter",
        "structured_approach",
        "razor",
        "cursed_set_it_up",
        "cursed_singleton_pact",
    }
)


def engine_unusable(run: Run, key: str):
    """True for a relic the Dueling Engine's first loadout cannot use (ENGINE_UNUSABLE)."""
    if key not in ENGINE_UNUSABLE:
        return False
    from content import CHARACTERS

    return bool(CHARACTERS[run.get("character", 0)].get("engine_deck")) and not run.get(
        "variant"
    )


def _flat_weights_one(options, run: Run, favored, favor):
    tiers = favor_tiers(favored)
    wanted = wanted_pieces(run)
    out = {}
    for key in options:
        base = RARITY.get(key, 1.0) * (
            FLAT_ARCHETYPE if archetype_relic(key, run) else 1.0
        )
        boost = min(BOOST_CAP, tier_boost(tiers[key], favor)) if key in tiers else 1.0
        if last_piece(key, run):
            base *= LAST_PIECE_BOOST
        if key in wanted and boost <= 1:
            base *= FUSION_PIECE_BOOST
        out[key] = (base, boost, key in tiers)
    return out


def _offer_weights_one(
    options, run: Run, favored=(), favor=1, prices=None, shop: bool = False
):
    """{key:(base,boost,giver)}: base is rarity, hold-backs and shop modifiers; boost is the capped weight-giver multiplier."""
    if flat_weights(run):
        return _flat_weights_one(list(options), run, favored, favor)
    import relic_affinity
    import shop_rewards

    options = list(options)
    detail = relic_affinity.details(options, run)
    mapped = set().union(*shop_rewards.CATEGORY_RELICS.values())
    boost, givers = {}, set()
    loadout = loadout_relics(run)
    tiers = favor_tiers(favored)
    for key in options:
        rule, matches = detail[key]
        # The Deck's themes act through theme chances (relic_affinity.theme_chances, themed_picks), not by multiplying weights,
        # so the per-roll chances the user set are not exceeded (user, 2026-11-14).
        if key in SHOP_RELICS:
            boost[key] = 1.0
            continue
        category_boost = tier_boost(tiers[key], favor) if key in tiers else 1
        if key in loadout:
            value = LOADOUT_MIN * category_boost
            givers.add(key)
            boost[key] = min(BOOST_CAP, value)
            continue
        value = category_boost
        # Family relics weigh their Deck cards in weight(), so they skip the missing-cards factor.
        if rule and not matches and key not in FAMILY:
            value *= DEAD_RELIC
        if rule or key in mapped:
            givers.add(key)
        boost[key] = min(BOOST_CAP, value)
    skips = (run.get("relic_skips") or {}) if shop else {}
    early = shop and prices is not None and int(run.get("round", 0) or 0) < EARLY_SHOPS
    gold = int(run.get("gold", 0) or 0)
    out = {}
    wanted = wanted_pieces(run)
    for key in options:
        # 50K survey, Dec 10: economy relics x3 in the first 3 shops (Merchant Sigil and Golden Receipt are shop relics).
        if key in SHOP_RELICS:
            out[key] = (SHOP_RELIC_WEIGHT * economy_factor(key, run, shop), 1.0, False)
            continue
        base = (family_weight(detail[key][1]) if key in FAMILY else 1.0) * RARITY.get(
            key, 1.0
        )
        base *= pool_factor(key, run)
        base *= low_lp_factor(key, run)
        base *= dec24b_weight(
            key, run
        )  # Take it Steady: by the coins the Slow Duel penalty took
        if skips.get(key, 0) > 0:
            base *= SKIPPED
        if early and prices.get(key, 0) > gold + EARLY_SLACK:
            base *= PRICEY
        if last_piece(key, run):
            base *= LAST_PIECE_BOOST
        # 50K survey, Dec 10: economy relics x3 early; a missing fusion piece x2 unless the Deck/category weighting already lifts it.
        base *= economy_factor(key, run, shop)
        if (
            key in wanted
            and key not in FAMILY
            and not detail[key][0]
            and not (key in givers and boost[key] > 1)
        ):
            base *= FUSION_PIECE_BOOST
        # Without deck multipliers there is nothing for plain relics to keep up with: they count 1 (theme chances, 2026-11-14).
        out[key] = (base, boost[key] if key in givers else 1.0, key in givers)
    return out


def team_theme_chances(run: Run):
    """relic_affinity.theme_chances for the run; in Tag each Deck adds half of its chance."""
    import relic_affinity as ra

    # Fixed-Deck players roll no Deck themes (flat_weights); in Tag their half is empty.
    chances = {} if flat_weights(run) else ra.theme_chances(run)
    other = ra.tag_partner(run)
    if other is None:
        return chances
    theirs = {} if flat_weights(other) else ra.theme_chances(other)
    return {
        theme: (
            0.5 * chances.get(theme, (0,))[0] + 0.5 * theirs.get(theme, (0,))[0],
            (chances.get(theme) or theirs[theme])[1],
            max(chances.get(theme, (0, 0, 0))[2], theirs.get(theme, (0, 0, 0))[2]),
            (chances.get(theme) or theirs[theme])[3],
        )
        for theme in set(chances) | set(theirs)
    }


# A relic in two or more Deck themes (Sword and Shield: walls and high DEF; Ritual Dagger: the Ritual tag and the Ritual card
# list) used to roll in each of them. Since 2026-12-19 (user, weight cleanup after GNiko on Discord) it belongs to the theme
# with the highest chance for this Deck (ties: the more specific theme, the order themed_picks rolls in); the themes
# themselves stay apart (relic-categories-overlap rule: never merge themes).
def theme_owners(order):
    """{relic key: the theme id that may offer it} for themed_picks' sorted (theme id, chance tuple) list."""
    owner, best = {}, {}
    for gid, (p, members, x, rank) in order:
        for k in members:
            if k not in owner or p > best[k]:
                owner[k], best[k] = gid, p
    return owner


def themed_picks(remaining, count: int, run: Run, rng: Rng, w, favored=()):
    """Theme chances (relic_affinity.theme_chances): each group the Deck fits rolls its chance that one of its relics is
    offered; the chance a stock already gives a group without help is taken off, so the total stays on target. A group sharing
    a strong relic with the shop category picked after the Duel goes up to THEME_CATEGORY, one sharing a medium relic to
    THEME_CATEGORY_MEDIUM; light relics lift nothing (user, 2026-12-07). Picks are removed from `remaining`.
    """
    import relic_affinity as ra

    chances = team_theme_chances(run)
    tiers = favor_tiers(favored)
    lifts = {"strong": ra.THEME_CATEGORY, "medium": ra.THEME_CATEGORY_MEDIUM}
    picks = []
    total = len(remaining)
    wanted = min(count, total)
    order = sorted(
        chances.items(), key=lambda item: (item[1][3], -item[1][0], str(item[0]))
    )
    owner = theme_owners(order)
    # Most specific themes roll first (archetypes, then gambling/burn-style themes, then Levels, then Attributes and Types).
    for gid, (chance, members, strength, rank) in order:
        if len(picks) >= wanted:
            break
        # A relic in several themes rolls only in the one the Deck fits best (user, 2026-12-19, weight cleanup).
        members = [k for k in members if owner[k] == gid]
        candidates = [k for k in members if k in remaining]
        if not candidates:
            continue
        if tiers:
            lift = max(
                (lifts.get(tiers[k], 0.0) for k in members if k in tiers), default=0.0
            )
            if lift:
                chance = max(chance, lift * min(1.0, strength))
        # How often the stock offers the theme unaided, from the real weights (rarity, hold-backs, the category).
        share = sum(w[k][0] * w[k][1] for k in candidates) / max(
            1e-9, sum(w[k][0] * w[k][1] for k in remaining)
        )
        # Counted at 60%: other themes' picks and the random slots make the stock offer it a little less often than this.
        natural = 0.6 * (1 - (1 - min(1.0, share)) ** (wanted - len(picks)))
        extra_chance = (chance - natural) / (1 - natural) if natural < 1 else 0.0
        if extra_chance > 0 and rng.random() < extra_chance:
            pick = rng.choices(
                candidates, weights=[max(1e-9, w[k][0]) for k in candidates], k=1
            )[0]
            picks.append(pick)
            remaining.remove(pick)
    return picks


def _place(picks, result, rng: Rng):
    """Insert the theme picks at random positions in result, so they are not always first."""
    for key in picks:
        result.insert(rng.randrange(len(result) + 1), key)
    return result


def sample(options, count: int, run: Run, rng: Rng, favored=(), favor=1):
    """Pick `count` different relic keys from options by weight (theme picks first), for any non-shop offer."""
    remaining = list(options)
    result = []
    relic_weights = offer_weights(remaining, run, favored, favor)
    picks = themed_picks(remaining, count, run, rng, relic_weights, favored)
    for _ in range(min(count - len(picks), len(remaining))):
        key = rng.choices(
            remaining,
            weights=[relic_weights[k][0] * relic_weights[k][1] for k in remaining],
            k=1,
        )[0]
        result.append(key)
        remaining.remove(key)
    return _place(picks, result, rng)


# Shop relic slots (Thronior, Discord 2026-11-10): the first two use the full weighting; every further slot is random, so relics
# with no weight modifier stop becoming rare by accident. In the random slots a relic the weighting boosts this visit counts a
# little less than an ordinary relic; rarity, hold-backs, missing cards and the shop modifiers still apply.
WEIGHTED_SHOP_SLOTS = 2
RANDOM_SLOT_BOOSTED = 0.8


# `weighted_taken` counts weighted slots already filled outside this call: the beaten opponent's guaranteed relic
# (campaign_expansion.restock) takes a weighted slot, so a 3-relic shop still has its random one (CITYDRIVER, Discord
# 2026-11-27: since v0.2.47 the guaranteed relic pushed the random slot out and every offer was weighted).
def shop_sample(
    options,
    count: int,
    run: Run,
    rng: Rng,
    favored=(),
    favor=1,
    prices=None,
    weighted_taken=0,
):
    """Pick the shop's relic stock: like sample(), but only the first WEIGHTED_SHOP_SLOTS slots use the full weights."""
    remaining = list(options)
    result = []
    relic_weights = offer_weights(remaining, run, favored, favor, prices, shop=True)
    picks = themed_picks(remaining, count, run, rng, relic_weights, favored)

    def random_slot(k):
        base, boost, giver = relic_weights[k]
        return base * (
            1.0 if not giver else RANDOM_SLOT_BOOSTED if boost > 1 else min(1.0, boost)
        )

    for slot in range(len(picks), len(picks) + min(count - len(picks), len(remaining))):
        weights = (
            [relic_weights[k][0] * relic_weights[k][1] for k in remaining]
            if slot + weighted_taken < WEIGHTED_SHOP_SLOTS
            else [random_slot(k) for k in remaining]
        )
        key = rng.choices(remaining, weights=weights, k=1)[0]
        result.append(key)
        remaining.remove(key)
    return _place(picks, result, rng)


def note_skipped(run: Run, previous_stock) -> None:
    """Called on every restock: relics left unsold in the previous stock count SKIPPED for the next SKIP_VISITS stocks."""
    skips = {k: v - 1 for k, v in (run.get("relic_skips") or {}).items() if v > 1}
    for item in previous_stock or []:
        if (
            item.get("kind") == "artifact"
            and not item.get("sold")
            and item["id"] not in (run.get("relic_locks") or [])
        ):
            skips[item["id"]] = SKIP_VISITS
    run["relic_skips"] = skips


def matches(key: str, c):
    """True when card record c belongs to archetype relic `key`'s pool (c['data']['type'] holds EDOPro TYPE_ bits)."""
    name = c["name"]
    text = c.get("desc", "")
    card_type = c["data"]["type"]
    if key == "ritual_dagger":
        # TYPE_RITUAL on a monster (1) or a Spell (2).
        return bool(card_type & TYPE_RITUAL and card_type & 3)
    if key == "fusion_chamber":
        # TYPE_FUSION, or support cards and Fusion-related monsters listed by name.
        return bool(card_type & TYPE_FUSION) or name in {
            "Polymerization",
            "Fusion Sage",
            "Fusion Gate",
            "Fusion Recovery",
            "De-Fusion",
            "King of the Swamp",
            "Goddess with the Third Eye",
            "Versago the Destroyer",
            "Mystical Sheep #1",
            "The Dark - Hex-Sealed Fusion",
            "The Light - Hex-Sealed Fusion",
            "The Earth - Hex-Sealed Fusion",
            "Beastking of the Swamps",
        }
    if key == "amazoness_standard":
        return "Amazoness" in name or name == "Dramatic Rescue"
    if key == "necrovalley_tablet":
        return name.startswith("Gravekeeper's") or name in {
            "Necrovalley",
            "Royal Tribute",
            "Rite of Spirit",
            "Charm of Shabti",
            "A Cat of Ill Omen",
            "An Owl of Luck",
        }
    if key == "harpie_feather":
        return "Harpie" in name or name in {
            "Birdface",
            "Elegant Egotist",
            "Cyber Shield",
            "Triangle Ecstasy Spark",
        }
    if key == "scorpion_emblem":
        return "Dark Scorpion" in name or name == "Don Zaloog"
    if key == "ninja_scroll":
        return (
            (bool(card_type & TYPE_MONSTER) and "Ninja" in name)
            or _setcode(c, NINJA_SETCODE)
            or name.startswith("Ninjitsu Art")
            or name == "Fuhma Shuriken"
        )
    if key == "guardian_arsenal":
        return name in GUARDIAN_ARSENAL
    if key == "union_dock":
        # TYPE_UNION, or the XYZ Fusion Monsters, their Spells and Union Rider by name.
        return bool(card_type & TYPE_UNION) or name in {
            "X-Head Cannon",
            "XY-Dragon Cannon",
            "XZ-Tank Cannon",
            "YZ-Tank Dragon",
            "XYZ-Dragon Cannon",
            "Formation Union",
            "Combination Attack",
            "Union Rider",
            "Frontline Base",
        }
    if key == "ocean_relic":
        return (
            name == "Umi"
            or '"Umi"' in text
            or name == "Ocean Dragon Lord - Neo-Daedalus"
        )
    if key == "evolution_tablet":
        return (
            bool(card_type & TYPE_MONSTER) and bool(re.search(r" LV[0-9]+$", name))
        ) or name in {
            "Level Up!",
            "The Graveyard in the Fourth Dimension",
            "Horus' Servant",
        }
    if key == "destiny_hourglass":
        return name in DESTINY_PIECES | {"Final Countdown"}
    return False


# Fusion Chamber (2026-11-16 balance picks): a Fusion Monster is offered only while the card pool holds one of its Fusion
# Materials: a monster named in its material line, or for a line like "5 Dragon monsters" a monster of that Type.
# Fusion support cards (Spells, Fusion Substitutes) are always offered.
def fusion_materials(c):
    """(card names, monster Types) written in the first line of Fusion Monster c's text as its Fusion Materials."""
    line = (c.get("desc") or "").split("\n")[0]
    return set(re.findall(r'"([^"]+)"', line)), set(
        re.findall(
            r"\b([A-Z][A-Za-z-]+?)(?:-Type)? monsters?\b", re.sub(r'"[^"]*"', "", line)
        )
    )


def fusion_offerable(c, owned):
    """True for any non-Fusion card, and for a Fusion Monster when one of its materials is among the `owned` card records."""
    if not c["data"]["type"] & TYPE_FUSION:
        return True
    names, races = fusion_materials(c)
    return any(
        owned_card["name"] in names
        or (
            owned_card["data"]["type"] & TYPE_MONSTER
            and owned_card.get("race") in races
        )
        for owned_card in owned
    )


# Archetype relics only appear once your card pool holds a card they help (Thronior, 2026-10-28).
# The five Exodia pieces.
EXODIA = {
    "Exodia the Forbidden One",
    "Right Arm of the Forbidden One",
    "Left Arm of the Forbidden One",
    "Right Leg of the Forbidden One",
    "Left Leg of the Forbidden One",
}


def _setcode(c, code: int):
    # Matches the whole archetype, every sub-archetype included.
    return any(
        int(x) & SETCODE_ARCHETYPE_BITS == code
        for x in c.get("data", {}).get("setcodes", [])
    )


# 2026-11-15 relics that weigh with an archetype (user): the Dark Magician ones with the Dark Magician shop category's cards,
# the Blue-Eyes and Red-Eyes ones with cards named or naming "Blue-Eyes" / "Red-Eyes".
def _dark_magician(c):
    import shop_rewards

    return shop_rewards.matches(c, "darkmagician")


def _eyes(*names):
    """Card test: the name contains one of `names`, or the text quotes one (\"Blue-Eyes ...\")."""
    return lambda c: any(
        name in c["name"] or f'"{name}' in (c.get("desc") or "") for name in names
    )


# relic key -> card test, for relics that weigh with a group of cards instead of a relic_affinity.RULES tag (member_test).
CARD_THEMES = {
    "magicians_bond": _dark_magician,
    "master_and_apprentice": _dark_magician,
    "black_chaos_rite": _dark_magician,
    "blue_eyes_radiance": _eyes("Blue-Eyes"),
    "twin_eyes": _eyes("Blue-Eyes", "Red-Eyes"),
    "dragon_blood_fusion": _eyes("Blue-Eyes", "Red-Eyes"),
}


# Sphinx relics (2026-11-23): "Sphinx" monsters (set code 0x5c) and the cards that mention them, Pyramid of Light and Exxod.
def _sphinx(c):
    return _setcode(c, SPHINX_SETCODE) or c["name"] in (
        "Pyramid of Light",
        "Exxod, Master of The Guard",
    )


CARD_THEMES.update(
    {
        key: _sphinx
        for key in ("pyramid_of_lightning", "bond_of_egypt", "shadow_of_anubis")
    }
)
# Harpie's Call (user, 2026-12-01): "Harpie Lady" and the cards always treated as it (alias: Harpie Lady 1/2/3, Cyber Harpie
# Lady). Its card list sits inside Harpie Feather's, so it joins the Harpie theme (relic_affinity.theme_groups).
CARD_THEMES["harpies_call"] = lambda c: (
    76812113
    in (
        c["id"],
        c.get("data", {}).get("alias"),
    )
)
# Ninja, Knights and Agents relics of the second 2026-12-09 batch (relics_dec9b.THEMES).
from relics_dec9b import THEMES as _DEC9B_THEMES

CARD_THEMES.update(_DEC9B_THEMES)
# Clown relics of the Dec 24 picks (relics_dec24.THEMES).
from relics_dec24 import THEMES as _DEC24_THEMES

CARD_THEMES.update(_DEC24_THEMES)
# Exodia and small Fusion relics of the second set of Dec 24 picks (relics_dec24b.THEMES).
from relics_dec24b import THEMES as _DEC24B_THEMES
from relics_dec24b import weight as dec24b_weight

CARD_THEMES.update(_DEC24B_THEMES)
# Name Changer (Voidmaster94 on itch, user 2026-12-07): relics whose text asks for an archetype ('"Sphinx" monster',
# "LV monster") and whose duel script checks that set code take every monster once Name Changer adds it, so they are offered
# and weighted as if the Deck were all members. Relics that need one specific card (Blue-Eyes Radiance's "Blue-Eyes White
# Dragon", Black Chaos Rite, Harpie's Call's "Harpie Lady") check exact card codes and are left out on purpose.
NAME_CHANGER_MEMBERS = {
    "magicians_bond": (0x10A2,),
    "master_and_apprentice": (0x10A2,),
    "twin_eyes": (0xDD, 0x3B),
    "dragon_blood_fusion": (0xDD, 0x3B),
    "bond_of_egypt": (SPHINX_SETCODE,),
    "shadow_of_anubis": (SPHINX_SETCODE,),
    "level_one": (LV_SETCODE,),
    "demonic_pact": (ARCHFIEND_SETCODE,),
    "field_of_attraction": (0x2066,),
}


def _in_set(check, code: int):
    # True when setcode `code` is `check` itself or a sub-archetype of it (same low 12 bits, and it contains check's higher bits).
    return (code & SETCODE_ARCHETYPE_BITS) == (check & SETCODE_ARCHETYPE_BITS) and (
        code & check
    ) == check


def name_changed(key: str, run: Run):
    """True when one of the run's Name Changer picks makes every monster count for this archetype relic."""
    from content import ART_INFO

    info = ART_INFO.get(key, {})
    effect = info.get("effect")
    if effect == "archetype_atk":
        codes = (int(info.get("filter") or "0", 16),)
    elif effect == "variant_swordsman_oath":
        codes = (LV_SETCODE,)
    else:
        codes = NAME_CHANGER_MEMBERS.get(key, ())  # type: ignore[assignment]
    picks = [int(name_change) for name_change in run.get("name_changes") or []]
    return any(_in_set(code, pick) for code in codes for pick in picks)


def member_test(key: str, run: Run):
    """The card test for an archetype relic, True if Name Changer already covers it, None for every other relic."""
    from content import ART_INFO

    info = ART_INFO.get(key, {})
    effect = info.get("effect")
    if name_changed(key, run):
        return True
    import relic_affinity

    modded = relic_affinity.mod_theme_test(key)
    if modded is not False:
        return modded
    if key in NEW_IDS:
        test = lambda c: matches(key, c)
    elif effect == "like_toon":
        test = lambda c: "toon" in c["name"].lower() or c["name"] == "Comic Hand"
    elif effect == "like_exodia":
        test = lambda c: c["name"] in EXODIA
    elif effect in ("like_archfiend", "archfiend_cost"):
        test = lambda c: "archfiend" in c["name"].lower() or _setcode(
            c, ARCHFIEND_SETCODE
        )
    elif effect in ("starting_low_level", "starting_level_up"):
        test = lambda c: matches("evolution_tablet", c)
    elif effect == "terrorking_atk":
        test = lambda c: c["id"] == int(info.get("filter") or 0)
    # Field of Attraction (Paradox Brothers' Magnet Warriors): Alpha, Beta, Gamma and Valkyrion share set code 0x66.
    # Since 2026-12-07 by the full set codes: "Magnet Warrior" 0x3066 and "Magna Warrior" 0x1066. The 0x66 low bits also caught
    # Panther Warrior and Ryu Senshi (0x2066), which the relic itself ignores (variant_relics.py).
    elif effect == "variant_field_of_attraction":
        test = lambda c: (
            bool(c["data"]["type"] & TYPE_MONSTER)
            and any(
                _in_set(code, int(setcode))
                for code in (MAGNET_WARRIOR_SETCODE, MAGNA_WARRIOR_SETCODE)
                for setcode in c.get("data", {}).get("setcodes", [])
            )
        )
    # Metal Coating (Bandit Keith's Metalmorph loadout): Metalmorph, the monsters it turns into, and what they Tribute.
    elif effect == "variant_metal_coating":
        test = lambda c: c["name"] in METALMORPH_CARDS
    elif key in CARD_THEMES:
        test = CARD_THEMES[key]
    elif effect in ("archetype_atk", "variant_swordsman_oath"):
        code = (
            LV_SETCODE
            if effect == "variant_swordsman_oath"
            else int(info.get("filter") or "0", 16)
        )
        test = lambda c: (
            bool(c["data"]["type"] & TYPE_MONSTER)
            and (
                _setcode(c, code)
                or (code == DARK_SCORPION_SETCODE and c["name"] == "Don Zaloog")
            )
        )
    else:
        return None
    return test


def weight_test(key: str, run: Run):
    """member_test for weights: an archetype relic counts every card of its archetype's relics (relic_affinity.theme_card_lists
    stacks them), while has_member keeps the relic's own test."""
    test = member_test(key, run)
    if test is None or test is True:
        return test
    import relic_affinity

    ids = relic_affinity.theme_card_lists().get(key)
    return (lambda c: relic_affinity.in_list(c["id"], ids)) if ids else test


def has_member(key: str, run: Run):
    """False for an archetype relic whose cards are missing from the run's pool; True for every other relic."""
    test = member_test(key, run)
    if test is None or test is True:
        return True
    import campaign as g

    return any(test(g.BY_ID[cid]) for cid in set(run.get("pool", [])) if cid in g.BY_ID)


# Mods (weights.json, mod_weights.py): tuning, rarity, named cards and relic groups. With no mods nothing changes.
import mod_weights as _mod_weights

_mod_weights.install_relics(__import__(__name__))
