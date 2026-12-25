"""Cuts the artwork out of full card pictures for relics, the main menu and duelist portraits.

Run by tools/build_android.py (sync) on every build, or by hand with `python tools/generate_art_crops.py`. No arguments.
Reads assets/cards/<id>.jpg (falling back to data/menu-source/<id>.jpg, where a copy of the existing crop is kept
when the full card picture is missing) and writes the cropped illustrations to assets/relics, assets/menu,
assets/character-backgrounds/<slot>.jpg and the variant portraits listed in
character_variants.py. Files are only rewritten when their bytes change, so build_android does not re-copy them.
"""

import io
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import campaign
import content


def save_if_changed(image, dest, **options):
    """Saves image as JPEG at dest only when the bytes differ from the file already there."""
    # Unchanged crops keep their timestamp, so build_android does not re-copy them every sync.
    data = io.BytesIO()
    image.save(data, "JPEG", **options)
    data = data.getvalue()
    if not dest.exists() or dest.read_bytes() != data:
        dest.write_bytes(data)


# Card ids whose illustration is cropped to assets/menu for the main menu's cards.
MENU = [
    3549275,
    17375316,
    28566710,
    81332143,
    30834988,
    71625222,
    75500286,
    23171610,
    32012841,
    91595718,
    67048711,
    38033121,
    12183332,
    83241722,
]  # 12183332 Card Shuffle: Free Duels (user, 2026-11-25; not Unity, the Online card has it)


# 83241722 Dice Re-Roll: the Shadow Betting minigame's menu card (user, 2026-11-25).
def generate():
    """Writes every crop: relic art, menu cards, duelist backgrounds by character slot and loadout portraits.
    The crop box (12%-88% across, 19.2%-70% down) is the illustration window of a card picture.
    """
    custom = json.loads((ROOT / "assets/data/relic-custom-art.json").read_text())
    for key, v in content.ART_INFO.items():
        if v["art"] not in campaign.BY_NAME:
            assert (
                key in custom and (ROOT / "assets/img/relics" / custom[key]).is_file()
            ), f"Missing custom artwork: {key}"
    # Only relics shown with their card's art get a crop: one with custom art never shows its card (user, 2026-12-10:
    # unused relic pictures are removed from the game files to avoid confusion).
    relics = {
        campaign.BY_NAME[v["art"]]["id"]
        for k, v in content.ART_INFO.items()
        if v["art"] in campaign.BY_NAME and k not in custom
    }
    for folder, ids in [("relics", relics), ("menu", MENU)]:
        output = ROOT / "assets" / "img" / folder
        output.mkdir(exist_ok=True)
        for cid in ids:
            src = ROOT / "assets/img/cards" / f"{cid}.jpg"
            dest = output / f"{cid}.jpg"
            if not src.exists():
                src = ROOT / "assets/data/menu-source" / f"{cid}.jpg"
                src.parent.mkdir(exist_ok=True)
                if not src.exists():
                    shutil.copy2(dest, src)
            with Image.open(src) as im:
                w, h = im.size
                art = im.crop(
                    (
                        round(w * 0.12),
                        round(h * 0.192),
                        round(w * 0.88),
                        round(h * 0.70),
                    )
                ).convert("RGB")
                art.thumbnail((512, 512), Image.Resampling.LANCZOS)
                save_if_changed(art, dest, quality=94)
    # 39: Exodia Necross for Gozaburo Kaiba (user, 2026-11-23). 40-43 (user, 2026-11-29): Dokurorider for Ethan Shark,
    # Giant Orc for Sergei Ivanoff, Great Phantom Thief for Paul McGregor, Spirit of the Pharaoh for Pharaoh Aknamkanon.
    # 45-49 (user, 2026-11-30): The Big March of Animals for Animal March, Hungry Burger for The Chef, Kaiser Colosseum
    # for Mushroom Man, Black Illusion Ritual for Relinquished, Owner's Seal for Lava Golem.
    # 50 (user, 2026-12-01): A Legendary Ocean for the Daedalus duelist.
    # 52-55 (new opponents 2026-12-08): The World Tree for Dandylion, Sacred Phoenix of Nephthys for Cats Chasing a Bird,
    # Dimension Fusion for D.D. Warrior Lady, The Creator Incarnate for The Creator. 51 is free.
    # 56 (new opponent 2026-12-14): Mooyan Curry for Jafar Shin (Araw's curry deck).
    # 57-58 (new opponents 2026-12-14): Kazejin for Para and Suijin for Dox (Araw's Tag Force Gate 4 decks).
    # 59 (new opponent 2026-12-14): Mermaid Knight for Miho Nosaka (UberTrainer3000's Mermaid deck).
    # 60 (new opponent 2026-12-15): Molten Destruction for Blast Magician (Xaddgx's Spell Counter deck).
    # 61 (new opponent 2026-12-15): The Wicked Avatar for Yako Tenma (DingoStarr's deck).
    # 62 (new opponent 2026-12-15): Heart of the Underdog for Card Shop Manager (UberTrainer3000's deck).
    # 63 (new opponent 2026-12-15): Kaiser Colosseum for Shadow Coliseum Manager (UberTrainer3000's deck).
    # 64 (new opponent 2026-12-15): Gigaplant for Tytannial, Princess of Camellias (Eriko's deck).
    # 65 (new opponent 2026-12-15): Infernal Flame Emperor for Infernal Flame Emperor (Xaddgx's deck).
    # 66 (new opponent 2026-12-15): Mustering of the Dark Scorpions for Don Zaloog (Xaddgx's deck).
    # 67 (new opponent 2026-12-15): Twin-Headed Thunder Dragon for Wattkid (Xaddgx's deck).
    # 68 (new opponent 2026-12-15): Black Luster Ritual for Black Luster Soldier (Xaddgx's deck).
    # 69 (new opponent 2026-12-15): Mausoleum of the Emperor for Heishin (UberTrainer3000's deck).
    # 70 (new opponent 2026-12-15): Jinzo for Jinzo (Xaddgx's deck).
    # 71 (new opponent 2026-12-15): The Seal of Orichalcos for Orichalcos Soldier (UberTrainer3000's deck).
    # 72 (new opponent 2026-12-15): Ultimate Baseball Kid for Ultimate Baseball Kid (Xaddgx's deck).
    # 73 (new opponent 2026-12-15): Big Koala for Big Koala (Xaddgx's deck).
    # 74 (new opponent 2026-12-15): Magical Dimension for Sorcerer of Dark Magic (Xaddgx's deck).
    # 75 (new opponent 2026-12-15): Twin-Barrel Dragon for Shane Jordan (Kyky's deck).
    # 76 (new opponent 2026-12-15): Soul-Absorbing Bone Tower for Bone Tower (Xaddgx's deck).
    # 77 (new opponent 2026-12-15): Van'Dalgyon the Dark Dragon Lord for Van'Dalgyon the Dark Dragon Lord (Xaddgx's deck).
    # 78 (new opponent 2026-12-15): Lord of D. for Mythic Dragon (UberTrainer3000's deck).
    # 79 (new opponent 2026-12-15): Greed for The Bistro Butcher (Grandiloquent Goblin's deck).
    # 80 (new opponent 2026-12-15): The Sanctuary in the Sky for Judge Man (Xaddgx's deck).
    # 81-121 (new opponents 2026-12-25, cpu-decks forum): one card each, in identity order 333-373:
    # 81 Enchanting Fitting Room for A Peculiar Trio, 82 Armed Dragon LV7 for Armed Dragon,
    # 83 Celtic Guardian for Celtic Guardian, 84 Cyber Commander for Cyber Commander, 85 Destiny Board for Darknite,
    # 86 Rising Air Current for Desert Mage, 87 Jurassic World for Dinosaur Extinction Event,
    # 88 Happy Lover for Earu, 89 Gaia Power for Forest Mage, 90 Garma Sword Oath for Garma Sword,
    # 91 Granmarg the Rock Monarch for Granmarg, 92 Cocoon of Evolution - S for High Mage Anubisius,
    # 93 Mountain for High Mage Atenza, 94 Sogen for High Mage Kepura, 95 Wasteland for High Mage Martis,
    # 96 A Legendary Ocean for High Mage Secmeton, 97 The End of Anubis for Knights of Jackal,
    # 98 Mystic Plasma Zone for Labyrinth Mage, 99 Wave-Motion Cannon for Mage Soldier,
    # 100 Red-Eyes Black Dragon for Manawyddan fab Llyr, 101 Luminous Spark for Meadow Mage,
    # 102 Solar Flare Dragon for Mountain Mage, 103 Mucus Yolk for Mucus Yolk, 104 Secret Barrel for Neku,
    # 105 Dark Room of Nightmare for Nightmare Horse, 106 Chaos Emperor Dragon - Envoy of the End for Nitemare,
    # 107 Umiiruka for Ocean Mage, 108 Fiend Reflection #2 for Old Man, 109 Huge Revolution for People Running About,
    # 110 Forgotten Temple of the Deep for Rare Fish, 111 Roboyarou for Roboyarou & Robolady,
    # 112 Sealmaster Meisei for Sealmaster Meisei, 113 Exodia the Forbidden One for Sebek,
    # 114 Slot Machine for Slot Machine's Jackpot, 115 Star Boy for Star Boy, 116 Gate Guardian for Ushio,
    # 117 Thousand-Eyes Restrict for Villager 1, 118 Pinch Hopper for Villager 2, 119 Brain Control for Villager 3,
    # 120 Witty Phantom for Witty Phantom, 121 Woodland Sprite for Woodland Sprite.
    for slot, cid in [
        (7, campaign.BY_NAME["Relinquished"]["id"]),
        (31, 40659562),
        (32, 32012841),
        (33, 62121),
        (39, 12600382),
        (40, 99721536),
        (41, 73698349),
        (42, 10809984),
        (43, 25343280),
        (45, 1689516),
        (46, 30243636),
        (47, 35059553),
        (48, 41426869),
        (49, 9720537),
        (50, 295517),
        (52, 5973663),
        (53, 61441708),
        (54, 23557835),
        (55, 97093037),
        (56, 58074572),
        (57, 62340868),
        (58, 98434877),
        (59, 24435369),
        (60, 19384334),
        (61, 21208154),
        (62, 35762283),
        (63, 35059553),
        (64, 53257892),
        (65, 19847532),
        (66, 68191243),
        (67, 54752875),
        (68, 55761792),
        (69, 80921533),
        (70, 77585513),
        (71, 48179391),
        (72, 67934141),
        (73, 42129512),
        (74, 28553439),
        (75, 70050374),
        (76, 63012333),
        (77, 24857466),
        (78, 17985575),
        (79, 89405199),
        (80, 56433456),
        (81, 30531525),
        (82, 73879377),
        (83, 91152256),
        (84, 6400512),
        (85, 94212438),
        (86, 45778932),
        (87, 10080320),
        (88, 99030164),
        (89, 56594520),
        (90, 78577570),
        (91, 60229110),
        (92, 190000056),
        (93, 50913601),
        (94, 86318356),
        (95, 23424603),
        (96, 295517),
        (97, 65403020),
        (98, 18161786),
        (99, 38992735),
        (100, 74677427),
        (101, 81777047),
        (102, 45985838),
        (103, 70307656),
        (104, 27053506),
        (105, 85562745),
        (106, 82301904),
        (107, 82999629),
        (108, 2863439),
        (109, 65396880),
        (110, 43889633),
        (111, 38916461),
        (112, 2468169),
        (113, 33396948),
        (114, 3797883),
        (115, 8201910),
        (116, 25833572),
        (117, 63519819),
        (118, 26185991),
        (119, 87910978),
        (120, 36304921),
        (121, 6979239),
    ]:
        with Image.open(ROOT / "assets/img/cards" / f"{cid}.jpg") as im:
            w, h = im.size
            save_if_changed(
                im.crop(
                    (
                        round(w * 0.12),
                        round(h * 0.192),
                        round(w * 0.88),
                        round(h * 0.70),
                    )
                ).convert("RGB"),
                ROOT / "assets/img/character-backgrounds" / f"{slot}.jpg",
                quality=94,
            )
    # Variant portraits reuse signature-card illustration crops, matching standard portraits.
    from character_variants import VARIANTS

    for index, row in VARIANTS.items():
        cid = campaign.BY_NAME[row["background_card"]]["id"]
        with Image.open(ROOT / "assets/img/cards" / f"{cid}.jpg") as im:
            w, h = im.size
            art = im.crop(
                (round(w * 0.12), round(h * 0.192), round(w * 0.88), round(h * 0.70))
            ).convert("RGB")
            art.thumbnail((512, 512), Image.Resampling.LANCZOS)
            save_if_changed(
                art,
                ROOT / "assets" / "img" / row["background"],
                quality=90,
                optimize=True,
            )
    print(
        f"Prepared {len(relics)} distinct relic crops and {len(MENU)} menu crops",
        flush=True,
    )


if __name__ == "__main__":
    generate()
