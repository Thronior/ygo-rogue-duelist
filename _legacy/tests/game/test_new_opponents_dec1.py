"""Tier 3 opponents the user placed on 2026-12-01, each with Araw's reviewed Discord deck (CPU reviews 2026-11-30):
Daedalus 144 ("Deadalus Bomb"; a new duelist with the user's picture and an A Legendary Ocean background), Rebecca Hawkins 145
(Rescue Rabbits OTK) and Anubis 146 (Pyramid of Light / Skill Drain). Rebecca and Anubis were only playable, so they get
opponent identities that reuse their portraits and backgrounds, as Shadi's 143 does. Identities stay append-only after 143.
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


rows = {
    r["character"]: r
    for r in json.loads(
        (ROOT / "data/tier-exclusive-opponents.json").read_text(encoding="utf8")
    )["opponents"]
}
index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
STAGE = {1: 1, 2: 4, 3: 7}
# id, name, deck file, sprite, background, submitted list (card id: copies) spot checks
NEW = [
    (
        144,
        "Daedalus",
        "daedalus-tier-3",
        "opponents/daedalus.png",
        50,
        {37721209: 3, 295517: 3, 23557835: 3, 218704: 3, 40916023: 3},
    ),
    (
        145,
        "Rebecca Hawkins",
        "rebecca-hawkins-tier-3",
        "dm40.png",
        25,
        {14878871: 3, 7489323: 3, 9817927: 3, 85602018: 3, 42703248: 3},
    ),
    (
        146,
        "Anubis",
        "anubis-tier-3",
        "anubis.png",
        31,
        {53569894: 3, 82732705: 3, 15013468: 3, 51402177: 3, 41420027: 3},
    ),
]
ok(
    not {144, 145, 146}
    & {
        r["opponent_id"]
        for r in json.loads(
            (ROOT / "data/fallen-collectors.json").read_text(encoding="utf8")
        )["opponents"]
    },
    "no Collector holds 144-146 (the registry hands out ids after them, e.g. 147+)",
)
ok(
    len(content.CHARACTERS) >= 147 and not {144, 145, 146} & set(content.UC_OPPONENTS),
    "identities 144-146 are these opponents",
)
playable = {"Rebecca Hawkins": 25, "Anubis": 31}
for cid, name, deck, sprite, bg, marks in NEW:
    row, char = rows[cid], content.CHARACTERS[cid]
    key = f"opponent-{cid}-tier-3"
    ok(
        char["name"] == name
        and char["tier"] == 3
        and char.get("opponent_only")
        and not char.get("ultimate_collector"),
        f"{name} is identity {cid}, Tier 3",
    )
    ok(
        row["deck"] == key and row["tier_decks"] == {"3": key} and index[key] == deck,
        f"{name} deck index",
    )
    ok(
        row["reward_pack"] == "WC4-23" and char["pack"] == "WC4-23",
        f"{name} reward pack",
    )
    ok("limit_exceptions" not in row, f"{name} list is inside the game limits")
    for t in (1, 2, 3):
        ok(
            (cid in content.eligible_opponents(STAGE[t])) == (t == 3),
            f"{name} only in Tier 3 duels",
        )
    ok(cid not in content.eligible_opponents(9, 1), f"{name} not in Endless")
    record = content.opponent_record(7, cid)
    ok(
        len(record["main"]) == 40 and not record["extra"] and record["tier"] == 3,
        f"{name}: 40 main, no extra",
    )
    counts = Counter(record["main"])
    ok(all(counts[c] == n for c, n in marks.items()), f"{name} plays the reviewed list")
    ok(
        row["sprite"] == sprite
        and row["background"] == f"character-backgrounds/{bg}.jpg",
        f"{name} art",
    )
    for rel in (row["sprite"], row["background"]):
        ok(
            (ROOT / "assets" / rel).exists()
            and (ROOT / "android/web/assets" / rel).exists(),
            rel + " exists and is synced",
        )
    if name in playable:
        ok(
            char["sprite"] == content.CHARACTERS[playable[name]]["sprite"],
            f"{name} opponent uses the playable portrait",
        )
# The reviewed lists are the submitted ones (temp/deck-submissions-nov30), card for card.
import re

for src, cid in (
    ("daedalus-bomb", 144),
    ("rescue-cat-otk", 145),
    ("anubis-skill-drain", 146),
):
    path = ROOT / f"temp/deck-submissions-nov30/{src}.txt"
    if path.exists():
        want = Counter(
            {
                int(c): int(n)
                for n, c in re.findall(
                    r"^(\d+)x .*?\[(\d+)\]", path.read_text(encoding="utf8"), re.M
                )
            }
        )
        ok(
            Counter(content.opponent_record(7, cid)["main"]) == want,
            f"{src} placed card for card",
        )
image = Image.open(ROOT / "assets/opponents/daedalus.png")
ok(
    image.size == (804, 804)
    and image.mode == "RGBA"
    and image.getpixel((0, 0))[3] == 0,
    "Daedalus portrait is an 804px transparent square",
)
box = image.getchannel("A").getbbox()
ok(
    box[0] > 0 and box[1] > 0 and box[2] < 804 and box[3] < 804,
    "the whole serpent and its glow fit inside the canvas",
)

web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))[
    "characters"
]
ok(
    [web[i]["name"] for i in (144, 145, 146)]
    == ["Daedalus", "Rebecca Hawkins", "Anubis"],
    "the synced content lists the new opponents",
)
files = (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8")
ok(all(n[2] in files for n in NEW), "the synced campaign files hold the decks")
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    ok(
        "Daedalus" in table and all(rows[n[0]]["theme"] in table for n in NEW),
        f"{lang} name and themes",
    )
print(
    f"PASS new opponents Dec 1: Daedalus 144, Rebecca Hawkins 145, Anubis 146 at Tier 3 ({checks} checks)"
)
