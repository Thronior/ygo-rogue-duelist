"""Where the campaign's files are, and the folders its modules are sorted into.

The modules keep flat names (import content, import storage, __import__("run_timeline")), in the browser under Pyodide
and in tools and tests alike: install() puts each folder of game/ on sys.path, so the folders only sort the files. A
module is never reachable under a second name, which matters for the ones that patch themselves through
sys.modules[__name__] (content, campaign, card_rarity, archetype_relics).

Every entry point puts game/ on sys.path, imports this module and calls install() before importing anything else from
game/: mobile.js (Pyodide), tests/python/conftest.py and the tools.
"""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# The project root here, /game under Pyodide: data/, saves/ and the installed mods' mods/ are under it.
ROOT = HERE.parent
DATA = ROOT / "data"

# Not "mods": installed mods are the package mods.<name> under ROOT (mod_hooks), which a game/mods folder would shadow.
FOLDERS = ("core", "run", "cards", "relics", "progression", "modding")


def install():
    """Put every folder of game/ on sys.path, right after game/ itself (once)."""
    folders = [str(HERE / f) for f in FOLDERS if str(HERE / f) not in sys.path]
    here = str(HERE)
    at = sys.path.index(here) + 1 if here in sys.path else 0
    sys.path[at:at] = folders
