"""Shop decisions of Dec 10 (user):
1. Ryou Bakura's first loadout: the first shop of each round (the shop after each won Duel; not rerolls) has a random
   character booster in the 3rd booster slot. His other loadout and other duelists are unchanged. Tag: the slot of the
   player on that loadout.
2. Copycat's Randomizer (itch, Xer7): the randomized cards fit shop categories by their generated type, Type, Attribute
   and effect (shop_rewards.random_matches), and the Randomizer shop picks its singles from the run's pool through the
   normal shop's steps, so a chosen category leans the shelf to that category at the normal shop's strength.
 python/python.exe -B tests/game/test_dec10_shop.py"""

import random
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import campaign_expansion as ce
import content
import random_cards
import shop_rewards as s
import storage
from content import CHARACTERS, PACK_BY_ID, PLAYABLE_IDS

BAKURA = next(i for i, c in enumerate(CHARACTERS) if c["name"] == "Ryou Bakura")
COPYCAT = next(i for i, c in enumerate(CHARACTERS) if c.get("copycat"))
BOOSTERS = set(
    p
    for p in PACK_BY_ID
    if PACK_BY_ID[p].get("draft_only") and any(c.get("pack") == p for c in CHARACTERS)
)
(ROOT / "temp").mkdir(exist_ok=True)
tmp = tempfile.TemporaryDirectory(prefix="dec10-shop-", dir=ROOT / "temp")
base = Path(tmp.name)
storage.ROOT = base
g.SAVE = base / "run.json"
g.RUNTIME = base / "runtime"
g.RUNTIME.mkdir()
profile = storage.profile()
profile["unlocked"] = list(PLAYABLE_IDS)
profile["variants_unlocked"] = True
storage.write(base / "profile.json", profile)


def packs(run):
    return [x["id"] for x in run["shop"] if x["kind"] == "pack"]


def open_shop(run, seed, round_=1):
    run.update(stage="shop", round=round_, gold=99999, shop_rerolls=0)
    run["shop_reward"] = s.reward_for(3, random.Random(seed))
    run["bias"] = run["shop_reward"]["key"]
    g.restock(run, random.Random(seed))


# --- 1. Ryou Bakura -------------------------------------------------------------------------------------------------
assert BOOSTERS and "DRAFT-YAMI-YUGI" in BOOSTERS and "CUSTOM-STINKERS" not in BOOSTERS
seen = Counter()
for seed in range(40):
    r = g.new_run(BAKURA, random.Random(seed))
    assert r["variant"] == 0 and ce.random_pack_loadout(r)
    # Without Duelist's Catalogue (a character booster can then only be the forced one) and with it (his starting relic).
    if seed % 2:
        r["artifacts"] = [a for a in r["artifacts"] if a != "duelist_catalogue"]
    for rnd in (1, 2, 4, 5, 7, 8):
        open_shop(r, seed * 31 + rnd, rnd)
        p = packs(r)
        assert p[2] in BOOSTERS, (seed, rnd, p)
        assert p.count(p[2]) == 1, p  # never a pack already on the shelf
        seen[p[2]] += 1
        if seed % 2:
            assert [x for x in p if x in BOOSTERS] == [p[2]], (
                p
            )  # only the 3rd slot without Duelist's Catalogue
        # A reroll (later visit of the same round) keeps the normal random pack there.
        hits = 0
        for k in range(6):
            r["gold"] = 99999
            g.reroll_shop(r, random.Random(seed * 97 + rnd * 7 + k))
            q = packs(r)
            if seed % 2:
                assert not any(x in BOOSTERS for x in q), q
            hits += q[2] in BOOSTERS
        if not seed % 2:
            assert hits < 6, (
                "Duelist's Catalogue rerolls may roll a character booster, not always"
            )
    # Resupply keeps the category on rerolls (general_stock False): still no forced booster.
    if seed % 2:
        r["artifacts"].append("resupply")
        g.reroll_shop(r, random.Random(seed))
        assert not any(x in BOOSTERS for x in packs(r)), packs(r)
assert len(seen) > 10, seen
# Booster Shelf: still the 3rd slot of 4.
r = g.new_run(BAKURA, random.Random(3))
r["artifacts"] = ["booster_shelf"]
open_shop(r, 5)
assert (
    len(packs(r)) == 4
    and packs(r)[2] in BOOSTERS
    and not any(x in BOOSTERS for x in packs(r)[3:])
), packs(r)
# The Endless loop's first shop counts as round 0's first visit.
r = g.new_run(BAKURA, random.Random(4))
r["artifacts"] = []
r.update(stage="complete", encore_won=True, round=9)
import endless

endless.next_loop(g, r)
assert r["round"] == 0 and packs(r)[2] in BOOSTERS, packs(r)
# Fortune's Favorite (loadout 2) and other duelists: never a forced character booster.
for seed in range(30):
    r = g.new_run(BAKURA, random.Random(seed), 0, 1)
    r["artifacts"] = []
    assert not ce.random_pack_loadout(r)
    open_shop(r, seed)
    assert not any(x in BOOSTERS for x in packs(r)), packs(r)
for who in (0, 1, 2, 3, 13):
    r = g.new_run(who, random.Random(who))
    open_shop(r, who)
    assert packs(r)[2] == CHARACTERS[who]["pack"] and [
        x for x in packs(r) if x in BOOSTERS
    ] == [CHARACTERS[who]["pack"]], packs(r)
    g.reroll_shop(r, random.Random(1))
    assert not any(x in BOOSTERS for x in packs(r)), packs(r)
print(
    f"PASS Ryou Bakura loadout 1: a random character booster in slot 3 of every round's first shop ({len(seen)} different), none on rerolls; loadout 2 and other duelists unchanged"
)

# Tag: the slot of the player on that loadout (3rd: this round's character pack, 4th: the teammate's).
import tag_campaign

for seats, variants in (
    ((BAKURA, 0), (0, 0)),
    ((0, BAKURA), (0, 0)),
    ((BAKURA, 0), (1, 0)),
):
    for host_round in (0, 1):
        t = tag_campaign.TagCampaign(
            list(seats),
            [storage.profile(), storage.profile()],
            seed=11 + host_round,
            variants=variants,
        )
        host, mate = t.players
        order = [seats[host_round % 2], seats[(host_round + 1) % 2]]
        for run in t.players:
            run["artifacts"] = [a for a in run["artifacts"] if a != "duelist_catalogue"]
            run.update(
                stage="shop",
                round=1,
                history_mode="tag",
                gold=99999,
                shop_reward=s.reward_for(3, random.Random(1)),
                bias="Zombie",
                opponent=3,
                tag_shop_rewards=[
                    s.reward_for(3, random.Random(1)),
                    s.reward_for(4, random.Random(2)),
                ],
                shop_pack_character=order[0],
                shop_pack_characters=order,
            )
        with t.scope(0):
            g.restock(host, random.Random(host_round))
        p = packs(host)
        assert len(p) == 5, p
        bak = order.index(BAKURA)
        slot = 2 + bak
        other = CHARACTERS[order[1 - bak]]["pack"]
        if variants[seats.index(BAKURA)] == 0:
            assert p[slot] in BOOSTERS and p[slot] != other and other in p, (order, p)
        else:
            assert p[slot] not in BOOSTERS, (order, p)
        with t.scope(0):
            g.reroll_shop(host, random.Random(9))
        assert not set(packs(host)) & BOOSTERS, packs(host)
print(
    "PASS Tag: the character booster takes the Bakura player's character pack slot (3rd or 4th); his second loadout gets none"
)

# --- 2. Copycat's Randomizer ------------------------------------------------------------------------------------------
r = g.new_run(COPYCAT, random.Random(1), variant=1)
assert random_cards.has_pool(r)
cards = random_cards.shop_cards(r)
pool_ids = {c for b in r["random_cards"]["bundles"] for c in b}
assert len(cards) == len(r["random_cards"]["bundles"])
# Classification: generated features, never the borrowed name.
for c in cards:
    t = c["data"]["type"]
    if t & 1:
        assert s.matches(c, c["race"]) and s.matches(c, c["attribute"]), c["name"]
    assert not any(
        s.matches(c, k)
        for k in (
            "staple_trap",
            "staple_spell",
            "staple_monster",
            "darkmagician",
            "blueeyes",
            "ninja",
            "lv",
        )
    ), c["name"]
    assert s.matches(c, "spell") == bool(t & 2 and not t & 0x80) and s.matches(
        c, "trap"
    ) == bool(t & 4)
fake = dict(
    cards[0],
    name="Raigeki",
    desc="Draw 1 card.",
    randomized={"kind": "spell"},
    data=dict(cards[0]["data"], type=2),
)
assert (
    not s.matches(fake, "monster_removal")
    and s.matches(fake, "draw")
    and not s.removes_backrow(fake)
)
fake = dict(
    fake,
    name="Pot of Greed",
    desc="Target 1 Spell/Trap your opponent controls; destroy it.",
)
assert (
    s.matches(fake, "spelltrap_removal")
    and s.removes_backrow(fake)
    and not s.matches(fake, "monster_removal")
    and not s.matches(fake, "draw")
)
fake = dict(fake, desc="Destroy all monsters your opponent controls.")
assert s.matches(fake, "monster_removal") and not s.matches(fake, "spelltrap_removal")
fake = dict(
    fake, desc="Target 1 face-up monster you control; banish it until the End Phase."
)
assert not s.matches(fake, "monster_removal")
fake = dict(fake, desc="Shuffle all cards in your GY into your Deck.")
assert not s.random_removal(fake["desc"])[0]
counts = {k: sum(s.matches(c, k) for c in cards) for k in s.reward_keys()}
assert (
    counts["monster_removal"] >= 10
    and counts["spelltrap_removal"] >= 5
    and counts["draw"] >= 5
    and counts["Zombie"] >= 10
), counts
g.auto_deck(r)


def shelf(run, key, seed, general=False):
    run.update(stage="shop", bias=key)
    run["shop_reward"] = dict(key=key, label=s.LABELS.get(key, key), pack="EN-LOB")
    g.restock(run, random.Random(seed), general_stock=general)
    singles = [x for x in run["shop"] if x["kind"] == "single"]
    return singles


hits = Counter()
total = Counter()
share = {}
for key in ("Zombie", "monster_removal", "spelltrap_removal", "draw", "WATER", "trap"):
    pool_share = counts[key] / len(cards)
    for seed in range(40):
        singles = shelf(r, key, seed)
        assert singles and all(
            x["id"] in pool_ids for x in singles
        )  # only the run's own cards
        assert all(
            x.get("bundle", [x["id"]]) == random_cards.bundle_of(r, x["id"])
            for x in singles
        )
        assert not any(x["id"] in {c["id"] for c in g.CARDS} for x in singles)
        top = singles[:5]
        hits[key] += sum(s.matches(g.BY_ID[x["id"]], key) for x in top)
        total[key] += len(top)
    share[key] = (hits[key] / total[key], pool_share)
    # The featured shelf is the category whenever the pool holds 5 of it, like a normal shop.
    assert hits[key] / total[key] > 0.95 if counts[key] >= 5 else True, (
        key,
        share[key],
    )
# A category with no randomized cards (archetypes) falls back to the whole pool.
singles = shelf(r, "darkmagician", 1)
assert len([x for x in singles]) >= 10 and all(x["id"] in pool_ids for x in singles)
# Rerolls (no category) draw from the whole pool: about the pool's own share of Zombies.
z = (
    sum(
        s.matches(g.BY_ID[x["id"]], "Zombie")
        for seed in range(40)
        for x in shelf(r, "Zombie", seed, True)[:5]
    )
    / 200
)
assert z < 0.5, z
# The same strength as a normal shop's shelf: a normal run's Zombie category also fills all five featured slots.
n = g.new_run(0, random.Random(2))
n["stage"] = "shop"
n["bias"] = "Zombie"
n["shop_reward"] = dict(key="Zombie", label="Zombie monsters", pack="EN-LOB")
g.restock(n, random.Random(3))
assert all(
    s.matches(g.BY_ID[x["id"]], "Zombie")
    for x in [x for x in n["shop"] if x["kind"] == "single"][:5]
)
# Shop relics with card slots work in the Randomizer shop too, from the pool: Toon World takes a Toon of the pool.
toons = [c for c in cards if s.matches(c, "toon")]
r["artifacts"] = list(r["artifacts"]) + ["toon_world"]
singles = shelf(r, "Zombie", 3)
if toons:
    assert any(g.BY_ID[x["id"]] in toons for x in singles[10:]), "Toon World slot"
assert all(x["id"] in pool_ids for x in singles)
# Packs: still Random Packs only, and no forced character booster.
assert all(
    x["id"] == random_cards.RANDOM_PACK for x in r["shop"] if x["kind"] == "pack"
)
print(
    "PASS Randomizer shop: categories "
    + ", ".join(
        f"{k} {a:.0%} of the shelf (pool {b:.0%})" for k, (a, b) in share.items()
    )
    + f"; rerolls {z:.0%} Zombie; pool cards only, bundles kept"
)
tmp.cleanup()
