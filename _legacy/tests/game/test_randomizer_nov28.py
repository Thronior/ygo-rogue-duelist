"""Randomizer fixes of Nov 28 (Discord Nov 27-28), the generator side. tests/frontend/test_randomizer_nov28.mjs runs this file and
then plays the cards it writes in the duel engine.
  python/python.exe -B tests/game/test_randomizer_nov28.py                         generator checks
  python/python.exe -B tests/game/test_randomizer_nov28.py --engine-cards <out>    also writes the engine test's cards
Checks:
 - no randomized card is named after an Exodia or Destiny Board piece; a saved card with such a name is renamed, with every
   text that quotes it, the same way each time; leaving the names in changes no other card a seed makes
 - few effect categories: dealt cards show at most GENRE_CAP of the client's effect icons (GENRE_RX, the patterns of
   android/web/card-genres.js) past what a real card's whole effects bring; the cheap word filter in text_genres never
   changes a result
 - Reload's piece (shuffle_hand_draw_same, all=True) says "any number" (its Lua lets the player choose; engine test)
"""

import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import randomizer as R

FAILS = []


def check(ok, what):
    if not ok:
        FAILS.append(what)


def deal(seeds, count):
    out = []
    for seed in seeds:
        rng = random.Random(seed)
        ids = iter(range(R.FIRST_ID, R.FIRST_ID + 900000))
        used = set()
        for _ in range(count):
            out += R.make_card(random.Random(rng.random()), lambda: next(ids), used)
    return out


def names():
    cards = deal((1, 2, 3, 4), 250)
    bad = [c["name"] for c in cards if c["name"] in R.WIN_PIECE_NAMES]
    check(not bad, f"randomized cards named after win pieces: {bad}")
    # a group holding only win pieces and one other card: the name always comes out as the other card
    group = [c for c in R.MONSTERS if c["name"] in R.WIN_PIECE_NAMES] + [R.MONSTERS[0]]
    for i in range(20):
        name, _ = R._name_art(random.Random(i), group, set())
        check(name["name"] not in R.WIN_PIECE_NAMES, f"_name_art gave {name['name']}")
    # with the names allowed again, a seed makes the same cards except the renamed ones: the run's generator is untouched
    keep = R.WIN_PIECE_NAMES
    R.WIN_PIECE_NAMES = frozenset()
    R._DEALERS.clear()
    loose = deal((1, 2, 3, 4), 250)
    R.WIN_PIECE_NAMES = keep
    R._DEALERS.clear()
    again = deal((1, 2, 3, 4), 250)
    renamed = [a["name"] for a in loose if a["name"] in keep]
    check(
        len(loose) == len(again),
        f"renaming changed the number of cards ({len(loose)} / {len(again)})",
    )
    for a, b in zip(loose, again):
        if a["name"] in keep or (
            a["parts"] == b["parts"]
            and a.get("effects") == b.get("effects")
            and a["name"] == b["name"]
        ):
            continue
        # another card that names a renamed card follows it; nothing else may change
        if not any(json.dumps(n)[1:-1] in json.dumps(a) for n in renamed):
            check(False, f"renaming changed another card: {a['name']} / {b['name']}")
    # a saved run from before: the card and every quote of its name are renamed, the same way each time
    piece = {
        "id": 191000005,
        "kind": "monster",
        "name": "Left Arm of the Forbidden One",
        "name_from": 7902349,
        "desc": "A normal monster.",
        "parts": {c: [] for c in R.CATEGORIES},
    }
    other = {
        "id": 191000006,
        "kind": "spell",
        "name": "Pot",
        "name_from": 55144522,
        "desc": 'Add 1 "Left Arm of the Forbidden One" from your Deck to your hand.',
        "parts": {
            **{c: [] for c in R.CATEGORIES},
            "acts": [
                {
                    "k": "search_named",
                    "names": ["Left Arm of the Forbidden One"],
                    "code": 191000005,
                }
            ],
        },
        "effects": [
            {
                "kind": "activated",
                "acts": [
                    {"k": "search_named", "name": "Left Arm of the Forbidden One"}
                ],
            }
        ],
    }
    first = json.loads(json.dumps([piece, other]))
    second = json.loads(json.dumps([piece, other]))
    check(
        R.rename_win_pieces(first) and R.rename_win_pieces(second),
        "rename_win_pieces found nothing to rename",
    )
    text = json.dumps(first)
    check(
        "Forbidden One" not in text,
        f"a win piece name is left after renaming: {text[:300]}",
    )
    check(first == second, "renaming is not stable")
    new = first[0]["name"]
    check(
        f'"{new}"' in first[1]["desc"]
        and first[1]["parts"]["acts"][0]["names"] == [new]
        and first[1]["effects"][0]["acts"][0]["name"] == new,
        f"quotes and named pieces do not follow the new name {new}: {first[1]}",
    )
    check(not R.rename_win_pieces(first), "renamed cards are renamed again")
    # a saved run loads (random_cards.install) without the name, and the client gets no card with it
    import random_cards as RC

    run = {}
    RC.start_pool(run, random.Random(3), size=12)
    saved = RC._decode(run["random_cards"]["blob"])
    saved[0]["name"] = "Left Arm of the Forbidden One"
    saved[1]["desc"] = (
        saved[1].get("desc") or ""
    ) + ' Add 1 "Left Arm of the Forbidden One".'
    run["random_cards"].update(blob=RC._encode(saved), key="nov28-old-run")
    RC.uninstall()
    RC.install(run)
    check(
        not any("Forbidden One" in json.dumps(x) for x in RC.client_cards()),
        'a loaded run still has a "Forbidden One" randomized card',
    )
    RC.uninstall()
    return len(cards), len(renamed)


def genres():
    # the word filter only skips patterns that cannot match
    rows = json.loads((ROOT / "data/era-cards.json").read_text(encoding="utf8"))
    for r in rows:
        d = r.get("desc") or ""
        full = {k for k, rx in R.GENRE_RX.items() if rx.search(d)}
        if R.text_genres(d) != full:
            FAILS.append(
                f"word filter changes the categories of {r['name']}: {sorted(full ^ R.text_genres(d))}"
            )
            break
    check(
        R._genres_fit({"a", "b"}, {"c"})
        and not R._genres_fit({"a", "b", "c"}, {"d"})
        and R._genres_fit({"a", "b", "c", "d"}, {"a"}),
        "_genres_fit",
    )
    cards = [c for c in deal((5, 6, 7), 250) if not c.get("flavor") and c.get("desc")]
    over = [c for c in cards if len(R.text_genres(c["desc"])) > R.GENRE_CAP]
    # what is left over the cap is a real card's own whole effects (Necrovalley, Obelisk ...): under 4% (it was 11%)
    check(
        len(over) <= len(cards) * 0.04,
        f"{len(over)} of {len(cards)} cards show more than {R.GENRE_CAP} effect categories",
    )
    rolled_over = [
        c["name"] for c in over if c.get("effects") is None and c["slot"] != "s_ritual"
    ]
    check(len(rolled_over) <= 2, f"rolled cards over the cap: {rolled_over}")
    return len(cards), len(over)


def reload_text():
    for p in (
        {"k": "shuffle_hand_draw_same", "all": True},
        {"k": "shuffle_hand_draw_same"},
    ):
        t = R._act_text(p, {"slot": "s_normal", "name": "X"})
        check("any number of cards" in t, f"Reload text: {t}")


# ---------------------------------------------------------------- cards for the engine test
def _base(cid, kind, slot, effects, **extra):
    group = (
        R.MONSTERS if kind == "monster" else R.SPELLS if kind == "spell" else R.TRAPS
    )
    c = {
        "id": cid,
        "kind": kind,
        "slot": slot,
        "name": f"Nov28 {extra.pop('label')}",
        "name_from": group[0]["id"],
        "art_from": group[1]["id"],
        "level": 0,
        "effects": effects,
        "log": [],
    }
    c.update(extra)
    c["parts"] = next(
        (
            {k: e.get(k, []) for k in R.CATEGORIES}
            for e in effects
            if e["kind"] != "rule"
        ),
        {k: [] for k in R.CATEGORIES},
    )
    c["desc"] = R._deal_text(c)
    c["strings"] = R._strings(c)
    return c


def E(kind, acts, costs=(), whole=True):
    return {
        "kind": kind,
        **({"whole": True} if whole else {}),
        "conds": [],
        "costs": list(costs),
        "acts": list(acts),
        "limits": [],
        "others": [],
    }


def spell(cid, slot, sub, label, effects):
    return _base(
        cid,
        "spell",
        slot,
        effects,
        label=label,
        sub=sub,
        data_type=R.TYPE_SPELL | R.SPELL_TYPES[sub],
        type="Spell Card",
        type_line=f"[Spell Card{'' if sub == 'Normal' else ' / ' + sub}]",
    )


def monster(cid, label, effects, level=4):
    return _base(
        cid,
        "monster",
        "m_main",
        effects,
        label=label,
        frame="effect",
        level=level,
        race="Warrior",
        attribute="EARTH",
        atk=1000,
        defense=1000,
        atk_from=R.MONSTERS[0]["id"],
        def_from=R.MONSTERS[0]["id"],
        data_type=R.TYPE_MONSTER | R.TYPE_EFFECT,
        type="Effect Monster",
        type_line="[Warrior/Effect]",
    )


def engine_cards():
    first = R.FIRST_ID + 995000
    cards = {
        "swords": spell(
            first,
            "s_normal",
            "Normal",
            "Swords",
            [E("continuous", [{"k": "swords_revealing"}])],
        ),
        "steelcage": spell(
            first + 1,
            "s_normal",
            "Normal",
            "Steelcage",
            [E("activated", [{"k": "nightmares_steelcage"}])],
        ),
        "wave": spell(
            first + 2,
            "s_cont",
            "Continuous",
            "Wave",
            [
                E("continuous", [{"k": "wave_motion_counter"}]),
                E("activated", [{"k": "wave_motion_damage"}], [{"k": "send_self"}]),
            ],
        ),
        "slifer": monster(
            first + 3,
            "Slifer",
            [E("rule", [{"k": "slifer_divine_beast"}], whole=False)],
        ),
        "obelisk": monster(
            first + 4,
            "Obelisk",
            [E("rule", [{"k": "obelisk_divine_beast"}], whole=False)],
        ),
        "ra": monster(
            first + 5, "Ra", [E("rule", [{"k": "ra_divine_beast"}], whole=False)]
        ),
        "reload": spell(
            first + 6,
            "s_normal",
            "Normal",
            "Reload",
            [
                E(
                    "activated",
                    [{"k": "shuffle_hand_draw_same", "all": True}],
                    whole=False,
                )
            ],
        ),
    }
    return {k: R.as_game_card(c) for k, c in cards.items()}, {
        k: v for k, v in R.GENRE_RX.items()
    }


def main():
    made, renamed = names()
    shown, over = genres()
    reload_text()
    if sys.argv[1:2] == ["--engine-cards"]:
        cards, rx = engine_cards()
        Path(sys.argv[2]).write_text(
            json.dumps(
                {
                    "cards": cards,
                    "genres": {k: v.pattern for k, v in rx.items()},
                    "cap": R.GENRE_CAP,
                    "fails": FAILS,
                },
                ensure_ascii=False,
            ),
            encoding="utf8",
        )
    for f in FAILS:
        print("FAIL", f)
    if FAILS:
        sys.exit(1)
    print(
        f"PASS (generator): no win-piece names in {made} cards ({renamed} would have had one, renamed without changing other cards); "
        f'{over} of {shown} cards over {R.GENRE_CAP} effect categories (real whole effects); Reload text says "any number"'
    )


if __name__ == "__main__":
    main()
