"""Mod duelists in saves (user, 2026-12-12: "yes do that").

The game saves a duelist by its number, its place in content.CHARACTERS. Mod duelists come after the game's own, in
load order, so their numbers move whenever the mods' order changes, a mod duelist is added or removed, a mod is turned
off, or a game update adds duelists of its own. Before this file, progress then stayed on the old numbers: a continued
run showed another duelist's name and picture, and level unlocks went to other duelists (MonkehestMan and Lunabell on
Discord, Dec 12).

The profile now remembers which number each mod duelist had ("mod_character_numbers", by the mod's character key). At
each start with mods, mod_hooks.content_loaded calls remap(): a duelist whose number changed has its progress moved to
its new number. A duelist whose mod is off keeps its number while no other duelist has it; when another duelist takes
it, its progress is put aside ("mod_character_parked") until its mod is back.

What moves: the profile's unlocked, won_as, character_levels, character_last_levels, the "character:N" achievements and
achievement notices and the run history; the settings' characterSettings, characterMusic and a duelist sleeve; and the
duelist of the runs in the three save slots. A save from before this file starts with the numbers it has now.
"""

import storage

NUMBERS = "mod_character_numbers"
PARKED = "mod_character_parked"
NUMBER_LISTS = ("unlocked", "won_as")
NUMBER_DICTS = ("character_levels", "character_last_levels")
ACHIEVEMENT_LISTS = ("synced_achievements", "achievements")
SETTINGS_DICTS = ("characterSettings", "characterMusic")


def layout(content):
    """(how many duelists come before the first mod duelist, {mod key: number})."""
    numbers = {
        c["mod_key"]: i for i, c in enumerate(content.CHARACTERS) if c.get("mod_key")
    }
    return min(numbers.values(), default=len(content.CHARACTERS)), numbers


def _achievement(n):
    return f"character:{n}"


def _take(profile, settings, n):
    """Everything saved under duelist number n, removed from the profile and settings (JSON, so it can be put aside)."""
    out = dict(
        lists=[],
        dicts={},
        achievements=[],
        notices=[],
        history=[],
        settings={},
        sleeve=False,
    )
    for field in NUMBER_LISTS:
        values = profile.get(field)
        if isinstance(values, list) and n in values:
            profile[field] = [v for v in values if v != n]
            out["lists"].append(field)
    for field in NUMBER_DICTS:
        values = profile.get(field)
        if isinstance(values, dict) and str(n) in values:
            out["dicts"][field] = values.pop(str(n))
    for field in ACHIEVEMENT_LISTS:
        values = profile.get(field)
        if isinstance(values, list) and _achievement(n) in values:
            profile[field] = [v for v in values if v != _achievement(n)]
            out["achievements"].append(field)
    notices = profile.get("achievement_notices")
    if isinstance(notices, list):
        out["notices"] = [
            x for x in notices if isinstance(x, dict) and x.get("id") == _achievement(n)
        ]
        profile["achievement_notices"] = [
            x
            for x in notices
            if not (isinstance(x, dict) and x.get("id") == _achievement(n))
        ]
    history = profile.get("run_history")
    if isinstance(history, list):
        out["history"] = [
            x for x in history if isinstance(x, dict) and x.get("character") == n
        ]
        profile["run_history"] = [
            x for x in history if not (isinstance(x, dict) and x.get("character") == n)
        ]
    for field in SETTINGS_DICTS:
        values = settings.get(field)
        if isinstance(values, dict) and str(n) in values:
            out["settings"][field] = values.pop(str(n))
    if settings.get("sleeve") == n:
        settings["sleeve"] = -1
        out["sleeve"] = True
    return out


def _put(profile, settings, n, bundle):
    """A duelist's progress from _take, saved under number n (kept beside whatever n already has)."""
    for field in bundle.get("lists", []):
        values = profile.setdefault(field, [])
        if n not in values:
            values.append(n)
    for field, value in bundle.get("dicts", {}).items():
        values = profile.setdefault(field, {})
        old = values.get(str(n))
        both_numbers = isinstance(old, (int, float)) and isinstance(value, (int, float))
        values[str(n)] = max(old, value) if both_numbers else value
    for field in bundle.get("achievements", []):
        values = profile.setdefault(field, [])
        if _achievement(n) not in values:
            values.append(_achievement(n))
    for notice in bundle.get("notices", []):
        profile.setdefault("achievement_notices", []).append(
            dict(notice, id=_achievement(n))
        )
    if bundle.get("history"):
        history = profile.setdefault("run_history", [])
        history.extend(dict(row, character=n) for row in bundle["history"])
        # The run history is in the order runs ended (rows without an end time keep their place).
        if all(isinstance(row, dict) and row.get("finished_at") for row in history):
            history.sort(key=lambda row: str(row["finished_at"]))
    for field, row in bundle.get("settings", {}).items():
        settings.setdefault(field, {})[str(n)] = row
    if bundle.get("sleeve"):
        settings["sleeve"] = n


def remap(content):
    """Moves mod duelists' progress to the numbers they have at this start. Writes the saves only when something moved
    (or a save meets the mod duelists for the first time); nothing happens without mod duelists or a remembered one.
    """
    base, current = layout(content)
    profile_path, settings_path = (
        storage.ROOT / "profile.json",
        storage.ROOT / "settings.json",
    )
    profile = storage.read(profile_path, None)
    if not isinstance(profile, dict):
        return
    saved = {
        k: v
        for k, v in (profile.get(NUMBERS) or {}).items()
        if isinstance(v, int) and not isinstance(v, bool)
    }
    parked = profile.get(PARKED) if isinstance(profile.get(PARKED), dict) else {}
    if not saved and not current and not parked:
        return
    # Taken numbers: the game's own duelists and this start's mod duelists.
    taken = set(range(base)) | set(current.values())
    moving, numbers = {}, {}
    for key, old in saved.items():
        new = current.get(key)
        if new is not None:
            numbers[key] = new
            if new != old:
                moving[old] = key
        elif old in taken:
            moving[old] = key
        else:
            numbers[key] = old
    # A mod duelist seen for the first time keeps what its number has (a save from before this file).
    for key, new in current.items():
        numbers.setdefault(key, new)
    returning = [key for key in parked if key in current]
    if not moving and not returning:
        if numbers != saved:
            profile[NUMBERS] = numbers
            storage.write(profile_path, profile)
        return
    settings = storage.read(settings_path, {})
    if not isinstance(settings, dict):
        settings = {}
    # Take everything out first, then put it back: two duelists may swap numbers.
    taken_out = {key: _take(profile, settings, old) for old, key in moving.items()}
    for key, bundle in taken_out.items():
        if key in current:
            _put(profile, settings, current[key], bundle)
        else:
            parked[key] = bundle
    for key in returning:
        _put(profile, settings, current[key], parked.pop(key))
    profile[NUMBERS] = numbers
    if parked:
        profile[PARKED] = parked
    else:
        profile.pop(PARKED, None)
    storage.write(profile_path, profile)
    if settings_path.exists() or settings:
        storage.write(settings_path, settings)
    # The runs in the save slots: a mod duelist's run continues as that duelist. A run of a duelist whose mod is off
    # stays as it is (it cannot be played without the mod).
    renumber = {old: current[key] for old, key in moving.items() if key in current}
    for slot in (1, 2, 3):
        path = storage.run_path(slot)
        run = storage.read(path, None) if path.exists() else None
        if isinstance(run, dict) and run.get("character") in renumber:
            run["character"] = renumber[run["character"]]
            storage.write(path, run)
