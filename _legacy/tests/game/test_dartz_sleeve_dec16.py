"""The Seal of Orichalcos (user, Dec 16): "Defeat Dartz as an opponent 5 times" could never unlock, since Dartz is never an
opponent. It now asks for 3 runs won with Dartz ('runsWonWith:34'); runs won before the update come from the run history,
and no run counts twice. Every "Defeat <duelist>" sleeve left names an opponent that really appears.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import content
import sleeve_progress as sp

seal = next(s for s in sp.SLEEVES if s["id"] == "the-seal-of-orichalcos")
assert seal["text"] == "Win 3 runs with Dartz." and seal["rule"] == {
    "kind": "lifetime",
    "key": "runsWonWith:34",
    "min": 3,
}, seal
assert content.CHARACTERS[34]["name"] == "Dartz" and 34 in content.PLAYABLE_IDS

# Every 'beat:<name>' sleeve names someone the game can draw as an opponent (the loop challenge counts as the World
# Champion or Obelisk the Tormentor, character_progression.duel).
pool = (
    set(content.GAME_DECKS)
    | set(content.TIER_EXCLUSIVE_OPPONENTS)
    | set(content.UC_OPPONENTS)
    | set(content.TUTORIAL_OPPONENTS)
)
names = {content.CHARACTERS[i]["name"] for i in pool if i < len(content.CHARACTERS)} | {
    "World Champion",
    "Obelisk the Tormentor",
}
for s in sp.SLEEVES:
    key = s["rule"].get("key", "")
    assert not key.startswith("beat:") or key[5:] in names, (s["id"], key)

# Every translation has the new text and none keeps the old one.
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
    table = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    assert (
        "Win 3 runs with Dartz." in table
        and "Defeat Dartz as an opponent 5 times (across runs)." not in table
    ), lang


def row(hid, loop=0, character=34, result="complete", **extra):
    return dict(id=f"{hid}:{loop}", character=character, result=result, **extra)


# Two Dartz runs won before the update (one went on to a second loop: one run), plus rows that do not count.
history = [
    row("a"),
    row("a", 1),
    row("b"),
    row("c", result="loss"),
    row("d", character=3),
    row("e", secret_challenge="relicless"),
]
profile = {"run_history": list(history)}
rows = {r["id"]: r for r in sp.achievements(profile)}
assert rows["sleeve:the-seal-of-orichalcos"]["value"] == 2, (
    "the Achievements row shows the old wins at once"
)
sp.observe(profile, {"character": 34, "history_id": "f", "stage": "duel"})
assert (
    profile["sleeve_stats"]["runsWonWith:34"] == 2
    and "the-seal-of-orichalcos" not in profile["sleeves_earned"]
)
# A third run won with Dartz unlocks it; observing the same finished run again adds nothing.
run = {"character": 34, "history_id": "f", "stage": "complete"}
sp.observe(profile, run)
sp.observe(profile, run)
assert (
    profile["sleeve_stats"]["runsWonWith:34"] == 3
    and "the-seal-of-orichalcos" in profile["sleeves_earned"]
)

# The finished run is already in the history when the key is first filled: it is counted once.
profile = {"run_history": [row("a"), row("g")]}
run = {"character": 34, "history_id": "g", "stage": "complete"}
sp.observe(profile, run)
assert profile["sleeve_stats"]["runsWonWith:34"] == 2, profile["sleeve_stats"]
# Another duelist's run, a secret challenge and an unfinished run add nothing.
for other in (
    {"character": 3, "history_id": "h", "stage": "complete"},
    {
        "character": 34,
        "history_id": "i",
        "stage": "complete",
        "secret_challenge": "relicless",
    },
    {"character": 34, "history_id": "j", "stage": "duel"},
):
    sp.observe(profile, other)
assert profile["sleeve_stats"]["runsWonWith:34"] == 2
print(
    "PASS Seal of Orichalcos: 3 runs won with Dartz, old wins from the run history, no run counted twice"
)
