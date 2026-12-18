"""Thin mobile transport over the shared campaign rules."""

import json
import random
import re

import achievement_model
import campaign as g
import content
import passives
import random_cards
import storage

run = None
tag_session = None
# What state() last checked the encounter screen's relic previews against (see state()).
preview_check = None


def partial(result=None, persist=False, **patch):
    return json.dumps(
        dict(partial=True, persist=persist, result=result, **patch), ensure_ascii=False
    )


def state():
    # The encounter screen's relic previews follow the shop roll's rules (Chai, Discord 2026-11-29): a relic gained outside
    # a purchase (Relic Picker, victory rewards, fusions, shadow relic choices) leaves its preview, and that opponent gets
    # another relic the shop can still offer. Purchases, locks and banishes already refresh them. The check (a few ms on a
    # desktop) runs only when the relics, locks, banishes or previews changed since the last state.
    global preview_check
    if (
        run
        and run.get("stage") in ("shop", "draft")
        and any(
            v.get("relic")
            for v in (run.get("route_rewards") or {}).values()
            if isinstance(v, dict)
        )
    ):
        key = repr(
            (
                run.get("started_at"),
                run.get("round"),
                run.get("loop"),
                run.get("artifacts"),
                run.get("relic_locks"),
                run.get("relic_banishes"),
                run.get("route_rewards"),
            )
        )
        if key != preview_check:
            import shop_rewards

            if shop_rewards.refresh_route_relics(run, random):
                g.save(run)
            preview_check = repr(
                (
                    run.get("started_at"),
                    run.get("round"),
                    run.get("loop"),
                    run.get("artifacts"),
                    run.get("relic_locks"),
                    run.get("relic_banishes"),
                    run.get("route_rewards"),
                )
            )
    storage.registered_cards()
    storage.register_collection(run)
    cards = storage.registered_cards()
    history = storage.run_history()
    slots = storage.run_slots()
    slot = storage.active_slot()
    profile = storage.profile()
    # Sleeves whose rule the profile already meets (e.g. "win with N duelists" from wins before sleeves existed, or wins
    # merged from a linked device) are granted on load, not only when a run ends (user report, 2026-11-12).
    import sleeve_progress

    if sleeve_progress.evaluate(profile):
        storage.write(storage.ROOT / "profile.json", profile)
    # Mods' deck rules (mod_deck_rules.py) as the deck editor shows them: run['deck_rules'].
    import mod_deck_rules

    mod_deck_rules.attach(run)
    # randomCards changes when the run's randomized cards do; the client then asks for them ('random-cards').
    return dict(
        registeredCards=cards,
        history=history,
        run=run,
        slots=slots,
        activeSlot=slot,
        profile=profile,
        settings=storage.settings(),
        achievements=achievement_model.entries(profile),
        randomCards=random_cards.client_key(run),
    )


# A run save that cannot be loaded no longer stops every start (itch.io, 2026-12-13: a power cut on a duel's reward
# screen, then "Cannot convert undefined or null to object" at "restoring the campaign" on each start). The run's .bak
# copy is tried first; when that fails too, the run is set aside: its text is kept in run-unreadable.json (the newest
# only, as JSON so save exports and cloud saves still validate) and the slot is cleared. The profile, unlocks,
# collection and the other slots are files of their own and stay as they are. 'init' answers {'runSetAside': True} and
# the client says so once the title screen is up (mobile.js RUN_SET_ASIDE).
UNREADABLE_RUN = "run-unreadable.json"


def set_aside(path):
    try:
        if path.exists():
            text = path.read_bytes()[:8_000_000].decode("utf8", errors="replace")
            (storage.ROOT / UNREADABLE_RUN).write_text(
                json.dumps({"file": path.name, "text": text}, ensure_ascii=False),
                encoding="utf8",
            )
            path.unlink()
    except OSError:
        pass


def restore_run():
    """The active slot's run for 'init', and whether a run had to be set aside."""
    import traceback

    import secret_challenge

    path = storage.run_path()
    for attempt in (0, 1):
        try:
            r = g.load_run()
            # A run file that is there but cannot be read at all (cut short, or its checksum fails) and has no readable .bak. A
            # readable run that fails the checks (a card from a mod that is off now) is left alone, as before.
            if not r and path.exists() and storage.read(path, False) is False:
                set_aside(path)
                storage.clear_run()
                return None, True
            # A shopkeeper's secret won before v0.2.42 left its run finished; hand back the run from before it (Discord 2026-11-23).
            if r:
                r = secret_challenge.return_after_win(g, r)
            return r, attempt == 1 and not r
        except Exception:
            traceback.print_exc()
            if not attempt:
                set_aside(path)  # storage.read then falls back to the .bak copy
    storage.clear_run()
    return None, True


def init_state(run_set_aside):
    global run
    try:
        return json.dumps(
            dict(**state(), result={"runSetAside": True} if run_set_aside else None),
            ensure_ascii=False,
        )
    except Exception:
        if not run:
            raise
        import traceback

        traceback.print_exc()
    # The run loaded but the state built from it fails: it is set aside as well.
    set_aside(storage.run_path())
    storage.clear_run()
    run = None
    return json.dumps(dict(**state(), result={"runSetAside": True}), ensure_ascii=False)


def restartable(r):
    """A run can be restarted with R until its first duel ends: first loop, no duel won or lost yet."""
    return (
        bool(r)
        and not r.get("loop")
        and int(r.get("round", 0)) == 0
        and r.get("stage") not in ("gameover", "complete")
        and not r.get("secret_challenge")
        and r.get("history_mode") != "tag"
    )


def dispatch(raw):
    global run, tag_session
    req = json.loads(raw)
    action = req["action"]
    value = req.get("value")
    result = None
    # A trusted mod's own commands (mod_hooks.command): 'mod:<mod id>:<name>', with a save file of its own.
    if action.startswith("mod:"):
        import mod_hooks

        r = mod_hooks.command(action[4:], value)
        return partial(r["result"], persist=r["saved"])
    if action in (
        "relic-pick",
        "relic-pick-reroll",
        "card-pick",
        "name-change",
        "weight-pick",
    ):
        import choice_relics

        {
            "relic-pick": lambda: choice_relics.choose_relic(run, str(value)),
            "relic-pick-reroll": lambda: choice_relics.reroll_relic(run),
            "card-pick": lambda: choice_relics.pick_card(run, value),
            "name-change": lambda: choice_relics.change_name(run, value),
            "weight-pick": lambda: choice_relics.choose_weight(run, value),
        }[action]()
        g.save(run)
        return json.dumps(state(), ensure_ascii=False)
    if action == "draft-duel-setup":
        import draft_relics

        return partial(draft_relics.duel_setup(value))
    # Sandbox duels (sandbox.py): relic scripts only. Nothing is read from or written to the run or profile.
    if action in ("sandbox-setup", "sandbox-relics"):
        import sandbox

        return partial(
            sandbox.duel_setup(value) if action == "sandbox-setup" else sandbox.relics()
        )
    if action == "choose-monster-type":
        from feedback_update import choose_type

        choose_type(run, value)
        g.save(run)
        return json.dumps(state(), ensure_ascii=False)
    if action in ("card-sources", "cpu-catalog"):
        import campaign_catalog

        return partial(
            campaign_catalog.card_sources(value)
            if action == "card-sources"
            else campaign_catalog.watch_catalog()
        )
    if action == "free-packs-seen":
        if run:
            run["free_packs"] = []
            g.save(run)
        return json.dumps(state(), ensure_ascii=False)
    if action == "draft-random-cards":
        return partial(random_cards.draft_cards(value or {}))
    if action == "random-cards":
        random_cards.install(run)
        return partial(
            dict(
                key=random_cards.client_key(run),
                cards=(
                    random_cards.client_cards()
                    if run and run.get("random_cards")
                    else []
                ),
            )
        )
    if action == "pack-inspect":
        from pack_odds import inspect_pack

        return json.dumps(
            dict(result=inspect_pack(value, storage.profile())), ensure_ascii=False
        )
    if action == "category-cards":
        # Every card a shop category can feature (dev's #Glossary idea, user 2026-12-09). Cards only: never its relics or weights.
        import shop_rewards

        return json.dumps(
            dict(result=shop_rewards.category_cards(value, storage.profile())),
            ensure_ascii=False,
        )
    if action.startswith("device-sync-"):
        import progress_sync

        result = progress_sync.dispatch(action[12:], value)
        return json.dumps(
            dict(**state(), result=result, persist=action != "device-sync-read"),
            ensure_ascii=False,
        )
    if action.startswith("collector-"):
        import collector

        # The run in memory is the latest: one in a duel stays put until that duel ends (Discord, 2026-11-25).
        if (
            action == "collector-import"
            and run
            and int(run.get("_save_slot", storage.active_slot()))
            == int((value or {}).get("source", 0))
            and (run.get("stage") == "duel" or run.get("mobile_duel"))
        ):
            raise ValueError(collector.BETWEEN_DUELS)
        result = collector.dispatch(action[10:], value)
        if (
            action == "collector-import"
            and run
            and int(run.get("_save_slot", storage.active_slot()))
            == int(value["source"])
        ):
            run = None
        return json.dumps(dict(**state(), result=result), ensure_ascii=False)
    if action == "reward-progress":
        from duel_rewards import progress

        return json.dumps(
            {
                "result": progress(
                    value["run"], value["events"], g.BY_ID, value.get("victory", False)
                )
            }
        )
    if action.startswith("tag-"):
        from tag_campaign import TagCampaign

        # Tag save slots (storage.tag_slots, user 2026-11-29): the run is written to the slot the host chose. A lobby is not a
        # run yet, so it never replaces what a slot holds. Runs from before slots (no slot) keep using tag-host.json.
        def checkpoint():
            import time

            data = tag_session.checkpoint()
            slot = getattr(tag_session, "save_slot", None)
            if slot is None:
                storage.write(storage.ROOT / "tag-host.json", data)
            elif data.get("phase") != "lobby":
                data["save_slot"] = slot
                data["saved_at"] = time.time()
                storage.write(storage.tag_slot_path(slot), data)

        def slot_of(value):
            slot = value.get("slot") if isinstance(value, dict) else None
            if slot is None:
                return None
            storage.tag_slot_path(int(slot))  # refuses anything but 1, 2 or 3
            return int(slot)

        if action == "tag-auto-preview":
            from copy import deepcopy

            preview = deepcopy(value)
            g.auto_deck(preview)
            result = preview["selected"]
        elif action == "tag-profile":
            storage.write(
                storage.ROOT / "profile.json", storage.merge_room_profile(value)
            )
        elif action == "tag-slots":
            result = storage.tag_slots()
        elif action == "tag-create":
            tag_session = TagCampaign(
                value["characters"],
                value["profiles"],
                value.get("level", 0),
                lobby=value.get("lobby", False),
                variants=value.get("variants", (0, 0)),
                easy=bool(value.get("easy")),
                mode=value.get("mode") or None,
            )
            tag_session.room_code = value["code"]
            tag_session.save_slot = slot_of(value)
            checkpoint()
            result = tag_session.view(0)
        elif action == "tag-resume":
            # Hosting "Resume" (user, 2026-11-29): the saved run moves to the new room, and whoever joined plays seat 2. Both
            # profiles are the players' current ones, so the joiner never receives the previous partner's profile.
            slot = slot_of(value)
            data = storage.tag_slot_data(slot)
            if not data:
                raise ValueError("That save slot has no Tag run to resume.")
            tag_session = TagCampaign.restore(data)
            tag_session.save_slot = slot
            tag_session.room_code = value["code"]
            if (
                all(isinstance(p, dict) for p in value.get("profiles") or [])
                and len(value["profiles"]) == 2
            ):
                tag_session.profiles = [dict(p) for p in value["profiles"]]
            tag_session.paused = False
            tag_session.revision += 1
            checkpoint()
            result = tag_session.view(0)
        elif action == "tag-restore":
            # Rejoining the same room after a reload or a drop: the slot that holds this room's run, else a pre-slot save.
            code = value["code"] if isinstance(value, dict) else value
            found = None
            for slot in (1, 2, 3):
                data = storage.tag_slot_data(slot)
                if data and data.get("room_code") == code:
                    found = (slot, data)
                    break
            if not found:
                data = storage.read(storage.ROOT / "tag-host.json")
                if data and data.get("room_code") == code:
                    found = (None, data)
            if not found:
                if not (isinstance(value, dict) and value.get("optional")):
                    raise ValueError("This host has no saved run for that room.")
            else:
                tag_session = TagCampaign.restore(found[1])
                tag_session.save_slot = found[0]
                result = tag_session.view(0)
        elif tag_session is None:
            raise ValueError("No tag run is active.")
        elif action == "tag-command":
            result = tag_session.command(value["seat"], value["request"])
            checkpoint()
        elif action == "tag-view":
            result = tag_session.view(int(value))
        elif action == "tag-receipt":
            result = tag_session.receipt(value["seat"], value["id"])
        elif action == "tag-pause":
            tag_session.paused = bool(value)
            checkpoint()
        elif action == "tag-journal":
            tag_session.journal(value)
            if value.get("checkpoint", True):
                checkpoint()
            return partial(persist=value.get("checkpoint", True))
        elif action == "tag-admin":
            result = tag_session.admin(value)
            checkpoint()
        elif action == "tag-journal-trim":
            tag_session.trim_journal(value["count"])
            checkpoint()
        elif action == "tag-finish":
            tag_session.finish(
                value["winner"], value["lp"], value["events"], value.get("reason", 0)
            )
            checkpoint()
        else:
            raise ValueError("Unknown tag operation.")
    elif action == "import-profile":
        result = storage.merge_desktop_profile(
            value, [g.unlock_rule(i)[0] for i in content.PLAYABLE_IDS[2:]]
        )
    elif action == "unlock-cpu-viewer":
        profile = storage.profile()
        profile["cpu_viewer_unlocked"] = True
        storage.write(storage.ROOT / "profile.json", profile)
    elif action == "remember-level":
        import challenge_levels

        character = int(value["character"])
        profile = storage.profile()
        if (
            character not in content.PLAYABLE_IDS
            or character not in profile["unlocked"]
        ):
            raise ValueError("Choose an unlocked character.")
        level = challenge_levels.validate(character, value["level"])
        profile.setdefault("character_last_levels", {})[str(character)] = level
        storage.write(storage.ROOT / "profile.json", profile)
    elif action == "init":
        import traceback

        import collector

        # An unreadable Ultimate Collector file shows up when the Collector opens, not as a game that never starts.
        try:
            collector.load()
        except Exception:
            traceback.print_exc()
        run, run_set_aside = restore_run()
        return init_state(run_set_aside)
    elif action == "select-slot":
        slot = int(value)
        candidate = g.load_run(slot)
        if not candidate:
            raise ValueError("This slot has no valid saved run.")
        storage.select_slot(slot)
        run = candidate
        import secret_challenge

        run = secret_challenge.return_after_win(g, run)
    elif action == "new":
        value = value if isinstance(value, dict) else {"character": int(value)}
        slot = int(value.get("slot", storage.active_slot()))
        storage.run_path(slot)
        if storage.read(storage.run_path(slot)) and not value.get("replace"):
            raise ValueError("Confirm before replacing this saved run.")
        # Easy mode (easy_mode.py): value['easy'] from the difficulty prompt before the save slot (mobile.js newRun).
        easy = bool(value.get("easy"))
        # A mod mode (modes.json, mod_modes.py): value['mode'] is its id ("easy" is Easy).
        candidate = g.new_run(
            int(value["character"]),
            level=int(value.get("level", 0)),
            variant=int(value.get("variant", 0)),
            easy=easy,
            mode=value.get("mode") or None,
        )
        candidate["_save_slot"] = slot
        # The character's saved card marks (Character settings) start every new run.
        if storage.saved_marks(candidate["character"]):
            candidate["card_marks"] = storage.saved_marks(candidate["character"])
        g.save(candidate)
        storage.record_run_start(candidate)
        storage.select_slot(slot)
        run = candidate
        # An easy run keeps the duelist's remembered Challenge Level.
        if not candidate.get("easy") and not candidate.get("mode"):
            profile = storage.profile()
            profile.setdefault("character_last_levels", {})[
                str(candidate["character"])
            ] = candidate.get("challenge_level", 0)
            storage.write(storage.ROOT / "profile.json", profile)
    elif action == "restart-run":
        # Hidden PC restart (user, 2026-11-15: hold R for 3 seconds): same duelist, variant and level in the same slot,
        # only until the first duel of the run has ended.
        if not restartable(run):
            raise ValueError(
                "The run can only be restarted before the end of its first duel."
            )
        slot = storage.active_slot()
        candidate = g.new_run(
            int(run["character"]),
            level=int(run.get("challenge_level", 0)),
            variant=int(run.get("variant", 0)),
            easy=bool(run.get("easy")),
            mode=run.get("mode"),
        )
        candidate["_save_slot"] = slot
        # The character's saved card marks (Character settings) start every new run.
        if storage.saved_marks(candidate["character"]):
            candidate["card_marks"] = storage.saved_marks(candidate["character"])
        g.save(candidate)
        storage.record_run_start(candidate)
        storage.select_slot(slot)
        run = candidate
    elif action == "secret-champion":
        import secret_challenge

        run = secret_challenge.create(g)
    elif action == "secret-relicless":
        import secret_challenge

        run = secret_challenge.relicless(g, run)
    elif action == "champion":
        import endless

        endless.challenge(g, run)
    elif action == "next-loop":
        import endless

        endless.next_loop(g, run)
    elif action == "auto":
        g.auto_deck(run)
    elif action == "fill-preview":
        return partial(g.fill_picks(run))
    elif action == "deselect-all":
        if content.fixed_deck(run):
            raise ValueError("This character uses a fixed deck.")
        run["selected"] = []
    # Saved decks (deck_slots.py, user 2026-11-27): the floppy icon's 3 slots, stored in the run and gone with it.
    elif action == "deck-slots":
        import deck_slots

        run["deck_slots"] = deck_slots.clean(run, value)
    elif action == "deck-load":
        import deck_slots

        if content.fixed_deck(run):
            raise ValueError("This character uses a fixed deck.")
        run["selected"] = deck_slots.selection(run, value)
        # A copy limit relic picked up since the save (Singleton Pact) trims the extra copies, as it does on pickup.
        from approved_relics import trim_to_copy_limit

        trim_to_copy_limit(run)
    elif action == "mark":
        # Card marks for this run (minotalen thread, 2026-11-16): Yes 1, No -1, Maybe removes it. relic_affinity.deck_cards
        # weighs a Yes as 2 more copies in the Deck and a No as none.
        # value[0] is one card id, or a list of them ("★ All" in the deck editor, user 2026-11-22).
        ids = (
            [int(x) for x in value[0]]
            if isinstance(value[0], (list, tuple))
            else [int(value[0])]
        )
        mark = int(value[1])
        if mark not in (-1, 0, 1) or any(cid not in g.BY_ID for cid in ids):
            raise ValueError("Unknown card")
        marks = dict(run.get("card_marks") or {})
        for cid in ids:
            if mark:
                marks[str(cid)] = mark
            else:
                marks.pop(str(cid), None)
        run["card_marks"] = marks
    elif action == "toggle":
        if content.copies_deck(run):
            raise ValueError("Copycat uses the borrowed deck plus one Copycat.")
        if content.fixed_deck(run):
            raise ValueError(
                "The Dueling Engine uses a fixed deck chosen after victories."
            )
        # One index, or a list in order: quick deck-editor taps made while one was saving (mobile.js runDeckTaps, 2026-11-20).
        # A list is applied to a copy, so a refused add leaves the deck as it was.
        from approved_relics import card_limit

        selected = list(run["selected"])
        for index in value if isinstance(value, list) else [value]:
            index = int(index)
            if index < 0 or index >= len(run["pool"]):
                raise ValueError("Unknown card")
            if index in selected:
                selected.remove(index)
                continue
            cid = run["pool"][index]
            limit = card_limit(run, cid)
            # A mod's deck rules (mod_deck_rules.py) can set other copy limits and Forbidden/Limited cards.
            if (
                limit is not None
                and sum(
                    g.limit_identity(run["pool"][i]) == g.limit_identity(cid)
                    for i in selected
                )
                >= limit
            ):
                raise ValueError(
                    "Maximum three copies of a card."
                    if limit == 3
                    else (
                        "Singleton Pact allows only 1 copy of each card."
                        if "cursed_singleton_pact" in run.get("artifacts", [])
                        else (
                            "This card is Forbidden."
                            if limit == 0
                            else f"Maximum {limit} {'copy' if limit == 1 else 'copies'} of this card."
                        )
                    )
                )
            selected.append(index)
        run["selected"] = selected
    elif action == "choose":
        if int(value) not in run["routes"]:
            raise ValueError("Unavailable opponent")
        run["opponent"] = int(value)
        if content.copies_deck(run):
            g.copy_deck(run)
        if content.CHARACTERS[run["character"]].get("engine_deck"):
            g.engine_deck(run)
    elif action == "begin":
        g.prepare_duel(run)
        lua = (g.RUNTIME / "puzzles/shadow-run.lua").read_text(encoding="utf8")
        groups = {}
        for cid, player, location in re.findall(
            r"Debug.AddCard\((\d+),(\d),\d,(LOCATION_\w+),", lua
        ):
            groups.setdefault((int(player), location), []).append(int(cid))
        info = re.findall(r"Debug.SetPlayerInfo\((\d),(\d+),(\d+),1\)", lua)
        run["mobile_duel"] = dict(
            deck=groups.get((0, "LOCATION_DECK"), []),
            enemy=groups.get((1, "LOCATION_DECK"), []),
            extra=groups.get((0, "LOCATION_EXTRA"), []),
            enemyExtra=groups.get((1, "LOCATION_EXTRA"), []),
            lp=int(info[0][1]),
            enemyLP=int(info[1][1]),
            draw=int(info[0][2]),
            enemyDraw=int(info[1][2]),
            seed=random.randrange(1, 2**31),
            responses=[],
            passives=passives.script(run),
        )
        # A mod's duel rules may pick Master Rule 2 (mod_hooks.master_rule); the client passes it to the engine.
        import mod_hooks

        if mod_hooks.master_rule(run):
            run["mobile_duel"]["rules"] = mod_hooks.master_rule(run)
    elif action == "response":
        wrapped = isinstance(value, dict) and "response" in value
        response = value["response"] if wrapped else value
        run["mobile_duel"]["responses"].append(response)
        save = bool(value.get("checkpoint", False)) if wrapped else True
        if save:
            g.save(run)
        return partial(persist=save, duelResponse=response)
    elif action == "duel-checkpoint":
        if run and run.get("mobile_duel"):
            g.save(run)
        return partial(persist=True)
    elif action == "finish":
        result = dict(
            protocol=1,
            id=run["duel"]["id"],
            winner=value["winner"],
            lp=value["lp"],
            reason=value.get("reason", 0),
            events=value.get("events", []),
        )
        # Run card "Run time" (Discord 2026-12-08, thewildlink): the client's active playtime since the last finished duel
        # (android/web/src/campaign/run-playtime.js), not the wall clock between the run's start and end. At most a day per duel. A run that
        # had finished duels before this existed is not counted (it would show only part of its time).
        played = value.get("active_seconds")
        played = (
            int(played) if type(played) in (int, float) and 0 < played <= 86400 else 0
        )
        if "active_seconds" in run or not run.get("timeline"):
            run["active_seconds"] = int(run.get("active_seconds") or 0) + played
        g.finish_duel(run, result)
        run.pop("mobile_duel", None)
        if run.get("secret_challenge") == "relicless":
            import secret_challenge

            run = secret_challenge.return_after_win(g, run)
    elif action == "active-curses":
        import challenge_levels

        result = challenge_levels.active_modifiers(run or {})
    elif action == "peek-deck":
        if (
            "deck_spyglass" not in run["artifacts"]
            and run.get("mirror_copy") != "deck_spyglass"
        ):
            raise ValueError("Deck Spyglass is required.")
        opponent = int(value)
        if opponent not in run["routes"]:
            raise ValueError("Unavailable opponent")
        import fallen_collectors

        fallen = fallen_collectors.opponent(run, opponent)
        import deck_view

        if fallen:
            result = deck_view.ordered(
                fallen["deck"]["main"] + fallen["deck"]["extra"], g.BY_ID
            )
        else:
            main = g.opponent_deck(
                content.deck_round(run),
                random.Random(opponent + run["round"] * 101),
                opponent,
                run.get("tutorial_variants", {}).get(str(opponent), 0),
                loop=run.get("loop", 0),
            )
            extra = (
                []
                if content.deck_round(run) == 0 and not run.get("loop")
                else content.opponent_record(
                    content.deck_round(run), opponent, run.get("loop", 0)
                )["extra"]
            )
            result = deck_view.ordered(main + extra, g.BY_ID)
    elif action == "cursed-choose":
        import cursed_relics

        cursed_relics.choose(run, str(value))
    elif action == "cursed-reroll":
        import cursed_relics

        cursed_relics.reroll(run)
    elif action == "cursed-skip":
        import cursed_relics

        cursed_relics.skip(run)
    elif action == "reveal-opponent":
        import boss_selection

        result = boss_selection.reveal(run, value)
    elif action == "boss-reroll":
        import boss_selection

        result = boss_selection.reroll(g, run)
    elif action == "reward-reroll":
        import reward_slots

        result = reward_slots.reroll(run, value)
        g.update_profile(run)
    elif action == "reward-accept":
        import reward_slots

        reward_slots.accept(run, value)
        g.update_profile(run)
    elif action == "shop-reroll":
        result = g.reroll_shop(run)
    elif action == "relic-lock":
        result = g.lock_relic(run, int(value))
    elif action == "relic-banish":
        result = g.banish_relic(run, int(value))
    elif action == "sell-relic":
        result = g.sell_relic(run, str(value))
    elif action == "buy-many":
        result = g.buy_many(run, value)
    elif action == "buy":
        result = g.buy(run, int(value))
    elif action == "timeline-stop":
        # A run timeline stop between duels reached on screen (run_timeline.reach, 2026-12-13): its Python runs once.
        import run_timeline

        result = run_timeline.reach(run, value)
    elif action == "mod-event":
        # A mod event's or menu button's reward (mod_events.reward, 2026-12-09): looked up by its reference in the mods' data.
        import mod_events

        result = mod_events.reward(run, value)
    elif action == "reset-progress":
        storage.reset_progress()
        run = None
    elif action == "golden-card":
        from golden_cards import choose

        choose(run, value)
    elif action == "relic-card":
        # Set It Up and Lucky Loot (relics_dec9b, 2026-12-09): {kind, card}.
        import relics_dec9b

        # Copycat Mirror's relic for the next Duel (relics_dec10_b, user Dec 11): {kind: 'copycat_mirror', relic}.
        if (value or {}).get("kind") == "copycat_mirror":
            __import__("relics_dec10_b").choose(run, value)
        else:
            relics_dec9b.choose(run, value)
    elif action == "settings":
        storage.write(storage.ROOT / "settings.json", value)
    elif action == "notices":
        p = storage.profile()
        result = p.pop("achievement_notices", [])
        storage.write(storage.ROOT / "profile.json", p)
    elif action == "online-result":
        # Device stats > Online (Discord Dec 9): finished online duels from online-record.js; keys guard against repeats.
        p = storage.profile()
        result = storage.add_online_results(p, value)
        storage.write(storage.ROOT / "profile.json", p)
    elif action == "sleeve-mark":
        import sleeve_progress

        p = storage.profile()
        result = sleeve_progress.mark(p, str(value))
        storage.write(storage.ROOT / "profile.json", p)
    elif action == "free-tournament-duel":
        # A Free Duels tournament duel the player played counts toward achievements (user, Dec 14); see
        # character_progression.free_tournament_duel. Ordinary Free Duels and watched CPU duels never send this.
        import character_progression

        p = storage.profile()
        result = character_progression.free_tournament_duel(g, p, value)
        storage.write(storage.ROOT / "profile.json", p)
    elif action == "sleeve-shadow-betting":
        # Shadow Betting's totals for its sleeve (Solid Gold: 100T earned, user 2026-12-01); idle-bets.js reports them.
        import sleeve_progress

        p = storage.profile()
        result = sleeve_progress.shadow_betting(p, value)
        storage.write(storage.ROOT / "profile.json", p)
    elif action == "cheat-run":
        # Cheat mode panel (cheat-mode.js), only while the profile has cheat mode on (testing code "wieniehutjunior").
        if not storage.profile().get("cheat_mode"):
            raise ValueError("Cheat mode is off.")
        import debug_codes

        result = debug_codes.cheat_run(run, value)
        g.save(run)
    elif action == "cheat":
        if value == "heartofthecards":
            p = storage.profile()
            p["unlock_all"] = True
            p["unlocked"] = content.PLAYABLE_IDS
            storage.write(storage.ROOT / "profile.json", p)
        elif value == "reliclessforall":
            p = storage.profile()
            p["relicless_unlocked"] = True
            storage.write(storage.ROOT / "profile.json", p)
        elif value == "wieniehutjunior":
            # Cheat mode (user 2026-11-28): a C button next to Settings opens the cheat panel (cheat-mode.js). The code toggles it.
            p = storage.profile()
            p["cheat_mode"] = not p.get("cheat_mode")
            storage.write(storage.ROOT / "profile.json", p)
            result = {"cheat_mode": p["cheat_mode"]}
        elif value == "alteregos":
            p = storage.profile()
            p["variants_unlocked"] = True
            storage.write(storage.ROOT / "profile.json", p)
        elif value == "polymerization":
            # Debug: show every fused relic in Collection, with its Fusion Material (normally revealed once fused in a run).
            import relic_fusions

            p = storage.profile()
            p["fused_relics"] = sorted(
                set(p.get("fused_relics", [])) | relic_fusions.KEYS
            )
            storage.write(storage.ROOT / "profile.json", p)
        elif value == "sleevesforall":
            # Testing: every card sleeve can be chosen; sleeves_earned and the achievements stay as they are (sleeves.js).
            p = storage.profile()
            p["sleeves_all"] = True
            storage.write(storage.ROOT / "profile.json", p)
        elif value == "touchgrass":
            p = storage.profile()
            p.update(
                unlock_all=True,
                unlocked=content.PLAYABLE_IDS,
                relicless_unlocked=True,
                testing_all_clears=True,
                character_levels={str(i): 6 for i in content.PLAYABLE_IDS},
            )
            storage.write(storage.ROOT / "profile.json", p)
        elif str(value).strip().lower().startswith("relic:"):
            # relic:<key or name> gives the current solo run that relic (debug_codes.give_relic, user 2026-11-19).
            import debug_codes

            result = debug_codes.give_relic(
                run, str(value).strip()[len(debug_codes.RELIC_PREFIX) :]
            )
            g.save(run)
        else:
            # <3 digits><duelist>lvl<level>: that duelist has beaten that Challenge Level (debug_codes.py).
            import debug_codes

            cleared = debug_codes.parse(value)
            if not cleared:
                raise ValueError("Unknown code")
            p = storage.profile()
            debug_codes.apply(p, *cleared)
            storage.write(storage.ROOT / "profile.json", p)
            result = dict(
                cleared=content.CHARACTERS[cleared[0]]["name"], level=cleared[1]
            )
    else:
        raise ValueError("Unknown mobile action")
    if action in {
        "active-curses",
        "peek-deck",
        "tag-view",
        "tag-receipt",
        "tag-auto-preview",
    }:
        return partial(result)
    # Only the profile changed; the reply is the new tally, and the saves folder is stored as usual.
    if action == "online-result":
        return partial(result, persist=True)
    if (
        run
        and action
        not in {
            "import-profile",
            "init",
            "select-slot",
            "new",
            "settings",
            "notices",
            "remember-level",
            "unlock-cpu-viewer",
            "cheat",
        }
        and not action.startswith("tag-")
    ):
        g.save(run)
    if action == "mark":
        return partial(persist=True, runPatch={"card_marks": run["card_marks"]})
    if action == "deck-slots":
        return partial(persist=True, runPatch={"deck_slots": run["deck_slots"]})
    if action in {"toggle", "auto", "deselect-all", "deck-load"}:
        return partial(
            persist=True,
            runPatch={
                "selected": run["selected"],
                "last_played_at": run.get("last_played_at"),
            },
        )
    if action == "settings":
        return partial(persist=True, settings=storage.settings())
    return json.dumps(dict(**state(), result=result), ensure_ascii=False)
