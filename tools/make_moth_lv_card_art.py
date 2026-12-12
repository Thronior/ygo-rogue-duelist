"""Card pictures for the Moth LV line (user design, 2026-11-23): Moth LV1/LV2/LV6/LV8, Cocoon of Evolution - S and
the Moth Token. Each is put together from real scans the way android/web/randomized-card-art.js draws randomized
cards (same layout fractions): a donor of the right frame, Level and Attribute gives the frame, stars and orb; the
moth card gives the illustration; the name, type line, text and ATK/DEF are painted over and written fresh. No rainbow
marks: these are custom cards, not randomized ones. The Moth Token is Petit Moth turned into a token card (user).

Usage: python tools/make_moth_lv_card_art.py   (writes assets/cards/<id>.jpg; card text comes from the data files)
"""

import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
CARDS = ROOT / 'assets/cards'
# Card regions as fractions of the picture (x0, y0, x1, y1): illustration, name, text box (TEXT_ST for a Spell, whose
# box reaches the bottom: no ATK/DEF line) and the ATK/DEF line.
ART = (0.1148, 0.1822, 0.8803, 0.707)
NAME = (0.062, 0.043, 0.828, 0.1068)
TEXT = (0.072, 0.752, 0.928, 0.905)
TEXT_ST = (0.072, 0.752, 0.928, 0.94)
STATS = (0.42, 0.911, 0.924, 0.942)
NAME_FONT = str(ROOT / 'assets/fonts/SpectralSC-SemiBold.ttf')
TEXT_FONT = str(ROOT / 'assets/fonts/Spectral-Medium.ttf')

PETIT, LARVAE, COCOON, GREAT, PUGM = 58192742, 87756343, 40240595, 14141448, 48579379
LEGHUL, CASTLE_GATE, SNAKE_TOKEN, FEATHER = 12472242, 36931229, 86801872, 49140998
# id: (frame donor: right frame/Level/Attribute, illustration, type line or None for a Spell)
PLAN = {
    190000052: (LEGHUL, PETIT, '[Insect/Effect]'),
    190000053: (LARVAE, LARVAE, '[Insect/Effect]'),
    190000054: (CASTLE_GATE, GREAT, '[Insect/Effect]'),
    190000055: (PUGM, PUGM, '[Insect/Effect]'),
    190000056: (FEATHER, COCOON, None),
    190000057: (SNAKE_TOKEN, PETIT, '[Insect/Token]'),
}


# The illustrations are the original moths' art with their hues turned 120 degrees, so the custom cards don't look like
# the real ones at a glance (user, 2026-12-07).
HUE_SHIFT = 120
# PIL's HSV mode stores a hue as 0-255 for the full 360 degrees.
HUE_STEPS = 256


def shift_hue(im, degrees=HUE_SHIFT):
    hue, saturation, value = im.convert('HSV').split()
    offset = round(degrees / 360 * HUE_STEPS)
    return Image.merge('HSV', (hue.point(lambda x: (x + offset) % HUE_STEPS), saturation, value)).convert('RGB')


def box(W, H, frac):
    """A fractional region in pixels of a W x H picture."""
    x0, y0, x1, y1 = frac
    return round(x0 * W), round(y0 * H), round(x1 * W), round(y1 * H)


def median(im, frac):
    """The median colour of a region (sorted by brightness)."""
    width, height = im.size
    pixels = sorted(im.crop(box(width, height, frac)).resize((32, 8)).get_flattened_data(), key=sum)
    return pixels[len(pixels) // 2]


def flat(im, frac, colour=None):
    """Paint a region with its median colour (or a given one), as the in-game renderer does."""
    width, height = im.size
    ImageDraw.Draw(im).rectangle(box(width, height, frac), fill=colour or median(im, frac))


def fit(draw, text, font_path, size, width):
    """The font at `size`, made smaller until the text fits `width` (8 px at least)."""
    font = ImageFont.truetype(font_path, size)
    while draw.textlength(text, font=font) > width and size > 8:
        size -= 1
        font = ImageFont.truetype(font_path, size)
    return font


def wrap(draw, text, font, width):
    """The text broken into lines no wider than `width`."""
    lines, line = [], ''
    for word in text.split(' '):
        candidate = f'{line} {word}' if line else word
        if draw.textlength(candidate, font=font) > width and line:
            lines.append(line)
            line = word
        else:
            line = candidate
    return lines + [line]


def make(cid, card):
    """Puts one card's picture together (see PLAN) and writes assets/cards/<cid>.jpg."""
    donor, art_id, type_line = PLAN[cid]
    image = Image.open(CARDS / f'{donor}.jpg').convert('RGB')
    card_width, card_height = image.size
    art = Image.open(CARDS / f'{art_id}.jpg').convert('RGB')
    art_width, art_height = art.size
    draw = ImageDraw.Draw(image)
    # Name over the donor's name box.
    flat(image, NAME)
    x0, y0, x1, y1 = box(card_width, card_height, NAME)
    font = fit(draw, card['name'], NAME_FONT, round(card_height * 0.046), (x1 - x0) - card_width * 0.03)
    draw.text(
        (x0 + card_width * 0.012, card_height * 0.0915),
        card['name'],
        font=font,
        fill='#fdfbf4' if type_line is None else '#16110c',
        anchor='ls',
        stroke_width=1 if type_line is None else 0,
        stroke_fill='#3a2a40',
    )
    # Illustration, cut a little inside the art card's box so none of its border comes along.
    inset, bottom = 0.006, 0.014
    crop = (
        round((ART[0] + inset) * art_width),
        round((ART[1] + inset) * art_height),
        round((ART[2] - inset) * art_width),
        round((ART[3] - bottom) * art_height),
    )
    art_box = box(card_width, card_height, ART)
    image.paste(
        shift_hue(art.crop(crop).resize((art_box[2] - art_box[0], art_box[3] - art_box[1]), Image.Resampling.LANCZOS)),
        art_box[:2],
    )
    # Text box: type line for monsters, then the text, shrunk until it fits.
    region = TEXT if type_line else TEXT_ST
    paper = median(image, region)
    flat(image, region, paper)
    x0, y0, x1, y1 = box(card_width, card_height, region)
    top = y0 + card_height * 0.004
    if type_line:
        draw.text(
            (x0 + card_width * 0.006, top + card_height * 0.019),
            type_line,
            font=ImageFont.truetype(NAME_FONT, round(card_height * 0.0215)),
            fill='#16110c',
            anchor='ls',
        )
        top += card_height * 0.026
    width, room = (x1 - x0) - card_width * 0.014, y1 - top - card_height * 0.004
    size = card_height * 0.0215
    while size > card_height * 0.008:
        font = ImageFont.truetype(TEXT_FONT, round(size))
        lines, line_height = wrap(draw, card['desc'], font, width), size * 1.12
        if len(lines) * line_height <= room:
            for i, line in enumerate(lines):
                draw.text(
                    (x0 + card_width * 0.007, top + size + i * line_height),
                    line,
                    font=font,
                    fill='#16110c',
                    anchor='ls',
                )
            break
        size *= 0.94
    if type_line:
        # The whole stat strip in the text box's colour (its own median picked up the ruled line and came out grey).
        flat(image, (TEXT[0],) + STATS[1:], paper)
        x0, y0, x1, y1 = box(card_width, card_height, STATS)
        atk = '?' if card['atk'] < 0 else card['atk']
        defense = '?' if card['defense'] < 0 else card['defense']
        draw.text(
            (x1 - card_width * 0.008, y1 - card_height * 0.007),
            f'ATK/{atk:>5}  DEF/{defense:>5}',
            font=ImageFont.truetype(TEXT_FONT, round(card_height * 0.025)),
            fill='#16110c',
            anchor='rs',
        )
    image.save(CARDS / f'{cid}.jpg', format='JPEG', quality=90, optimize=True)
    print('Wrote', cid, card['name'])


def main():
    """Makes every card in PLAN, with its name and text from data/custom-cards.json or data/custom-tokens.json."""
    cards = {card['id']: card for card in json.loads((ROOT / 'data/custom-cards.json').read_text(encoding='utf8'))}
    cards.update(
        {token['id']: token for token in json.loads((ROOT / 'data/custom-tokens.json').read_text(encoding='utf8'))}
    )
    for card_id in PLAN:
        make(card_id, cards[card_id])


if __name__ == '__main__':
    main()
