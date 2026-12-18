"""The user's picks from the Dec 14 relic cutout sheet (Dec 15: "don't replace the scorpion emblem, do replace the
rest"): Scorpion Emblem keeps Don Zaloog; Harpie Feather, Speed Duelist, Phoenix Feather, Sudden Death and the other
versions of Masterwork Blade, Sealed Fate, Thousand-Hand Rite and Corpse Ritual show the posted option.
  python/python.exe -B tests/game/test_relic_cutouts_dec15.py"""

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "tools"))
import content
from add_dec15_relic_picks import PICKS

custom = json.loads((ROOT / "data/relic-custom-art.json").read_text(encoding="utf8"))
notes = [
    p.read_text(encoding="utf8")
    for f in ("data/patch-notes", "android/web/patch-notes")
    for p in (ROOT / f).rglob("*.html")
]
checks = 0
assert (
    custom["scorpion_emblem"] == "archetype-scorpion_emblem.png"
    and (ROOT / "assets/relics/archetype-scorpion_emblem.png").is_file()
)
for key in PICKS:
    name = content.ARTIFACTS[key][0] + ".png"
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
    checks += 5
# The pictures they replaced are gone, and no patch notes page links Sudden Death's old crop.
assert (
    not (ROOT / "assets/relics/archetype-harpie_feather.png").exists()
    and not (ROOT / "assets/relics/83555666.jpg").exists()
)
assert not any(
    "relics/83555666.jpg" in s or "archetype-harpie_feather" in s for s in notes
)
# Harpie Feather no longer shows the same picture as Harpie's Call.
assert custom["harpie_feather"] != custom["harpies_call"]
checks += 3
print(
    f"PASS relic cutouts Dec 15 picks: {len(PICKS)} relics, Scorpion Emblem kept, {checks} checks"
)
