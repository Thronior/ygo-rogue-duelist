"""itch.io comments of 2026-12-07 (second batch):
1. Tag relic weights for both players (DwayneHardt: a Yugi + Seto team never saw a Blue-Eyes relic).
2. Name Changer offers only archetypes with support, Red-Eyes included (Voidmaster94).
3. Cursed Restock's drawback says one purchase per shop stock, the first stock included (crimsonvarkid).
"""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "tools"))
(ROOT / "temp").mkdir(exist_ok=True)
import approved_relics as ar
import archetype_relics as arc
import campaign as game
import choice_relics
import content
import relic_affinity as ra
import shop_rewards
import storage

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="itch-dec7b-"))
game.SAVE = storage.ROOT / "run.json"
from campaign_expansion import shop_relic_eligible
from tag_campaign import TagCampaign

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


# 1. Tag: Yugi hosts, Seto joins with the Blue-Eyes.
p = storage.profile()
p["unlocked"] = list(range(len(content.CHARACTERS)))
s = TagCampaign([0, 1], [p, p], seed=7)
ids = lambda *names: [game.BY_NAME[n]["id"] for n in names]
DM = ids("Dark Magician") * 3 + ids("Celtic Guardian") * 17
BE = (
    ids("Blue-Eyes White Dragon") * 3
    + ids("Blue-Eyes Shining Dragon")
    + ids("Mystic Horseman") * 16
)
s.players[0].update(pool=DM, selected=list(range(20)))
s.players[1].update(pool=BE, selected=list(range(20)))
host, mate = s.players
BLUE = ("blue_eyes_radiance", "twin_eyes", "dragon_blood_fusion")
ok(
    ra.TAG_PARTNER is None and not any(shop_relic_eligible(host, k) for k in BLUE),
    "solo rules: the host alone has no Blue-Eyes card, so no Blue-Eyes relic",
)
with s.scope(0):
    ok(
        all(shop_relic_eligible(host, k) for k in BLUE),
        "Tag: the host's shared shop offers the teammate's Blue-Eyes relics",
    )
    ok(
        shop_relic_eligible(host, "magicians_bond"),
        "and still the host's own Dark Magician relics",
    )
    # Named cards (NOT_OWNED) take half from each player: x0.3 for the host who lacks them, x1 for the teammate.
    solo = arc._offer_weights_one(["blue_eyes_radiance"], host)["blue_eyes_radiance"][0]
    tag = arc.offer_weights(["blue_eyes_radiance"], host)["blue_eyes_radiance"][0]
    ok(
        abs(tag - solo * (0.5 * arc.NOT_OWNED + 0.5) / arc.NOT_OWNED) < 1e-9,
        f"named-card factor averaged: {solo} -> {tag}",
    )
    ok(
        arc.pool_factor("blue_eyes_radiance", host) == arc.NOT_OWNED
        and arc.pool_factor("blue_eyes_radiance", mate) == 1.0,
        "pool_factor per player",
    )
with s.scope(1):
    ok(
        shop_relic_eligible(mate, "magicians_bond")
        and shop_relic_eligible(mate, "twin_eyes"),
        "the same from the teammate's seat",
    )
# Broken Limiter's copies factor: half from each pool.
with s.scope(0):
    host["pool"] = (
        ids("Dark Magician", "Celtic Guardian", "Feral Imp") * 3
    )  # at most 3 copies: x1; the teammate's 16 Horsemen: x10
    w = arc.offer_weights(["broken_limiter"], host)["broken_limiter"][0]
    base = arc._offer_weights_one(["broken_limiter"], host)["broken_limiter"][0]
    hf, mf = (
        arc.copies_factor("broken_limiter", host),
        arc.copies_factor("broken_limiter", mate),
    )
    ok(
        hf == 1.0
        and mf == arc.BOOST_CAP
        and abs(w - base * (0.5 * hf + 0.5 * mf)) < 1e-9,
        f"Broken Limiter averaged ({hf} host, {mf} teammate)",
    )
    host["pool"] = DM
ok(ra.TAG_PARTNER is None, "the partner is cleared after the scope")
# The encounter screen's guaranteed relics (rolled outside the scope) see the teammate too.
rng = random.Random(3)
seen = set()
for _ in range(60):
    seen |= {
        v.get("relic")
        for v in shop_rewards.route_rewards([2, 3, 4, 5, 6], rng, p, s.players).values()
    }
ok(
    seen & set(BLUE),
    "guaranteed opponent relics include the teammate's Blue-Eyes relics",
)
ok(ra.TAG_PARTNER is None, "route_relics restores the partner")
# Solo route relics never see a partner.
solo_seen = set()
for _ in range(40):
    solo_seen |= {
        v.get("relic")
        for v in shop_rewards.route_rewards([2, 3, 4, 5, 6], rng, p, host).values()
    }
ok(
    not solo_seen & set(BLUE),
    "a lone run with no Blue-Eyes card still gets no Blue-Eyes relic",
)
# Both players' picked categories favour their relics in the shop after a Duel.
captured = []
real = arc.shop_sample


def spy(options, count, run, rng, favored=(), *a, **k):
    captured.append(frozenset(favored))
    return real(options, count, run, rng, favored, *a, **k)


arc.shop_sample = spy
try:
    for r in s.players:
        r.update(
            opponent=2,
            stage="shop",
            bias="Spellcaster",
            tag_shop_rewards=[
                dict(key="Spellcaster", label="x", pack="EN-LOB"),
                dict(key="Dragon", label="y", pack="EN-LOB"),
            ],
        )
    with s.scope(0):
        game.restock(host, random.Random(5))
finally:
    arc.shop_sample = real
ok(
    captured
    and captured[-1]
    == shop_rewards.category_relics("Spellcaster")
    | shop_rewards.category_relics("Dragon"),
    "Tag favours both picked categories",
)

# 1b. Symmetry (user, 2026-12-07: "both players count for all things that can influence weight"): Yugi hosting Seto and
# Seto hosting Yugi, same Decks, give the same relic pool, relic weights, theme chances, single and category weights,
# bonus stock and shadow relics.
import campaign_expansion as ce
import cursed_relics
from content import ARTIFACTS, RETIRED_ARTIFACTS


def team(order):
    t = TagCampaign(order, [p, p], seed=7)
    for r in t.players:
        dm = content.CHARACTERS[r["character"]]["name"] == "Yami Yugi"
        pool = (
            DM + ids("Thousand Dragon", "Polymerization")
            if dm
            else BE + ids("Exodia the Forbidden One", "Destiny Board", "Baby Dragon")
        )
        r.update(pool=pool, selected=list(range(20)), round=4, stage="shop")
    t.shared.update(
        artifacts=["fusion_gate", "legendary_shackles", "destiny_hourglass"],
        round=4,
        gold=200,
    )
    t.sync()
    return t


a, b = team([0, 1]), team([1, 0])


def view(t):
    h = t.players[0]
    cards = game.CARDS[::7]
    with t.scope(0):
        pool = sorted(game.shop_relic_pool(h))
        w = arc.offer_weights(pool, h)
        test = arc.fused_stock_test(h)
        return dict(
            pool=pool,
            weights={k: (round(v[0], 9), round(v[1], 9), v[2]) for k, v in w.items()},
            themes={g: round(v[0], 9) for g, v in arc.team_theme_chances(h).items()},
            singles={k: round(v, 9) for k, v in ra.card_multipliers(cards, h).items()},
            categories={
                k: round(v, 9)
                for k, v in shop_rewards.category_weights(
                    shop_rewards.reward_keys(), t.players
                ).items()
            },
            fusion={c["id"] for c in game.CARDS if test(c)},
            shackles={c["id"] for c in game.shackles_stock(h, game.CARDS)},
            destiny={c["id"] for c in game.destiny_stock(h, game.CARDS, team=True)},
            cursed=sorted(
                k
                for k in cursed_relics.approved()
                if k in ARTIFACTS and cursed_relics.team_eligible(h, k)
            ),
            buys=ce.buys_cards(h),
        )


va, vb = view(a), view(b)
for key in va:
    ok(va[key] == vb[key], f"swapping host and guest keeps the {key} the same")
ok(
    set(BLUE) <= set(va["pool"]) and "magicians_bond" in va["pool"],
    "both characters' relics are in the pool",
)
fusions = {game.BY_ID[i]["name"] for i in va["fusion"]}
ok("Thousand Dragon" in fusions, "Fusion Chamber stock counts the teammate's materials")
ok(
    game.BY_NAME["Exodia the Forbidden One"]["id"] in va["shackles"]
    and game.BY_NAME["Destiny Board"]["id"] in va["destiny"],
    "pieces one player lacks still count as missing for the team",
)
# Copycat (fixed Deck) hosting a card buyer still gets packs and starter decks for the teammate.
copy = next(i for i, c in enumerate(content.CHARACTERS) if c.get("copycat"))
with s.scope(0):
    saved = host["character"]
    host["character"] = copy
    ok(
        not ce.buys_cards(dict(host, history_mode="solo")) and ce.buys_cards(host),
        "a Copycat host still shops for a teammate who buys cards",
    )
    host["character"] = saved

# 2a. Name Changer and archetype relics (user, 2026-12-07): a relic asking for an archetype ('"Sphinx" monster',
# '"Dark Magician" monster') takes the Name Changer pick; one asking for a specific card never does.
import generate_archetypes

rows = {r["setcode"]: r for r in choice_relics.archetypes()}
nc = lambda codes, pool=ids("Celtic Guardian") * 20: dict(
    character=0,
    variant=0,
    pool=pool,
    selected=list(range(20)),
    artifacts=["name_changer"],
    name_changes=list(codes),
)
ok(
    shop_relic_eligible(nc([0x5C]), "bond_of_egypt")
    and arc.owns_named_cards("bond_of_egypt", nc([0x5C])),
    '"Sphinx" Name Changer: Bond of Egypt is offered at full weight',
)
ok(
    not shop_relic_eligible(nc([]), "bond_of_egypt"),
    "without it, no Sphinx means no Bond of Egypt",
)
ok(
    not arc.owns_named_cards("shadow_of_anubis", nc([0x5C])),
    "Shadow of Anubis still needs a real Andro Sphinx or Sphinx Teleia",
)
ok(
    shop_relic_eligible(nc([0x10A2]), "magicians_bond")
    and shop_relic_eligible(nc([0x30A2]), "master_and_apprentice"),
    '"Dark Magician" (or "Dark Magician Girl") Name Changer: the Dark Magician archetype relics',
)
ok(
    not shop_relic_eligible(nc([0x10A2]), "black_chaos_rite"),
    'Black Chaos Rite needs the real "Dark Magician"',
)
ok(
    not shop_relic_eligible(nc([0xDD]), "blue_eyes_radiance")
    and arc.member_test("blue_eyes_radiance", nc([0xDD])) is not True,
    'Blue-Eyes Radiance needs real "Blue-Eyes White Dragon"',
)
ok(
    shop_relic_eligible(nc([0x3B]), "twin_eyes")
    and shop_relic_eligible(nc([0x41]), "level_one"),
    '"Red-Eyes" Twin Eyes and "LV" Level One',
)
ok(
    arc.member_test("harpies_call", nc([0x64])) is not True
    and not shop_relic_eligible(nc([0x64]), "harpies_call"),
    'Harpie\'s Call ("Harpie Lady") is not covered',
)
ok(
    ra.details(["bond_of_egypt"], nc([0x5C]))["bond_of_egypt"] == (True, 20),
    "every Deck monster counts for its weight",
)
mentions = generate_archetypes.relic_mentions(
    [r["name"] for r in choice_relics.archetypes()]
)
ok(
    {"twin_eyes", "dragon_blood_fusion"} <= mentions["Red-Eyes"]
    and "bond_of_egypt" in mentions["Sphinx"]
    and "Aqua" not in mentions,
    'relic wording: "Red-Eyes"/"Sphinx" monsters count, the Aqua Type does not',
)
ok(
    all(rows[x]["name_changer"] for x in rows if rows[x]["name"] in mentions),
    "every archetype a relic asks for is offered",
)

# 2. Name Changer.
import generate_archetypes

rows = {r["setcode"]: r for r in choice_relics.archetypes()}
built, _ = generate_archetypes.build()
ok(
    [dict(r) for r in built] == choice_relics.archetypes(),
    "data/archetypes.json is up to date (rerun tools/generate_archetypes.py)",
)
offered = {k for k, r in rows.items() if r.get("name_changer")}
ok(0x3B in offered and rows[0x3B]["name"] == "Red-Eyes", "Red-Eyes is offered")
for code, name in (
    (0x1A6, "Millennium"),
    (0xE4, "Celtic Guard"),
    (0xCF, "Chaos"),
    (0x10CF, "Black Luster Soldier"),
    (0xDE, "Exodia"),
    (0x93, "Cyber"),
    (0xAC, "Goblin"),
):
    ok(
        code in rows and code not in offered,
        f"{name} has no support and is not offered",
    )
# Archetypes a card, relic or loadout checks stay: the archetype ATK relics, Field of Attraction's Magnet Warrior, the
# Dark Magician / Blue-Eyes / Red-Eyes / Sphinx / Archfiend / LV / Gadget relics, and Toon.
for code in (
    0x4,
    0x1A,
    0x2E,
    0x64,
    0xF,
    0x2066,
    0x10A2,
    0xDD,
    0x3B,
    0x5C,
    0x45,
    0x41,
    0x51,
    0x62,
    0x2B,
    0x28,
    0x52,
):
    ok(code in offered, hex(code) + " stays")
run = {"name_change_picks": 2}
ok(
    choice_relics.change_name(run, 0x3B) == 0x3B and run["name_changes"] == [0x3B],
    "Red-Eyes can be chosen",
)
try:
    choice_relics.change_name(run, 0x1A6)
    ok(False, "Millennium accepted")
except ValueError:
    ok(True, "Millennium is refused")
lua = game.ROOT.joinpath("game/approved_relic_effects.py").read_text(encoding="utf8")
ok(
    "c:IsSetCard(0x3b) and not c:IsOriginalSetCard(0x3b)" in lua,
    "Twin Eyes counts Name Changer's Red-Eyes",
)

# 3. Cursed Restock.
text = content.ARTIFACTS["cursed_cursed_restock"][2]
upside, drawback = ar.CURSED_PARTS["cursed_cursed_restock"]
ok(
    text == upside + " " + drawback and "per reroll" not in text,
    "one text, split into upside and drawback",
)
ok(
    drawback
    == "You can only buy 1 item from each shop stock: the first stock, and each new stock after a reroll.",
    drawback,
)
meta = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf8"))
ok(
    meta["artifacts"]["cursed_cursed_restock"][2] == text
    and meta["artifactInfo"]["cursed_cursed_restock"].get("parts")
    == [upside, drawback],
    "content.json carries the text and its split (run build_android --sync-only)",
)
ok(
    any(r.get("name_changer") for r in meta["archetypes"])
    and not all(r.get("name_changer") for r in meta["archetypes"]),
    "content.json carries the Name Changer flags",
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh"):
    bundle = json.loads(
        (ROOT / f"android/web/i18n/{lang}.json").read_text(encoding="utf8")
    )["ui"]
    for key in (
        text,
        upside,
        drawback,
        "Cursed Restock: you can only buy 1 item from each shop stock.",
    ):
        ok(bundle.get(key), f"{lang}: {key[:50]}")
# The rule the text describes: the first stock allows 1 purchase; a reroll opens the next stock.
r = game.new_run(0, random.Random(2))
r.update(stage="shop", gold=999, artifacts=r["artifacts"] + ["cursed_cursed_restock"])
game.restock(r, random.Random(4))
cheap = [i for i, x in enumerate(r["shop"]) if x["kind"] == "single"][:2]
game.buy_many(r, [cheap[0]], random.Random(1))
try:
    game.buy_many(r, [cheap[1]], random.Random(1))
    ok(False, "second purchase from the first stock")
except ValueError as e:
    ok("1 item from each shop stock" in str(e), str(e))
game.reroll_shop(r, random.Random(6))
single = next(i for i, x in enumerate(r["shop"]) if x["kind"] == "single")
ok(
    game.buy_many(r, [single], random.Random(1)) is not None,
    "the rerolled stock allows 1 purchase again",
)
print(
    f"PASS itch dec7b: {checks} checks (Tag relic weights for both players, Name Changer archetypes, Cursed Restock wording)"
)
