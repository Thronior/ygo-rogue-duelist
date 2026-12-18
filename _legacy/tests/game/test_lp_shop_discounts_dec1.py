"""Blood Toll and shop discounts (Lawzt, Discord 2026-12-01; user: "yes discounts should lower LP costs").

Every price relic reaches the LP price: percentage discounts and markups were already in item['price'] (10 LP per coin of
it), and since 2026-12-01 booster pack refunds (Golden Receipt, Cursed Refund) come off the LP price instead of being paid
in coins nobody can spend. The LP charged always equals 10 x the price the shop shows (mobile.js priceMarkup), and without
Blood Toll nothing changes."""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import approved_relics as ar
import campaign as g
import content as c
import payment
import storage

(ROOT / "temp").mkdir(exist_ok=True)
storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="lp-discounts-"))
g.SAVE = storage.ROOT / "run.json"
profile = storage.profile()
profile["unlocked"] = list(c.PLAYABLE_IDS)
storage.write(storage.ROOT / "profile.json", profile)
TOLL = "cursed_blood_toll"


def shop(arts, seed=4):
    r = g.new_run(1, random.Random(3))
    g.auto_deck(r)
    r.update(stage="shop", round=2, gold=5000, lp=8000)
    r["artifacts"] = list(arts)
    g.restock(r, random.Random(seed))
    return r


def prices(r):
    return {(x["kind"], x["id"]): x["price"] for x in r["shop"]}


def first(r, kind):
    return next(
        i for i, x in enumerate(r["shop"]) if x["kind"] == kind and not x["sold"]
    )


def buy_lp(r, i):
    """Buy one item; the LP charged must be 10 x the price shown, and no coins move."""
    shown = 10 * r["shop"][i]["price"]
    lp, gold = r["lp"], r["gold"]
    g.buy(r, i, random.Random(9))
    assert r["lp"] == lp - shown and r["gold"] == gold, (
        r["shop"][i],
        lp,
        r["lp"],
        gold,
        r["gold"],
    )
    return shown


# 1. Percentage discounts and markups: Blood Toll's coin price equals the coin run's price, item for item.
for relics in (
    ["bargain"],
    ["cursed_wounded_merchant"],
    ["grand_bazaar"],
    ["gold_sarcophagus"],
    ["cursed_black_market_seal"],
    ["cursed_rusted_compass"],
    ["cursed_cursed_refund"],
    ["bargain", "cursed_wounded_merchant", "cursed_rusted_compass"],
):
    coins, lp, plain = (
        prices(shop(relics)),
        prices(shop(relics + [TOLL])),
        prices(shop([])),
    )
    shared = [k for k in coins if k in lp and k[0] != "pack" and k in plain]
    assert shared, relics
    for k in shared:
        assert lp[k] == coins[k], (relics, k, lp[k], coins[k])
    lower = "bargain" in relics or relics in (
        ["cursed_wounded_merchant"],
        ["grand_bazaar"],
        ["gold_sarcophagus"],
    )
    if lower:
        assert all(lp[k] < plain[k] for k in shared if k[0] == "artifact"), (
            relics,
            "discount missing from LP prices",
        )
    if relics == ["cursed_rusted_compass"]:
        assert all(lp[k] > plain[k] for k in shared if plain[k] > 1), (
            "markup missing from LP prices"
        )
print("ok percentage discounts and markups reach the LP price")

# 2. The LP charged is 10 x the shown price: singles and relics under Merchant Sigil + Wounded Merchant.
r = shop(["bargain", "cursed_wounded_merchant", TOLL])
base = shop([])
i = first(r, "single")
key = ("single", r["shop"][i]["id"])
assert r["shop"][i]["price"] < prices(base).get(key, 10**9)
buy_lp(r, i)
buy_lp(r, first(r, "artifact"))
print("ok LP charged = shown price for singles and relics")

# 3. Golden Receipt: the 12-coin refund comes off the pack's LP price; no coins are paid out.
coin = shop(["receipt"])
lp = shop(["receipt", TOLL])
ci, li = first(coin, "pack"), first(lp, "pack")
full = coin["shop"][ci]["price"]
assert lp["shop"][li]["price"] == full - 12 and lp["shop"][li]["lp_refund"] == 12, (
    lp["shop"][li],
    full,
)
assert buy_lp(lp, li) == 10 * (full - 12)
# Coin runs are unchanged: full price, then 12 coins back.
gold = coin["gold"]
g.buy(coin, ci, random.Random(9))
assert coin["gold"] == gold - full + 12 and "lp_refund" not in coin["shop"][ci]
print(
    "ok Golden Receipt lowers the LP price (",
    10 * full,
    "->",
    10 * (full - 12),
    "LP ), coin runs still get 12 coins back",
)

# 4. Cursed Refund (+20, capped at price minus 1) stacks with Golden Receipt and with Wounded Merchant's 50%.
r = shop(["receipt", "cursed_cursed_refund", "cursed_wounded_merchant", TOLL])
i = first(r, "pack")
full = r["shop"][i]["price"] + r["shop"][i]["lp_refund"]
assert (
    full == ar.price(r, "pack", 35)
    and r["shop"][i]["price"] == max(1, full - 32)
    and r["shop"][i]["lp_refund"] == min(full - 1, 32)
), r["shop"][i]
buy_lp(r, i)
print(
    "ok Cursed Refund + Golden Receipt + Wounded Merchant: pack",
    10 * full,
    "->",
    10 * max(1, full - 32),
    "LP",
)

# 5. Buying Golden Receipt in the shop lowers the packs in stock at once; selling it raises them back.
r = shop([TOLL])
packs = [x for x in r["shop"] if x["kind"] == "pack"]
before = [x["price"] for x in packs]
r["shop"].append(dict(kind="artifact", id="receipt", price=40, sold=False))
buy_lp(r, len(r["shop"]) - 1)
assert [x["price"] for x in packs] == [p - 12 for p in before], (
    [x["price"] for x in packs],
    before,
)
g.sell_relic(r, "receipt")
assert [x["price"] for x in packs] == before and not any(
    "lp_refund" in x for x in packs
)
# Merchant Sigil bought on top reprices the list price, then takes the refund off again.
r = shop(["receipt", TOLL])
packs = [x for x in r["shop"] if x["kind"] == "pack"]
lists = [x["price"] + x["lp_refund"] for x in packs]
r["shop"].append(dict(kind="artifact", id="bargain", price=1, sold=False))
buy_lp(r, len(r["shop"]) - 1)
for x, old in zip(packs, lists):
    new = max(1, round(old * 0.8))
    assert x["price"] + x["lp_refund"] == new and x["price"] == max(1, new - 12), (
        x,
        old,
    )
print("ok buying/selling refund or discount relics mid-shop reprices the LP stock")

# 6. Never below 1 LP still holds with the lower price, and a save from before the change is settled when loaded.
r = shop(["receipt", TOLL])
i = first(r, "pack")
r["lp"] = 10 * r["shop"][i]["price"]
try:
    g.buy(r, i, random.Random(9))
    raise AssertionError("bought down to 0 LP")
except ValueError as e:
    assert "LP" in str(e)
r["lp"] = 8000
item = r["shop"][i]
item["price"] += item.pop("lp_refund")
old = item["price"]
g.save(r)
loaded = g.load_run()
li = next(
    j
    for j, x in enumerate(loaded["shop"])
    if (x["kind"], x["id"]) == ("pack", item["id"])
)
assert loaded["shop"][li]["price"] == old - 12, (loaded["shop"][li], old)
print("ok 1 LP floor kept; old Blood Toll saves get the refund on load")

# 7. Packs a relic adds while it is bought (Booster Box; Grand Bazaar fusing from Rusted Compass + map + Booster Box) cost
# exactly what a pack in a fresh shop with the new relics costs: acquire_relic's repricing used to discount them twice.
for toll in ([], [TOLL]):
    for owned, last in (
        (["bargain"], "booster_shelf"),
        (["cursed_rusted_compass", "map"], "booster_shelf"),
        (["bargain", "cursed_rusted_compass", "map"], "booster_shelf"),
        # Rescaling the Rusted Compass price drifted by 1 here: 16 instead of 15, and 41 instead of 42.
        (["gold_sarcophagus", "cursed_rusted_compass", "map"], "booster_shelf"),
        (["cursed_black_market_seal", "cursed_rusted_compass", "map"], "booster_shelf"),
    ):
        r = shop(owned + toll)
        old = [x for x in r["shop"] if x["kind"] == "pack"]
        old_ids = {id(x) for x in old}
        r["shop"].append(dict(kind="artifact", id=last, price=1, sold=False))
        i = len(r["shop"]) - 1
        if toll:
            buy_lp(r, i)
        else:
            g.buy(r, i, random.Random(9))
        new = [x for x in r["shop"] if x["kind"] == "pack" and id(x) not in old_ids]
        assert len(new) == 1, (owned, len(new))
        fresh = shop(r["artifacts"], seed=11)
        expect = next(x["price"] for x in fresh["shop"] if x["kind"] == "pack")
        assert new[0]["price"] == expect, (owned, toll, r["artifacts"], new[0], expect)
        # The packs already in stock are repriced to that same exact price, not rescaled with rounding drift.
        assert all(
            x["price"] == expect
            for x in r["shop"]
            if x["kind"] == "pack" and not x["sold"]
        ), (owned, [x["price"] for x in r["shop"] if x["kind"] == "pack"], expect)
        if "map" in owned:
            assert "grand_bazaar" in r["artifacts"], r["artifacts"]
print(
    "ok packs added by Booster Box / Grand Bazaar cost the same as a fresh pack (coins and LP)"
)

# 8. No Blood Toll: payment and prices exactly as before.
assert (
    not payment.in_lp(dict(artifacts=["receipt"]))
    and payment.cost(dict(artifacts=[]), 15) == 15
)
plain = shop(["bargain"])
assert not any("lp_refund" in x for x in plain["shop"])
print("PASS Blood Toll LP prices follow every shop discount, markup and pack refund")
