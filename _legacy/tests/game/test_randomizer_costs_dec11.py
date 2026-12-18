"""Every cost block randomizer.py can roll has a Lua definition with both check= and pay= (Dec 11).

Randomizer.Build pays a card's costs through R.Cost[key].pay (randomizer.lua cost() and run_band()), so a cost
defined with any other name errors when it is paid. remove_spell_counters_cost had op= instead of pay= (found
Dec 11 by the readable-code comment pass); the copy in the Mod Maker and the one inside scripts.json stay equal.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import randomizer

lua = (ROOT / "data/randomizer/randomizer.lua").read_text(encoding="utf8")


def block_after(start):
    """The text of the {...} table that opens at lua[start], skipping braces inside strings and comments."""
    depth, i, quote = 0, start, None
    while i < len(lua):
        c = lua[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = None
        elif lua.startswith("--", i):
            i = lua.find("\n", i)
            continue
        elif c in "'\"":
            quote = c
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return lua[start : i + 1]
        i += 1
    raise AssertionError("unclosed table at %d" % start)


table = block_after(lua.index("{", lua.index("\nR.Cost={")))
# R.Cost.a=R.Cost.b: the cost reuses another one's check and pay.
ALIASES = dict(re.findall(r"(?:^|\n)R\.Cost\.(\w+)=R\.Cost\.(\w+)\s", lua))
missing, broken = [], []
for key in randomizer.COSTS:
    while key in ALIASES:
        key = ALIASES[key]
    m = re.search(r"(?:^|\n)\t" + re.escape(key) + r"=\{", table) or re.search(
        r"(?:^|\n)R\.Cost\." + re.escape(key) + r"=\{", lua
    )
    if not m:
        missing.append(key)
        continue
    source = table if m.re.pattern.startswith("(?:^|\\n)\\t") else lua
    offset = (lua.index(table) if source is table else 0) + m.end() - 1
    body = block_after(offset)
    if not re.search(r"\bcheck\s*=", body) or not re.search(r"\bpay\s*=", body):
        broken.append(key)
assert not broken, "costs without check= and pay=: %s" % broken
assert not missing, "costs with no Lua definition: %s" % missing
assert (ROOT / "mod-maker/game/lua/randomizer.lua").read_text(encoding="utf8") == lua, (
    "Mod Maker copy differs"
)
scripts = json.loads((ROOT / "android/web/scripts.json").read_text(encoding="utf8"))
assert scripts["randomizer.lua"] == lua, (
    "scripts.json randomizer.lua is stale: run tools/build_android.py"
)
print(
    "PASS every rolled cost has check= and pay= (%d costs); Mod Maker and scripts.json copies match"
    % len(randomizer.COSTS)
)
