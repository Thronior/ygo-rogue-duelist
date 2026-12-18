"""Player reports, 2026-11-29 (c), game rules side (client side: android/test_discord_nov29c.mjs):
1. Dueling Engine's deck stays its current fixed deck through the shop (Eriko), so the read-only view has it to show.
2. Notch Space (Hambone) is a saved Display setting, on by default.
3. Shadow Betting unlocks on losing the first duel of any run: Copycat's Tier 1 opener counts too (Voidmaster94), and
   the achievement hint no longer names "the weakest opponent"."""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))  # tools/ helpers (source_text, ...)
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "android"))
import achievement_model
import campaign as g
import content
import storage
from content import PLAYABLE_IDS

(ROOT / "temp").mkdir(exist_ok=True)
COPYCAT = next(i for i, c in enumerate(content.CHARACTERS) if c.get("copycat"))
ENGINE = next(i for i, c in enumerate(content.CHARACTERS) if c.get("engine_deck"))


def lose_first(character, **extra):
    """Starts a run, picks the first offered opponent and loses that duel."""
    run = g.new_run(character, random.Random(7))
    run.update(extra)
    if not run.get("routes"):
        g.routes(run, random.Random(8))
    run["opponent"] = run["routes"][0]
    g.copy_deck(run, random.Random(9))
    run.update(
        stage="duel",
        duel={"id": "nov29c", "enemy_deck": [g.BY_NAME["Battle Ox"]["id"]] * 40},
        lp=1,
    )
    g.finish_duel(
        run,
        {"protocol": 1, "id": "nov29c", "winner": 1, "lp": 0, "events": []},
        random.Random(5),
    )
    return run


with tempfile.TemporaryDirectory(prefix="discord-nov29c-", dir=ROOT / "temp") as tmp:
    base = Path(tmp)
    storage.ROOT = base
    g.SAVE = base / "run.json"
    g.RUNTIME = base / "runtime"
    g.RUNTIME.mkdir()

    def reset():
        p = storage.profile()
        p["unlocked"] = list(PLAYABLE_IDS)
        p.pop("shadow_betting_unlocked", None)
        storage.write(base / "profile.json", p)

    # 3. Solo Copycat: its first duel uses a Tier 1 deck, not a tutorial one (the old rule's deck_round(run)==0 test refused
    # it), and losing it now unlocks the minigame.
    reset()
    run = lose_first(COPYCAT)
    assert content.deck_round(run) == 1 and run["timeline"][-1]["duel"] == 1, run[
        "timeline"
    ]
    assert run["stage"] == "gameover" and storage.profile().get(
        "shadow_betting_unlocked"
    ), run["stage"]
    assert achievement_model.SHADOW_BETTING in run.get("content_unlocks_earned", [])
    # Any other loadout's first duel still counts.
    for character in (0, ENGINE):
        reset()
        run = lose_first(character)
        assert run["stage"] == "gameover" and storage.profile().get(
            "shadow_betting_unlocked"
        ), character
    # Tag runs count (history_mode marks them); a secret challenge, a later duel or a later journey don't.
    assert achievement_model.opening_duel_loss(
        dict(
            stage="gameover",
            round=0,
            history_mode="tag",
            timeline=[dict(duel=1, won=False, opponent=900)],
        ),
        False,
    )
    assert not achievement_model.opening_duel_loss(
        dict(
            stage="gameover",
            round=0,
            secret_challenge="relicless",
            timeline=[dict(duel=1, won=False)],
        ),
        False,
    )
    assert not achievement_model.opening_duel_loss(
        dict(stage="gameover", round=1, timeline=[dict(duel=2, won=False)]), False
    )
    assert not achievement_model.opening_duel_loss(
        dict(stage="gameover", round=0, loop=1, timeline=[dict(duel=1, won=False)]),
        False,
    )
    assert not achievement_model.opening_duel_loss(
        dict(stage="shop", round=0, timeline=[dict(duel=1, won=True)]), True
    )
    # Unlocked once: a second first-duel loss does not list it again.
    run = lose_first(COPYCAT)
    assert achievement_model.SHADOW_BETTING not in run.get("content_unlocks_earned", [])

    # The hint is still a riddle, fits every first duel, and is translated in every language.
    row = next(
        r
        for r in achievement_model.entries(storage.profile())
        if r["id"] == achievement_model.SHADOW_BETTING
    )
    assert (
        row["description"] == "Fall at the very first hurdle."
        and "weakest" not in row["description"]
        and "first duel" not in row["description"].lower()
    )
    new_strings = (
        row["description"],
        "Notch Space",
        "Keep buttons clear of a phone notch or camera cutout.",
    )
    for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
        for bundle in (
            ROOT / f"data/i18n/ui/{lang}.json",
            ROOT / f"android/web/i18n/{lang}.json",
        ):
            text = bundle.read_text(encoding="utf8")
            for key in new_strings:
                assert json.dumps(key, ensure_ascii=False)[1:-1] in text, (bundle, key)

    # 2. Notch Space: on unless saved off; any saved value round-trips as a bool.
    assert storage.settings()["notchSpace"] is True
    storage.write(base / "settings.json", dict(notchSpace=False))
    assert storage.settings()["notchSpace"] is False
    storage.write(base / "settings.json", dict(notchSpace=True))
    assert storage.settings()["notchSpace"] is True

    # 1. Dueling Engine: the run's fixed deck is the whole pool, and the read-only view cannot change it.
    reset()
    run = g.new_run(ENGINE, random.Random(3))
    run["stage"] = "shop"
    assert (
        content.fixed_deck(run)
        and run["pool"]
        and run["selected"] == list(range(len(run["pool"])))
    ), "the whole fixed deck is selected"
    from source_text import has

    assert has(
        (ROOT / "android/mobile_backend.py").read_text(encoding="utf8"),
        "if content.fixed_deck(run):raise ValueError('The Dueling Engine uses a fixed deck",
    ), "the backend refuses deck edits"
print("discord nov29c: ok")
