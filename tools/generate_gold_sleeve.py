"""Solid Gold card sleeve (user, 2026-12-01: "just a golden gradient and nothing else"): a plain diagonal gold gradient at
the card-sleeve size, written to both sleeve folders. Replaces the earlier embossed design (generate_gold_sleeve.cjs).

Usage: python tools/generate_gold_sleeve.py   -> assets/ and android/web/assets/ sleeves/cards/solid-gold.jpg
"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
# The size of every card sleeve picture.
W, H = 214, 307
# Dark gold -> bright gold -> pale gold -> bright gold -> dark gold along the diagonal.
STOPS = [
    (0.00, (122, 84, 18)),
    (0.28, (214, 166, 52)),
    (0.50, (255, 228, 140)),
    (0.72, (214, 166, 52)),
    (1.00, (122, 84, 18)),
]


def colour(t):
    """The gradient colour at t (0 = top-left corner, 1 = bottom-right), blended linearly between the stops."""
    for (start, start_colour), (end, end_colour) in zip(STOPS, STOPS[1:]):
        if t <= end:
            fraction = (t - start) / (end - start)
            return tuple(
                round(from_channel + (to_channel - from_channel) * fraction)
                for from_channel, to_channel in zip(start_colour, end_colour)
            )
    return STOPS[-1][1]


def render():
    """The sleeve picture: each pixel coloured by its place along the diagonal."""
    image = Image.new('RGB', (W, H))
    pixels = image.load()
    span = W + H
    for y in range(H):
        for x in range(W):
            pixels[x, y] = colour((x + y) / span)
    return image


if __name__ == '__main__':
    im = render()
    for base in ('assets', 'android/web/assets'):
        out = ROOT / base / 'sleeves/cards/solid-gold.jpg'
        im.save(out, 'JPEG', quality=92)
        print('wrote', out)
