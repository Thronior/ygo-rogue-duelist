"""Opponents placed on 2026-12-08 from the Discord decks reviewed that day. The user: "Check which tier each deck would
belong to (from T1 to T3); if the winrate is too high on T3 put the decks into T4", new duelists with placeholder art
until the user's pictures. Every deck sits at the tier its deck sim rated (closest to 50% within 40-60%; above 60% vs
Tier 3 = Tier 4; below 40% vs Tier 1 = Tier 1), not the tier it was submitted for:
Dandylion 162 (Tier 3), Cats Chasing a Bird 163 (Tier 2), D.D. Warrior Lady 164 (Tier 3), The Creator 165 (Tier 4 only, AngelSad's
list) and Sergei Ivanoff's new Tier 3 deck (Xaddgx's "Endless (Nerfed for T3)"). Identities 147-160 are fallen
Collectors, so the new ones start at 161. Identity 161 is retired (2026-12-15): an empty slot with no name, picture
or decks, so 162-165 stay append-only."""

import json
import re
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
tier4 = json.loads((ROOT / "data/tier4-decks.json").read_text(encoding="utf8"))
STAGE = {1: 1, 2: 4, 3: 7, 4: 9}
loop = lambda tier: 1 if tier == 4 else 0
# id, name, {tier: (deck file, {card: copies} spot checks, main, extra)}, background slot
NEW = [
    (
        162,
        "Dandylion",
        {
            3: (
                "dandylion-tier-3",
                {15341821: 3, 5973663: 3, 46411259: 3, 63519819: 3},
                40,
                3,
            )
        },
        52,
    ),
    (
        163,
        "Cats Chasing a Bird",
        {
            2: (
                "cats-chasing-a-bird-tier-2",
                {14878871: 3, 85602018: 3, 48179391: 2, 61441708: 2},
                40,
                0,
            )
        },
        53,
    ),
    (
        164,
        "D.D. Warrior Lady",
        {
            3: (
                "dd-warrior-lady-tier-3",
                {7572887: 3, 75500286: 3, 68073522: 3, 9748752: 2},
                40,
                0,
            )
        },
        54,
    ),
    (
        165,
        "The Creator",
        {
            4: (
                "the-creator-tier-4",
                {61505339: 2, 97093037: 3, 14087893: 3, 51632798: 2},
                40,
                11,
            )
        },
        55,
    ),
]
collectors = {
    r["opponent_id"]
    for r in json.loads(
        (ROOT / "data/fallen-collectors.json").read_text(encoding="utf8")
    )["opponents"]
}
ok(
    set(range(147, 161)) <= collectors and not set(range(161, 166)) & collectors,
    "147-160 are fallen Collectors, 161-165 are free of them",
)
ok(
    len(content.CHARACTERS) >= 166
    and not set(range(161, 166)) & set(content.UC_OPPONENTS),
    "identities 161-165 are these opponents",
)
# 161: a retired, empty identity (2026-12-15).
sh = rows[161]
ok(
    sh.get("retired")
    and content.CHARACTERS[161].get("retired")
    and not sh["name"]
    and not sh["sprite"]
    and sh["tier_decks"] == {}
    and not sh["deck"],
    "161 is retired: no name, picture or decks",
)
ok(
    all(161 not in content.eligible_opponents(STAGE[t], loop(t)) for t in (1, 2, 3, 4))
    and "161" not in tier4,
    "161 is in no duel tier",
)
ok(
    not any(k.startswith("opponent-161-") for k in index),
    "no deck index entries for 161",
)
placeholder = None
for cid, name, decks, bg in NEW:
    row, char = rows[cid], content.CHARACTERS[cid]
    tiers = sorted(decks)
    main_tier = 4 if 4 in decks else tiers[0]
    ok(
        char["name"] == name
        and char["tier"] == main_tier
        and char.get("opponent_only")
        and not char.get("ultimate_collector"),
        f"{name} is identity {cid}, Tier {main_tier}",
    )
    ok(
        row["tier_decks"] == {str(t): f"opponent-{cid}-tier-{t}" for t in tiers}
        and row["deck"] == f"opponent-{cid}-tier-{main_tier}",
        f"{name} tier decks",
    )
    ok(
        row["reward_pack"] == "WC4-23"
        and char["pack"] == "WC4-23"
        and len(row["reward_themes"]) == 6,
        f"{name} reward pack and themes",
    )
    ok("limit_exceptions" not in row, f"{name} lists are inside the game limits")
    for t in (1, 2, 3, 4):
        ok(
            (cid in content.eligible_opponents(STAGE[t], loop(t))) == (t in decks),
            f"{name} in Tier {t} duels only if it has a Tier {t} deck",
        )
    ok((str(cid) in tier4) == (4 in decks), f"{name} Endless pool entry")
    for t, (deck, marks, main, extra) in decks.items():
        ok(
            index[f"opponent-{cid}-tier-{t}"] == deck,
            f"{name} Tier {t} deck index -> {deck}",
        )
        record = content.opponent_record(STAGE[t], cid, loop(t))
        ok(
            record["tier"] == t
            and len(record["main"]) == main
            and len(record["extra"]) == extra,
            f"{name} Tier {t}: {main} main / {extra} extra",
        )
        ok(len(record["extra"]) <= 15, f"{name} Tier {t} Extra Deck within 15")
        counts = Counter(record["main"] + record["extra"])
        ok(
            all(counts[c] == n for c, n in marks.items()),
            f"{name} Tier {t} plays the reviewed list",
        )
    ok(
        row["sprite"]
        == f"opponents/{re.sub(r'[^a-z]+', '-', name.lower().replace('.', '')).strip('-')}.png",
        f"{name} portrait path",
    )
    ok(
        row["background"] == f"character-backgrounds/{bg}.jpg",
        f"{name} background {bg}",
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
        f"{name} portrait is an 804px transparent square",
    )
    ok(
        "placeholder" in row["source"],
        f"{name} source says the portrait is a placeholder",
    )
ok(
    tier4["165"]["deck"] == "opponent-165-tier-4"
    and 165 not in [i for s in (1, 4, 7) for i in content.eligible_opponents(s)],
    "The Creator only in Endless",
)
# Sergei Ivanoff keeps his Tier 2 and Tier 4 decks and gains Xaddgx's list at Tier 3.
sergei = rows[123]
ok(
    sergei["tier"] == 4
    and sergei["tier_decks"]
    == {
        "2": "opponent-123-tier-2",
        "3": "opponent-123-tier-3",
        "4": "opponent-123-tier-4",
    },
    "Sergei: Tier 2, 3 and 4 decks",
)
ok(
    index["opponent-123-tier-3"] == "sergei-ivanoff-tier-3"
    and index["opponent-123-tier-4"] == "sergei-ivanoff-tier-4",
    "Sergei deck index",
)
ok(
    all(123 in content.eligible_opponents(STAGE[t], loop(t)) for t in (2, 3, 4))
    and 123 not in content.eligible_opponents(1),
    "Sergei in Tier 2, 3 and Endless duels",
)
s3 = Counter(content.opponent_record(7, 123)["main"])
ok(
    s3[423585] == 3
    and s3[37383714] == 2
    and s3[82732705] == 3
    and s3[73628505] == 2
    and sum(s3.values()) == 40,
    "Sergei Tier 3 is the Summoner Monk / Soul Rope list",
)
ok(
    Counter(content.opponent_record(9, 123, 1)["main"]) != s3,
    "Sergei Tier 4 stays Kyky's list",
)

web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))
ok(
    [web["characters"][i]["name"] for i in range(161, 166)]
    == [""] + [n[1] for n in NEW],
    "the synced content lists the new opponents (161 retired)",
)
ok(
    all(str(i) in web["cpuWatchDecks"] for i in range(162, 166))
    and "161" not in web["cpuWatchDecks"],
    "Watch CPU Duel lists their decks, not 161",
)
files = (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8")
ok(
    all(d[0] in files for n in NEW for d in n[2].values())
    and "sergei-ivanoff-tier-3" in files,
    "the synced campaign files hold the decks",
)
ok("opponent-161-" not in files, "no 161 deck in the synced deck index")
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    ok(
        "Cats Chasing a Bird" in table
        and all(rows[n[0]]["theme"] in table for n in NEW),
        f"{lang} name and themes",
    )
print(
    f"PASS new opponents Dec 8: 161 retired (empty), Dandylion 162 (T3), Cats Chasing a Bird 163 (T2), D.D. Warrior Lady 164 (T3), The Creator 165 (T4), Sergei Ivanoff T3 ({checks} checks)"
)
