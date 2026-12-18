"""Copycat's hidden, standalone championship match."""

import storage

NO_FREE_SLOT = "Every save slot holds a run. Free a save slot to play this secret duel."


def free_slot():
    """The save slot the secret match may use: the active slot when it is empty (or holds an earlier secret match),
    otherwise the first empty one. None when all three hold runs: the secret never overwrites a saved run (Teq lost
    slot 1 at loop 5 this way, Discord 2026-11-28)."""
    slots = {s["slot"]: s for s in storage.run_slots()}

    def usable(slot):
        if not slots[slot]["occupied"]:
            return True
        run = storage.read(storage.run_path(slot))
        return isinstance(run, dict) and run.get("secret_challenge") is True

    active = storage.active_slot()
    return next(
        (
            slot
            for slot in [active] + [s for s in (1, 2, 3) if s != active]
            if usable(slot)
        ),
        None,
    )


def create(game):
    slot = free_slot()
    if slot is None:
        raise ValueError(NO_FREE_SLOT)
    # Use the normal run schema without changing the player's character unlocks.
    run = game.new_run(0)
    run.update(
        character=37,
        round=8,
        lp=8000,
        gold=0,
        stage="draft",
        opponent=0,
        routes=[0],
        artifacts=["echo_glass"],
        starting_relic="echo_glass",
        encore_active=True,
        secret_challenge=True,
        challenge_level=0,
        curses=[],
        boss_curse=None,
        profile_complete=True,
    )
    game.copy_deck(run)
    # Preserve the previous run separately before entering the secret match (its own slot is never written).
    previous = game.load_run()
    if previous:
        storage.write(storage.ROOT / "before-secret-run.json", previous)
    run["_save_slot"] = slot
    game.save(run)
    storage.select_slot(slot)
    return run


def relicless(game, current):
    from copy import deepcopy

    import challenge_levels

    if not current or current.get("stage") != "shop":
        raise ValueError("Visit the shop first.")
    if game.validate(current):
        raise ValueError("Build a valid deck before challenging the champion.")
    storage.write(storage.ROOT / "before-relicless-secret-run.json", current)
    run = deepcopy(current)
    from approved_relics import minimum

    run["secret_deck_minimum"] = minimum(current)
    run.update(
        round=8,
        loop=0,
        lp=8000,
        stage="draft",
        opponent=0,
        routes=[0],
        encore_active=True,
        encore_won=False,
        secret_challenge="relicless",
        challenge_level=-1,
        profile_complete=True,
        duel=None,
        shop=[],
        duel_modifications=[],
        card_mods={},
    )
    challenge_levels.suppress(run)
    run.pop("mobile_duel", None)
    run.pop("faulty", None)
    # Its opponent needs a reward entry like any route; the copied run's entries were for other opponents (Discord, 2026-11-16).
    import random

    import endless
    import shop_rewards

    run["route_rewards"] = {
        "0": shop_rewards.reward_from_deck(endless.CHAMPION["main"], game.BY_ID, random)
    }
    game.save(run)
    return run


def return_after_win(game, won):
    """Beating the shopkeeper's secret duel hands back the run as it was in the shop before it, relics included
    (user, 2026-11-23). A loss still ends the run. Only the run this challenge was copied from is restored.
    """
    path = storage.ROOT / "before-relicless-secret-run.json"
    previous = storage.read(path)
    if not (won.get("secret_challenge") == "relicless" and won.get("encore_won")):
        return won
    if (
        not isinstance(previous, dict)
        or previous.get("stage") != "shop"
        or previous.get("started_at") != won.get("started_at")
    ):
        return won
    previous["_save_slot"] = won.get("_save_slot", previous.get("_save_slot"))
    game.save(previous)
    # Spent: the same snapshot can't be handed back twice.
    storage.write(path, {})
    return previous
