"""Relics that ask for a choice when acquired: Relic Picker, Card Picker, Name Changer and the weighted relics.

Pending choices live on the run (relic_offer/relic_picks, card_picks, name_change_picks, weight_picks), so a reload
or another device shows the same prompt until it is answered.
"""

import json
import random

import approved_relics as ar
import archetype_relics
import game_path

ANCIENT_TREASURE = 190000050  # The 50-coin card stays exclusive to the All Spells pack.
VERY_RARE = ("almighty", "the_creator", "dimensional_rift")
# relic: (run field, Lua toss kind, legal faces, how many plain faces the chosen one counts as)
WEIGHTED = {
    "weighted_coins": ("weighted_coin", "coin", (0, 1), 2),
    "weighted_dice": ("weighted_die", "dice", (1, 2, 3, 4, 5, 6), 3),
}


def archetypes():
    return json.loads(
        (game_path.ROOT / "data/archetypes.json").read_text(
            encoding="utf8"
        )
    )["archetypes"]


def relic_pool(run, exclude=()):
    """Regular relics a Relic Picker may offer: shop-eligible, unowned, and never another choice relic. Very rare relics are as likely as any other here."""
    import cursed_relics
    from campaign_expansion import shop_relic_eligible
    from content import ARTIFACTS, RETIRED_ARTIFACTS

    cursed = set(cursed_relics.approved())
    return [
        a
        for a in ARTIFACTS
        if a not in cursed
        and not a.startswith("cursed_")
        and a not in RETIRED_ARTIFACTS
        and a not in run.get("artifacts", [])
        and a not in ar.CHOICE_RELICS
        and a != "golden_sleeve"
        and a not in exclude
        and shop_relic_eligible(run, a)
    ]


def _offer(run, rng, exclude=()):
    pool = relic_pool(run, exclude)
    run["relic_offer"] = (
        {
            "options": archetype_relics.sample(pool, min(3, len(pool)), run, rng),
            "rerolls_left": 1,
        }
        if pool
        else None
    )
    if not pool:
        run["relic_picks"] = 0


def queue_relic_pick(run, rng=random):
    run["relic_picks"] = run.get("relic_picks", 0) + 1
    if not run.get("relic_offer"):
        _offer(run, rng)


def relic_gained(run, key, rng=random):
    """A relic gained while a Relic Picker offer waits leaves the offer, and another unowned relic takes its place (Discord,
    Dec 12: Relic Picker bought together with another relic still offered that relic, a second Millennium Eye). The offer is
    drawn when the Picker is acquired, before the rest of the same purchase."""
    offer = run.get("relic_offer")
    if not offer or key not in offer["options"]:
        return
    at = offer["options"].index(key)
    rest = [k for k in offer["options"] if k != key]
    pool = relic_pool(run, rest)
    if pool:
        offer["options"][at] = archetype_relics.sample(pool, 1, run, rng)[0]
    else:
        offer["options"].pop(at)
    if not offer["options"]:
        _offer(run, rng)


def choose_relic(run, key, rng=random):
    import campaign as g

    offer = run.get("relic_offer")
    if not offer or key not in offer["options"]:
        raise ValueError("That relic is not on offer.")
    if key in run.get("artifacts", []):
        raise ValueError("You already own that relic.")
    run["relic_offer"] = None
    run["relic_picks"] = max(0, run.get("relic_picks", 1) - 1)
    run["pool"] += g.acquire_relic(run, key, rng)
    if run["relic_picks"]:
        _offer(run, rng)
    return key


def reroll_relic(run, rng=random):
    offer = run.get("relic_offer")
    if not offer or offer["rerolls_left"] <= 0:
        raise ValueError("No Relic Picker reroll remains.")
    offer["rerolls_left"] -= 1
    # Show 3 new relics when enough remain; otherwise reuse the wider pool.
    _offer(
        run,
        rng,
        exclude=offer["options"] if len(relic_pool(run, offer["options"])) >= 3 else (),
    )
    if run.get("relic_offer"):
        run["relic_offer"]["rerolls_left"] = offer["rerolls_left"]


def pick_card(run, cid):
    import campaign as g

    cid = int(cid)
    if run.get("card_picks", 0) <= 0:
        raise ValueError("No Card Picker choice is waiting.")
    # Randomized cards are run-only and never offered by the picker (user, Nov 17); refuse them here too.
    import random_cards

    if cid not in g.BY_ID or cid == ANCIENT_TREASURE or random_cards.is_random(cid):
        raise ValueError("That card cannot be chosen.")
    run["card_picks"] -= 1
    run["pool"].append(cid)
    run["purchased"] = run.get("purchased", 0) + 1
    return cid


def change_name(run, setcode):
    setcode = int(setcode)
    if run.get("name_change_picks", 0) <= 0:
        raise ValueError("No Name Changer choice is waiting.")
    # Only archetypes with support in the game (tools/generate_archetypes.py; Voidmaster94 on itch, user 2026-12-07).
    if setcode not in {
        a["setcode"] for a in archetypes() if a.get("name_changer", True)
    }:
        raise ValueError("Unknown archetype.")
    run["name_change_picks"] -= 1
    run.setdefault("name_changes", []).append(setcode)
    return setcode


def queue_weight_pick(run, key):
    run.setdefault("weight_picks", []).append(key)


def choose_weight(run, face):
    face = int(face)
    if not run.get("weight_picks"):
        raise ValueError("No weighted relic choice is waiting.")
    field, _, faces, _ = WEIGHTED[run["weight_picks"][0]]
    if face not in faces:
        raise ValueError("Choose a valid face.")
    run[field] = face
    run["weight_picks"].pop(0)
    return face


def clear_weight(run, key):
    run.pop(WEIGHTED[key][0], None)
    if key in run.get("weight_picks", []):
        run["weight_picks"].remove(key)


def start_choices(run, rng=random):
    """Choice relics a run starts with (a mod's loadout, a random starting relic) ask for their pick like bought ones
    (campaign_expansion.acquire_relic). They sat unused before, and in Tag a starting Relic Picker softlocked the first shop
    (KooriJoufu on Discord, Dec 14). Relic Picker and Card Picker are used up by the pick.
    """
    for key in list(run.get("artifacts", [])):
        if key == "relic_picker":
            run["artifacts"].remove(key)
            queue_relic_pick(run, rng)
        elif key == "card_picker":
            run["artifacts"].remove(key)
            run["card_picks"] = run.get("card_picks", 0) + 1
        elif key == "name_changer":
            run["name_change_picks"] = run.get("name_change_picks", 0) + 1
        elif (
            key in WEIGHTED
            and key not in run.get("weight_picks", [])
            and run.get(WEIGHTED[key][0]) is None
        ):
            queue_weight_pick(run, key)


def drop_pick(run, key):
    """Tag: a Name Changer or weighted relic both players start with is kept once, and only the host chooses for it."""
    if key == "name_changer":
        run["name_change_picks"] = max(0, run.get("name_change_picks", 0) - 1)
    elif key in run.get("weight_picks", []):
        run["weight_picks"].remove(key)


def redraw_offer(run, rng=random):
    """Draws a waiting Relic Picker offer again, keeping its rerolls (Tag: once both players' starting relics are known).
    A mod's fixed relic choice (mod_events "relic_choice", which has a title) is kept.
    """
    offer = run.get("relic_offer")
    if not offer or offer.get("title") or not run.get("relic_picks"):
        return
    _offer(run, rng)
    if run.get("relic_offer"):
        run["relic_offer"]["rerolls_left"] = offer["rerolls_left"]


def pending(run):
    """A Relic Picker, Card Picker, Name Changer or weighted relic pick still waits (choice-relics-ui.js pendingRelicChoice)."""
    return run.get("challenge_level") != -1 and bool(
        (run.get("relic_offer") or {}).get("options")
        or run.get("card_picks", 0) > 0
        or run.get("name_change_picks", 0) > 0
        or run.get("weight_picks")
    )


def weight_script(run):
    lines = []
    for key, (field, kind, _, share) in WEIGHTED.items():
        if ar.has(run, key) and run.get(field) is not None:
            lines.append(
                f"if Duel.SetRogueWeight then Duel.SetRogueWeight(0,'{kind}',{run[field]},{share}) end"
            )
    return "\n".join(lines)
