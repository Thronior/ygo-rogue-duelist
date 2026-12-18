"""Keeps the Mod Maker's copies of the game's mod files the same as the game's.

  python tools/sync_mod_maker_lib.py           copies android/web/src/<feature>/<file> to mod-maker/lib/<file>
  python tools/sync_mod_maker_lib.py --check   only says which copies differ (exit 1 if any)

The Maker is a separate site (mod-maker/ is all it publishes), so it cannot import android/web: it keeps copies of the
mod format, ZIP reader, options, cosmetics and the card renderer. They were copied by hand and drifted (code review,
Dec 12: the Maker's ZIP reader refused mods over 256 MB or 20,000 files and could not read ZIP64, its manifest check
did not know "variables"). tools/export_mod_maker_data.py runs this; _legacy/tests/tools/test_mod_fixes_dec12.mjs fails on a
difference.
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# {file name in mod-maker/lib: its source in android/web}. The copies import only each other (./name.js), so every
# one of them must import only from its own folder in the game too.
FILES = {
    "mod-zip.js": "src/mods/mod-zip.js",
    "mod-format.js": "src/mods/mod-format.js",
    "mod-options.js": "src/mods/mod-options.js",
    "mod-cosmetics.js": "src/mods/mod-cosmetics.js",
    "randomized-card-art.js": "src/cards/randomized-card-art.js",
    "opponent-backgrounds.js": "src/cosmetics/opponent-backgrounds.js",
    "extra-deck.js": "src/engine/extra-deck.js",
}


def differing():
    return [
        name
        for name in FILES
        if not (ROOT / "mod-maker/lib" / name).exists()
        or (ROOT / "android/web" / FILES[name]).read_bytes()
        != (ROOT / "mod-maker/lib" / name).read_bytes()
    ]


def sync():
    changed = differing()
    for name in changed:
        (ROOT / "mod-maker/lib" / name).write_bytes(
            (ROOT / "android/web" / FILES[name]).read_bytes()
        )
    return changed


if __name__ == "__main__":
    if "--check" in sys.argv[1:]:
        names = differing()
        print(
            "Mod Maker copies differ from the game: " + ", ".join(names)
            if names
            else "Mod Maker copies are the same as the game."
        )
        sys.exit(1 if names else 0)
    names = sync()
    print(
        "Copied into mod-maker/lib: " + ", ".join(names)
        if names
        else "Mod Maker copies were already the same."
    )
