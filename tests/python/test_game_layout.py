"""The folders of game/ only sort the files: every module keeps one flat, unique import name (game_path.py)."""

import sys
from pathlib import Path

import game_path

GAME = game_path.HERE
TOOLS = game_path.ROOT / "tools"


def modules():
    return [p for p in GAME.rglob("*.py") if "__pycache__" not in p.parts]


def test_every_module_is_in_a_listed_folder():
    misplaced = [
        p.relative_to(GAME).as_posix()
        for p in modules()
        if p != GAME / "game_path.py"
        and (len(p.relative_to(GAME).parts) != 2 or p.parent.name not in game_path.FOLDERS)
    ]
    assert misplaced == []


def test_every_listed_folder_is_on_the_import_path():
    for folder in game_path.FOLDERS:
        assert str(GAME / folder) in sys.path, folder


def test_module_names_are_unique_and_shadow_nothing():
    names = [p.stem for p in modules()]
    assert sorted({n for n in names if names.count(n) > 1}) == []
    # A flat name that is also a standard-library module or a tool would depend on sys.path order.
    tools = {p.stem for p in Path(TOOLS).glob("*.py")}
    assert sorted(set(names) & (set(sys.stdlib_module_names) | tools)) == []


def test_installed_mods_are_not_shadowed():
    # mod_hooks imports trusted mods as the package mods.<name> under the project root.
    assert "mods" not in game_path.FOLDERS
    assert not (GAME / "mods").exists()
