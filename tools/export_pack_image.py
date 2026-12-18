"""Render a contact sheet PNG of every card in a pack. Usage: export_pack_image.py PACK-ID"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
os.chdir(ROOT)
import campaign as g
import content
from PIL import Image, ImageDraw, ImageFont

pack_id = sys.argv[1] if len(sys.argv) > 1 else "DRAFT-ODION"
p = content.PACK_BY_ID[pack_id]
rare = list(p["rare"])
common = list(p["common"])
order = [(c, "Rare") for c in rare] + [(c, "Common") for c in common]

cols, tw, th, pad, label = 9, 150, 219, 12, 48
cellw, cellh = tw + 2 * pad, th + label + 2 * pad
rows = (len(order) + cols - 1) // cols
margin, header = 22, 84
W, H = margin * 2 + cols * cellw, header + margin * 2 + rows * cellh
img = Image.new("RGB", (W, H), (20, 22, 26))
d = ImageDraw.Draw(img)
f_title = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 34)
f_sub = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 20)
f_name = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 16)
f_tag = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 13)
d.text(
    (margin, 16),
    "%s - Pack  (%s)" % (p["name"], pack_id),
    font=f_title,
    fill=(240, 235, 220),
)
d.text(
    (margin, 56),
    "%d cards   -   %d rare / %d common" % (len(order), len(rare), len(common)),
    font=f_sub,
    fill=(170, 175, 185),
)


def wrap(name, fnt, maxw, maxlines=2):
    words, lines, cur = name.split(), [], ""
    for w in words:
        t = w if not cur else cur + " " + w
        if d.textlength(t, font=fnt) <= maxw:
            cur = t
        else:
            lines.append(cur)
            cur = w
            if len(lines) == maxlines - 1:
                break
    if cur:
        if len(lines) < maxlines:
            lines.append(cur)
        else:
            lines[-1] = lines[-1] + " " + cur
    out = []
    for i, l in enumerate(lines):
        if i == maxlines - 1 and d.textlength(l, font=fnt) > maxw:
            while l and d.textlength(l + "...", font=fnt) > maxw:
                l = l[:-1]
            l = l + "..."
        out.append(l)
    return out


def art(cid):
    for e in ("jpg", "jpeg", "png"):
        fp = ROOT / "assets/cards" / ("%s.%s" % (cid, e))
        if fp.exists():
            im = Image.open(fp).convert("RGB")
            s = min(tw / im.width, th / im.height)
            return im.resize(
                (max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS
            )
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
    border = (214, 178, 84) if rar == "Rare" else (95, 100, 110)
    d.rectangle([ix - 1, iy - 1, ix + tw, iy + th], outline=border, width=3)
    if rar == "Rare":
        d.rectangle(
            [ix + tw - 26, iy + 5, ix + tw - 5, iy + 21],
            fill=(30, 26, 14),
            outline=border,
            width=1,
        )
        d.text((ix + tw - 23, iy + 6), "R", font=f_tag, fill=(214, 178, 84))
    ty = iy + th + 7
    for l in wrap(g.BY_ID[cid]["name"], f_name, tw, 2):
        d.text(
            (ix + (tw - d.textlength(l, font=f_name)) / 2, ty),
            l,
            font=f_name,
            fill=(232, 230, 225),
        )
        ty += 19

outdir = ROOT / "exports"
outdir.mkdir(exist_ok=True)
path = outdir / ("%s.png" % pack_id)
img.save(path)
print("saved", path, img.size)
