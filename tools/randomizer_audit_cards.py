"""A fixed-seed batch of randomized cards made the way a run makes them (random_cards._make_bundles: randomizer.make_card,
whole bundles, randomizer.bootleg_names), for the text-versus-engine audit (_legacy/tests/frontend/test_randomizer_audit.mjs, Dec 13).

  python/python.exe -B tools/randomizer_audit_cards.py <out.json> [count=500] [seed=20261213]

out: {"cards": [{card, script, effects, parts, cond_kinds}, ...]} in id order."""

import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import randomizer as R


def batch(count, seed):
    rng = random.Random(seed)
    counter = iter(range(R.FIRST_ID, R.FIRST_ID + 10_000_000))
    used, taken, out = set(), set(), []
    for _ in range(count * 40):
        if len(out) >= count:
            break
        s = rng.random()
        made = R.make_card(random.Random(s), lambda: next(counter), used)
        if len(out) + len(made) > count:
            R.forget(made, used)
            continue
        R.bootleg_names(made, s, taken)
        out += made
    return out


def entry(c):
    c.setdefault("strings", R._strings(c))
    game = R.as_game_card(c)
    effects = c.get("effects")
    if effects is None and c.get("parts"):
        effects = [c["parts"]]
    # a rolled card has one effect: always-on when its actions are (an aura), otherwise used
    rolled = (
        "continuous"
        if effects
        and effects[0].get("acts")
        and all(p["k"] in R.AURAS for p in effects[0]["acts"])
        else "activated"
    )
    texts = (
        R.effect_texts(c)
        if c.get("effects")
        else ([[c.get("desc", ""), 1, rolled]] if effects else [])
    )
    return {
        **game,
        "effects": effects or [],
        "texts": texts,
        "parts": c.get("parts"),
        "slot": c.get("slot"),
        "cond_kinds": {
            p["k"]: R.CONDS.get(p["k"], {}).get("kind")
            for e in (effects or [])
            for p in e.get("conds", [])
        },
    }


COMPANION = re.compile(
    r'You can Ritual Summon this card with "[^"]+"\.|This card is used to Ritual Summon "[^"]+"\.'
)


def named_cards(entry, names):
    """The specific cards a card's text names (quoted names of real or randomized cards), except its own name and its
    Ritual partner ("You can Ritual Summon this card with ..."): what a player must find to use it (user, Dec 13).
    """
    card = entry["card"]
    text = COMPANION.sub("", card.get("desc", ""))
    found = [
        m for m in re.findall(r'"([^"]+)"', text) if m in names and m != card["name"]
    ]
    return list(dict.fromkeys(found))


def named_share(cards):
    names = {c["card"]["name"] for c in cards} | REAL_NAMES()
    effect_cards = [
        c
        for c in cards
        if c.get("effects") or c["card"].get("randomized", {}).get("materials")
    ]
    hits = [c for c in effect_cards if named_cards(c, names)]
    return len(hits), len(effect_cards), len(cards), hits


_real = []


def REAL_NAMES():
    if not _real:
        _real.append(
            {
                c["name"]
                for c in json.loads(
                    (ROOT / "data" / "era-cards.json").read_text(encoding="utf8")
                )
            }
        )
    return _real[0]


if __name__ == "__main__":
    out = sys.argv[1]
    count = int(sys.argv[2]) if len(sys.argv) > 2 else 500
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 20261213
    cards = [entry(c) for c in batch(count, seed)]
    Path(out).write_text(
        json.dumps({"seed": seed, "cards": cards}, ensure_ascii=False), encoding="utf8"
    )
    hit, with_effects, total, _ = named_share(cards)
    print(
        f"{len(cards)} cards -> {out}; {hit} of {with_effects} cards with effects or materials ({hit / max(1, with_effects):.1%}, "
        f"{hit / max(1, total):.1%} of all) name a specific card"
    )
