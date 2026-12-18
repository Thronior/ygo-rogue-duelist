"""Opponents the user placed on 2026-11-30 ("use these images for their respective duelists and add them to the game. Keep
the T2 fish deck attached to vagabond"): Animal March 138 (Tier 1), The Chef 139 (Tier 2), Mushroom Man 140 (Tier 3: its
deck sim is above 50% against Tier 1 and 2), Relinquished 141 and Lava Golem 142, each with its submitted deck, the user's
picture as portrait and a signature-card background; The Vagabond 134 gets Nazz's stronger Fish Force as Tier 2.
Identities 135-137 are fallen Collectors, so the new ones start at 138.
2026-12-01 (user: "for the decks that were too strong for T3, just put them in T4"): Relinquished and Lava Golem are Tier 4
(Endless) only; Araw's Pacman deck is Shadi's Tier 4 deck (new opponent identity 143, as PaniK has 97), Zorc Turbo is Zorc
Necrophades' and Kyky's Skill Drain list Sergei Ivanoff's. Bandit Keith already has a Tier 4 deck (one per character), so
the Hex Sealed Gatling Dragon deck is not placed."""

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
STAGE = {1: 1, 2: 4, 3: 7, 4: 9}
loop = lambda tier: 1 if tier == 4 else 0
# id, name, tier, deck file, background, (card id, copies) that marks the submitted list, main size, extra size
NEW = [
    (138, "Animal March", 1, "animal-march-tier-1", 45, (1689516, 3), 48, 0),
    (139, "The Chef", 2, "the-chef-tier-2", 46, (30243636, 3), 40, 0),
    (140, "Mushroom Man", 3, "mushroom-man-tier-3", 47, (93900406, 3), 40, 0),
    (141, "Relinquished", 4, "relinquished-tier-4", 48, (64631466, 3), 40, 3),
    (142, "Lava Golem", 4, "lava-golem-tier-4", 49, (102380, 3), 44, 0),
]
ok(
    all(content.CHARACTERS[i].get("ultimate_collector") for i in (135, 136, 137)),
    "135-137 stay fallen Collectors",
)
for cid, name, tier, deck, bg, (card, copies), main, extra in NEW:
    row, char = rows[cid], content.CHARACTERS[cid]
    key = f"opponent-{cid}-tier-{tier}"
    ok(
        char["name"] == name
        and char["tier"] == tier
        and char.get("opponent_only")
        and not char.get("ultimate_collector"),
        f"{name} is identity {cid}, Tier {tier}",
    )
    ok(
        row["deck"] == key
        and row["tier_decks"] == {str(tier): key}
        and index[key] == deck,
        f"{name} deck index",
    )
    ok(row.get("reward_pack") and char.get("pack"), f"{name} has a reward pack")
    for t in (1, 2, 3, 4):
        ok(
            (cid in content.eligible_opponents(STAGE[t], loop(t))) == (t == tier),
            f"{name} only in Tier {tier} duels",
        )
    record = content.opponent_record(STAGE[tier], cid, loop(tier))
    ok(
        len(record["main"]) == main and len(record["extra"]) == extra,
        f"{name}: {main} main / {extra} extra",
    )
    ok(record["main"].count(card) == copies, f"{name} plays the submitted list")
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
        image.size == (804, 804) and image.mode == "RGBA",
        f"{name} portrait is an 804px transparent square",
    )
    ok(
        image.getpixel((0, 0))[3] == 0 or name == "The Chef",
        f"{name} portrait background is transparent",
    )
ok(
    rows[140]["limit_exceptions"]
    == {"Sangan": 3, "Swords of Revealing Light": 3, "Call of the Haunted": 3},
    "Mushroom Man keeps its 3 Sangan / Swords / Call of the Haunted",
)
ok(
    rows[141]["limit_exceptions"] == {"Upstart Goblin": 2},
    "Relinquished keeps its 2 Upstart Goblin",
)

tier4 = json.loads((ROOT / "data/tier4-decks.json").read_text(encoding="utf8"))
for cid in (141, 142):
    ok(
        tier4[str(cid)]["deck"] == f"opponent-{cid}-tier-4",
        f"{cid} is in the Endless pool",
    )
# Tier 4 decks for existing characters: id, deck file, (card, copies) of the submitted list, lower tiers kept
for cid, deck, (card, copies), kept in (
    (143, "shadi-tier-4", (2326738, 3), set()),
    (59, "zorc-necrophades-tier-4", (97642679, 3), {"2", "3"}),
    (123, "sergei-ivanoff-tier-4", (73698349, 3), {"2", "3"}),
):  # Tier 3 added 2026-12-08 (test_new_opponents_dec8.py)
    row = rows[cid]
    ok(
        row["tier"] == 4
        and row["tier_decks"]["4"] == f"opponent-{cid}-tier-4"
        and index[f"opponent-{cid}-tier-4"] == deck,
        f"{cid} Tier 4 deck {deck}",
    )
    ok(set(row["tier_decks"]) == kept | {"4"}, f"{cid} keeps its other tiers")
    ok(
        tier4[str(cid)]["deck"] == f"opponent-{cid}-tier-4"
        and cid in content.eligible_opponents(9, 1),
        f"{cid} in the Endless pool",
    )
    record = content.opponent_record(9, cid, 1)
    ok(
        len(record["main"]) == 40 and record["main"].count(card) == copies,
        f"{cid} plays the submitted Tier 4 list",
    )
ok(
    content.CHARACTERS[143]["name"] == "Shadi"
    and content.CHARACTERS[143]["sprite"] == content.CHARACTERS[32]["sprite"],
    "Shadi opponent uses his portrait",
)
ok(
    143 not in [i for s in (1, 4, 7) for i in content.eligible_opponents(s)],
    "Shadi only in Endless",
)
# User, 2026-12-01: "add gatling hex" -> Araw's Hex Sealed Gatling Dragon replaces Goat 777 machines! as Bandit Keith's T4.
keith = content.opponent_record(9, 4, 1)
ok(
    tier4["4"]["deck"] == "opponent-4-tier-4"
    and keith["title"] == "Hex Sealed Gatling Dragon"
    and keith["main"].count(52101615) == 3,
    "Bandit Keith's Tier 4 deck is Gatling Hex",
)
ok(
    59 in content.eligible_opponents(4)
    and 59 in content.eligible_opponents(7)
    and 123 in content.eligible_opponents(4),
    "Zorc and Sergei keep their first-journey tiers",
)

vag = rows[134]
# Dec 15: Nazz's Champion 2003 list added as his Tier 4 (Endless) deck.
ok(
    {k: v for k, v in vag["tier_decks"].items() if k != "4"}
    == {"1": "opponent-134-tier-1", "2": "opponent-134-tier-2"}
    and index["opponent-134-tier-2"] == "the-vagabond-tier-2",
    "The Vagabond has a Tier 2 deck",
)
ok(
    134 in content.eligible_opponents(1)
    and 134 in content.eligible_opponents(4)
    and 134 not in content.eligible_opponents(7),
    "The Vagabond in Tier 1 and 2 duels",
)
t1, t2 = (
    content.opponent_record(1, 134)["main"],
    content.opponent_record(4, 134)["main"],
)
ok(
    t1.count(10992251) == 3 and 10992251 not in t2,
    "Tier 1 is the Gradius deck, Tier 2 has no Gradius",
)
ok(
    len(t2) == 42 and 23771716 in t2 and 17214465 in t2,
    "Tier 2 is Fish Force v2 (42 cards, the fish)",
)

web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))[
    "characters"
]
ok(
    [web[i]["name"] for i in range(138, 144)] == [n[1] for n in NEW] + ["Shadi"],
    "the synced content lists the new opponents",
)
files = (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8")
ok(
    all(
        n in files
        for n in [x[3] for x in NEW]
        + [
            "the-vagabond-tier-2",
            "shadi-tier-4",
            "zorc-necrophades-tier-4",
            "sergei-ivanoff-tier-4",
        ]
    ),
    "the synced campaign files hold the decks",
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    ok(
        "The Chef" in table
        and "Animal March" in table
        and all(rows[n]["theme"] in table for n in [x[0] for x in NEW] + [143]),
        f"{lang} names and themes",
    )
print(
    f"PASS new opponents Nov 30: Animal March, The Chef, Mushroom Man, Relinquished, Lava Golem, The Vagabond Tier 2; Tier 4 Shadi, Zorc, Sergei ({checks} checks)"
)
