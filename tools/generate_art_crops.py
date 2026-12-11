"""Cuts the artwork out of full card pictures for relics, the main menu and duelist portraits.

Run by tools/build_android.py (sync) on every build, or by hand with `python tools/generate_art_crops.py`. No arguments.
Reads assets/cards/<id>.jpg (falling back to data/menu-source/<id>.jpg, where a copy of the existing crop is kept
when the full card picture is missing) and writes the cropped illustrations to assets/relics, assets/menu,
assets/character-backgrounds/<slot>.jpg and the variant portraits listed in
character_variants.py. Files are only rewritten when their bytes change, so build_android does not re-copy them.
"""

from pathlib import Path
from PIL import Image
import sys, shutil, json, io

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import content, campaign


def save_if_changed(image, dest, **options):
    """Saves image as JPEG at dest only when the bytes differ from the file already there."""
    # Unchanged crops keep their timestamp, so build_android does not re-copy them every sync.
    data = io.BytesIO()
    image.save(data, 'JPEG', **options)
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
    The crop box (12%-88% across, 19.2%-70% down) is the illustration window of a card picture."""
    custom = json.loads((ROOT / 'data/relic-custom-art.json').read_text())
    for key, v in content.ART_INFO.items():
        if v['art'] not in campaign.BY_NAME:
            assert key in custom and (ROOT / 'assets/relics' / custom[key]).is_file(), f'Missing custom artwork: {key}'
    # Only relics shown with their card's art get a crop: one with custom art never shows its card (user, 2026-12-10:
    # unused relic pictures are removed from the game files to avoid confusion).
    relics = {
        campaign.BY_NAME[v['art']]['id']
        for k, v in content.ART_INFO.items()
        if v['art'] in campaign.BY_NAME and k not in custom
    }
    for folder, ids in [('relics', relics), ('menu', MENU)]:
        output = ROOT / 'assets' / folder
        output.mkdir(exist_ok=True)
        for cid in ids:
            src = ROOT / 'assets/cards' / f'{cid}.jpg'
            dest = output / f'{cid}.jpg'
            if not src.exists():
                src = ROOT / 'data/menu-source' / f'{cid}.jpg'
                src.parent.mkdir(exist_ok=True)
                if not src.exists():
                    shutil.copy2(dest, src)
            with Image.open(src) as im:
                w, h = im.size
                art = im.crop((round(w * 0.12), round(h * 0.192), round(w * 0.88), round(h * 0.70))).convert('RGB')
                art.thumbnail((512, 512), Image.Resampling.LANCZOS)
                save_if_changed(art, dest, quality=94)
    # 39: Exodia Necross for Gozaburo Kaiba (user, 2026-11-23). 40-43 (user, 2026-11-29): Dokurorider for Ethan Shark,
    # Giant Orc for Sergei Ivanoff, Great Phantom Thief for Paul McGregor, Spirit of the Pharaoh for Pharaoh Aknamkanon.
    # 45-49 (user, 2026-11-30): The Big March of Animals for Animal March, Hungry Burger for The Chef, Kaiser Colosseum
    # for Mushroom Man, Black Illusion Ritual for Relinquished, Owner's Seal for Lava Golem.
    # 50 (user, 2026-12-01): A Legendary Ocean for the Daedalus duelist.
    # 52-55 (new opponents 2026-12-08): The World Tree for Dandylion, Sacred Phoenix of Nephthys for Cats Chasing a Bird,
    # Dimension Fusion for D.D. Warrior Lady, The Creator Incarnate for The Creator. 51 is free (Soul Hunter, unplaced).
    # (character id, card id): writes assets/character-backgrounds/<character id>.jpg.
    for slot, cid in [
        (7, campaign.BY_NAME['Relinquished']['id']),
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
    ]:
        with Image.open(ROOT / 'assets/cards' / f'{cid}.jpg') as im:
            w, h = im.size
            save_if_changed(
                im.crop((round(w * 0.12), round(h * 0.192), round(w * 0.88), round(h * 0.70))).convert('RGB'),
                ROOT / 'assets/character-backgrounds' / f'{slot}.jpg',
                quality=94,
            )
    # Variant portraits reuse signature-card illustration crops, matching standard portraits.
    from character_variants import VARIANTS

    for index, row in VARIANTS.items():
        cid = campaign.BY_NAME[row['background_card']]['id']
        with Image.open(ROOT / 'assets/cards' / f'{cid}.jpg') as im:
            w, h = im.size
            art = im.crop((round(w * 0.12), round(h * 0.192), round(w * 0.88), round(h * 0.70))).convert('RGB')
            art.thumbnail((512, 512), Image.Resampling.LANCZOS)
            save_if_changed(art, ROOT / 'assets' / row['background'], quality=90, optimize=True)
    print(f'Prepared {len(relics)} distinct relic crops and {len(MENU)} menu crops', flush=True)


if __name__ == '__main__':
    generate()
