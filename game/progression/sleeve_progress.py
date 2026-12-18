"""Card-art sleeves (2026-11-12): unlock rules for data/card-sleeves.json.

A duel's 'sleeve_metrics' event (android/web/src/cosmetics/sleeve-metrics.js) gives one-duel feats and per-duel counts. duel() keeps
them on the run; observe() credits the run's counts to the profile with a watermark, so repeated profile updates never
count twice, then adds every sleeve whose rule is met to profile['sleeves_earned']. Sleeves never lock again.
"""

import json
import game_path

SLEEVES = json.loads(
    (game_path.ROOT / "data/card-sleeves.json").read_text(encoding="utf8")
)["sleeves"]
# Per-duel counts from the duel event that add up across runs.
DUEL_TOTALS = (
    "graveSpecials",
    "dragonsByBattle",
    "timeWizardWins",
    "lightBanished",
    "darkBanished",
    "coinsTossed",
    "diceRolled",
    "bounced",
    "flipSummons",
    "directAttacks",
    "spellsRecovered",
    "faceDownDestroyed",
    # Deds' sleeves (2026-11-20).
    "draws",
    "effectDamage",
    "dmSummons",
    "tributeSummons",
    "toExtra",
    "lpPaid",
    "coinKills",
    "flippedDown",
    "oppDiscards",
    "trapsActivated",
    "handLooks",
)
MARKS = ("tutorial", "draft", "solomon")
# "Win N duels while you control a <Type> monster" (lifetime key 'wins:race:<Type>'): the core's race bits.
RACES = {
    "Warrior": 0x1,
    "Zombie": 0x10,
    "Machine": 0x20,
    "Thunder": 0x1000,
    "Reptile": 0x80000,
}
# "Win/Lose N duels against <duelist>" (Deds' second batch, 2026-12-07): the lifetime keys the sleeves ask for.
OPPONENT_KEYS = frozenset(
    s["rule"]["key"]
    for s in SLEEVES
    if s["rule"]["kind"] == "lifetime"
    and s["rule"]["key"].startswith(("oppWin:", "oppLoss:"))
)
# "Win N runs with <duelist>" (lifetime key 'runsWonWith:<character id>', one per finished run). The Seal of Orichalcos
# asked for 5 wins against Dartz, who is never an opponent; it asks for runs won with him instead (user, Dec 16).
RUNS_WON_KEYS = frozenset(
    s["rule"]["key"]
    for s in SLEEVES
    if s["rule"]["kind"] == "lifetime" and s["rule"]["key"].startswith("runsWonWith:")
)


def _met(rule, value):
    if value is None:
        return False
    if "equals" in rule:
        return value == rule["equals"]
    if "min" in rule and not value >= rule["min"]:
        return False
    if "max" in rule and not value <= rule["max"]:
        return False
    return True


def _won_counter(key, m, opponent):
    """Lifetime keys counted once per won duel: 'wins:<what>' (what the winning board or finish was) and
    'beat:<opponent name>' (Deds' sleeves, 2026-11-20)."""
    if key.startswith("beat:"):
        return key[5:] == opponent
    what = key[5:]
    field = m.get("field", [])
    if what.startswith("race:"):
        return bool(int(m.get("fieldRaces", 0) or 0) & RACES.get(what[5:], 0))
    if what.startswith("name:"):
        return what[5:] in field
    if what.startswith("nameHas:"):
        return any(what[8:] in name for name in field)
    return {
        "emptyGrave": m.get("grave") == 0,
        "weakFinish": bool(m.get("weakFinish")),
        "lowFinish": bool(m.get("lowFinish")),
        "bigFinish": bool(m.get("bigFinish")),
        "turns20": int(m.get("turn") or 0) >= 20,
    }.get(what, False)


def _runs_won_with(profile, key):
    """The finished runs with that duelist in the run history (one row per loop, so a set of history ids): the runs won
    before the key existed, since profile['won_as'] only says whether one was won."""
    character = int(key.split(":", 1)[1])
    return {
        str(row.get("id", "")).rsplit(":", 1)[0]
        for row in profile.get("run_history", [])
        if isinstance(row, dict)
        and row.get("character") == character
        and row.get("result") == "complete"
        and not row.get("secret_challenge")
    }


def _run_counters(run, won, boss, opponent):
    """Deds' second batch (2026-12-07), new keys that start at that update: a duel won or lost against an opponent
    ('oppWin:' / 'oppLoss:' + name, only names a sleeve asks for), a boss beaten ('boss1'..'boss3': rounds 2, 5 and 8 of
    every loop) and a run lost before its first boss was beaten ('lostEarly'). The World Champion encore is none of
    them. A lost duel always ends the run (campaign_expansion.finish_duel), so each early loss is one lost run.
    """
    if run.get("encore_active"):
        return
    totals = run.setdefault("sleeve_totals", {})
    key = ("oppWin:" if won else "oppLoss:") + str(opponent)
    if opponent and key in OPPONENT_KEYS:
        totals[key] = totals.get(key, 0) + 1
    round_ = int(run.get("round", 0) or 0)
    if won and boss:
        key = f"boss{min(2, round_ // 3) + 1}"
        totals[key] = totals.get(key, 0) + 1
    if not won and not int(run.get("loop", 0) or 0) and round_ <= 2:
        totals["lostEarly"] = totals.get("lostEarly", 0) + 1


def duel(run, result, won, metrics, cards=(), boss=False, opponent=None):
    _run_counters(run, won, boss, opponent)
    events = result.get("events", [])
    m = next((e for e in events if e.get("kind") == "sleeve_metrics"), None)
    if m is None:
        return
    values = dict(
        m,
        lp=int(result.get("lp", 0)),
        overkill=max(
            [e.get("amount", 0) for e in events if e.get("kind") == "overkill"] or [0]
        ),
    )
    values["stolenFinish"] = int(bool(m.get("stolenFinish")))
    values["tribute3"] = int(bool(m.get("tribute3")))
    # Cute sleeves (2026-11-15). Original ATK only, so boosted monsters never count as weak.
    values["onlyWeakSummons"] = int(
        m.get("summons", 0) > 0 and m.get("maxSummonAtk", 99999) <= 1000
    )
    monsters = [c for c in cards if c["data"]["type"] & 1]
    values["lowLevelDeck"] = int(
        bool(monsters) and all(0 < c.get("level", 0) <= 3 for c in monsters)
    )
    values["weakFinish"] = int(bool(m.get("weakFinish")))
    values["bossNoBattleLoss"] = int(bool(boss) and not m.get("ownBattleDestroyed"))
    values["spellActivated"] = int(bool(m.get("spellActivated")))
    values["zeroAtk"] = int(bool(m.get("zeroAtk")))
    values["dmgFinish"] = int(bool(m.get("dmgFinish")))
    values["fusionDuel"] = int(metrics.get("fusion", 0) or 0)
    values["normalDeck"] = int(
        bool(monsters) and all(c["data"]["type"] & 0x10 for c in monsters)
    )
    run["sleeve_no_damage_streak"] = (
        run.get("sleeve_no_damage_streak", 0) + 1
        if won and not m.get("damageTaken")
        else 0
    )
    feats = set(run.get("sleeve_feats", []))
    for s in SLEEVES:
        rule = s["rule"]
        kind = rule["kind"]
        if kind == "duel" and _met(rule, values.get(rule["key"], 0)):
            feats.add(s["id"])
        elif kind == "win" and won and _met(rule, values.get(rule["key"])):
            feats.add(s["id"])
        elif (
            kind == "win_control"
            and won
            and all(name in m.get("field", []) for name in rule["cards"])
        ):
            feats.add(s["id"])
        elif kind == "streak" and run["sleeve_no_damage_streak"] >= rule["min"]:
            feats.add(s["id"])
    run["sleeve_feats"] = sorted(feats)
    totals = run.setdefault("sleeve_totals", {})
    for key in DUEL_TOTALS:
        totals[key] = totals.get(key, 0) + max(0, int(m.get(key, 0) or 0))
    for key in ("fusion", "ritual"):
        totals[key] = totals.get(key, 0) + int(metrics.get(key, 0) or 0)
    if m.get("trapActivated"):
        run["sleeve_trap_activated"] = True
    if m.get("equipActivated"):
        run["sleeve_equip_activated"] = True
    if won:
        keys = {
            s["rule"].get("key", "") for s in SLEEVES if s["rule"]["kind"] == "lifetime"
        }
        for key in sorted(k for k in keys if k.startswith(("wins:", "beat:"))):
            if _won_counter(key, m, opponent):
                totals[key] = totals.get(key, 0) + 1


def evaluate(profile, run=None):
    """Adds every sleeve whose rule this profile (and run) meets; returns the ids added now."""
    before = set(profile.get("sleeves_earned", []))
    earned = before | set((run or {}).get("sleeve_feats", []))
    # Linked devices share done achievements (progress_sync.py); a card sleeve earned elsewhere counts here too.
    known = {s["id"] for s in SLEEVES}
    earned |= {
        a[7:]
        for a in profile.get("synced_achievements", [])
        if str(a).startswith("sleeve:") and a[7:] in known
    }
    stats = profile.get("sleeve_stats", {})
    marks = set(profile.get("sleeve_marks", []))
    # The "Annoy Grandpa" mark is set when the shopkeeper's secret starts (v0.2.35+). Players who found him before
    # that, or whose mark was lost, still have LVL -1 unlocked or his duel in their history (bug report, 2026-11-24).
    if profile.get("relicless_unlocked") or any(
        isinstance(row, dict) and row.get("secret_challenge") == "relicless"
        for row in profile.get("run_history", [])
    ):
        marks.add("solomon")
    complete = (
        bool(run) and run.get("stage") == "complete" and not run.get("secret_challenge")
    )
    run_flags = {
        "no_traps": complete and not run.get("sleeve_trap_activated"),
        "no_equips": complete and not run.get("sleeve_equip_activated"),
        "tag": complete and run.get("history_mode") == "tag",
        "level_minus_one": complete and run.get("challenge_level") == -1,
        "loop3": bool(run) and int(run.get("loop", 0) or 0) >= 2,
    }
    duelists = len(set(profile.get("won_as", [])))
    level_six = _level_six(profile)
    found = {}
    for s in SLEEVES:
        rule = s["rule"]
        kind = rule["kind"]
        # 'default': unlocked for everyone from the start (Rogue Duelist and Millennium Trials sleeves, user, 2026-11-30).
        if (
            kind == "default"
            or kind == "level6_all"
            and level_six[0] >= level_six[1]
            or kind == "lifetime"
            and stats.get(rule["key"], 0) >= rule["min"]
            or kind == "lifetime_all"
            and all(stats.get(k, 0) >= v for k, v in rule["keys"].items())
            or kind == "duelists"
            and duelists >= rule["min"]
            or kind == "duelists_level"
            and _duelists_at(profile, rule["level"]) >= rule["min"]
            or kind == "mark"
            and rule["key"] in marks
            or kind == "shadow_betting"
            and (profile.get("shadow_betting_stats") or {}).get(rule["key"], 0)
            >= rule["min"]
            or kind == "run"
            and run_flags.get(rule["key"])
            # Mods' sleeves (sleeves.json, 2026-12-09): a mod counter, a number the game keeps, or any achievement.
            or kind == "mod"
            and _number(profile.get("mod:" + rule["key"])) >= rule["min"]
            or kind == "profile"
            and _number(profile.get(rule["key"])) >= rule["min"]
            or kind == "achievement"
            and _achievement_done(profile, rule["id"], found)
        ):
            earned.add(s["id"])
    profile["sleeves_earned"] = sorted(earned)
    return sorted(earned - before)


def observe(profile, run):
    stats = profile.setdefault("sleeve_stats", {})
    credited = run.setdefault("sleeve_credited", {})
    totals = dict(run.get("sleeve_totals", {}))
    totals["coins"] = int(run.get("stats", {}).get("coins_earned", 0) or 0)
    totals["rerolls"] = int(run.get("sleeve_rerolls", 0) or 0)
    totals["relicFusions"] = int(run.get("sleeve_relic_fusions", 0) or 0)
    totals["tagWins"] = int(
        run.get("stage") == "complete"
        and not run.get("secret_challenge")
        and run.get("history_mode") == "tag"
    )
    totals["levelMinusOneWins"] = int(
        run.get("stage") == "complete"
        and not run.get("secret_challenge")
        and run.get("challenge_level") == -1
    )
    # Runs won with a duelist: the first time, the run history fills in the runs won before (a run already in it is
    # marked credited, so it never counts twice); then each finished run adds 1.
    for key in RUNS_WON_KEYS:
        if key not in stats:
            ids = _runs_won_with(profile, key)
            stats[key] = len(ids)
            if str(run.get("history_id")) in ids:
                credited[key] = 1
    key = f"runsWonWith:{run.get('character')}"
    if (
        key in RUNS_WON_KEYS
        and run.get("stage") == "complete"
        and not run.get("secret_challenge")
    ):
        totals[key] = 1
    for key, value in totals.items():
        delta = value - credited.get(key, 0)
        if delta > 0:
            stats[key] = stats.get(key, 0) + delta
            credited[key] = value
    added = evaluate(profile, run)
    if added:
        run["sleeves_new"] = sorted(set(run.get("sleeves_new", [])) | set(added))


def mark(profile, key):
    """The tutorial and Draft Duel wins happen outside a run; the client reports them."""
    if key not in MARKS:
        raise ValueError("Unknown sleeve mark.")
    profile["sleeve_marks"] = sorted(set(profile.get("sleeve_marks", [])) | {key})
    return evaluate(profile)


def shadow_betting(profile, stats):
    """Shadow Betting's own save lives on the client (idle-bets-model.js); it reports its totals here. 'lifetime' is the
    money earned across every Shadow Betting run, regresses included (the Solid Gold sleeve, user, 2026-12-01: "making
    100T"). A save that used the debug Infinite money option never reports. Totals only ever rise, so a reset or an
    older linked save never takes a sleeve back."""
    if not isinstance(stats, dict):
        raise ValueError("Bad Shadow Betting stats.")
    kept = profile.setdefault("shadow_betting_stats", {})
    for key in ("lifetime",):
        value = stats.get(key)
        if (
            isinstance(value, (int, float))
            and not isinstance(value, bool)
            and 0 <= value < 1e300
        ):
            kept[key] = max(kept.get(key, 0), value)
    return evaluate(profile)


def _level_six(profile):
    """(duelists with a Challenge Level 6 win, playable duelists): the Rainbow sleeve needs every one."""
    from content import PLAYABLE_IDS

    levels = profile.get("character_levels", {})
    return sum(int(levels.get(str(i), -1)) >= 6 for i in PLAYABLE_IDS), len(
        PLAYABLE_IDS
    )


def _duelists_at(profile, level):
    """Playable duelists with a run won on this Challenge Level or higher (the second Dark Paladin sleeve)."""
    from content import PLAYABLE_IDS

    levels = profile.get("character_levels", {})
    return sum(int(levels.get(str(i), -1)) >= level for i in PLAYABLE_IDS)


def _slug(name):
    import re
    import unicodedata

    return re.sub(
        r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", str(name).lower())
    ).strip("-")


def _number(value):
    """A profile value as a number: lists (won_as...) count their entries."""
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, (list, tuple, set, dict)):
        return len(value)
    return 0


def _achievement_done(profile, aid, found):
    """A mod sleeve's "achievement" rule: a mod achievement (its own id, or mod:<mod>:<id>) or one of the game's
    (character:<i>, sleeve:<id>...). found caches the rows for one evaluate()."""
    if "mod" not in found:
        import mod_hooks

        found["mod"] = {r["id"]: r for r in mod_hooks.achievements(profile)}
    rows = found["mod"]
    row = rows.get(aid) or next(
        (r for i, r in rows.items() if i.endswith(":" + aid)), None
    )
    if row is None and ":" in aid:
        if "game" not in found:
            import achievement_model

            found["game"] = {r["id"]: r for r in achievement_model.entries(profile)}
        row = found["game"].get(aid)
    return bool(row and row.get("done"))


CUMULATIVE = (
    "lifetime",
    "lifetime_all",
    "duelists",
    "duelists_level",
    "level6_all",
    "mod",
    "profile",
)


def achievements(profile):
    """Every sleeve as an Achievements row (Collection › Achievements): duelist sleeves, then the card-art ones."""
    from content import CHARACTERS, PLAYABLE_IDS

    earned = set(profile.get("sleeves_earned", []))
    stats = profile.get("sleeve_stats", {})
    levels = profile.get("character_levels", {})
    rows = []
    for i in PLAYABLE_IDS:
        name = CHARACTERS[i]["name"]
        done = int(levels.get(str(i), -1)) >= 6
        rows.append(
            dict(
                id=f"sleeve:{i}",
                name=name,
                reward="Card sleeve",
                description=f"Win a run on Challenge Level 6 with {name} to unlock this sleeve.",
                value=int(done),
                target=1,
                done=done,
                cumulative=False,
                image=f"sleeves/{_slug(name)}.jpg",
            )
        )
    duelists = len(set(profile.get("won_as", [])))
    for s in SLEEVES:
        rule = s["rule"]
        kind = rule["kind"]
        # A sleeve everyone starts with is not an achievement.
        if kind == "default":
            continue
        if kind == "lifetime":
            value, target = stats.get(rule["key"], 0), rule["min"]
            if rule["key"] in RUNS_WON_KEYS and rule["key"] not in stats:
                value = len(_runs_won_with(profile, rule["key"]))
        elif kind == "lifetime_all":
            value, target = (
                sum(min(stats.get(k, 0), v) for k, v in rule["keys"].items()),
                sum(rule["keys"].values()),
            )
        elif kind == "duelists":
            value, target = duelists, rule["min"]
        elif kind == "level6_all":
            value, target = _level_six(profile)
        elif kind == "duelists_level":
            value, target = _duelists_at(profile, rule["level"]), rule["min"]
        elif kind == "mod":
            value, target = _number(profile.get("mod:" + rule["key"])), rule["min"]
        elif kind == "profile":
            value, target = _number(profile.get(rule["key"])), rule["min"]
        else:
            value, target = int(s["id"] in earned), 1
        done = s["id"] in earned or kind in CUMULATIVE and value >= target
        rows.append(
            dict(
                id="sleeve:" + s["id"],
                name=s["art"],
                reward="Card sleeve",
                description=s["text"],
                value=target if done else min(value, target),
                target=target,
                done=done,
                cumulative=kind in CUMULATIVE,
                image=(
                    str(s["image"])[7:]
                    if str(s.get("image", "")).startswith("assets/")
                    else f"sleeves/cards/{s['id']}.jpg"
                ),
            )
        )
    return rows
