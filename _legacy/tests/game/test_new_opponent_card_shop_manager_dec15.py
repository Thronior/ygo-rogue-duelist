"""Card Shop Manager, placed on 2026-12-15 at Tier 1 (user: "Yes, add all five"): UberTrainer3000's deck from the cpu-decks forum, v3.
Identity 215."""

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


CID = 215
row = {
    r["character"]: r
    for r in json.loads(
        (ROOT / "data/tier-exclusive-opponents.json").read_text(encoding="utf8")
    )["opponents"]
}[CID]
index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
char = content.CHARACTERS[CID]
ok(
    char["name"] == "Card Shop Manager"
    and char["tier"] == 1
    and char.get("opponent_only"),
    "identity 215 is Card Shop Manager, Tier 1",
)
ok(
    [content.CHARACTERS[i]["name"] for i in (208, 209, 210, 211, 212)]
    == ["Jafar Shin", "Para", "Dox", "Miho Nosaka", "Blast Magician"],
    "earlier forum opponents unchanged",
)
ok(
    row["tier_decks"] == {"1": "opponent-215-tier-1"}
    and index["opponent-215-tier-1"] == "card-shop-manager-tier-1",
    "one Tier 1 deck",
)
ok("UberTrainer3000" in row["source"], "deck creator credited")
for stage, wanted in ((1, True), (4, False), (7, False)):
    ok(
        (CID in content.eligible_opponents(stage, 0)) == wanted,
        f"in duels at stage {stage} only if Tier 1",
    )
record = content.opponent_record(1, CID)
counts = Counter(record["main"] + record["extra"])
ok(
    len(record["main"]) == 40 and len(record["extra"]) == 0,
    "40-card main deck, 0 Extra Deck",
)
for code, n in {35762283: 3, 90928333: 3, 30531525: 3, 78986941: 3}.items():
    ok(counts[code] == n, f"{n} copies of {code}")
for rel in (row["sprite"], row["background"]):
    ok(
        (ROOT / "assets" / rel).exists()
        and (ROOT / "android/web/assets" / rel).exists(),
        rel + " exists and is synced",
    )
if row["sprite"].startswith("opponents/"):
    image = Image.open(ROOT / "assets" / row["sprite"])
    ok(
        image.size == (804, 804)
        and image.mode == "RGBA"
        and image.getpixel((0, 0))[3] == 0,
        "portrait is an 804px transparent square",
    )
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))
ok(
    web["characters"][CID]["name"] == "Card Shop Manager"
    and str(CID) in web["cpuWatchDecks"],
    "synced content",
)
ok(
    "card-shop-manager-tier-1"
    in (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8"),
    "synced campaign files",
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
    ok(
        row["theme"]
        in json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8")),
        f"{lang} theme",
    )
ok(
    json.loads((ROOT / "data/i18n/ui/ar.json").read_text(encoding="utf8")).get(
        "Card Shop Manager"
    ),
    "Arabic name",
)
print(f"PASS new opponent Card Shop Manager 215 (Tier 1) ({checks} checks)")
