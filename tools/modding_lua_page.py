"""Write docs/modding/LUA.md, the Lua scripting tutorial for mod makers, from the Lua sections of MODDING.md.

The user (Dec 12): "add the lua tutorial thing for card scripts to the github as well for people who might be
interested". The tutorial lives in MODDING.md (and the Mod Maker's guide.md), deep in a long page; LUA.md is the same
text on its own page, so it is copied rather than written twice. Run this after changing those sections:

    python tools/modding_lua_page.py           write docs/modding/LUA.md
    python tools/modding_lua_page.py --check   exit 1 when LUA.md is out of date
"""

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "docs" / "modding" / "MODDING.md"
TARGET = ROOT / "docs" / "modding" / "LUA.md"
FIRST = "## Writing Lua card scripts"
STOP = "## Large mods"
HEADER = """# Lua scripts for mods

<!-- Made by tools/modding_lua_page.py from MODDING.md: change the text there, then run the tool. -->

How to write the code parts of a YGO Rogue Duelist mod in Lua: card scripts (any effect the Mod Maker's blocks cannot
make), relic scripts, and new effect blocks for the game itself. The game duels on EDOPro's engine, so anyone who has
written an EDOPro card script already knows most of it.

- New to mods? Start with [README.md](README.md), which builds a first mod step by step, or the Mod Maker
  (https://mod-maker.ygo-rogue.pages.dev), which makes mods without code and has a Lua box on every card and relic.
- Every other file a mod can hold is in [MODDING.md](MODDING.md); this page is its Lua sections.

"""


def page(text):
    """LUA.md's text from MODDING.md's."""
    start, end = text.index("\n" + FIRST + "\n") + 1, text.index("\n" + STOP + "\n") + 1
    body = text[start:end].rstrip() + "\n"
    body = body.replace(
        "(see Cards)", "(see [Cards](MODDING.md#cards-cardscardsjson) in MODDING.md)"
    )
    return HEADER + body


def main():
    want = page(SOURCE.read_text(encoding="utf-8"))
    if "--check" in sys.argv:
        have = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if have != want:
            print(
                "docs/modding/LUA.md is out of date: run python tools/modding_lua_page.py"
            )
            return 1
        print("docs/modding/LUA.md matches MODDING.md")
        return 0
    TARGET.write_text(want, encoding="utf-8", newline="\n")
    print(f"wrote {TARGET.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
