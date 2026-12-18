"""Decks the user placed on 2026-11-29 (second batch): Kyky's Ethan Shark list becomes Ethan Shark's Tier 1 deck next to
his Tier 2 one, and Nazz's Gradius deck is the new Tier 1 opponent The Vagabond (identity 134, after the fallen
Collectors, so every existing identity keeps its number)."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import content

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


rows = {
    r["character"]: r
    for r in json.loads(
        (ROOT / "data/tier-exclusive-opponents.json").read_text(encoding="utf8")
    )["opponents"]
}
index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
ok(
    rows[122]["tier_decks"] == {"1": "opponent-122-tier-1", "2": "opponent-122-tier-2"},
    "Ethan Shark has a Tier 1 and a Tier 2 deck",
)
ok(
    index["opponent-122-tier-1"] == "ethan-shark-tier-1"
    and index["opponent-134-tier-1"] == "the-vagabond-tier-1",
    "deck index",
)
t1, t2 = content.opponent_record(1, 122), content.opponent_record(4, 122)
ok(t1["tier"] == 1 and t2["tier"] == 2, "Ethan Shark plays the deck of the duel tier")
ok(
    23401839 in t1["main"] and 23401839 not in t2["main"],
    "Tier 1 is Kyky's nerfed list (Senju), Tier 2 the original",
)
ok(len(t1["main"]) == 40, "Tier 1 list has 40 cards")

vag = content.CHARACTERS[134]
ok(
    vag["name"] == "The Vagabond"
    and vag["tier"] in (1, 4)
    and vag.get("opponent_only"),
    "The Vagabond is identity 134, Tier 1",
)
# His Tier 2 deck (Fish Force v2) came on 2026-11-30, see test_new_opponents_nov30.py; he still never meets Tier 3.
ok(
    134 in content.eligible_opponents(1) and 134 not in content.eligible_opponents(7),
    "only in Tier 1 and 2 duels",
)
deck = content.opponent_record(1, 134)["main"]
ok(
    len(deck) == 40 and deck.count(10992251) == 3,
    "his Gradius deck (40 cards, 3 Gradius)",
)
for rel in (rows[134]["sprite"], rows[134]["background"]):
    ok((ROOT / "assets" / rel).exists(), rel + " exists")
from PIL import Image

w, h = Image.open(ROOT / "assets" / rows[134]["sprite"]).size
ok(w == h, "the portrait is square (bottom half of the picture cropped off)")
ok(
    not any(
        r.get("ultimate_collector")
        for r in content.CHARACTERS[:134]
        if r.get("name") == "The Vagabond"
    ),
    "no identity clash",
)
print(
    f"PASS new opponents Nov 29b: Ethan Shark Tier 1 deck, The Vagabond ({checks} checks)"
)
