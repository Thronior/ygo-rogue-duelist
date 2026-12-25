"""The 42 cpu-decks forum decks placed on 2026-12-25 (user: "add these to the following tiers and into the main game for
the next update"): 41 new opponents 333-373, each at the tier the user gave, every list as given. Manawyddan fab Llyr
is one duelist with a Tier 2 and a Tier 3 deck; Granmarg plays only in Endless (Tier 4); Earu, Old Man and Witty
Phantom are Opening Duel opponents (tutorial-15 to tutorial-17, the slots Tea, Tristan and the others use).
"""

import json
import random
from pathlib import Path

import campaign as g
import campaign_expansion  # noqa: F401  (adds opponent_deck and the run rules to campaign)
import content
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "assets/data"
LANGUAGES = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar", "id", "tr")
# The second round of each tier (rounds 1, 4 and 7) and the first Endless loop.
TIER_ROUND = {1: 1, 2: 4, 3: 7}
ENDLESS_ROUND, ENDLESS_LOOP = 9, 1
OPENING = 0  # tier 0: the Opening Duel
MAX_PORTRAIT_SIDE = 804
# identity: (name, deck creator, tiers)
NEW = {
    333: ("A Peculiar Trio", "Xaddgx", [1]),
    334: ("Armed Dragon", "Xaddgx", [3]),
    335: ("Celtic Guardian", "Xaddgx", [1]),
    336: ("Cyber Commander", "Ago", [1]),
    337: ("Darknite", "UberTrainer3000", [2]),
    338: ("Desert Mage", "UberTrainer3000", [3]),
    339: ("Dinosaur Extinction Event", "Xaddgx", [3]),
    340: ("Earu", "UberTrainer3000", [OPENING]),
    341: ("Forest Mage", "UberTrainer3000", [2]),
    342: ("Garma Sword", "Xaddgx", [1]),
    343: ("Granmarg", "Xaddgx", [4]),
    344: ("High Mage Anubisius", "UberTrainer3000", [3]),
    345: ("High Mage Atenza", "UberTrainer3000", [1]),
    346: ("High Mage Kepura", "UberTrainer3000", [3]),
    347: ("High Mage Martis", "UberTrainer3000", [3]),
    348: ("High Mage Secmeton", "UberTrainer3000", [3]),
    349: ("Knights of Jackal", "Xaddgx", [2]),
    350: ("Labyrinth Mage", "UberTrainer3000", [2]),
    351: ("Mage Soldier", "UberTrainer3000", [2]),
    352: ("Manawyddan fab Llyr", "Xaddgx", [2, 3]),
    353: ("Meadow Mage", "UberTrainer3000", [2]),
    354: ("Mountain Mage", "UberTrainer3000", [3]),
    355: ("Mucus Yolk", "Xaddgx", [1]),
    356: ("Neku", "UberTrainer3000", [1]),
    357: ("Nightmare Horse", "Xaddgx", [1]),
    358: ("Nitemare", "UberTrainer3000", [3]),
    359: ("Ocean Mage", "UberTrainer3000", [2]),
    360: ("Old Man", "UberTrainer3000", [OPENING]),
    361: ("People Running About", "Ago", [1]),
    362: ("Rare Fish", "Xaddgx", [1]),
    363: ("Roboyarou & Robolady", "Xaddgx", [1]),
    364: ("Sealmaster Meisei", "Ago", [1]),
    365: ("Sebek", "UberTrainer3000", [2]),
    366: ("Slot Machine's Jackpot", "Xaddgx", [2]),
    367: ("Star Boy", "Xaddgx", [1]),
    368: ("Ushio", "UberTrainer3000", [1]),
    369: ("Villager 1", "UberTrainer3000", [3]),
    370: ("Villager 2", "UberTrainer3000", [2]),
    371: ("Villager 3", "UberTrainer3000", [1]),
    372: ("Witty Phantom", "UberTrainer3000", [OPENING]),
    373: ("Woodland Sprite", "Ago", [2]),
}
# Opening Duel opponent -> its tutorial variant (tutorial-15.ydk is variant 14)
OPENING_VARIANTS = {340: 14, 360: 15, 372: 16}


def _json(path):
    return json.loads(path.read_text(encoding="utf8"))


def _rows():
    rows = _json(DATA / "tier-exclusive-opponents.json")["opponents"]
    return {r["character"]: r for r in rows}


def test_each_new_opponent_has_its_name_tiers_and_credit():
    rows = _rows()
    assert len(content.CHARACTERS) == 374
    for cid, (name, creator, tiers) in NEW.items():
        row, character = rows[cid], content.CHARACTERS[cid]
        assert character["name"] == name and character.get("opponent_only"), cid
        assert sorted(int(t) for t in row["tier_decks"]) == tiers, name
        assert row["tier"] == max(tiers), name
        assert row["deck"] == row["tier_decks"][str(row["tier"])], name
        assert creator in row["source"] and "2026-12-25" in row["source"], name


def test_each_deck_plays_only_in_its_own_tier():
    index = _json(DATA / "decks/index.json")
    tier4 = _json(DATA / "tier4-decks.json")
    for cid, (name, _, tiers) in NEW.items():
        for tier, stage in TIER_ROUND.items():
            eligible = cid in content.eligible_opponents(stage, 0)
            assert eligible == (tier in tiers), (name, tier)
            if tier in tiers:
                assert index[f"opponent-{cid}-tier-{tier}"]
                assert len(content.opponent_record(stage, cid)["main"]) >= 40, name
        endless = cid in content.eligible_opponents(ENDLESS_ROUND, ENDLESS_LOOP)
        assert endless == (4 in tiers) == (str(cid) in tier4), name
        assert (cid in content.TUTORIAL_OPPONENTS) == (OPENING in tiers), name


def test_granmarg_plays_his_endless_deck():
    record = content.opponent_record(ENDLESS_ROUND, 343, ENDLESS_LOOP)
    assert record["tier"] == 4 and len(record["main"]) == 40
    assert 60229110 in record["main"]  # Granmarg the Rock Monarch


def test_manawyddan_has_a_different_tier_2_and_tier_3_deck():
    tier2 = content.opponent_record(TIER_ROUND[2], 352)
    tier3 = content.opponent_record(TIER_ROUND[3], 352)
    assert len(tier2["extra"]) == 6 and len(tier3["extra"]) == 12
    assert sorted(tier2["main"]) != sorted(tier3["main"])


def test_opening_duel_opponents_play_their_forum_decks():
    tutorials = _json(DATA / "tutorial-decks.json")
    for cid, variant in OPENING_VARIANTS.items():
        assert content.TUTORIAL_OPPONENTS[cid] == variant
        assert cid in content.eligible_opponents(0, 0)
        assert tutorials[variant]["name"] == NEW[cid][0] + " - Opening Duel"
        deck = g.opponent_deck(0, random.Random(0), cid, variant)
        assert sorted(deck) == sorted(tutorials[variant]["main"]) and len(deck) == 40


def test_portraits_backgrounds_and_texts_are_in_place():
    rows = _rows()
    tables = {lang: _json(DATA / f"i18n/ui/{lang}.json") for lang in LANGUAGES}
    for cid in NEW:
        row = rows[cid]
        portrait = Image.open(ROOT / "assets/img" / row["sprite"])
        assert portrait.mode == "RGBA", row["sprite"]
        assert portrait.width == portrait.height <= MAX_PORTRAIT_SIDE, row["sprite"]
        assert (ROOT / "assets/img" / row["background"]).is_file(), row["background"]
        for lang, table in tables.items():
            assert row["name"] in table and row["theme"] in table, (row["name"], lang)
