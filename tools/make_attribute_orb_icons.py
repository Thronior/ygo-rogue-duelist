"""Builds the small Attribute icons used by the Type/Attribute pickers.

The six Attribute Orb relics are 500 px cut-outs; pickers show them at ~50 px, so they get
128 px copies. DIVINE has no Orb, so a matching gold orb is drawn here with the same layout
(label on top, white kanji in the middle).

  python/python.exe tools/make_attribute_orb_icons.py
then run tools/build_android.py --sync-only to copy them into android/web/assets.
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/icons/attribute-orbs'
# Attribute icon name -> the Orb relic picture it is made from (assets/relics/<name> Orb.png).
ORBS = {'wind': 'Gale', 'water': 'Tide', 'earth': 'Earth', 'fire': 'Ember', 'dark': 'Dark', 'light': 'Light'}
SIZE = 128
FONTS = Path('C:/Windows/Fonts')


def divine_orb(size=500):
    """A gold orb in the style of the Orb relics: shaded sphere, rim, label and 神."""
    scale = 2
    canvas_size = size * scale
    sphere = Image.new('RGBA', (canvas_size, canvas_size))
    pixels = sphere.load()
    centre_x, centre_y, radius = canvas_size / 2, canvas_size / 2, canvas_size * 0.47
    light_x, light_y = canvas_size * 0.38, canvas_size * 0.33  # light source
    for y in range(canvas_size):
        for x in range(canvas_size):
            distance = ((x - centre_x) ** 2 + (y - centre_y) ** 2) ** 0.5
            if distance > radius:
                continue
            shade = min(1, ((x - light_x) ** 2 + (y - light_y) ** 2) ** 0.5 / (radius * 1.45))
            stops = [(0, (255, 244, 190)), (0.45, (238, 178, 46)), (0.8, (176, 98, 14)), (1, (96, 44, 6))]
            for (start, start_colour), (end, end_colour) in zip(stops, stops[1:]):
                if shade <= end:
                    blend = (shade - start) / (end - start)
                    pixels[x, y] = tuple(
                        round(start_colour[i] + (end_colour[i] - start_colour[i]) * blend) for i in range(3)
                    ) + (255,)
                    break
    draw = ImageDraw.Draw(sphere)
    # Faint sun rays from the centre.
    rays = Image.new('L', (canvas_size, canvas_size))
    rays_draw = ImageDraw.Draw(rays)
    for i in range(24):
        start_angle = i * 15
        rays_draw.pieslice(
            (centre_x - radius, centre_y - radius, centre_x + radius, centre_y + radius),
            start_angle,
            start_angle + 6,
            fill=38,
        )
    rays = rays.filter(ImageFilter.GaussianBlur(canvas_size * 0.01))
    sphere.paste(
        (255, 250, 220, 255),
        (0, 0),
        Image.composite(rays, Image.new('L', (canvas_size, canvas_size)), sphere.split()[3]),
    )
    # Rim: a bright inner line and a dark outer edge.
    draw.ellipse(
        (centre_x - radius, centre_y - radius, centre_x + radius, centre_y + radius),
        outline=(80, 36, 4, 255),
        width=round(canvas_size * 0.012),
    )
    draw.ellipse(
        (centre_x - radius * 0.975, centre_y - radius * 0.975, centre_x + radius * 0.975, centre_y + radius * 0.975),
        outline=(255, 236, 170, 200),
        width=round(canvas_size * 0.008),
    )
    # Gloss highlight.
    gloss = Image.new('L', (canvas_size, canvas_size))
    ImageDraw.Draw(gloss).ellipse(
        (canvas_size * 0.2, canvas_size * 0.1, canvas_size * 0.62, canvas_size * 0.38), fill=110
    )
    gloss = gloss.filter(ImageFilter.GaussianBlur(canvas_size * 0.04))
    sphere.paste(
        (255, 255, 255, 255),
        (0, 0),
        Image.composite(gloss, Image.new('L', (canvas_size, canvas_size)), sphere.split()[3]),
    )
    # Outer glow so it sits like the other cut-outs.
    glow = Image.new('L', (canvas_size, canvas_size))
    ImageDraw.Draw(glow).ellipse(
        (centre_x - radius * 1.02, centre_y - radius * 1.02, centre_x + radius * 1.02, centre_y + radius * 1.02),
        fill=170,
    )
    glow = glow.filter(ImageFilter.GaussianBlur(canvas_size * 0.012))
    orb = Image.new('RGBA', (canvas_size, canvas_size), (255, 214, 120, 0))
    orb.putalpha(glow)
    orb.alpha_composite(sphere)

    def text(value, font, centre_y, stroke):
        layer = Image.new('RGBA', (canvas_size, canvas_size))
        layer_draw = ImageDraw.Draw(layer)
        box = layer_draw.textbbox((0, 0), value, font=font, stroke_width=stroke)
        x = centre_x - (box[0] + box[2]) / 2
        y = centre_y - (box[1] + box[3]) / 2
        shadow = Image.new('RGBA', (canvas_size, canvas_size))
        ImageDraw.Draw(shadow).text(
            (x + canvas_size * 0.006, y + canvas_size * 0.01),
            value,
            font=font,
            fill=(40, 16, 0, 200),
            stroke_width=stroke,
            stroke_fill=(40, 16, 0, 200),
        )
        orb.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(canvas_size * 0.008)))
        layer_draw.text(
            (x, y), value, font=font, fill=(255, 255, 255, 255), stroke_width=stroke, stroke_fill=(30, 14, 0, 255)
        )
        orb.alpha_composite(layer)

    text(
        'DIVINE',
        ImageFont.truetype(str(FONTS / 'timesbd.ttf'), round(canvas_size * 0.125)),
        canvas_size * 0.15,
        round(canvas_size * 0.008),
    )
    text('神', ImageFont.truetype(str(FONTS / 'YuGothB.ttc'), round(canvas_size * 0.53)), canvas_size * 0.57, 0)
    return orb.resize((size, size), Image.Resampling.LANCZOS)


def save(image, name):
    """Saves an icon as OUT/<name>.png, at most SIZE px."""
    image = image.convert('RGBA')
    image.thumbnail((SIZE, SIZE), Image.Resampling.LANCZOS)
    image.save(OUT / f'{name}.png', optimize=True)


def main():
    """Writes all seven icons."""
    OUT.mkdir(parents=True, exist_ok=True)
    for attribute, orb in ORBS.items():
        with Image.open(ROOT / f'assets/relics/{orb} Orb.png') as image:
            save(image, attribute)
    save(divine_orb(), 'divine')
    print('Wrote', ', '.join(sorted(icon.name for icon in OUT.glob('*.png'))))


if __name__ == '__main__':
    main()
