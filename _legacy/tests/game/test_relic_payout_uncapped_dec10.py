"""Only duel feats are capped (user, 2026-12-10: "remove the payout caps from relic payouts, only keep the cap for duel
feats payouts"): the lines from duel_rewards.score pay at most 400 together, relic coins come on top of them.
"""

import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import duel_rewards
import storage
from content import PLAYABLE_IDS

(ROOT / "temp").mkdir(exist_ok=True)
real_score = duel_rewards.score
with tempfile.TemporaryDirectory(prefix="paycap-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    run = g.new_run(0, random.Random(7))
    run.update(
        stage="shop",
        round=0,
        gold=0,
        artifacts=["gold_sarcophagus", "bottomless_purse"],
        first_player=0,
        challenge_level=0,
    )
    feats = {"Victory": 30, "Big feat": 300, "Other feat": 250}
    duel_rewards.score = lambda run, events, by_id: (
        dict(feats),
        min(400, sum(feats.values())),
    )
    try:
        tally, total = g.rewards(run, [])
        relics = tally["Pharaoh's Hoard"] + tally["Bottomless Purse"]
        assert relics == 130, tally
        assert tally["Payout cap"] == 400 - 580, tally
        assert total == 400 + relics, (total, tally)
        # Feats under the cap: no cap line, relics still on top.
        feats = {"Victory": 30, "Big feat": 100}
        tally, total = g.rewards(run, [])
        assert "Payout cap" not in tally and total == 130 + relics, (total, tally)
        # Relic coins alone are never capped.
        run["artifacts"] = ["gold_sarcophagus"] * 20
        feats = {"Victory": 30, "Big feat": 390}
        tally, total = g.rewards(run, [])
        hoard = tally["Pharaoh's Hoard"]
        assert tally["Payout cap"] == -20 and total == 400 + hoard and total > 400, (
            total,
            tally,
        )
        # The relics' own limits are gone too (user, 2026-12-10: "Yes, remove those too"): Golden Scale (was max. 90),
        # Golden Grave (was max. 90) and Golden Card Sleeve (was max. 5 times per card).
        feats = {"Victory": 30}
        run.update(
            artifacts=["interest", "cursed_golden_grave", "golden_sleeve"],
            gold=1000,
            golden_cards=[46986414],
        )
        events = [{"kind": "duel_metrics", "grave_monsters": 25}] + [
            {"kind": "summon", "card": 46986414}
        ] * 8
        tally, total = g.rewards(run, events)
        assert tally["Interest"] == 300, tally
        assert tally["Golden Grave"] == 150, tally
        assert tally["Golden Card"] == 80, tally
    finally:
        duel_rewards.score = real_score
print(
    f"PASS payout: duel feats capped at 400, relic coins on top; Golden Scale, Golden Grave and Golden Card Sleeve have no limit"
)
