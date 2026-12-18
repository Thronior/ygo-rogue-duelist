"""Pure Chaos (pure_chaos.py; user, 2026-12-14): hundreds of rolled effects over many real Decks. Each one must be built
only from the relic blocks the Mod Maker uses, pass their check and write Lua, help its owner only (GOOD blocks, nothing
from BAD), and touch at least one card of the Deck it was rolled for. Which cards a block covers is worked out here again
from the card data (not with pure_chaos's own Subject), the way the Lua filters do (IsRace, IsAttribute, IsSetCard...).
The run part: the effect is kept in the run (a reload rolls nothing), changes after a duel, is rolled again when the Deck
no longer has a card it works with, and its Lua goes into the duel script. Pure Chaos stays out of the drop pool.
"""

import json
import random
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import storage

TMP = Path(tempfile.mkdtemp(prefix="pure-chaos-test-"))
storage.ROOT = TMP
g.SAVE = TMP / "run.json"
import character_variants
import content
import mod_relic_blocks as mrb
import pure_chaos as pc

# Blocks that hurt their owner or help the opponent: never in a Pure Chaos effect.
BAD = {
    "lose_lp",
    "set_lp",
    "opponent_gain_lp",
    "opponent_draw",
    "discard_random",
    "destroy_own_random",
    "lower_atk",
    "opponent_boost_atk",
    "opponent_boost_def",
    "mill_self",
    "damage_both",
    "destroy_all_monsters",
    "hand_refresh",
    "double_battle_damage_taken",
    "lose_coins",
    "lose_lp_run",
    "it_lose_atk",
    "it_cannot_attack",
    "it_negate",
    "cost_send",
    "cost_send_monster",
    "cost_tribute",
    "cost_discard",
    "cost_banish_gy",
    "cost_lp",
    "chance",
    "coin_heads",
    "dice_at_least",
    "it_unaffected",
}
assert not BAD & (pc.GOOD["when"] | pc.GOOD["if"] | pc.GOOD["do"])

RACE = {
    "Warrior",
    "Spellcaster",
    "Fairy",
    "Fiend",
    "Zombie",
    "Machine",
    "Aqua",
    "Pyro",
    "Rock",
    "Winged Beast",
    "Plant",
    "Insect",
    "Thunder",
    "Dragon",
    "Beast",
    "Beast-Warrior",
    "Dinosaur",
    "Fish",
    "Sea Serpent",
    "Reptile",
    "Psychic",
    "Divine-Beast",
}


def card(cid):
    return g.BY_ID[cid]


def ctype(c):
    return int(c["data"]["type"])


def in_set(c, code):
    return any(
        (s & 0xFFF) == (code & 0xFFF) and (s & code & 0xF000) == (code & 0xF000)
        for s in c["data"].get("setcodes") or []
    )


def covers(param, c):
    """What the Lua filter of a block's "monster" choice (mod_relic_blocks._monster_filter) lets through, for a monster."""
    if not ctype(c) & 1:
        return False
    if param == "any":
        return True
    if param in RACE:
        return c["race"] == param
    if param in mrb.ATTRIBUTES:
        return c["attribute"] == param
    if param.startswith("set:"):
        return in_set(c, mrb.archetypes()[param[4:]])
    level = int(c.get("level") or 0)
    return {
        "kind:normal": ctype(c) & 0x10,
        "kind:effect": ctype(c) & 0x20,
        "kind:fusion": ctype(c) & 0x40,
        "kind:ritual": ctype(c) & 0x80,
        "kind:low": 0 < level <= 4,
        "kind:high": level >= 5,
    }[param]


def touched_by_blocks(effect, deck):
    """Deck cards the effect's blocks name or filter for, independent of pure_chaos's own lists."""
    hit = set()
    blocks = [
        b
        for e in mrb.normalize(effect["blocks"])
        for b in [e["when"]] + e.get("if", []) + e.get("do", [])
    ]
    for b in blocks:
        if "card" in b:
            hit |= {cid for cid in deck if card(cid)["name"] == b["card"]}
        if b.get("monster") not in (None, "any"):
            hit |= {cid for cid in deck if covers(b["monster"], card(cid))}
        if b["k"] in ("search_spell_choose", "recover_spell"):
            hit |= {cid for cid in deck if ctype(card(cid)) & 2}
        if b["k"] == "search_trap_choose":
            hit |= {cid for cid in deck if ctype(card(cid)) & 4}
        if b["k"] == "set_spell_trap":
            hit |= {
                cid
                for cid in deck
                if ctype(card(cid)) & 6 and not ctype(card(cid)) & 0x80000
            }
        if b["k"] == "flipped":
            hit |= {cid for cid in deck if ctype(card(cid)) & 0x200000}
        if b["k"] == "tribute_summon":
            hit |= {
                cid
                for cid in deck
                if ctype(card(cid)) & 1
                and int(card(cid).get("level") or 0) >= 5
                and not g.is_extra(cid)
            }
    return hit


def check_effect(effect, deck, label):
    assert effect, f"{label}: no effect for a Deck of {len(deck)} cards"
    mrb.check(effect["blocks"])
    assert mrb.lua(effect["blocks"]).strip(), label
    for e in mrb.normalize(effect["blocks"]):
        assert e["when"]["k"] in pc.GOOD["when"], (label, e["when"])
        for b in e.get("if", []):
            assert b["k"] in pc.GOOD["if"] and b["k"] not in BAD, (label, b)
        for b in e["do"]:
            assert b["k"] in pc.GOOD["do"] and b["k"] not in BAD, (label, b)
            assert int(b.get("n", 1)) > 0, (label, b)
    touches = set(effect["touches"])
    assert touches and touches <= set(deck), (label, effect)
    # Every card the effect says it works with is one its blocks really cover, so the effect touches the Deck.
    assert touches <= touched_by_blocks(effect, deck), (
        label,
        effect["text"],
        touches - touched_by_blocks(effect, deck),
    )
    text = effect["text"]
    assert (
        text.endswith((".", ".)"))
        and "{" not in text
        and (text[0] == '"' or text[0].isupper())
    ), (label, text)
    for b in [
        b
        for e in mrb.normalize(effect["blocks"])
        for b in e.get("do", []) + e.get("if", []) + [e["when"]]
    ]:
        if "card" in b:
            assert f'"{b["card"]}"' in text, (label, text)
        if str(b.get("monster", "")).startswith("set:"):
            assert f'"{b["monster"][4:]}"' in text, (label, text)
        if b.get("monster") in RACE or b.get("monster") in mrb.ATTRIBUTES:
            assert b["monster"] in text, (label, text)
        if "n" in b and b["k"] not in ("draw", "gy_monsters_at_least"):
            assert str(b["n"]) in text, (label, text)


def decks():
    rng = random.Random(7)
    profile = storage.profile()
    profile["unlocked"] = list(content.PLAYABLE_IDS)
    profile["variants_unlocked"] = True
    storage.write(storage.ROOT / "profile.json", profile)
    for cid in content.PLAYABLE_IDS:
        for variant in (0, 1):
            if variant and str(cid) not in character_variants.VARIANTS:
                continue
            try:
                run = g.new_run(cid, rng, variant=variant)
            except ValueError:
                continue
            g.auto_deck(run)
            deck = pc.deck_ids(run)
            if deck:
                yield f"{content.CHARACTERS[cid]['name']} v{variant} start", deck
    for key, rows in content.OPPONENT_TIERS.items():
        for tier in range(3):
            record = content.opponent_record(tier * 3, int(key))
            yield (
                f"{content.CHARACTERS[int(key)]['name']} tier {tier + 1}",
                [c for c in record["main"] + record.get("extra", []) if c in g.BY_ID],
            )
    # Odd Decks: random piles from the whole card list (no theme at all), and tiny ones.
    every = sorted(g.BY_ID)
    for i in range(40):
        yield (
            f"random pile {i}",
            [rng.choice(every) for _ in range(rng.choice((3, 8, 20, 40)))],
        )


rolled, used = 0, Counter()
all_decks = list(decks())
for label, deck in all_decks:
    rng = random.Random(label)
    for _ in range(6):
        effect = pc.generate(deck, rng)
        check_effect(effect, deck, label)
        used[effect["template"]] += 1
        rolled += 1
assert rolled >= 500, rolled
missing = set(pc.TEMPLATES) - set(used)
assert not missing, f"templates never rolled: {sorted(missing)}"
assert pc.generate([], random.Random(1)) is None

# ---- The run ------------------------------------------------------------------------------------------------------------
run = g.new_run(0, random.Random(5))
g.auto_deck(run)
run["artifacts"].append(pc.KEY)
g.save(run)
kept = run[pc.KEY]
check_effect(kept, pc.deck_ids(run), "saved run")
again = json.loads(json.dumps(run))
pc.ensure(again)
pc.before_duel(again, random.Random(99))
assert again[pc.KEY] == kept, (
    "a reload or the next duel must not roll again while the effect still fits the Deck"
)
changes = 0
for i in range(20):
    before = run[pc.KEY]
    pc.after_duel(run, random.Random(i))
    check_effect(run[pc.KEY], pc.deck_ids(run), f"after duel {i}")
    changes += run[pc.KEY] != before
assert changes >= 18, f"the effect changed after only {changes} of 20 duels"
# A Deck change in the shop that leaves the kept effect nothing to work with: the save rolls a new one for the new Deck at
# once, so the shop already shows it (user, 2026-12-14); before_duel does the same for a run that reaches a duel unsaved.
pool = run["pool"]
keep = [i for i in run["selected"] if pool[i] not in set(run[pc.KEY]["touches"])]
assert keep
edited = json.loads(json.dumps(run))
edited["selected"] = keep
g.save(edited)
assert set(edited[pc.KEY]["touches"]) & set(pc.deck_ids(edited)), (
    "a Deck edit must roll for the new Deck when it saves"
)
saved = edited[pc.KEY]
g.save(edited)
assert edited[pc.KEY] == saved, "saving again must not roll again"
run["selected"] = keep
pc.before_duel(run, random.Random(3))
assert set(run[pc.KEY]["touches"]) & set(pc.deck_ids(run)), (
    "before_duel must roll for the new Deck"
)
# Its Lua goes into the duel script, inside its own relic block (so the window credits its ATK/DEF).
import passives

script = passives.script(dict(run, round=1, curses=[]), telemetry=False)
assert 'ShadowRelicEffect("pure_chaos")' in script
assert mrb.lua(run[pc.KEY]["blocks"]) in script
# Without the relic: an effect is kept all the same (a shop offer or relic choice shows it, user 2026-12-14) and changes
# after every duel, but the duel script has no Pure Chaos in it.
plain = g.new_run(1, random.Random(6))
g.auto_deck(plain)
g.save(plain)
check_effect(plain[pc.KEY], pc.deck_ids(plain), "run without the relic")
first = plain[pc.KEY]
pc.after_duel(plain, random.Random(1))
assert plain[pc.KEY] != first
assert 'ShadowRelicEffect("pure_chaos")' not in passives.script(
    dict(plain, round=1, curses=[]), telemetry=False
)
# An empty Deck keeps nothing.
empty = dict(plain, selected=[])
pc.after_duel(empty)
assert pc.KEY not in empty
# Offered since the user approved the samples (2026-12-14): in the shop, relic choices and the collection.
assert pc.KEY not in content.RETIRED_ARTIFACTS and pc.KEY in content.ARTIFACTS
arts = Counter(v.get("art") for v in content.ART_INFO.values())
assert arts[pc.ART] == 1, f"{pc.ART} is used by another relic too"
print(
    f"Pure Chaos: {rolled} effects over {len(all_decks)} Decks, {len(used)} kinds; ok"
)
