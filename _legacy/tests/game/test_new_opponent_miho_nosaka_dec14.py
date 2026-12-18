"""Miho Nosaka, placed on 2026-12-14 at Tier 1 (user: "Yes, add her"): UberTrainer3000's Mermaid deck from the cpu-decks
forum with the user's changes (third copies of Polymerization, Fusion Gate, Enchanting Mermaid and Amazon of the Seas
became staples; Ice Water, Enchanting Mermaid, Amazon of the Seas, Supply and Red Archery Girl became Mermaid Knight,
2 Cure Mermaid and 2 Abyss Soldier). Identity 211 follows Para and Dox (209, 210)."""

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import content
from PIL import Image

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


CID = 211
row = {
    r["character"]: r
    for r in json.loads(
        (ROOT / "data/tier-exclusive-opponents.json").read_text(encoding="utf8")
    )["opponents"]
}[CID]
index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
char = content.CHARACTERS[CID]
ok(
    char["name"] == "Miho Nosaka" and char["tier"] == 1 and char.get("opponent_only"),
    "identity 211 is Miho Nosaka, Tier 1",
)
ok(
    [content.CHARACTERS[i]["name"] for i in (208, 209, 210)]
    == ["Jafar Shin", "Para", "Dox"],
    "earlier Dec 14 opponents unchanged",
)
ok(
    row["tier_decks"] == {"1": "opponent-211-tier-1"}
    and index["opponent-211-tier-1"] == "miho-nosaka-tier-1",
    "one Tier 1 deck",
)
for stage, wanted in ((1, True), (4, False), (7, False)):
    ok(
        (CID in content.eligible_opponents(stage, 0)) == wanted,
        f"in duels at stage {stage} only if Tier 1",
    )
record = content.opponent_record(1, CID)
counts = Counter(record["main"])
ok(
    len(record["main"]) == 42 and len(record["extra"]) == 5,
    "42-card main deck, 5 Fusion Monsters",
)
ok(
    counts[24435369] == 3 and counts[85802526] == 3 and counts[18318842] == 2,
    "3 Mermaid Knight, 3 Cure Mermaid, 2 Abyss Soldier",
)
ok(
    counts[20848593] == 0 and counts[44072894] == 0 and counts[65570596] == 0,
    "Ice Water, Supply and Red Archery Girl out",
)
ok(
    all(
        counts[c] >= 1
        for c in (
            71746462,
            65623423,
            17968114,
            75376965,
            38142739,
            83464209,
            93343894,
            94022093,
            86100785,
        )
    ),
    "every Fusion Material kept",
)
for rel in (row["sprite"], row["background"]):
    ok(
        (ROOT / "assets" / rel).exists()
        and (ROOT / "android/web/assets" / rel).exists(),
        rel + " exists and is synced",
    )
image = Image.open(ROOT / "assets" / row["sprite"])
ok(
    image.size == (804, 804)
    and image.mode == "RGBA"
    and image.getpixel((0, 0))[3] == 0,
    "portrait is an 804px transparent square",
)
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))
ok(
    web["characters"][CID]["name"] == "Miho Nosaka"
    and str(CID) in web["cpuWatchDecks"],
    "synced content",
)
ok(
    "miho-nosaka-tier-1"
    in (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8"),
    "synced campaign files",
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    ok(
        row["theme"] in table
        and (lang in ("de", "es", "fr", "it", "pt") or "Miho Nosaka" in table),
        f"{lang} theme and name",
    )
print(f"PASS new opponent Miho Nosaka 211 (Tier 1) ({checks} checks)")
