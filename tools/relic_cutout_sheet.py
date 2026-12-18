"""Relic cutout status sheet for the Discord #Relic Cutouts helpers (the user, Dec 13: "give me a new image with all
the missing cutouts but also add a section for all the relics that use the same image as another relic").
Part 1: every relic still showing a square card crop, with its card name and id (the helpers name files by card id).
Part 2: groups of relics whose pictures come from the same base artwork, checked by eye (SAME_ART). Relics that only
share an art card in content.ART_INFO but show different pictures (Gale Orb and Anime Rule #3, ...) are not listed.
No fused relic recipes or other secrets are shown.
  python/python.exe -B tools/relic_cutout_sheet.py exports/relic-cutouts-dec13/relic-cutouts-status.png
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import campaign
import content

SAME_ART = [
    ("Sealed Fate", "Final Message", "Destiny Hourglass"),
    ("Scorpion Emblem", "Don Zaloog's Hideout"),
    ("Harpie Feather", "Harpie's Call"),
    ("Bottomless Draw", "Deep Pockets"),
    ("Union Dock", "Union Buster"),
    ("Warrior Blade", "Masterwork Blade"),
    ("Duelist's Wager", "Blind Fortune"),
    ("Fusion Fever", "Fusion Gate"),
    ("Illusionary Tribute", "Trapbound Idol"),
]
BG, PANEL, BLUE, WHITE, GREY, RED = (
    (24, 27, 34),
    (38, 43, 54),
    (188, 223, 246),
    (240, 240, 240),
    (160, 168, 180),
    (240, 128, 128),
)
TILE, PAD, COLS = 170, 14, 10


def font(n, bold=False):
    return ImageFont.truetype("arialbd.ttf" if bold else "arial.ttf", n)


F1, F2, FH, FT = font(15, True), font(13), font(30, True), font(44, True)
custom = json.loads((ROOT / "data/relic-custom-art.json").read_text(encoding="utf8"))
by_name = {v[0]: k for k, v in content.ARTIFACTS.items() if k in content.ART_INFO}


def name(k):
    return content.ARTIFACTS[k][0]


def card(k):
    return campaign.BY_NAME[content.ART_INFO[k]["art"]]


def picture(k):
    p = ROOT / "assets/relics" / (custom[k] if k in custom else f"{card(k)['id']}.jpg")
    if p.suffix == ".svg":
        return None
    im = Image.open(p).convert("RGBA")
    im.thumbnail((TILE, TILE), Image.LANCZOS)
    out = Image.new("RGBA", (TILE, TILE), PANEL + (255,))
    out.alpha_composite(im, ((TILE - im.width) // 2, (TILE - im.height) // 2))
    return out


def fitline(d, text, f, w):
    while d.textlength(text, font=f) > w and len(text) > 3:
        text = text[:-2] + "…" if not text.endswith("…") else text[:-2] + "…"
    return text


def tile(sheet, d, x, y, k, lines, colour=WHITE):
    im = picture(k)
    if im:
        sheet.paste(im.convert("RGB"), (x, y))
    else:
        d.rectangle((x, y, x + TILE, y + TILE), fill=PANEL)
        d.text((x + 50, y + 75), "(drawn icon)", fill=GREY, font=F2)
    for i, (t, f, c) in enumerate(lines):
        d.text((x, y + TILE + 4 + i * 17), fitline(d, t, f, TILE), fill=c, font=f)


def main(out):
    keys = list(content.ART_INFO)
    missing = sorted([k for k in keys if k not in custom], key=name)
    groups = [sorted((by_name[n] for n in g), key=name) for g in SAME_ART]
    rows, row, used = [], [], 0
    for g in groups:
        if used + len(g) > COLS and row:
            rows.append(row)
            row, used = [], 0
        row.append(g)
        used += len(g)
    if row:
        rows.append(row)
    cell_w, cell_h = TILE + PAD, TILE + 60
    W = (
        max(
            COLS * cell_w, max(sum(len(g) * cell_w + PAD + 16 for g in r) for r in rows)
        )
        + PAD * 4
    )
    h1 = -(-len(missing) // COLS) * cell_h
    H = 120 + 60 + h1 + 90 + len(rows) * (cell_h + 20) + 60
    sheet = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(sheet)
    d.text((PAD * 2, 30), "Relic cutouts: status after Dec 13", fill=WHITE, font=FT)
    d.text(
        (PAD * 2, 84),
        f"{len(keys)} relics · {len(keys) - len(missing)} with their own art · {len(missing)} still a square card crop · {len(groups)} groups share one artwork",
        fill=GREY,
        font=font(18),
    )
    y = 140
    d.text(
        (PAD * 2, y),
        f"1. Missing cutouts ({len(missing)})  ·  relic / card / card id",
        fill=BLUE,
        font=FH,
    )
    y += 50
    for i, k in enumerate(missing):
        x = PAD * 2 + (i % COLS) * cell_w
        yy = y + (i // COLS) * cell_h
        c = card(k)
        tile(
            sheet,
            d,
            x,
            yy,
            k,
            [(name(k), F1, WHITE), (c["name"], F2, GREY), (str(c["id"]), F2, GREY)],
        )
    y += h1 + 30
    d.text(
        (PAD * 2, y),
        f"2. Relics using the same artwork as another relic ({len(groups)} groups, {sum(map(len, groups))} relics)  ·  red = no cutout yet",
        fill=BLUE,
        font=FH,
    )
    y += 50
    for r in rows:
        x = PAD * 2
        for g in r:
            w = len(g) * cell_w - PAD + 16
            d.rounded_rectangle(
                (x - 8, y - 8, x + w - 8, y + cell_h + 4),
                radius=10,
                outline=BLUE,
                width=2,
            )
            for k in g:
                own = k in custom
                tile(
                    sheet,
                    d,
                    x,
                    y,
                    k,
                    [
                        (name(k), F1, WHITE if own else RED),
                        (content.ART_INFO[k]["art"], F2, GREY),
                        ("cutout" if own else "card crop", F2, GREY if own else RED),
                    ],
                )
                x += cell_w
            x += PAD + 16
        y += cell_h + 20
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, optimize=True)
    print(f"{out}: {W}x{H}, {len(missing)} missing, {len(groups)} shared groups")


if __name__ == "__main__":
    main(sys.argv[1])
