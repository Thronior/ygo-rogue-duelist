"""Duke Devlin (89) gets a Tier 1 deck on 2026-12-15 (user: "Yes, add all five"): v2 of Ago's T2 list from the cpu-decks
forum review (54% vs T1). His Tier 3 deck (Dragunfire's) stays."""

import json
import sys
from collections import Counter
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


row = {
    r["character"]: r
    for r in json.loads(
        (ROOT / "data/tier-exclusive-opponents.json").read_text(encoding="utf8")
    )["opponents"]
}[89]
index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
ok(content.CHARACTERS[89]["name"] == "Duke Devlin", "identity 89 is still Duke Devlin")
ok(
    {k: v for k, v in row["tier_decks"].items() if k != "2"}
    == {"1": "opponent-89-tier-1", "3": "opponent-89-tier-3"},
    "Tier 1 deck added, Tier 3 kept (Tier 2 added later on Dec 15)",
)
ok(
    index["opponent-89-tier-1"] == "duke-devlin-tier-1"
    and index["opponent-89-tier-3"] == "duke-devlin-tier-3",
    "deck index",
)
ok("Ago" in row["source"] and "Dragunfire" in row["source"], "both creators credited")
for stage, wanted in ((1, True), (7, True)):
    ok((89 in content.eligible_opponents(stage, 0)) == wanted, f"stage {stage}")
t1 = content.opponent_record(1, 89)
t3 = content.opponent_record(7, 89)
c = Counter(t1["main"])
ok(
    len(t1["main"]) == 40
    and c[10992251] == 3
    and c[14291024] == 3
    and c[46303688] == 3
    and c[7359741] == 3,
    "Tier 1: Gradius, Gradius' Option, Roulette Barrel, Mechanicalchaser x3",
)
ok(
    t1["main"] != t3["main"] and len(t3["main"]) == 40,
    "Tier 3 deck unchanged and different",
)
web = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))
ok(
    web["cpuWatchDecks"]["89"]
    and "duke-devlin-tier-1"
    in (ROOT / "android/web/campaign-files.json").read_text(encoding="utf8"),
    "synced",
)
print(f"PASS Duke Devlin Tier 1 deck ({checks} checks)")
