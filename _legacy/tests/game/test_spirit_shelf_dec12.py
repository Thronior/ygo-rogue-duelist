"""Spirit and Union shelves always show a monster of their kind (Discord Dec 12, Dragunfire: a "Spirit monsters" shelf showed
Witch of the Black Forest, Sangan, Book of Taiyou, Giant Rat and Ceasefire, all Spirit support and no Spirit monster).
  python/python.exe -B tests/game/test_spirit_shelf_dec12.py"""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import shop_rewards as s
import storage
from content import PLAYABLE_IDS

(ROOT / "temp").mkdir(exist_ok=True)
tmp = tempfile.TemporaryDirectory(prefix="spirit-shelf-", dir=ROOT / "temp")
base = Path(tmp.name)
storage.ROOT = base
g.SAVE = base / "run.json"
g.RUNTIME = base / "runtime"
g.RUNTIME.mkdir()
profile = storage.profile()
profile["unlocked"] = list(PLAYABLE_IDS)
storage.write(base / "profile.json", profile)
N = g.BY_NAME
checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


kind = lambda c, bit: bool(c["data"]["type"] & 1 and c["data"]["type"] & bit)

# 1. The shelf from the screenshot: the last card makes way for a Spirit monster; the others stay.
shelf = [
    N[n]
    for n in (
        "Witch of the Black Forest",
        "Sangan",
        "Book of Taiyou",
        "Giant Rat",
        "Ceasefire",
    )
]
out = s.guarantee_type(list(shelf), g.CARDS, "spirit", random.Random(1))
ok(kind(out[4], 0x200) and out[:4] == shelf[:4], [c["name"] for c in out])
# 2. A shelf that already has one is left alone; other categories are never touched.
mixed = shelf[:4] + [N["Yata-Garasu"]]
ok(
    s.guarantee_type(list(mixed), g.CARDS, "spirit", random.Random(1)) == mixed,
    "a shelf with a Spirit is unchanged",
)
ok(
    s.guarantee_type(list(shelf), g.CARDS, "draw", random.Random(1)) == shelf,
    "other shelves are unchanged",
)
# 3. Tag slots: only the given seat's slots count and change.
tag = [N["Yata-Garasu"]] + shelf[1:]
out = s.guarantee_type(list(tag), g.CARDS, "spirit", random.Random(2), [3, 4])
ok(out[:4] == tag[:4] and kind(out[4], 0x200), [c["name"] for c in out])
# 4. Union shelves too.
out = s.guarantee_type(
    [
        N[n]
        for n in (
            "Frontline Base",
            "Formation Union",
            "Combination Attack",
            "Gradius",
            "X-Head Cannon",
        )
    ][:4]
    + [N["Slot Machine"]],
    g.CARDS,
    "union",
    random.Random(3),
)
ok(any(kind(c, 0x400) for c in out), [c["name"] for c in out])

# 5. Real shops: every Spirit / Union shelf over many seeds has a monster of its kind.
run = g.new_run(0, random.Random(5))
for key, bit in (("spirit", 0x200), ("union", 0x400)):
    for seed in range(150):
        run.update(stage="shop", round=1, gold=99999, shop_rerolls=0)
        run["shop_reward"] = {"key": key, "pack": "EN-LOB"}
        run["bias"] = key
        g.restock(run, random.Random(seed))
        top = [g.BY_ID[x["id"]] for x in run["shop"] if x["kind"] == "single"][:5]
        ok(any(kind(c, bit) for c in top), (key, seed, [c["name"] for c in top]))
print(
    f"PASS Spirit and Union shelves always show a monster of their kind ({checks} checks)"
)
