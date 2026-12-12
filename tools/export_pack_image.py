"""Render a contact sheet PNG of every card in a pack. Usage: export_pack_image.py PACK-ID

A script (runs at import): reads the pack from content.py and the pictures from assets/cards, and writes
exports/<PACK-ID>.png with the Rares first (gold frame and R badge), then the Commons, 9 per row. Uses the Windows
Arial fonts.
"""

import sys, os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)
from PIL import Image, ImageDraw, ImageFont
import campaign as g
import content

pack_id = sys.argv[1] if len(sys.argv) > 1 else 'DRAFT-ODION'
p = content.PACK_BY_ID[pack_id]
rare = list(p['rare'])
common = list(p['common'])
order = [(c, 'Rare') for c in rare] + [(c, 'Common') for c in common]

# Columns; card picture width/height; padding; room for the name below each picture (pixels).
cols, tw, th, pad, label = 9, 150, 219, 12, 48
cellw, cellh = tw + 2 * pad, th + label + 2 * pad
rows = (len(order) + cols - 1) // cols
margin, header = 22, 84
NAME_LINE_HEIGHT = 19  # px between the lines of a card name under its picture
W, H = margin * 2 + cols * cellw, header + margin * 2 + rows * cellh
img = Image.new('RGB', (W, H), (20, 22, 26))
d = ImageDraw.Draw(img)
f_title = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 34)
f_sub = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 20)
f_name = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 16)
f_tag = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 13)
d.text((margin, 16), '%s - Pack  (%s)' % (p['name'], pack_id), font=f_title, fill=(240, 235, 220))
d.text(
    (margin, 56),
    '%d cards   -   %d rare / %d common' % (len(order), len(rare), len(common)),
    font=f_sub,
    fill=(170, 175, 185),
)


def wrap(name, fnt, maxw, maxlines=2):
    """Splits a card name into at most maxlines lines of maxw pixels; the last line ends in '...' when cut."""
    words, lines, current = name.split(), [], ''
    for word in words:
        candidate = word if not current else current + ' ' + word
        if d.textlength(candidate, font=fnt) <= maxw:
            current = candidate
        else:
            lines.append(current)
            current = word
            if len(lines) == maxlines - 1:
                break
    if current:
        if len(lines) < maxlines:
            lines.append(current)
        else:
            lines[-1] = lines[-1] + ' ' + current
    wrapped = []
    for i, line in enumerate(lines):
        if i == maxlines - 1 and d.textlength(line, font=fnt) > maxw:
            while line and d.textlength(line + '...', font=fnt) > maxw:
                line = line[:-1]
            line = line + '...'
        wrapped.append(line)
    return wrapped


def art(cid):
    """The card's picture scaled to fit the cell, or None when there is none."""
    for extension in ('jpg', 'jpeg', 'png'):
        file_path = ROOT / 'assets/cards' / ('%s.%s' % (cid, extension))
        if file_path.exists():
            image = Image.open(file_path).convert('RGB')
            scale = min(tw / image.width, th / image.height)
            return image.resize((max(1, int(image.width * scale)), max(1, int(image.height * scale))), Image.LANCZOS)
    return None


for i, (cid, rar) in enumerate(order):
    r, c = divmod(i, cols)
    x0, y0 = margin + c * cellw, header + margin + r * cellh
    ix, iy = x0 + pad, y0 + pad
    a = art(cid)
    if a is None:
        d.rectangle([ix, iy, ix + tw, iy + th], fill=(45, 48, 55))
    else:
        img.paste(a, (ix + (tw - a.width) // 2, iy + (th - a.height) // 2))
    border = (214, 178, 84) if rar == 'Rare' else (95, 100, 110)
    d.rectangle([ix - 1, iy - 1, ix + tw, iy + th], outline=border, width=3)
    if rar == 'Rare':
        d.rectangle([ix + tw - 26, iy + 5, ix + tw - 5, iy + 21], fill=(30, 26, 14), outline=border, width=1)
        d.text((ix + tw - 23, iy + 6), 'R', font=f_tag, fill=(214, 178, 84))
    ty = iy + th + 7
    for l in wrap(g.BY_ID[cid]['name'], f_name, tw, 2):
        d.text((ix + (tw - d.textlength(l, font=f_name)) / 2, ty), l, font=f_name, fill=(232, 230, 225))
        ty += NAME_LINE_HEIGHT

outdir = ROOT / 'exports'
outdir.mkdir(exist_ok=True)
path = outdir / ('%s.png' % pack_id)
img.save(path)
print('saved', path, img.size)
