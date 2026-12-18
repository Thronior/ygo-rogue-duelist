"""Relic Picker bought together with another relic (Discord, Dec 12, UsagiNezumi: "if you buy the relic picker relic and
another relic at the same time, the relic you buy can still show up in the relic picker", a second Millennium Eye).
The Picker's 3 relics are drawn when it is acquired, before the rest of the cart; a relic gained while the offer waits
now leaves it and another unowned relic takes its place. Runs in a temporary save folder.

    python/python.exe -B tests/game/test_relic_picker_same_cart_dec12.py
"""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import choice_relics
import storage
from content import PLAYABLE_IDS

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


(ROOT / "temp").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="picker-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    for seed in range(12):
        rng = random.Random(seed)
        run = g.new_run(0, rng)
        run.update(stage="shop", round=1, gold=5000, artifacts=[])
        g.restock(run, rng)
        other = choice_relics.relic_pool(run)[seed]
        run["shop"] += [
            dict(kind="artifact", id="relic_picker", price=1, sold=False),
            dict(kind="artifact", id=other, price=1, sold=False),
        ]
        picker, item = len(run["shop"]) - 2, len(run["shop"]) - 1
        # Make the Picker's draw include the other relic of the cart, as it could by chance.
        real = choice_relics.archetype_relics.sample
        choice_relics.archetype_relics.sample = lambda pool, n, run, rng: (
            ([other] if n == 3 and other in pool else [])
            + [k for k in real(pool, n, run, rng) if k != other][
                : n - (n == 3 and other in pool)
            ]
        )
        try:
            g.buy_many(run, [picker, item], rng)
        finally:
            choice_relics.archetype_relics.sample = real
        offer = run.get("relic_offer")
        ok(other in run["artifacts"], f"seed {seed}: the other relic was bought")
        ok(
            offer and other not in offer["options"],
            f"seed {seed}: the bought relic left the Picker offer: {offer}",
        )
        ok(
            len(offer["options"]) == 3 and len(set(offer["options"])) == 3,
            f"seed {seed}: still 3 different relics on offer",
        )
        ok(
            not set(offer["options"]) & set(run["artifacts"]),
            f"seed {seed}: no owned relic on offer",
        )
        try:
            choice_relics.choose_relic(run, other, rng)
            ok(False, "an owned relic was chosen")
        except ValueError:
            checks += 1
        choice_relics.choose_relic(run, offer["options"][0], rng)
        ok(
            run["artifacts"].count(other) == 1,
            f"seed {seed}: one copy of the other relic",
        )

    # A relic gained with no offer waiting changes nothing.
    run = {"artifacts": ["x"]}
    choice_relics.relic_gained(run, "x")
    ok("relic_offer" not in run, "no offer, nothing to do")
print(f"PASS Relic Picker with another relic in the same cart: {checks} checks")
