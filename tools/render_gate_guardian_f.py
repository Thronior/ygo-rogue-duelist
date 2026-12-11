"""Render the supplied Fusion frame and Gate Guardian artwork as Gate Guardian-F.

Usage: python tools/render_gate_guardian_f.py   -> assets/cards/190000051.jpg (610x889), from the frame in
assets/custom-card-frames and the Gate Guardian scan (25833572). Uses Windows fonts (Times, Bookman Old Style).
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
FRAME = ROOT / 'assets/custom-card-frames/gate-guardian-fusion-frame.png'
SOURCE = ROOT / 'assets/cards/25833572.jpg'
OUTPUT = ROOT / 'assets/cards/190000051.jpg'
SIZE = (610, 889)


def font(filename, size):
    """A font from C:/Windows/Fonts."""
    path = Path('C:/Windows/Fonts') / filename
    return ImageFont.truetype(str(path), size)


def render():
    """Draws the card: illustration and DARK orb from the scan, name, 11 Level stars, type line, materials, ATK/DEF."""
    card = ImageOps.fit(Image.open(FRAME).convert('RGB'), SIZE, method=Image.Resampling.LANCZOS)
    source = Image.open(SOURCE).convert('RGB')
    draw = ImageDraw.Draw(card)

    # Reuse the official Gate Guardian illustration and DARK attribute orb.
    illustration = source.crop((62, 158, 548, 635))
    illustration = ImageOps.fit(illustration, (457, 460), method=Image.Resampling.LANCZOS)
    card.paste(illustration, (77, 164))
    attribute = source.crop((520, 54, 565, 99)).convert('RGBA')
    attribute = ImageOps.fit(attribute, (38, 38), method=Image.Resampling.LANCZOS)
    mask = Image.new('L', attribute.size, 0)
    ImageDraw.Draw(mask).ellipse((0, 0, 37, 37), fill=255)
    attribute.putalpha(mask)
    card.paste(attribute, (529, 55), attribute)
    draw.text(
        (548, 47),
        'DARK',
        font=font('timesbd.ttf', 8),
        fill='#fff4ff',
        anchor='mm',
        stroke_width=1,
        stroke_fill='#291831',
    )

    draw.text((43, 69), 'Gate Guardian-F', font=font('BOOKOS.TTF', 36), fill='#1a101b', anchor='lm')
    star = Image.open(ROOT / 'assets/icons/level-star.png').convert('RGBA')
    star = star.resize((31, 31), Image.Resampling.LANCZOS)
    for i in range(11):
        x = 107 + i * 36
        card.paste(star, (x, 111), star)

    draw.text((44, 671), '[Warrior/Fusion]', font=font('timesbd.ttf', 15), fill='#101015')
    draw.text((44, 700), '"Sanga of the Thunder" + "Kazejin" + "Suijin"', font=font('times.ttf', 17), fill='#17131a')
    stats = 'ATK/3750  DEF/3400'
    draw.text((565, 808), stats, font=font('timesbd.ttf', 18), fill='#17131a', anchor='ra')

    card.save(OUTPUT, format='JPEG', quality=94, optimize=True, subsampling=0)
    print(OUTPUT)


if __name__ == '__main__':
    render()
