"""Write data/archetypes.json: archetypes with at least two monsters in the card pool, and which of them Name Changer offers.

Names come from EDOPro's runtime/config/strings.conf. Set codes are the card pool's (campaign data) together with the
duel engine's (android/web/public/engine-data.json), which the duel actually reads: Red-Eyes Black Dragon is "Red-Eyes" there.
Rerun after the card pool, card scripts or relic scripts change.

Name Changer (Voidmaster94 on itch, user 2026-12-07: "no benefit to choosing an archetype with no support"): an archetype
is offered only when something in the game checks for it by archetype, which is the only thing Name Changer's added set
code changes. That is a card in the card pool whose shipped duel script checks the set code (IsSetCard and its variants;
the listed_series / material_setcode metadata does not count), or a relic, loadout or fused relic whose Lua does. A check
for a parent archetype counts for its sub-archetypes (a "Guardian" check also sees "Gate Guardian"), as in the core.
Name Changer's Toon also makes monsters Toon monsters, which the Toon cards check as well. Since 2026-12-07 a relic whose
text asks for the archetype as one ('"X" monsters', '"X" cards', "X monsters") counts as well (relic_mentions).
"""

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import campaign as g

FUSION = 0x46  # The Polymerization/Fusion set names spells, not a monster family.
# Kept off Name Changer's list (user, 2026-12-12): Horus the Black Flame Dragon. Since the card scripts come from one
# EDOPro version (tools/card_scripts.py), Horus' Servant's script counts as support for it; the list stays as it was.
NOT_FOR_NAME_CHANGER = {0x1003}
# Game modules that build relic, loadout and fused-relic Lua (scanned for IsSetCard checks).
# relics_dec9b (Discord, Dave, 2026-12-12: "Is it intended for the name changer to not consider the Agents an archetype?"):
# the Dec 9 batch's Ninja, Knight and Agent relics check their archetypes there, so it is scanned too.
RELIC_MODULES = (
    "approved_relic_effects",
    "artifact_effects",
    "passives",
    "relic_fusions",
    "variant_relics",
    "feedback_update",
    "artifact_expansion",
    "approved_relics",
    "choice_relics",
    "relics_dec9b",
)
CHECK = re.compile(r"Is\w*SetCard\w*\s*(?:\(|,)\s*(\{[^}]*\}|[^\n)]*)")
TOKEN = re.compile(r"\b0x[0-9a-fA-F]+\b|\b[A-Za-z_][A-Za-z0-9_]*\b")


def set_names():
    names = {}
    for line in (
        (ROOT / "runtime/config/strings.conf").read_text(encoding="utf8").splitlines()
    ):
        m = re.match(r"!setname 0x([0-9a-fA-F]+) (.+)", line.strip())
        if m:
            names[int(m.group(1), 16)] = m.group(2).split("\t")[0].split("|")[0].strip()
    return names


def lua_constants():
    text = (ROOT / "runtime/script/archetype_setcode_constants.lua").read_text(
        encoding="utf8"
    )
    return {
        m.group(1): int(m.group(2), 16)
        for m in re.finditer(r"^(SET_[A-Z0-9_]+)\s*=\s*(0x[0-9a-fA-F]+)", text, re.M)
    }


def checked_codes(text, resolve):
    """Set codes a script's IsSetCard-style checks name."""
    out = set()
    for m in CHECK.finditer(text):
        for token in TOKEN.findall(m.group(1)):
            value = resolve(token)
            if value and 0 < value < 0x10000:
                out.add(value)
    return out


def card_checks(consts):
    """{set code: card names} for the card pool's scripts (the shipped scripts.json, else runtime/script)."""
    try:
        scripts = json.loads(
            (ROOT / "android/web/public/scripts.json").read_text(encoding="utf8")
        )
    except (OSError, ValueError):
        scripts = {}
    resolve = lambda t: int(t, 16) if t.startswith("0x") else consts.get(t)
    out = defaultdict(set)
    for c in g.CARDS:
        text = scripts.get(f"c{c['id']}.lua")
        if text is None:
            path = next(
                (
                    p
                    for p in (
                        ROOT / "runtime/script/official" / f"c{c['id']}.lua",
                        ROOT / "runtime/script/custom" / f"c{c['id']}.lua",
                    )
                    if p.exists()
                ),
                None,
            )
            text = path.read_text(encoding="utf8") if path else ""
        for code in checked_codes(text, resolve):
            out[code].add(c["name"])
    return out


def relic_checks(consts):
    """{set code: relic modules} for the relic Lua the game builds; archetype_atk relics name theirs in their filter."""
    import importlib

    from content import ART_INFO

    out = defaultdict(set)
    for name in RELIC_MODULES:
        module = importlib.import_module(name)

        def resolve(t, module=module):
            if t.startswith("0x"):
                return int(t, 16)
            if t in consts:
                return consts[t]
            value = getattr(module, t, None)
            if isinstance(value, int) and not isinstance(value, bool):
                return value
            if isinstance(value, str):
                return (
                    int(value, 16)
                    if re.fullmatch(r"0x[0-9a-fA-F]+", value)
                    else consts.get(value)
                )
            return None

        for code in checked_codes(
            Path(module.__file__).read_text(encoding="utf8"), resolve
        ):
            out[code].add(name)
    for key, info in ART_INFO.items():
        if info.get("effect") == "archetype_atk" and re.fullmatch(
            r"0x[0-9a-fA-F]+", str(info.get("filter") or "")
        ):
            out[int(info["filter"], 16)].add(key)
    return out


# Relic wording (user, 2026-12-07): a relic, shadow relic, fused relic or loadout relic whose text asks for the archetype
# as one ('"Sphinx" monster', '"Blue-Eyes" or "Red-Eyes" monster', "Harpie monsters", "Archfiend card") counts too. A
# relic naming one specific card ("Blue-Eyes White Dragon", "Harpie Lady") does not, nor an archetype name that is also a
# monster Type ("Aqua, Fish and Sea Serpent monsters" are Types).
NOUN = r"(?:monsters?|cards?|Spells?|Traps?|Spell Cards?|Trap Cards?)\b"
QUOTED = re.compile(
    r'((?:["“][^"”]+["”](?:,\s*|\s+or\s+|\s+and\s+|\s+and/or\s+))*["“][^"”]+["”])\s+'
    + NOUN
)


def relic_mentions(archetypes):
    """{archetype name: relic keys whose text asks for it as an archetype}."""
    from content import ARTIFACTS

    races = {c.get("race") for c in g.CARDS if c["data"]["type"] & 1}
    wanted = {n for n in archetypes if n not in races}
    out = defaultdict(set)
    for key, row in ARTIFACTS.items():
        if key == "name_changer":
            continue  # its own text ("Choosing Toon also makes them Toon monsters")
        text = row[2]
        for m in QUOTED.finditer(text):
            for name in re.findall(r'["“]([^"”]+)["”]', m.group(1)):
                if name in wanted:
                    out[name].add(key)
        for name in wanted:
            if re.search(r'(?<![\w"“])' + re.escape(name) + r"\s+" + NOUN, text):
                out[name].add(key)
    return out


def in_set(check, code):
    return (code & 0xFFF) == (check & 0xFFF) and (code & check) == check


def generate():
    rows, checks = build()
    (ROOT / "data/archetypes.json").write_text(
        json.dumps({"archetypes": rows}, indent=1, ensure_ascii=False) + "\n",
        encoding="utf8",
    )
    return rows, checks


def build():
    """(rows for data/archetypes.json, {set code: what checks it}) from the current card pool and scripts."""
    names = set_names()
    consts = lua_constants()
    try:
        engine = json.loads(
            (ROOT / "android/web/public/engine-data.json").read_text(encoding="utf8")
        )
    except (OSError, ValueError):
        engine = {}

    def setcodes(c):
        return set(c["data"].get("setcodes") or []) | set(
            (engine.get(str(c["id"])) or {}).get("setcodes") or []
        )

    used = Counter(s for c in g.CARDS if c["data"]["type"] & 1 for s in setcodes(c))
    checks = defaultdict(set)
    mentions = relic_mentions([names[x] for x in used if x in names])
    for source in (card_checks(consts), relic_checks(consts)):
        for code, who in source.items():
            checks[code] |= who
    rows = []
    for s, n in used.items():
        if s not in names or n < 2 or s == FUSION:
            continue
        support = sorted(
            {w for check, who in checks.items() if in_set(check, s) for w in who}
            | mentions.get(names[s], set())
        )
        rows.append(
            {
                "setcode": s,
                "name": names[s],
                "monsters": n,
                "name_changer": bool(support) and s not in NOT_FOR_NAME_CHANGER,
            }
        )
    rows.sort(key=lambda r: r["name"].casefold())
    return rows, checks


if __name__ == "__main__":
    rows, checks = generate()
    print(
        len(rows),
        "archetypes,",
        sum(r["name_changer"] for r in rows),
        "for Name Changer",
    )
    if "-v" in sys.argv:
        for r in rows:
            print(
                ("+" if r["name_changer"] else "-"),
                r["name"],
                hex(r["setcode"]),
                "|",
                ", ".join(
                    sorted(
                        {
                            w
                            for c, who in checks.items()
                            if in_set(c, r["setcode"])
                            for w in who
                        }
                    )
                ),
            )
