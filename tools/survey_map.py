"""World map for the survey results page (tools/survey_report_template.html). First made for the in-game 10K results
(user 2026-11-27: "an interactive map that on click or hover shows the number of players from a country"); since
2026-12-11 it is on the 50K results page (user: "add a map like the one in the 10k survey results").

Usage:
  python -B tools/survey_map.py <ne_50m_admin_0_countries.geojson>

Source: Natural Earth 1:50m Admin 0 countries (public domain), from github.com/nvkelso/natural-earth-vector. Writes
tools/survey-map.json: {"w","h","paths":[[ISO2, d], ...],"dots":[[ISO2, x, y], ...]}. Equal Earth projection,
Antarctica left out, simplified to whole-ish pixels at 1000 px wide. Countries too small to see (Singapore, Malta…)
also get a dot so they can be hovered or tapped. tools/survey_report.py embeds it in the page.
"""

import json, math, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'tools/survey-map.json'
WIDTH, TOLERANCE, MIN_RING = (
    1000,
    0.45,
    0.6,
)  # px; rings smaller than MIN_RING px² are dropped (except a country's largest)
# Equal Earth projection constants; X_MAX is the projected x of longitude 180 (half the map's width).
A1, A2, A3, A4, M = 1.340264, -0.081106, 0.000893, 0.003796, math.sqrt(3) / 2
X_MAX = 2.7066297319215575
MAP_MARGIN = 4  # px of empty space kept above the northernmost and below the southernmost point
DOT_MAX_SIZE = 3  # px: a country whose largest shape is smaller than this also gets a dot to hover or tap


def equal_earth(lon, lat):
    """(x, y) map pixels of a longitude/latitude, the map WIDTH px wide (y grows downward from the equator)."""
    longitude, latitude = math.radians(lon), math.radians(lat)
    theta = math.asin(M * math.sin(latitude))
    theta2 = theta * theta
    theta6 = theta2 * theta2 * theta2
    x = longitude * math.cos(theta) / (M * (A1 + 3 * A2 * theta2 + theta6 * (7 * A3 + 9 * A4 * theta2)))
    y = theta * (A1 + A2 * theta2 + theta6 * (A3 + A4 * theta2))
    scale = WIDTH / (2 * X_MAX)
    return (x + X_MAX) * scale, -y * scale


def simplify(points, tol):
    """Douglas-Peucker on a closed ring."""
    if len(points) < 4:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        (ax, ay), (bx, by) = points[start], points[end]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy) or 1e-9
        farthest, farthest_index = 0, -1
        for i in range(start + 1, end):
            px, py = points[i]
            distance = (
                abs(dy * px - dx * py + bx * ay - by * ax) / length if length > 1e-9 else math.hypot(px - ax, py - ay)
            )
            if distance > farthest:
                farthest, farthest_index = distance, i
        if farthest > tol and farthest_index > 0:
            keep[farthest_index] = True
            stack += [(start, farthest_index), (farthest_index, end)]
    return [point for point, kept in zip(points, keep) if kept]


def area(ring):
    """A ring's area in px² (shoelace formula)."""
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]))) / 2


def main():
    """Reads the GeoJSON given on the command line and writes tools/survey-map.json."""
    data = json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
    rings_by_code = {}
    for feature in data['features']:
        properties = feature['properties']
        code = properties.get('ISO_A2_EH') or properties.get('ISO_A2')
        if code in (None, '-99'):
            code = ''
        if code == 'AQ':
            continue
        geometry = feature['geometry']
        polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
        for polygon in polygons:
            for _, ring in enumerate(polygon):
                rings_by_code.setdefault(code, []).append([equal_earth(lon, lat) for lon, lat in ring])
    ys = [y for rings in rings_by_code.values() for ring in rings for _, y in ring]
    top, bottom = min(ys) - MAP_MARGIN, max(ys) + MAP_MARGIN
    paths, dots = [], []
    for code, rings in sorted(rings_by_code.items()):
        rings = [[(x, y - top) for x, y in ring] for ring in rings]
        largest = max(rings, key=area)
        kept = []
        for country_ring in rings:
            if country_ring is not largest and area(country_ring) < MIN_RING:
                continue
            simplified = simplify(country_ring, TOLERANCE)
            simplified = [(round(x, 1), round(y, 1)) for x, y in simplified]
            simplified = [point for i, point in enumerate(simplified) if i == 0 or point != simplified[i - 1]]
            if len(simplified) >= 3:
                kept.append(simplified)
        path_data = ''.join('M' + 'L'.join(f'{x:g} {y:g}' for x, y in ring) + 'Z' for ring in kept)
        if path_data:
            paths.append([code, path_data])
        largest_xs = [x for x, _ in largest]
        largest_ys = [y for _, y in largest]
        if code and max(max(largest_xs) - min(largest_xs), max(largest_ys) - min(largest_ys)) < DOT_MAX_SIZE:
            dots.append(
                [code, round(sum(largest_xs) / len(largest_xs), 1), round(sum(largest_ys) / len(largest_ys), 1)]
            )
    map_data = {'w': WIDTH, 'h': round(bottom - top), 'paths': paths, 'dots': dots}
    OUT.write_text(json.dumps(map_data, separators=(',', ':')), encoding='utf8')
    print(f'Wrote {OUT.relative_to(ROOT)}: {len(paths)} shapes, {len(dots)} dots, {OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
