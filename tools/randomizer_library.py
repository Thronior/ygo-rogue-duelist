"""Adds the Card Injector's effect library (user, 2026-12-08: "Rogue Duelist randomizer effects library.zip") to the
game's randomizer and the Mod Maker: the blocks that are new and broken down into one piece each.

  python/python.exe tools/randomizer_library.py "<unzipped library folder>"

Writes
  data/randomizer/library-blocks.json  the blocks' randomizer side (cat, meta) and one deal piece per block (bags);
                                       randomizer.py loads it (_load_library) into its tables.
  data/randomizer/library-lua.json     each block's Lua, as its own script rlib_<key>.lua. A card that uses a library
                                       block loads only those scripts (randomizer._deal_script), so a duel without one
                                       never reads them; build_android.py copies the file to android/web as
                                       randomizer-library.json, fetched only when a duel needs it (random-cards.js).

Which blocks (user's choice, 2026-12-08: all 9,555 single-piece blocks, a small share of the deal):
  - new: not a game block's key, and not a game block's wording;
  - one piece: one clause (no ";", one sentence, at most 110 characters), no card named in quotes, not leaning on its
    own card ("that sent monster", "the appropriate effect"), not a library-only device (pools, Counter costs...);
  - not in SKIP (blocks the engine test found broken: tools/tests/test_randomizer_library.mjs).
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
OUT = ROOT / "data/randomizer"
GAME_ZONES = {"deck", "hand", "gy", "banished", "deck_gy", "deck_hand", "deck_hand_gy"}
# randomizer.lua's local helpers the library's Lua uses: randomizer.lua exports them as Randomizer.L.
HELPERS = [
    "real_sel",
    "target",
    "forced",
    "real_locs",
    "field",
    "limit",
    "real_group",
    "real_ss_loc",
    "all",
    "fusion",
    "other",
    "relate",
    "real_ss_filter",
    "cost",
    "real_move",
    "zones",
    "real_can_move",
    "real_target_filter",
    "activated",
    "both",
]
TABLES = ("Act", "Event", "Cost", "Aura", "Rule", "State", "Limit", "Other")
SKIP_FILE = OUT / "library-skip.json"  # {key: why}, from the engine test


def lexed(text):
    """Lua text without comments (strings kept), blank lines dropped."""
    out, i, n = [], 0, len(text)
    while i < n:
        c = text[i]
        if text.startswith("--", i):
            m = re.match(r"--\[(=*)\[", text[i:])
            if m:
                end = text.find("]" + m.group(1) + "]", i)
                i = n if end < 0 else end + len(m.group(1)) + 2
            else:
                j = text.find("\n", i)
                i = n if j < 0 else j
            continue
        if c in "\"'":
            j = i + 1
            while j < n and text[j] != c:
                j += 2 if text[j] == "\\" else 1
            out.append(text[i : j + 1])
            i = j + 1
            continue
        m = re.match(r"\[(=*)\[", text[i:])
        if m:
            end = text.find("]" + m.group(1) + "]", i)
            j = n if end < 0 else end + len(m.group(1)) + 2
            out.append(text[i:j])
            i = j
            continue
        out.append(c)
        i += 1
    return "\n".join(l.rstrip() for l in "".join(out).splitlines() if l.strip())


def why_not(key, b, game_keys, game_texts):
    m, t = b["meta"], b["meta"].get("text", "") or ""
    norm = lambda s: re.sub(
        r"\s+", " ", re.sub(r"\{\w+\}", "{}", str(s or "").lower())
    ).strip(" .")
    if key in game_keys:
        return "a game block has this key"
    if (b["cat"], norm(m.get("text", m.get("tclause", "")))) in game_texts:
        return "a game block has this wording"
    for f in ("own_card", "pool", "counter", "alone", "gy_home", "needed"):
        if m.get(f):
            return "library-only device: " + f
    if re.search(r'"[^"{}]+"', t):
        return "names a card"
    if ";" in t or re.search(r"[.!] [A-Z●]", t) or "●" in t:
        return "more than one clause"
    if len(t) > 110:
        return "longer than one piece"
    if re.search(
        r"\b(that sent|that destroyed|the sent|those cards|appropriate effect)\b", t
    ):
        return "leans on its own card"
    return None


def plain(p):
    """A piece the deal can put on any card: no nested pieces, named cards, archetype tags or links."""
    if any(
        k in p
        for k in (
            "codes",
            "names",
            "code",
            "_nk",
            "_ar",
            "_sid",
            "link",
            "setcode",
            "exclude_codes",
            "bands",
            "inner",
            "alt",
        )
    ):
        return False
    if isinstance(p.get("zone"), str) and p["zone"] not in GAME_ZONES:
        return False
    return all(
        not isinstance(v, dict)
        and not (isinstance(v, list) and any(isinstance(x, (dict, list)) for x in v))
        for v in p.values()
    )


def main(lib):
    import randomizer as R

    lib = Path(lib)
    skip = (
        json.loads(SKIP_FILE.read_text(encoding="utf8")) if SKIP_FILE.exists() else {}
    )
    # The game's own blocks (randomizer.py marks the library's own with "_lib" once it has loaded them).
    game_keys = {
        k for t in R.CATEGORIES.values() for k, m in t.items() if not m.get("_lib")
    }
    norm = lambda s: re.sub(
        r"\s+", " ", re.sub(r"\{\w+\}", "{}", str(s or "").lower())
    ).strip(" .")
    game_texts = {
        (c, norm(m.get("text", m.get("tclause", ""))))
        for c, t in R.CATEGORIES.items()
        for m in t.values()
        if not m.get("_lib")
    }
    blocks, why = {}, {}
    for f in sorted((lib / "blocks").glob("*.json")):
        b = json.loads(f.read_text(encoding="utf8"))
        reason = why_not(b["key"], b, game_keys, game_texts) or skip.get(b["key"])
        if reason:
            why[b["key"]] = reason
            continue
        meta = dict(b["meta"])
        meta["real_only"] = True  # only dealt from the bags, never rolled freely
        blocks[b["key"]] = dict(cat=b["cat"], meta=meta)
    keys = set(blocks)
    # Lua: one script per block, with the helpers it uses and the library blocks it calls loaded first.
    lua = {}
    for key in sorted(keys):
        body = lexed((lib / "blocks" / (key + ".lua")).read_text(encoding="utf8"))
        words = set(
            re.findall(
                r"(?<![.:\w])([A-Za-z_]\w*)",
                re.sub(r'"(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\'', '""', body),
            )
        )
        helpers = [h for h in HELPERS if h in words]
        deps = sorted(
            {
                d
                for d in re.findall(r"R\.(?:%s)\.(\w+)" % "|".join(TABLES), body)
                if d in keys and d != key
            }
        )
        head = [
            "local R=Randomizer",
            'if R.LibDone["%s"] then return end' % key,
            'R.LibDone["%s"]=true' % key,
        ]
        head += ['Duel.LoadScript("rlib_%s.lua")' % d for d in deps]
        if helpers:
            head.append(
                "local %s=%s"
                % (",".join(helpers), ",".join("R.L." + h for h in helpers))
            )
        lua[key] = "\n".join(head) + "\n" + body + "\n"
    # One deal piece per block, from the first library card that uses it plainly, with that card's slot and timing.
    bags, placed = {}, set()
    for f in sorted((lib / "cards").glob("*.json"), key=lambda p: p.stem):
        card = json.loads(f.read_text(encoding="utf8"))
        slot = card.get("slot")
        for e in card.get("effects", []):
            kind = e.get("kind", "activated")
            if kind not in ("activated", "continuous") or e.get("anchor"):
                continue
            conds = e.get("conds", [])
            ev = next(
                (
                    p
                    for p in conds
                    if (
                        R.CATEGORIES["conds"].get(p.get("k"))
                        or blocks.get(p.get("k"), {}).get("meta")
                        or {}
                    ).get("kind")
                    == "event"
                ),
                None,
            )
            for cat in ("conds", "costs", "acts", "limits"):
                for p in e.get(cat, []):
                    k = p.get("k")
                    if (
                        k not in keys
                        or k in placed
                        or not plain(p)
                        or slot not in blocks[k]["meta"].get("fits", [])
                    ):
                        continue
                    q = dict(p, _s=slot)
                    if cat == "acts":
                        q["_e"] = ev["k"] if ev else None
                        if (
                            ev
                            and plain(ev)
                            and (ev["k"] in game_keys or ev["k"] in keys)
                        ):
                            q["_ev"] = {x: y for x, y in ev.items()}
                        bag = kind + "|acts"
                    elif cat == "conds":
                        bag = (
                            kind
                            + "|conds|"
                            + (
                                "event"
                                if blocks[k]["meta"].get("kind") == "event"
                                else "state"
                            )
                        )
                    else:
                        bag = kind + "|" + cat
                    bags.setdefault(bag, []).append(q)
                    placed.add(k)
    data = dict(
        source="Card Injector randomizer library (Card Injector v1.0.1), added 2026-12-08",
        blocks=blocks,
        bags=bags,
    )
    (OUT / "library-blocks.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    (OUT / "library-lua.json").write_text(
        json.dumps(lua, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    counts = {}
    for r in why.values():
        counts[r.split(":")[0]] = counts.get(r.split(":")[0], 0) + 1
    print(
        f"{len(blocks)} blocks added ({sum(len(v) for v in bags.values())} deal pieces), {len(why)} left out: {counts}"
    )
    print(
        f"library-blocks.json {(OUT / 'library-blocks.json').stat().st_size // 1024} KB, "
        f"library-lua.json {(OUT / 'library-lua.json').stat().st_size // 1024} KB"
    )


if __name__ == "__main__":
    main(sys.argv[1])
