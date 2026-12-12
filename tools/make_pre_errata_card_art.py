"""Card pictures for pre-errata cards whose scan prints the errata'd text (Discord 2026-12-08, Eriko: Ultimate Offering
plays its original "pay 500 LP" effect, activated whenever, but its picture said "During your Main Phase or your
opponent's Battle Phase"; user, 2026-12-08: repaint all of them, monsters included). The effect text is lifted off the
scan and written again with the text the game plays (data/pre-errata.json). Other languages redraw the text box from
this picture with their translation (android/web/localized-cards.js), so they need nothing here.

The scan's look is kept: only the dark text pixels are removed and filled from the surrounding paper (its mottled
texture stays), and the new text is set like the printed card: Spectral (old-style figures, as on the scans) squeezed
to the scan font's width, justified, with the scan's size and line spacing; it is condensed, then shrunk, only when it
doesn't fit. Monsters keep their scan's type line and ATK/DEF; a pre-errata.json entry with "typeLine" (e.g.
"[Machine/Union]") or "atk"/"def" has those redrawn as well. Every type line and ATK/DEF of the current entries
matches its scan, so none is redrawn today.

Relic pictures (assets/relics) are crops of the illustration only, so they need nothing either. Running it again
repaints the same text. tools/build_android.py --sync-only then ships the new pictures (its scans are copied when
newer).

Usage: python tools/make_pre_errata_card_art.py [card id ...]   (no ids: every listed card)
"""

import io
import json
import struct
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
CARDS = ROOT / 'assets/cards'
THUMBS = ROOT / 'assets/cards-thumb'
TEXT_FONT = ROOT / 'assets/fonts/Spectral-Medium.ttf'
CAPS_FONT = ROOT / 'assets/fonts/SpectralSC-SemiBold.ttf'
INK = (22, 17, 12)

# Pre-errata cards whose scan already prints the text the game plays: nothing to repaint.
SCAN_MATCHES = {
    23289281,  # Karate Man
    73414375,  # Dimension Jar
}

# Card layout as fractions of the scan (measured on the 610x889, 600x875, 288x420 and 813x1185 scans; all agree).
LEFT, RIGHT = 0.0754, 0.918  # text column
CLEAN_X = (0.071, 0.924)  # paper inside the text box border
SPELL_CLEAN_Y = (0.7485, 0.9385)  # Spell/Trap: the whole box
SPELL_BASE = 0.7715  # first baseline
MONSTER_CLEAN_Y = (0.7772, 0.9058)  # Monster: between the type line and the ATK/DEF rule
MONSTER_BASE = 0.7975
TYPE_CLEAN_Y = (0.7505, 0.7768)
TYPE_BASE = 0.7739
STATS_CLEAN = (0.40, 0.9125, 0.924, 0.9395)
STATS_BASE = 0.9338
SIZE, LEAD, SQUEEZE = 0.0207, 0.0225, 0.87  # scan font: size and line spacing (of H), width against Spectral
TYPE_SIZE = 0.0185  # type line font size (of H)
STATS_SIZE = 0.0255  # ATK/DEF font size (of H)
BOLD = 1  # stroke in supersampled pixels: the scan font is a little heavier than Spectral (the small, soft scans
# print lighter, so they get none)
BOLD_MIN_HEIGHT = 800  # scans at least this many px high get the BOLD stroke
INK_CONTRAST = 16  # grey levels darker than the paper around it for a pixel to count as print
DARK_PRINT = 120  # a pixel darker than this grey level is print anyway
MIN_PAPER_WEIGHT = 12  # paper (0-255) needed around a print pixel to fill it at a blur radius; else a wider one
SCAN_QUALITY = 92  # JPEG quality of the repainted scan
THUMB_QUALITY = 88  # JPEG quality of its thumbnail
DIGIT_ZERO = 0x30  # '0'
DIGIT_NINE = 0x39  # '9'


def supersample(H):
    """4x on the 889-high scans, more on smaller ones, so the 1-pixel stroke adds the same weight on every scan."""
    return max(4, round(4 * 889 / H))


def oldstyle(path):
    """The font with its digits mapped to the old-style figures (zero.OP...) the scans print. Spectral's cmap has
    the digits in a segment of their own, so only that segment's idDelta changes; without libraqm Pillow can't
    switch on the onum feature itself."""
    font_bytes = bytearray(Path(path).read_bytes())
    # Table directory: tag -> offset, from the 16-byte records (tag, checksum, offset, length) that start at byte 12.
    tables = {
        bytes(font_bytes[12 + 16 * i : 16 + 16 * i]): struct.unpack('>I', font_bytes[20 + 16 * i : 24 + 16 * i])[0]
        for i in range(struct.unpack('>H', font_bytes[4:6])[0])
    }
    post, cmap = tables[b'post'], tables[b'cmap']
    count = struct.unpack('>H', font_bytes[post + 32 : post + 34])[0]
    index = struct.unpack(f'>{count}H', font_bytes[post + 34 : post + 34 + 2 * count])
    # 'post' format 2: glyph name indexes, then the Pascal strings of the names past the 258 standard Mac ones.
    names, offset = [], post + 34 + 2 * count
    while len(names) < max(index) - 257:
        names.append(font_bytes[offset + 1 : offset + 1 + font_bytes[offset]].decode('latin1'))
        offset += 1 + font_bytes[offset]
    zero_op = next(
        glyph for glyph, name_index in enumerate(index) if name_index >= 258 and names[name_index - 258] == 'zero.OP'
    )
    for i in range(struct.unpack('>H', font_bytes[cmap + 2 : cmap + 4])[0]):
        subtable = cmap + struct.unpack('>I', font_bytes[cmap + 8 + 8 * i : cmap + 12 + 8 * i])[0]
        if struct.unpack('>H', font_bytes[subtable : subtable + 2])[0] != 4:
            continue
        seg_count_x2 = struct.unpack('>H', font_bytes[subtable + 6 : subtable + 8])[0]
        for segment in range(seg_count_x2 // 2):
            end = struct.unpack('>H', font_bytes[subtable + 14 + 2 * segment : subtable + 16 + 2 * segment])[0]
            start = struct.unpack(
                '>H',
                font_bytes[subtable + 16 + seg_count_x2 + 2 * segment : subtable + 18 + seg_count_x2 + 2 * segment],
            )[0]
            if (start, end) == (DIGIT_ZERO, DIGIT_NINE):
                font_bytes[
                    subtable + 16 + 2 * seg_count_x2 + 2 * segment : subtable + 18 + 2 * seg_count_x2 + 2 * segment
                ] = struct.pack('>h', zero_op - DIGIT_ZERO)
    return bytes(font_bytes)


TEXT_BYTES = oldstyle(TEXT_FONT)


def font(size, caps=False):
    """Spectral with old-style figures, or Spectral SC for caps (type line, ATK/DEF), at `size` px."""
    return ImageFont.truetype(str(CAPS_FONT) if caps else io.BytesIO(TEXT_BYTES), max(1, round(size)))


def px(W, H, frac):
    """A fractional region in pixels of a W x H picture."""
    x0, y0, x1, y1 = frac
    return round(x0 * W), round(y0 * H), round(x1 * W), round(y1 * H)


def odd(n):
    """n rounded to an odd number of at least 3 (a median filter's size)."""
    n = max(3, round(n))
    return n if n % 2 else n + 1


def lift_text(im, frac):
    """Remove the dark print in a region and fill it from the paper around it, keeping the paper's texture."""
    W, H = im.size
    box = px(W, H, frac)
    crop = im.crop(box)
    gray = crop.convert('L')
    paper = gray.filter(ImageFilter.MedianFilter(odd(H * 0.02)))
    mask = ImageChops.subtract(paper, gray).point(lambda v: 255 if v > INK_CONTRAST else 0)
    mask = ImageChops.lighter(mask, gray.point(lambda v: 255 if v < DARK_PRINT else 0))
    for _ in range(max(1, round(H / 400))):
        mask = mask.filter(ImageFilter.MaxFilter(3))
    keep = mask.point(lambda v: 255 - v)
    base = ImageChops.multiply(crop, Image.merge('RGB', [keep] * 3))
    pixels = list(crop.get_flattened_data())
    holes = [i for i, masked in enumerate(mask.get_flattened_data()) if masked]
    for radius in (H * 0.006, H * 0.015, H * 0.04):
        if not holes:
            break
        weight = list(keep.filter(ImageFilter.GaussianBlur(radius)).get_flattened_data())
        colour = list(base.filter(ImageFilter.GaussianBlur(radius)).get_flattened_data())
        left = []
        for i in holes:
            paper_weight = weight[i]
            if paper_weight < MIN_PAPER_WEIGHT:
                left.append(i)
            else:
                red, green, blue = colour[i]
                pixels[i] = (
                    min(255, red * 255 // paper_weight),
                    min(255, green * 255 // paper_weight),
                    min(255, blue * 255 // paper_weight),
                )
        holes = left
    filled = Image.new('RGB', crop.size)
    filled.putdata(pixels)
    im.paste(filled, box[:2])


def wrap(text, fnt, width):
    """Paragraphs of lines; each line is a list of words, flagged True when it ends its paragraph."""
    lines = []
    for paragraph in text.split('\n'):
        words, line = paragraph.split(), []
        for word in words:
            if line and fnt.getlength(' '.join(line + [word])) > width:
                lines.append((line, False))
                line = [word]
            else:
                line.append(word)
        lines.append((line, True))
    return lines


def ink(im, layer, box):
    """Shrink a supersampled white-on-black text layer into box and print it in ink."""
    mask = layer.resize((box[2] - box[0], box[3] - box[1]), Image.Resampling.LANCZOS)
    im.paste(INK, box, mask)


def write_text(im, text, clean_y, base_y):
    """Sets the effect text in the cleaned box, justified like the print; tries the scan's size first, then narrower,
    then smaller, until it fits. Returns (size scale, width squeeze, number of lines)."""
    W, H = im.size
    supersampling = supersample(H)
    x0, x1 = round(LEFT * W), round(RIGHT * W)
    y0, y1 = round(clean_y[0] * H), round(clean_y[1] * H)
    room = y1 - y0
    tries = [(1, SQUEEZE), (1, 0.82), (1, 0.78)] + [(0.96**step, 0.78) for step in range(1, 25)]
    for scale, squeeze in tries:
        size, lead = SIZE * H * scale, LEAD * H * scale
        fnt = font(size * supersampling)
        width = (x1 - x0) * supersampling / squeeze
        lines = wrap(text, fnt, width)
        first = base_y * H - y0 - (1 - scale) * SIZE * H * 0.75  # keep the cap height's top where the scan's is
        descent = fnt.getbbox('gjpqy', anchor='ls')[3] / supersampling
        if first + (len(lines) - 1) * lead + descent <= room:
            break
    layer = Image.new('L', (round(width), room * supersampling), 0)
    draw = ImageDraw.Draw(layer)
    space = fnt.getlength(' ')
    for line_index, (words, last) in enumerate(lines):
        y = (first + line_index * lead) * supersampling
        sizes = [fnt.getlength(word) for word in words]
        gap = space if last or len(words) < 2 else (width - sum(sizes)) / (len(words) - 1)
        x = 0.0
        for word, word_width in zip(words, sizes):
            draw.text(
                (x, y),
                word,
                font=fnt,
                fill=255,
                anchor='ls',
                stroke_width=BOLD if H >= BOLD_MIN_HEIGHT else 0,
                stroke_fill=255,
            )
            x += word_width + gap
    ink(im, layer, (x0, y0, x1, y1))
    return scale, squeeze, len(lines)


def write_line(im, text, clean, base_y, size, caps, right=False):
    """Writes one line (type line, or ATK/DEF right-aligned) at the scan's baseline."""
    W, H = im.size
    supersampling = supersample(H)
    box = px(W, H, clean)
    fnt = font(size * H * supersampling, caps)
    layer = Image.new('L', ((box[2] - box[0]) * supersampling * 2, (box[3] - box[1]) * supersampling), 0)
    text_width = fnt.getlength(text)
    x = (
        (RIGHT * W - box[0]) * supersampling / SQUEEZE - text_width
        if right
        else (LEFT * W - box[0]) * supersampling / SQUEEZE
    )
    ImageDraw.Draw(layer).text((x, (base_y * H - box[1]) * supersampling), text, font=fnt, fill=255, anchor='ls')
    wide = round((box[2] - box[0]) * supersampling / SQUEEZE)
    ink(im, layer.crop((0, 0, wide, layer.size[1])), box)


def repaint(cid, entry, monster):
    """Lifts and rewrites one card's text (and its type line / ATK/DEF when the entry gives them); also redoes its
    thumbnail when there is one."""
    path = CARDS / f'{cid}.jpg'
    image = Image.open(path).convert('RGB')
    if monster:
        lift_text(image, (CLEAN_X[0], MONSTER_CLEAN_Y[0], CLEAN_X[1], MONSTER_CLEAN_Y[1]))
        fit = write_text(image, entry['desc'], MONSTER_CLEAN_Y, MONSTER_BASE)
        if entry.get('typeLine'):
            lift_text(image, (CLEAN_X[0], TYPE_CLEAN_Y[0], CLEAN_X[1], TYPE_CLEAN_Y[1]))
            write_line(
                image,
                entry['typeLine'],
                (CLEAN_X[0], TYPE_CLEAN_Y[0], CLEAN_X[1], TYPE_CLEAN_Y[1]),
                TYPE_BASE,
                TYPE_SIZE,
                True,
            )
        if 'atk' in entry or 'def' in entry:
            lift_text(image, STATS_CLEAN)
            stat = lambda v: '?' if v is None or v < 0 else str(v)
            text = f"ATK/{stat(entry.get('atk')):>4}  DEF/{stat(entry.get('def')):>4}".replace(' ', ' ')
            write_line(image, text, STATS_CLEAN, STATS_BASE, STATS_SIZE, True, right=True)
    else:
        lift_text(image, (CLEAN_X[0], SPELL_CLEAN_Y[0], CLEAN_X[1], SPELL_CLEAN_Y[1]))
        fit = write_text(image, entry['desc'], SPELL_CLEAN_Y, SPELL_BASE)
    image.save(path, format='JPEG', quality=SCAN_QUALITY, optimize=True)
    thumb = THUMBS / f'{cid}.jpg'
    if thumb.exists():
        with Image.open(thumb) as old:
            size = old.size
        image.resize(size, Image.Resampling.LANCZOS).save(thumb, format='JPEG', quality=THUMB_QUALITY, optimize=True)
    print(f'Wrote {cid} {entry["name"]} (size x{fit[0]:.2f}, width x{fit[1]:.2f}, {fit[2]} lines)')


def main(ids):
    """Repaints the given ids, or every data/pre-errata.json card except SCAN_MATCHES."""
    cards = json.loads((ROOT / 'data/pre-errata.json').read_text(encoding='utf8'))['cards']
    kinds = {}
    for name in ('era-cards.json', 'cards.json'):
        kinds.update(
            {str(card['id']): card['type'] for card in json.loads((ROOT / 'data' / name).read_text(encoding='utf8'))}
        )
    for cid in ids or [key for key in cards if int(key) not in SCAN_MATCHES]:
        kind = kinds.get(str(cid))
        if kind is None:
            raise SystemExit(f'{cid}: card type unknown')
        repaint(cid, cards[str(cid)], 'Monster' in kind)


if __name__ == '__main__':
    main(sys.argv[1:])
