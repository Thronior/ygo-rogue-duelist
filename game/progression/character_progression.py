"""Shared unlock observations; reads results without modifying duel gameplay."""

from collections import Counter

import duel_rewards


def observe(profile, run):
    profile["packs_variety"] = max(
        profile.get("packs_variety", 0), len(set(run.get("bought_pack_ids", [])))
    )
    profile["relic_variety"] = max(
        profile.get("relic_variety", 0), len(set(run.get("artifacts", [])))
    )
    # Per-run watermark makes repeated saves/profile refreshes idempotent.
    purchased = run.get("singles_bought", 0)
    profile["singles_bought"] = profile.get("singles_bought", 0) + max(
        0, purchased - run.get("credited_singles", 0)
    )
    run["credited_singles"] = purchased
    for key in run.get("character_challenges", []):
        profile[key] = 1
    if run.get("secret_challenge") and run.get("encore_won"):
        profile[
            (
                "relicless_unlocked"
                if run.get("secret_challenge") == "relicless"
                else "gallery_unlocked"
            )
        ] = True
    if (
        not run.get("secret_challenge")
        and run.get("stage") == "complete"
        and not run.get("card_purchases", run.get("purchased", 0))
    ):
        profile["frugal_run"] = 1
    if (
        not run.get("secret_challenge")
        and run.get("stage") == "complete"
        and not run.get("relics_bought", 0)
    ):
        profile["relicless_shop"] = 1
    import sleeve_progress

    sleeve_progress.observe(profile, run)
    # Duke Devlin unlock (2026-11-13): roll 10 dice and toss 10 coins across all duels; progress shows the smaller count.
    stats = profile.get("sleeve_stats", {})
    profile["dice_and_coins"] = min(
        int(stats.get("diceRolled", 0)), int(stats.get("coinsTossed", 0))
    )


def _conditions(run, cards, result, metrics, boss):
    """The one-duel duelist unlocks ("Win a duel with..."); two_rituals counts in a lost duel too."""
    return {
        "six_attributes": {"LIGHT", "DARK", "FIRE", "WATER", "WIND", "EARTH"}
        <= set(c.get("attribute") for c in cards if c["data"]["type"] & 1),
        "tribute_roster": sum(
            c.get("level", 0) >= 5 and bool(c["data"]["type"] & 1) for c in cards
        )
        >= 6,
        "ten_thousand_lp": result["lp"] >= 10000,
        "singleton_win": bool(cards) and len({c["id"] for c in cards}) == len(cards),
        "clutch_boss": boss and 0 < result["lp"] <= 500,
        "two_rituals": metrics["ritual"] >= 2,
        "five_banished": any(
            e.get("kind") == "duel_metrics" and e.get("banished_count", 0) >= 5
            for e in result.get("events", [])
        ),
        "fusion_win": metrics["fusion"] > 0,
        "sixty_win": len(cards) == 60,
        "normal_win": bool(cards) and all(c["data"]["type"] & 1 for c in cards),
        "champion_win": bool(run.get("encore_active")),
    }


def duel(game, run, result, won, boss):
    cards = [game.BY_ID[c] for c in game.deck(run) if not game.is_extra(c)]
    metrics = duel_rewards.metrics(run, result.get("events", []), game.BY_ID)
    conditions = _conditions(run, cards, result, metrics, boss)
    import sleeve_progress

    # Who was beaten, for the 'Defeat <duelist> 5 times' sleeves (2026-11-20); the loop challenge is the World Champion
    # on loop 0 and Obelisk after that.
    if run.get("encore_active") and not run.get("secret_challenge"):
        opponent = (
            "World Champion"
            if not run.get("encore_opponent")
            else "Obelisk the Tormentor"
        )
    else:
        index = (run.get("duel") or {}).get("opponent", run.get("opponent"))
        opponent = (
            game.CHARACTERS[index]["name"]
            if isinstance(index, int) and 0 <= index < len(game.CHARACTERS)
            else None
        )
    sleeve_progress.duel(
        run, result, won, metrics, cards=cards, boss=boss, opponent=opponent
    )
    run["character_challenges"] = sorted(
        set(run.get("character_challenges", []))
        | {k for k, v in conditions.items() if v and (won or k == "two_rituals")}
    )


def free_tournament_duel(game, profile, value):
    """A Free Duels tournament duel the player played (user, Dec 14: "make it so that tournament mode unlocks achievements";
    android/web/mobile.js finishSandbox). It counts like a run's duel for every per-duel achievement: the "Win a duel
    with..." duelist unlocks (_conditions), Duke Devlin's dice and coins, and each card sleeve's one-duel feats and per-duel
    counts (sleeve_progress.duel). It is no run, so the run ones stay out: bosses, the World Champion, run wins and
    Challenge Levels, the no-damage streak (one duel each time), "a run lost before its first boss" (lostEarly) and run-end
    sleeves. Hidden coin feats are not touched (they come from a run's duel rewards). Watched CPU duels, ordinary Free
    Duels and profiles in cheat mode never get here or count. Returns the achievements completed now; new ones also go to
    the profile's notices, like a run's."""
    import achievement_model
    import content
    import sleeve_progress

    if profile.get("cheat_mode"):
        return dict(counted=False, completed=[])
    value = value if isinstance(value, dict) else {}
    previous = {x["id"] for x in achievement_model.entries(profile) if x["done"]}
    won = value.get("won") is True
    events = [e for e in value.get("events") or [] if isinstance(e, dict)][:5000]
    lp = value.get("lp")
    result = dict(
        lp=(
            max(0, int(lp))
            if isinstance(lp, (int, float)) and not isinstance(lp, bool)
            else 0
        ),
        events=events,
    )
    main = [
        c
        for c in value.get("main") or []
        if isinstance(c, int) and c in game.BY_ID and not game.is_extra(c)
    ][:200]
    cards = [game.BY_ID[c] for c in main]
    index = value.get("opponent")
    opponent = (
        game.CHARACTERS[index]["name"]
        if isinstance(index, int)
        and not isinstance(index, bool)
        and 0 <= index < len(game.CHARACTERS)
        else None
    )
    # A stand-in run for this one duel: its counts are credited once (observe's watermark starts at zero), then dropped.
    run = dict(stage="free-tournament", round=0, loop=0, artifacts=[], lp=result["lp"])
    metrics = duel_rewards.metrics(run, events, game.BY_ID)
    sleeve_progress.duel(
        run, result, won, metrics, cards=cards, boss=False, opponent=opponent
    )
    run.get("sleeve_totals", {}).pop("lostEarly", None)
    run["sleeve_no_damage_streak"] = 0
    run["character_challenges"] = sorted(
        k
        for k, v in _conditions(run, cards, result, metrics, False).items()
        if v and (won or k == "two_rituals")
    )
    observe(profile, run)
    unlocked = set(profile.get("unlocked", [])) | {0, 1}
    for i in content.PLAYABLE_IDS[2:]:
        metric, target = game.unlock_rule(i)
        have = (
            (int(metric.split(":")[1]) in profile.get("won_as", []))
            if metric.startswith("won_as:")
            else profile.get(metric, 0)
        )
        if have >= target:
            unlocked.add(i)
    profile["unlocked"] = sorted(unlocked)
    completed = [
        dict(id=x["id"], name=x["name"], reward=x["reward"])
        for x in achievement_model.entries(profile)
        if x["done"] and x["id"] not in previous and not x["id"].startswith("sleeve:")
    ]
    profile.setdefault("achievement_notices", []).extend(completed)
    return dict(counted=True, completed=completed, sleeves=run.get("sleeves_new", []))
