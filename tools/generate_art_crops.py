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
    # Unchanged crops keep their timestamp, so build_android does not re-copy them every sync.
    data = io.BytesIO()
    image.save(data, "JPEG", **options)
    data = data.getvalue()
    if not dest.exists() or dest.read_bytes() != data:
        dest.write_bytes(data)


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
    custom = json.loads((ROOT / "data/relic-custom-art.json").read_text())
    for key, v in content.ART_INFO.items():
        if v["art"] not in campaign.BY_NAME:
            assert key in custom and (ROOT / "assets/relics" / custom[key]).is_file(), (
                f"Missing custom artwork: {key}"
            )
    # Only relics shown with their card's art get a crop: one with custom art never shows its card (user, 2026-12-10:
    # unused relic pictures are removed from the game files to avoid confusion).
    relics = {
        campaign.BY_NAME[v["art"]]["id"]
        for k, v in content.ART_INFO.items()
        if v["art"] in campaign.BY_NAME and k not in custom
    }
    for folder, ids in [("relics", relics), ("menu", MENU)]:
        output = ROOT / "assets" / folder
        output.mkdir(exist_ok=True)
        for cid in ids:
            src = ROOT / "assets/cards" / f"{cid}.jpg"
            dest = output / f"{cid}.jpg"
            if not src.exists():
                src = ROOT / "data/menu-source" / f"{cid}.jpg"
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
    ]:
        with Image.open(ROOT / "assets/cards" / f"{cid}.jpg") as im:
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
                ROOT / "assets/character-backgrounds" / f"{slot}.jpg",
                quality=94,
            )
    # Variant portraits reuse signature-card illustration crops, matching standard portraits.
    from character_variants import VARIANTS

    for index, row in VARIANTS.items():
        cid = campaign.BY_NAME[row["background_card"]]["id"]
        with Image.open(ROOT / "assets/cards" / f"{cid}.jpg") as im:
            w, h = im.size
            art = im.crop(
                (round(w * 0.12), round(h * 0.192), round(w * 0.88), round(h * 0.70))
            ).convert("RGB")
            art.thumbnail((512, 512), Image.Resampling.LANCZOS)
            save_if_changed(
                art, ROOT / "assets" / row["background"], quality=90, optimize=True
            )
    print(
        f"Prepared {len(relics)} distinct relic crops and {len(MENU)} menu crops",
        flush=True,
    )


if __name__ == "__main__":
    generate()
