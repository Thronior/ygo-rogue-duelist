"""Country shapes for the 50K survey's Higher or Lower places question and its score sheet (survey-50k-results.js).

User, 2026-12-12: "for the countries or regions that players can be from find better SVGs for the quiz only that better
represent the shape of the countries". The results page map (survey-map.json, 1:50m at 1000 px wide) stays as it is;
this file gives each place its own detailed outline instead.

Usage:
  python -B tools/survey_quiz_shapes.py <ne_10m_admin_0_countries.geojson>

Source: Natural Earth 1:10m Admin 0 countries (public domain), github.com/nvkelso/natural-earth-vector. Writes
android/web/public/survey-50k-shapes.json: {"shapes": {ISO2: [w, h, d]}} for every place in survey-50k-results.json (rerun it
after the snapshot). Each shape is drawn in the Miller projection (like most world maps, without Mercator's far-north stretch),
scaled to SIZE units on its long side. Only the main landmass and the islands near it are kept: far-off parts (Alaska and
Hawaii, French Guiana, the Canaries, Svalbard...) would shrink the country to a speck.
"""

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

RESULTS = ROOT / "android/web/public/survey-50k-results.json"
OUT = ROOT / "android/web/public/survey-50k-shapes.json"
# Outlines only, kept small (user, 2026-12-12: "you just need the outlines, they shouldn't be as big. Compress it more if
# possible"): no lakes or other holes, whole-number points on a SIZE grid written as relative moves (SVG "m"/"l").
SIZE = 160  # units on the long side (a card draws it about 160 px wide)
TOLERANCE = 0.9  # Douglas-Peucker, in units
MIN_PART = 0.01  # parts smaller than this share of the main one are left out (specks)
# How far a part may be from the shape kept so far (share of that shape's long side, and at least this many degrees).
GAP, MIN_GAP = 0.12, 2.5
# Places whose parts sit further apart than the rule allows but belong together (Peninsular Malaysia and Borneo).
WIDER_GAP = {"MY": 0.5}


def miller(lon, lat):
    """Miller cylindrical: Mercator's look without its far-north stretch (Canada, Russia, Norway stay recognisable)."""
    return lon, -math.degrees(
        1.25 * math.log(math.tan(math.pi / 4 + 0.4 * math.radians(lat)))
    )


def area(ring):
    return (
        abs(
            sum(
                x1 * y2 - x2 * y1
                for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1])
            )
        )
        / 2
    )


def bbox(rings):
    xs = [x for r in rings for x, _ in r]
    ys = [y for r in rings for _, y in r]
    return min(xs), min(ys), max(xs), max(ys)


def gap(a, b):
    dx = max(0, b[0] - a[2], a[0] - b[2])
    dy = max(0, b[1] - a[3], a[1] - b[3])
    return math.hypot(dx, dy)


def simplify(points, tol):
    """Douglas-Peucker on a closed ring (first point repeated last): split at the point farthest from the first."""
    if len(points) < 4:
        return points
    x0, y0 = points[0]
    far = max(
        range(len(points)),
        key=lambda i: (points[i][0] - x0) ** 2 + (points[i][1] - y0) ** 2,
    )
    if 0 < far < len(points) - 1:
        return chain(points[: far + 1], tol)[:-1] + chain(points[far:], tol)
    return chain(points, tol)


def chain(points, tol):
    """Douglas-Peucker on an open line."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = points[a], points[b]
        dx, dy = bx - ax, by - ay
        n = math.hypot(dx, dy) or 1e-9
        best, at = 0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / n
            if d > best:
                best, at = d, i
        if best > tol:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(points, keep) if k]


def polygons(geometry):
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    return geometry["coordinates"]


def shape(code, feature):
    polys = polygons(feature["geometry"])
    lons = [x for p in polys for r in p for x, _ in r]
    wrap = (
        max(lons) - min(lons) > 300
    )  # crosses the 180th meridian (Russia, Fiji, the Aleutians)
    parts = []  # each part: outer ring and holes, projected
    for p in polys:
        rings = [
            [miller(x + (360 if wrap and x < 0 else 0), y) for x, y in r[:-1]]
            for r in p
        ]
        parts.append((area(rings[0]), rings))
    parts.sort(key=lambda x: -x[0])
    main_area = parts[0][0]
    candidates = [p for p in parts if p[0] >= main_area * MIN_PART]
    kept = [candidates[0]]
    box = bbox(candidates[0][1][:1])
    rest = candidates[1:]
    grew = True
    while grew:
        grew = False
        reach = max(
            MIN_GAP, max(box[2] - box[0], box[3] - box[1]) * WIDER_GAP.get(code, GAP)
        )
        for p in list(rest):
            b = bbox(p[1][:1])
            if gap(box, b) <= reach:
                kept.append(p)
                rest.remove(p)
                box = (
                    min(box[0], b[0]),
                    min(box[1], b[1]),
                    max(box[2], b[2]),
                    max(box[3], b[3]),
                )
                grew = True
    x0, y0, x1, y1 = box
    scale = SIZE / max(x1 - x0, y1 - y0)
    w, h = (
        min(SIZE, math.ceil((x1 - x0) * scale)),
        min(SIZE, math.ceil((y1 - y0) * scale)),
    )
    d, at = [], (0, 0)
    for _, rings in kept:
        ring = rings[0]  # the outline; holes (lakes, enclaves) are left out
        pts = simplify(
            [((x - x0) * scale, (y - y0) * scale) for x, y in ring]
            + [((ring[0][0] - x0) * scale, (ring[0][1] - y0) * scale)],
            TOLERANCE,
        )[:-1]
        pts = [(round(x), round(y)) for x, y in pts]
        pts = [p for i, p in enumerate(pts) if p != pts[i - 1]]
        if len(pts) < 3:
            continue
        steps = [v for (px, py), (x, y) in zip(pts, pts[1:]) for v in (x - px, y - py)]
        d.append(
            "m"
            + compact([pts[0][0] - at[0], pts[0][1] - at[1]])
            + "l"
            + compact(steps)
            + "z"
        )
        at = pts[0]  # after "z" the pen is back at the ring's start
    return [w, h, "".join(d)], len(kept), len(parts)


def compact(values):
    """Whole numbers for an SVG path: a minus sign separates two numbers on its own, otherwise a space."""
    return "".join(
        ("" if i == 0 or v < 0 else " ") + str(v) for i, v in enumerate(values)
    )


def main():
    source = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    by_code = {}
    for f in source["features"]:
        props = f["properties"]
        for key in ("ISO_A2_EH", "ISO_A2", "WB_A2"):
            code = props.get(key)
            if code and code != "-99" and code not in by_code:
                by_code[code] = f
                break
    results = json.loads(RESULTS.read_text(encoding="utf-8"))
    codes = [c for c, _ in results["places"]["top"]] + results["places"]["few"]
    shapes, missing = {}, []
    for code in codes:
        if code not in by_code:
            missing.append(code)
            continue
        shapes[code], kept, total = shape(code, by_code[code])
        if kept < total:
            print(f"  {code}: {kept} of {total} parts kept")
    text = json.dumps(
        {
            "source": "Natural Earth 1:10m Admin 0 countries (public domain)",
            "shapes": shapes,
        },
        separators=(",", ":"),
    )
    write_text(OUT, text, encoding="utf8")
    print(
        f"Wrote {OUT.relative_to(ROOT)}: {len(shapes)} places, {len(text) // 1024} KB"
    )
    if missing:
        print("  no shape for:", ", ".join(missing))


if __name__ == "__main__":
    main()
