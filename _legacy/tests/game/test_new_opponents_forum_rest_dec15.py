"""The rest of the cpu-decks forum review, placed on 2026-12-15 (user: "Yes, add them all"; existing duelists get a deck
only in a tier where they have none): 17 new opponents 217-233 at the tier each full deck sim fits, Tier 4 (Endless)
decks for Tytannial, Infernal Flame Emperor, The Vagabond and Strings, a Tier 2 deck for Duke Devlin and a Tier 3 deck
for Ryou Bakura. Left out: Alister T3 (Alister has a Tier 3 deck), Ryou Bakura T2 (fits Tier 1, taken), Duke Devlin T1
(fits Tier 2, taken by his Endless list), Ryou Bakura Opening (no opening-deck slot), Dandylion T2, Aknadin.
"""

import json
import sys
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
tier4 = json.loads((ROOT / "data/tier4-decks.json").read_text(encoding="utf8"))
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))
files = (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8")
STAGE = {1: 1, 2: 4, 3: 7}
NEW = {
    217: ("Tytannial, Princess of Camellias", "Eriko", [3, 4]),
    218: ("Infernal Flame Emperor", "Xaddgx", [4]),
    219: ("Don Zaloog", "Xaddgx", [3]),
    220: ("Wattkid", "Xaddgx", [3]),
    221: ("Black Luster Soldier", "Xaddgx", [3]),
    222: ("Heishin", "UberTrainer3000", [3]),
    223: ("Jinzo", "Xaddgx", [3]),
    224: ("Orichalcos Soldier", "UberTrainer3000", [3]),
    225: ("Ultimate Baseball Kid", "Xaddgx", [3]),
    226: ("Big Koala", "Xaddgx", [2]),
    227: ("Sorcerer of Dark Magic", "Xaddgx", [2]),
    228: ("Shane Jordan", "Kyky", [2]),
    229: ("Bone Tower", "Xaddgx", [2]),
    230: ("Van'Dalgyon the Dark Dragon Lord", "Xaddgx", [2]),
    231: ("Mythic Dragon", "UberTrainer3000", [1]),
    232: ("The Bistro Butcher", "Grandiloquent Goblin", [2]),
    233: ("Judge Man", "Xaddgx", [1]),
}
ok(len(content.CHARACTERS) >= 234, "at least 234 identities (later opponents append)")
for cid, (name, creator, tiers) in NEW.items():
    row = rows[cid]
    char = content.CHARACTERS[cid]
    ok(
        char["name"] == name
        and row["tier"] == max(tiers)
        and char.get("opponent_only"),
        f"{cid} {name}",
    )
    ok(
        sorted(int(t) for t in row["tier_decks"]) == tiers
        and all(index.get(d) for d in row["tier_decks"].values()),
        f"{name} decks",
    )
    ok(creator in row["source"], f"{name} credits {creator}")
    for tier in (1, 2, 3):
        ok(
            (cid in content.eligible_opponents(STAGE[tier], 0)) == (tier in tiers),
            f"{name} in Tier {tier} duels only if placed",
        )
        if tier in tiers:
            record = content.opponent_record(STAGE[tier], cid)
            ok(len(record["main"]) >= 40, f"{name} T{tier} main deck")
    ok(
        (cid in content.eligible_opponents(9, 1)) == (4 in tiers)
        and ((str(cid) in tier4) == (4 in tiers)),
        f"{name} Endless only with a Tier 4 deck",
    )
    for rel in (row["sprite"], row["background"]):
        ok(
            (ROOT / "assets" / rel).exists()
            and (ROOT / "android/web/assets" / rel).exists(),
            rel,
        )
    if row["sprite"].startswith("opponents/"):
        image = Image.open(ROOT / "assets" / row["sprite"])
        ok(
            image.size == (804, 804) and image.mode == "RGBA",
            row["sprite"] + " 804px RGBA",
        )
    ok(
        web["characters"][cid]["name"] == name and str(cid) in web["cpuWatchDecks"],
        f"{name} synced",
    )
    for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
        ok(
            row["theme"]
            in json.loads(
                (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8")
            ),
            f"{name} {lang} theme",
        )
# Dec 15 (user): The Bistro Butcher moved T1 -> T2 and Ultimate Baseball Kid T2 -> T3.
# existing duelists: a deck only in an empty tier
EXIST = {
    89: ("Duke Devlin", {"1", "2", "3"}, "Ago"),
    213: ("Ryou Bakura", {"1", "3"}, "MAGIKYLE"),
    134: ("The Vagabond", {"1", "2", "4"}, "Nazz"),
    60: ("Strings", {"2", "3", "4"}, "MAGIKYLE"),
}
for cid, (name, tiers, creator) in EXIST.items():
    row = rows[cid]
    ok(
        content.CHARACTERS[cid]["name"] == name and set(row["tier_decks"]) == tiers,
        f"{name} tiers {sorted(tiers)}",
    )
    ok(creator in row["source"], f"{name} credits {creator}")
    for t, dk in row["tier_decks"].items():
        if dk in index:
            ok(f"data/decks/{index[dk]}.ydk" in files, f"{name} T{t} synced")
for cid in (134, 60):
    ok(
        rows[cid]["tier"] == 4
        and tier4[str(cid)]["deck"] == f"opponent-{cid}-tier-4"
        and cid in content.eligible_opponents(9, 1),
        f"{cid} in Endless",
    )
ok(
    content.opponent_record(7, 213)["main"].count(4031928) == 3,
    "Ryou Bakura T3 keeps 3 Change of Heart (limit_exceptions)",
)
ok(
    content.opponent_record(4, 89)["main"] != content.opponent_record(1, 89)["main"],
    "Duke Devlin T2 differs from his T1",
)
print(
    f"PASS cpu-decks forum, the rest: 17 new opponents 217-233, 4 decks for existing duelists ({checks} checks)"
)
