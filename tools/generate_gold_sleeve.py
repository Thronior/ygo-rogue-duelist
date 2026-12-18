"""Solid Gold card sleeve (user, 2026-12-01: "just a golden gradient and nothing else"): a plain diagonal gold gradient at
the card-sleeve size, written to both sleeve folders. Replaces the earlier embossed design (generate_gold_sleeve.cjs).
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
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
    for (a, ca), (b, cb) in zip(STOPS, STOPS[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return tuple(round(x + (y - x) * k) for x, y in zip(ca, cb))
    return STOPS[-1][1]


def render():
    im = Image.new("RGB", (W, H))
    px = im.load()
    span = W + H
    for y in range(H):
        for x in range(W):
            px[x, y] = colour((x + y) / span)
    return im


if __name__ == "__main__":
    im = render()
    for base in ("assets", "android/web/public/assets"):
        out = ROOT / base / "sleeves/cards/solid-gold.jpg"
        im.save(out, "JPEG", quality=92)
        print("wrote", out)
