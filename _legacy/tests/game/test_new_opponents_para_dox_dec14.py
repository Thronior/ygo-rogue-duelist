"""Para and Dox, placed on 2026-12-14 at Tier 2 (user: "the para gate 4 and dox gate 4 decks are for para and dox"):
Araw's Yu-Gi-Oh! Tag Force 1 Gate 4 decks from the cpu-decks forum, as posted. Identities 209 and 210 follow Jafar Shin
(208); the Paradox Brothers (21) stay as they are."""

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
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))
files = (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8")
ok(
    content.CHARACTERS[21]["name"] == "Paradox Brothers"
    and content.CHARACTERS[208]["name"] == "Jafar Shin",
    "Paradox Brothers and Jafar Shin unchanged",
)
# id, name, deck, background card, signature cards and counts
SPEC = (
    (
        209,
        "Para",
        "para",
        57,
        {62340868: 2, 15090429: 2, 34236961: 3, 87910978: 2, 25833572: 1},
    ),
    (
        210,
        "Dox",
        "dox",
        58,
        {98434877: 2, 25955164: 2, 2903036: 2, 92084010: 2, 68005187: 2},
    ),
)
for cid, name, key, slot, signature in SPEC:
    row, char = rows[cid], content.CHARACTERS[cid]
    ok(
        char["name"] == name and char["tier"] == 2 and char.get("opponent_only"),
        f"identity {cid} is {name}, Tier 2",
    )
    ok(
        row["tier_decks"] == {"2": f"opponent-{cid}-tier-2"}
        and index[f"opponent-{cid}-tier-2"] == f"{key}-tier-2",
        f"{name}: one Tier 2 deck",
    )
    ok(
        len(row["reward_themes"]) == 6 and "limit_exceptions" not in row,
        f"{name}: reward themes",
    )
    for stage, wanted in ((1, False), (4, True), (7, False)):
        ok(
            (cid in content.eligible_opponents(stage, 0)) == wanted,
            f"{name} in duels at stage {stage} only if Tier 2",
        )
    record = content.opponent_record(4, cid)
    counts = Counter(record["main"])
    ok(
        len(record["main"]) == 40 and Counter(record["extra"]) == {99551425: 3},
        f"{name}: 40-card main deck, 3 Labyrinth Tank",
    )
    ok(all(counts[c] == n for c, n in signature.items()), f"{name}: the posted list")
    ok(
        row["sprite"] == f"opponents/{key}.png"
        and row["background"] == f"character-backgrounds/{slot}.jpg",
        f"{name}: art paths",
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
        f"{name}: 804px transparent portrait",
    )
    ok(
        web["characters"][cid]["name"] == name
        and str(cid) in web["cpuWatchDecks"]
        and f"{key}-tier-2" in files,
        f"{name}: synced web data",
    )
    for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
        table = json.loads(
            (ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8")
        )
        ok(
            row["theme"] in table
            and (lang in ("de", "es", "fr", "it", "pt") or name in table),
            f"{name}: {lang} theme and name",
        )
print(f"PASS new opponents Para 209 and Dox 210 (Tier 2) ({checks} checks)")
