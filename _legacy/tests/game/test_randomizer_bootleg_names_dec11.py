"""Bootleg names for randomized cards (Discord Dec 11: LittleFadeleaf's list of badly translated bootleg card names, more
from Max!; the user: "add it"). About 1 randomized card in randomizer.BOOTLEG_EVERY takes a name from the list.
  python/python.exe -B tests/game/test_randomizer_bootleg_names_dec11.py [--duel]
Checks: the rate; the names are kept exactly as written (typos too); a run never shows one twice; a saved run comes
back with the same names (reload); a Tag/Draft booster is the same on both devices; the cards are otherwise the very
cards they were before (same effects, stats, art, ids); texts that quote the card's own name ("once per turn") or its
Ritual partner follow the new name; client cards are marked bootleg. --duel also plays the bootleg cards (with their
bundles) in the real engine with tests/frontend/test_randomizer_engine.mjs."""

import json
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "android"))
import campaign as g
import random_cards as C
import randomizer as R

failed = 0


def check(ok, msg):
    global failed
    if not ok:
        failed += 1
        print("FAIL", msg)


# Discord Dec 11 (LittleFadeleaf + Max!): the list, exactly as written.
LIST = [
    "Fire-vomiting dragon",
    "Magic Dragon with wings",
    "Darkly Big Rabbi",
    "Fighter of Sun",
    "Dog Sufferer",
    "Yela Warrior",
    "Murder Circus",
    "Motorized Gear Man",
    "A training on the traveling person",
    "Obliterated Apostle",
    "Life Point That Sorcery",
    "Headon Attack Preparation",
    "Angle Succuba",
    "Remote Elder",
    "Juely",
    "Magic Hawk Dragon Servant",
    "Hungered Hamburgr",
    "Gifa Devil of Devil Tribe",
    "Super Magic Swordsman",
    "Shaping in Magic Filed",
    "Suck Collection Sky Child",
    "Thunder Immortal Plug God",
    "Amazon Secret Soup",
    "Iron Cavalry Samurai Gearfied",
    "Sword Saint Naked Gearfried",
    "Darkness Magic Boundary of War Samurai Dark Sword",
]
check(list(R.BOOTLEG_NAMES) == LIST, "the bootleg list differs from the Discord list")
real = {c["name"] for c in R.POOL}
check(not set(LIST) & real, "a bootleg name is a real card name")


# 1. Rate and stability across both devices (Discord Dec 11): Tag/Draft boosters from seeds.
boosters = [(1000 + k, C.draft_first(k % 2, k // 2)) for k in range(80)]
made = [C.draft_booster(seed, first) for seed, first in boosters]
cards = [c for b in made for c in b]
boot = [c for c in cards if c.get("bootleg")]
rate = len(boot) / len(cards)
print(
    f"Tag/Draft boosters: {len(boot)} of {len(cards)} cards bootleg (1 in {len(cards) / max(1, len(boot)):.1f}; BOOTLEG_EVERY={R.BOOTLEG_EVERY})"
)
check(
    1 / (R.BOOTLEG_EVERY * 1.6) <= rate <= 1 / (R.BOOTLEG_EVERY * 0.7),
    f"rate {rate:.3f} far from 1 in {R.BOOTLEG_EVERY}",
)
check(all(c["name"] in LIST for c in boot), "a bootleg card has a name not on the list")
for b in made:
    names = [c["name"] for c in b if c.get("bootleg")]
    check(
        len(names) == len(set(names)), f"a bootleg name twice in one booster: {names}"
    )
again = [C.draft_booster(seed, first) for seed, first in boosters]
check(
    [[(c["id"], c["name"], c["desc"]) for c in b] for b in made]
    == [[(c["id"], c["name"], c["desc"]) for c in b] for b in again],
    "the same booster seed built other names or texts (the two Tag devices would disagree)",
)
via_room = C.draft_cards({"players": [[1000, 1002], [1001]]})
check(
    [x["card"]["name"] for x in via_room["cards"]]
    == [c["name"] for c in made[0] + made[2] + made[1]],
    "draft_cards names differ from draft_booster",
)
check(
    any(
        x["card"]["randomized"].get("bootleg")
        for x in C.draft_cards({"players": [[s for s, _ in boosters[:40:2]]]})["cards"]
    ),
    "no client card is marked bootleg",
)

# 2. The cards are the same cards as before (only the name changed): same generator draws, same effects and stats.
saved = R.BOOTLEG_EVERY
R.BOOTLEG_EVERY = 0
plain = [C.draft_booster(seed, first) for seed, first in boosters]
R.BOOTLEG_EVERY = saved
key = lambda c: (
    c["id"],
    c.get("kind"),
    c.get("slot"),
    c.get("atk"),
    c.get("defense"),
    c.get("level"),
    c.get("art_from"),
    c.get("name_from"),
    R._engine_data(c)["type"],
)
check(
    [key(c) for b in plain for c in b] == [key(c) for c in cards],
    "bootleg names changed the cards themselves",
)
renamed = 0
for b, p in zip(made, plain):
    swap = {q["name"]: c["name"] for c, q in zip(b, p) if c.get("bootleg")}
    for c, q in zip(b, p):
        if not c.get("bootleg"):
            check(
                c["name"] == q["name"],
                f"{q['name']} was renamed without the bootleg mark",
            )
        # every text of the booster reads as before with the new names in (own "once per turn", Ritual partner, pieces)
        want = q["desc"]
        for o, n in swap.items():
            want = want.replace(f'"{o}"', f'"{n}"')
        check(
            c["desc"] == want,
            f"{c['name']}: text did not follow the new names\n  {c['desc']!r}\n  {want!r}",
        )
        if c.get("bootleg"):
            renamed += 1
            check(
                f'"{q["name"]}"' not in " ".join(x["desc"] for x in b),
                f'{c["name"]}: its old name "{q["name"]}" is still quoted',
            )
            check(
                c["strings"][1] == f'Pay LP to keep "{c["name"]}"?',
                f"{c['name']}: strings keep the old name",
            )
own = [c for c in boot if f'"{c["name"]}"' in c["desc"]]
ritual = [
    c
    for b in made
    for c in b
    if c.get("bootleg") and (c.get("ritual_spell") or c.get("ritual_for"))
]
print(
    f'{renamed} renamed; {len(own)} quote their own new name ("once per turn" lines); {len(ritual)} in a Ritual pair'
)
check(renamed == len(boot), "renamed count")

# 3. A solo run: Random Packs over a run, no name twice, and a reload brings back the same names.
run = {"pool": []}
for _ in range(45):
    run["pool"] += C.open_pack(run, random.Random(len(run["pool"])))
solo = [C._cards[c] for c in run["pool"]]
names = [c["name"] for c in solo if c.get("bootleg")]
print(
    f"solo run: {len(names)} bootleg names in {len(solo)} cards, {len(set(names))} different"
)
check(
    len(names) == len(set(names)), f"a bootleg name twice in one run: {sorted(names)}"
)
check(len(names) >= len(LIST) // 2, "too few bootleg names in a 405-card run")
before = {c: (g.BY_ID[c]["name"], g.BY_ID[c]["desc"]) for c in run["pool"]}
saved_run = json.loads(json.dumps(run))
C.uninstall()
check(run["pool"][0] not in g.BY_ID, "uninstall kept the cards")
C.install(saved_run)
check(
    {c: (g.BY_ID[c]["name"], g.BY_ID[c]["desc"]) for c in saved_run["pool"]} == before,
    "a reloaded run shows other names or texts",
)
check(
    sum(1 for x in C.client_cards() if x["card"]["randomized"].get("bootleg"))
    == len(names),
    "reloaded client cards lost the bootleg mark",
)
# once the list is used up, cards keep their real names (no bootleg name twice)
run2 = {"pool": []}
C.start_pool(run2, random.Random(5), size=500)
pool = [c["name"] for c in C._cards.values() if c.get("bootleg")]
print(
    f"Copycat's Randomizer pool of 500: {len(pool)} bootleg names, {len(set(pool))} different"
)
check(len(pool) == len(set(pool)), "a bootleg name twice in a Copycat pool")

# 4. A mod that sets where names come from keeps its own names.
R.NAME_POOLS[id(R.MONSTERS)] = R.MONSTERS
try:
    check(
        not R.bootleg_names(C.draft_booster(1000, C.draft_first(0, 0)), 0.5, set()),
        "bootleg names under a mod name pool",
    )
finally:
    R.NAME_POOLS.clear()

# 5. --duel: the bootleg cards (with their bundles) in the real duel engine.
if "--duel" in sys.argv:
    run3 = {"pool": []}
    for _ in range(60):
        run3["pool"] += C.open_pack(run3, random.Random(9000 + len(run3["pool"])))
    ids = set()
    for c in C._cards.values():
        if c.get("bootleg"):
            ids |= {
                c["id"],
                *([c["ritual_spell"]] if c.get("ritual_spell") else []),
                *([c["ritual_for"]] if c.get("ritual_for") else []),
            }
    out = [
        {**R.as_game_card(c), "parts": c["parts"], "slot": c["slot"]}
        for c in sorted(C._cards.values(), key=lambda c: c["id"])
        if c["id"] in ids
    ]
    tmp = Path(tempfile.mkdtemp()) / "bootleg-cards.json"
    tmp.write_text(json.dumps({"cards": out}), encoding="utf8")
    print(
        f"duel: {len(out)} cards ({sum(1 for x in out if x['card']['randomized'].get('bootleg'))} bootleg) -> {tmp}"
    )
    r = subprocess.run(
        [
            str(ROOT / "runtime/ai/node.exe"),
            str(ROOT / "tests/frontend/test_randomizer_engine.mjs"),
            str(tmp),
            "12",
            str(len(out)),
        ],
        capture_output=True,
        text=True,
        encoding="utf8",
        cwd=ROOT,
    )
    lines = r.stdout.splitlines()
    print("\n".join(l for l in lines if not l.startswith("ok ")))
    rows = [l for l in lines if l.startswith(("ok ", "FAIL "))]
    check(
        r.returncode == 0 and rows and not any(l.startswith("FAIL") for l in rows),
        "bootleg cards failed in the duel engine",
    )
    played = [
        l
        for l in rows
        if any(n in l for n in LIST)
        and (" activated 0," not in l or " summoned 0," not in l)
    ]
    print(f"{len(played)} bootleg cards were activated or summoned in duels")
    check(played, "no bootleg card was used in a duel")

print("FAILED" if failed else "ok", failed)
sys.exit(1 if failed else 0)
