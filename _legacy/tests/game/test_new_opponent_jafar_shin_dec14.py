"""Jafar Shin, placed on 2026-12-14 at Tier 1 (user: "add his deck even if it's at 39%, it's good enough for now"):
Araw's "Satyr Spirit Caller Curry deck" from the cpu-decks forum with the user's swaps (2 Mushroom Man, 1 Red Archery
Girl and 1 Emergency Provisions out; Pot of Greed, Tribute to the Doomed, Compulsory Evacuation Device and Back to
Square One in). Identity 208 follows the fallen Collectors 166-207; new Collectors are numbered after the last character.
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


CID = 208
rows = {
    r["character"]: r
    for r in json.loads(
        (ROOT / "data/tier-exclusive-opponents.json").read_text(encoding="utf8")
    )["opponents"]
}
index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
collectors = {
    r["opponent_id"]
    for r in json.loads(
        (ROOT / "data/fallen-collectors.json").read_text(encoding="utf8")
    )["opponents"]
}
row, char = rows[CID], content.CHARACTERS[CID]
ok(
    CID not in collectors and set(range(166, 208)) <= collectors,
    "166-207 are fallen Collectors, 208 is Jafar Shin",
)
ok(
    char["name"] == "Jafar Shin"
    and char["tier"] == 1
    and char.get("opponent_only")
    and not char.get("ultimate_collector"),
    "identity 208 is Jafar Shin, Tier 1",
)
ok(
    row["tier_decks"] == {"1": "opponent-208-tier-1"}
    and row["deck"] == "opponent-208-tier-1",
    "one Tier 1 deck",
)
ok(
    index["opponent-208-tier-1"] == "jafar-shin-tier-1",
    "deck index -> jafar-shin-tier-1",
)
ok(
    len(row["reward_themes"]) == 6 and "limit_exceptions" not in row,
    "reward themes, no limit exceptions",
)
for stage, loop, wanted in ((1, 0, True), (4, 0, False), (7, 0, False), (9, 1, False)):
    ok(
        (CID in content.eligible_opponents(stage, loop)) == wanted,
        f"in duels at stage {stage} only if Tier 1",
    )
record = content.opponent_record(1, CID)
counts = Counter(record["main"])
ok(
    record["tier"] == 1 and len(record["main"]) == 40 and not record["extra"],
    "40-card main deck, no Extra Deck",
)
ok(
    counts[58074572] == 3
    and counts[14181608] == 1
    and counts[65570596] == 2
    and counts[53046408] == 1,
    "Mooyan Curry x3; Mushroom Man x1, Red Archery Girl x2, Emergency Provisions x1",
)
ok(
    all(
        counts[c] == 1
        for c in (55144522, 79759861, 94192409, 47453433, 60866277, 5758500)
    ),
    "the user's four staples, and one Earthshaker and Soul Release kept",
)
ok(
    row["sprite"] == "opponents/jafar-shin.png"
    and row["background"] == "character-backgrounds/56.jpg",
    "portrait and background paths",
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
    web["characters"][CID]["name"] == "Jafar Shin" and str(CID) in web["cpuWatchDecks"],
    "synced content lists him and his Watch CPU Duel deck",
)
ok(
    "jafar-shin-tier-1"
    in (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8"),
    "synced campaign files hold the deck",
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    ok(row["theme"] in table, f"{lang} theme")
print(f"PASS new opponent Jafar Shin 208 (Tier 1) ({checks} checks)")
