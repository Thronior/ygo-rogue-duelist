"""Nori's relic cutouts of Dec 13 (Discord #Relic Cutouts; the user: "add all the new cutouts that were submitted"):
11 relics show a transparent 500x500 cutout from assets/relics instead of the square crop of their card art, the old
crop is gone, and no patch notes page still links it.
  python/python.exe -B tests/game/test_relic_cutouts_dec13.py"""

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "tools"))
import campaign
import content
from add_dec13_relic_cutouts import NORI

custom = json.loads((ROOT / "data/relic-custom-art.json").read_text(encoding="utf8"))
notes = [
    p.read_text(encoding="utf8")
    for p in (ROOT / "android/web/patch-notes").rglob("*.html")
]
checks = 0
for cid, (key, _) in NORI.items():
    name = content.ARTIFACTS[key][0] + ".png"
    assert campaign.BY_NAME[content.ART_INFO[key]["art"]]["id"] == cid, (
        f"{key}: not the art of card {cid}"
    )
    assert custom.get(key) == name, (
        f"{key}: custom art {custom.get(key)!r}, want {name!r}"
    )
    im = Image.open(ROOT / "assets/relics" / name)
    assert im.size == (500, 500) and im.mode == "RGBA", f"{name}: {im.size} {im.mode}"
    alpha = im.getchannel("A")
    box = alpha.getbbox()
    assert all(
        alpha.getpixel(p) == 0 for p in [(0, 0), (499, 0), (0, 499), (499, 499)]
    ), f"{name}: corners are not transparent"
    assert box and 470 <= max(box[2] - box[0], box[3] - box[1]) <= 490, (
        f"{name}: not fitted to 486 ({box})"
    )
    assert (ROOT / "assets/relics" / name).stat().st_size < 600_000, (
        f"{name}: too heavy for low-end phones"
    )
    assert not (ROOT / f"assets/relics/{cid}.jpg").exists(), (
        f"{key}: leftover crop {cid}.jpg"
    )
    assert not any(f"relics/{cid}.jpg" in s for s in notes), (
        f"patch notes still link {cid}.jpg"
    )
    checks += 8
print(f"PASS relic cutouts Dec 13: {len(NORI)} by Nori, {checks} checks")
