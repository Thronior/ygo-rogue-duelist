"""Bounty List objective tracking, payouts, and relic catalogue integration."""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import storage
from content import ART_INFO, ARTIFACTS, PLAYABLE_IDS

assert ARTIFACTS["bounty_list"][0] == "Bounty List"
assert ARTIFACTS["bounty_list"][1] == 50  # Work Dec 8: price 100 -> 50
assert ART_INFO["bounty_list"]["amount"] == 0
assert ART_INFO["bounty_list"]["art"] == "WANTED: Seeker of Sinful Spoils"
custom_art = json.loads(
    (ROOT / "data/relic-custom-art.json").read_text(encoding="utf8")
)
assert (ROOT / "assets/relics" / custom_art["bounty_list"]).is_file()
assert "50–120 coins" in ARTIFACTS["bounty_list"][2]

ritual = next(c for c in g.CARDS if c["data"]["type"] & 0x80 and c["data"]["type"] & 1)
fusion = next(c for c in g.CARDS if c["data"]["type"] & 0x40 and c["data"]["type"] & 1)
assert g.bounty_complete(
    {"id": "ritual_summon"}, [{"kind": "summon", "card": ritual["id"]}], g.BY_ID
)
assert g.bounty_complete(
    {"id": "fusion_summon"}, [{"kind": "summon", "card": fusion["id"]}], g.BY_ID
)
assert not g.bounty_complete(
    {"id": "ritual_summon"}, [{"kind": "summon", "card": fusion["id"]}], g.BY_ID
)
assert g.bounty_complete(
    {"id": "five_monsters"}, [{"kind": "duel_metrics", "peak_monsters": 5}], g.BY_ID
)
assert not g.bounty_complete(
    {"id": "five_monsters"}, [{"kind": "duel_metrics", "peak_monsters": 4}], g.BY_ID
)
assert g.bounty_complete(
    {"id": "eleven_activations"}, [{"kind": "activate"}] * 11, g.BY_ID
)
assert not g.bounty_complete(
    {"id": "eleven_activations"}, [{"kind": "activate"}] * 10, g.BY_ID
)
assert g.bounty_complete(
    {"id": "over_3000_atk"}, [{"kind": "duel_metrics", "peak_attack": 3001}], g.BY_ID
)
assert not g.bounty_complete(
    {"id": "over_3000_atk"}, [{"kind": "duel_metrics", "peak_attack": 3000}], g.BY_ID
)

with tempfile.TemporaryDirectory(prefix="bounty-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()
    profile = storage.profile()
    profile["unlocked"] = list(PLAYABLE_IDS)
    storage.write(base / "profile.json", profile)
    run = g.new_run(0, random.Random(18))
    g.auto_deck(run)
    run["stage"] = "shop"
    run["artifacts"] = ["bounty_list"]
    run["bounty_objective"] = {
        "id": "eleven_activations",
        "title": "Keep the Pressure",
        "description": "Activate at least 11 cards or effects this Duel.",
    }
    g.routes(run, random.Random(2))
    run["opponent"] = run["routes"][0]
    request = g.prepare_duel(run, random.Random(3))
    before = run["gold"]
    shown_reward = run["bounty_objective"]["reward"]
    assert 50 <= shown_reward <= 120
    events = [
        {"kind": "activate", "card": g.BY_NAME["Mystical Space Typhoon"]["id"]}
        for _ in range(11)
    ]
    g.finish_duel(
        run,
        {"protocol": 1, "id": request["id"], "winner": 0, "lp": 7000, "events": events},
        random.Random(4),
    )
    assert run["last_rewards"]["Bounty List"] == shown_reward
    assert run["last_gold"] >= shown_reward and run["gold"] >= before + shown_reward
    assert run["last_bounty"]["completed"] is True
    assert (
        run["bounty_objective"]["id"] != "eleven_activations"
        and 50 <= run["bounty_objective"]["reward"] <= 120
    )

    run2 = g.new_run(1, random.Random(21))
    g.auto_deck(run2)
    run2["stage"] = "shop"
    run2["artifacts"] = ["bounty_list"]
    run2["bounty_objective"] = {
        "id": "over_3000_atk",
        "title": "Heavy Hitter",
        "description": "Control a monster with over 3,000 ATK this Duel.",
    }
    g.routes(run2, random.Random(5))
    run2["opponent"] = run2["routes"][0]
    request = g.prepare_duel(run2, random.Random(6))
    g.finish_duel(
        run2,
        {"protocol": 1, "id": request["id"], "winner": 0, "lp": 7000, "events": []},
        random.Random(7),
    )
    assert (
        "Bounty List" not in run2["last_rewards"]
        and not run2["last_bounty"]["completed"]
    )

    run3 = g.new_run(0, random.Random(31))
    g.auto_deck(run3)
    run3["artifacts"] = ["bounty_list"]
    run3["stage"] = "shop"
    run3.pop("bounty_objective", None)
    g.ensure_bounty(run3, random.Random(32))
    assert run3["bounty_objective"]["id"] in {x["id"] for x in g.bounty_objectives}
    payout = run3["bounty_objective"]["reward"]
    g.ensure_bounty(run3, random.Random(99))
    assert run3["bounty_objective"]["reward"] == payout
    g.ensure_bounty(run3, random.Random(33), force=True)
    assert 50 <= run3["bounty_objective"]["reward"] <= 120
    run3["artifacts"] = []
    g.ensure_bounty(run3)
    assert "bounty_objective" not in run3

# Discord Dec 11 (Tali; user: "Bounty only if possible"): Fusion and Ritual bounties only when the run's cards or a relic
# can make that summon.
import campaign_expansion as ce

named = lambda s: next(c["id"] for c in g.CARDS if c["name"] == s)
base = g.new_run(0, random.Random(31))
can = lambda pool, key, relics=(): ce.bounty_possible(
    dict(base, pool=[named(x) for x in pool], artifacts=list(relics)), key, g.BY_ID
)
assert can(["Polymerization", "Thousand Dragon"], "fusion_summon") and not can(
    ["Thousand Dragon"], "fusion_summon"
)
assert not can(["Polymerization"], "fusion_summon") and can(
    ["Thousand Dragon"], "fusion_summon", ["fusion_time"]
)
assert can(
    ["Black Luster Ritual", "Black Luster Soldier"], "ritual_summon"
) and not can(["Black Luster Soldier"], "ritual_summon")
assert not can(
    ["Zera Ritual", "Black Luster Soldier"], "ritual_summon"
)  # its Ritual Spell names another monster
assert can(
    ["Zera Ritual", "Black Luster Soldier"], "ritual_summon", ["ritual_archive"]
) and can(["Black Luster Soldier"], "ritual_summon", ["silent_rite"])
assert (
    can([], "five_monsters")
    and can([], "eleven_activations")
    and can([], "over_3000_atk")
)
for seed in range(40):
    run4 = dict(
        base,
        pool=[named("Dark Magician"), named("Kuriboh")],
        artifacts=["bounty_list"],
        stage="shop",
    )
    run4.pop("bounty_objective", None)
    g.ensure_bounty(run4, random.Random(seed), force=True)
    assert run4["bounty_objective"]["id"] not in (
        "fusion_summon",
        "ritual_summon",
    ), run4["bounty_objective"]
print(
    "PASS: bounty objectives, stable per-duel random payouts, rerolls, relic metadata and ownership gate"
)
