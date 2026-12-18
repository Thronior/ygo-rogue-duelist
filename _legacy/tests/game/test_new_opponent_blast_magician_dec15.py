"""Blast Magician, placed on 2026-12-15 at Tier 2 (user, 2026-12-14: "move blast magician to T2"): Xaddgx's Blast Magician
deck from the cpu-decks forum as posted, after the CPU play check (Giant Trunade last beside Blast Magician, Toon Goblin
Attack Force never Set). Identity 212 follows Miho Nosaka (211). Its name is a card name, translated by i18n.js.
"""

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


CID = 212
row = {
    r["character"]: r
    for r in json.loads(
        (ROOT / "data/tier-exclusive-opponents.json").read_text(encoding="utf8")
    )["opponents"]
}[CID]
index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
char = content.CHARACTERS[CID]
ok(
    char["name"] == "Blast Magician"
    and char["tier"] == 2
    and char.get("opponent_only"),
    "identity 212 is Blast Magician, Tier 2",
)
ok(
    [content.CHARACTERS[i]["name"] for i in (208, 209, 210, 211)]
    == ["Jafar Shin", "Para", "Dox", "Miho Nosaka"],
    "earlier Dec 14 opponents unchanged",
)
ok(
    row["tier_decks"] == {"2": "opponent-212-tier-2"}
    and index["opponent-212-tier-2"] == "blast-magician-tier-2",
    "one Tier 2 deck",
)
for stage, wanted in ((1, False), (4, True), (7, False)):
    ok(
        (CID in content.eligible_opponents(stage, 0)) == wanted,
        f"in duels at stage {stage} only if Tier 2",
    )
record = content.opponent_record(4, CID)
counts = Counter(record["main"])
ok(
    len(record["main"]) == 40 and not record["extra"],
    "40-card main deck, no Extra Deck",
)
ok(
    counts[21051146] == 3
    and counts[42703248] == 3
    and counts[44656491] == 3
    and counts[15270885] == 1,
    "3 Blast Magician, 3 Giant Trunade, 3 Messenger of Peace, Toon Goblin Attack Force",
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
    web["characters"][CID]["name"] == "Blast Magician"
    and str(CID) in web["cpuWatchDecks"],
    "synced content",
)
ok(
    "blast-magician-tier-2"
    in (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8"),
    "synced campaign files",
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
    ok(
        row["theme"]
        in json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8")),
        f"{lang} theme",
    )
print(f"PASS new opponent Blast Magician 212 (Tier 2) ({checks} checks)")
