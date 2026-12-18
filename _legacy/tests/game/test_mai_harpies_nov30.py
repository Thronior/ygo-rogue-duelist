"""Mai's and Mako's packs (user, 2026-11-30): every Harpie card in the game drops from it, Harpie Lady 1/2/3 as commons. Packs used to
merge every card treated as "Harpie Lady" (Harpie Lady 1/2/3, Cyber Harpie Lady) into one, so the numbered Harpies never
dropped and were missing from "View contents". Packs and card sources now tell printings apart by their own name; the
three-copy limit still counts them all as "Harpie Lady"."""

import random
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import storage

storage.ROOT = Path(tempfile.mkdtemp())
import campaign as g
import campaign_catalog
import content
import pack_odds

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


PACK = "DRAFT-MAI-VALENTINE"
p = content.PACK_BY_ID[PACK]
harpies = {
    c["id"]: c["name"]
    for c in g.CARDS
    if any(int(x) & 0xFFF == 0x64 for x in c.get("data", {}).get("setcodes", []))
}
numbered = {
    91932350: "Harpie Lady 1",
    27927359: "Harpie Lady 2",
    54415063: "Harpie Lady 3",
}
ok(
    set(harpies) <= set(p["common"]) | set(p["rare"]),
    "every Harpie card is in the pack",
)
ok(
    all(cid in p["common"] for cid in numbered),
    "the numbered Harpie Ladies are commons",
)

seen = Counter()
rng = random.Random(30)
for _ in range(3000):
    for cid in g.open_pack(PACK, rng):
        if cid in harpies:
            seen[cid] += 1
missing = [harpies[c] for c in harpies if not seen[c]]
ok(not missing, f"every Harpie card drops (missing: {missing})")
ok(
    all(seen[c] > 30 for c in numbered),
    "Harpie Lady 1/2/3 drop like other commons "
    + str({numbered[c]: seen[c] for c in numbered}),
)

rows = {
    r["id"] for r in pack_odds.inspect_pack(PACK, storage.profile()) if r.get("chance")
}
ok(
    set(numbered) | {80316585} <= rows,
    "View contents lists Harpie Lady 1/2/3 and Cyber Harpie Lady with a chance",
)
ok(
    any(s["id"] == PACK for s in campaign_catalog.card_sources(91932350)["packs"]),
    "Harpie Lady 1's card sources name Mai's pack",
)
ok(
    g.limit_identity(91932350) == g.limit_identity(76812113),
    'the three-copy limit still counts them as "Harpie Lady"',
)
# The same merge hid A Legendary Ocean (treated as "Umi") in Mako Tsunami's pack (user, 2026-11-30).
mako = Counter()
for _ in range(1500):
    for cid in g.open_pack("DRAFT-MAKO-TSUNAMI", rng):
        if cid in (295517, 22702055):
            mako[g.BY_ID[cid]["name"]] += 1
ok(
    mako["A Legendary Ocean"] > 30 and mako["Umi"] > 30,
    "Mako's pack drops both A Legendary Ocean and Umi " + str(dict(mako)),
)
print(
    f"PASS Mai's and Mako's packs drop every card treated as another ({checks} checks)"
)
