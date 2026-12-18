"""Nori's relic cutouts of Dec 12 (Discord #Relic Cutouts). The user: "for metal coating use the left one, for the rest
add them all": 15 relics show a transparent 500x500 cutout from assets/relics instead of the square crop of their card
art (the fixed versions for Herald of Heaven and Harpie's Call). Metal Coating keeps Deds' cutout; Nori's Metalmorph cut
is not used.
  python/python.exe -B tests/game/test_relic_cutouts_dec12.py"""

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign
import content

NORI = {
    "ghost_destruction": "Ghost Destruction.png",
    "herald_of_heaven": "Herald of Heaven.png",
    "illusionary_tribute": "Illusionary Tribute.png",
    "harpies_call": "Harpie's Call.png",
    "dimensional_rift": "Dimensional Rift.png",
    "gadget_stronghold": "Gadget Stronghold.png",
    "infernal_tithe": "Infernal Tithe.png",
    "vanguard_call": "Vanguard Call.png",
    "twin_eyes": "Twin Eyes.png",
    "toon_premiere": "Toon Premiere.png",
    "divine_knowledge": "The Divine Knowledge from Agents.png",
    "silent_rite": "Silent Rite.png",
    "titans_charge": "Titan's Charge.png",
    "tainted_goddess_blessing": "Tainted Goddess Blessing.png",
    "stars_aligned": "Stars Aligned.png",
}
custom = json.loads((ROOT / "data/relic-custom-art.json").read_text(encoding="utf8"))
checks = 0
for key, name in NORI.items():
    assert key in content.ART_INFO, f"{key} is not a relic"
    assert content.ARTIFACTS[key][0] + ".png" == name, (
        f"{key}: file is not named after the relic"
    )
    assert custom.get(key) == name, (
        f"{key}: custom art {custom.get(key)!r}, want {name!r}"
    )
    im = Image.open(ROOT / "assets/relics" / name)
    assert im.size == (500, 500) and im.mode == "RGBA", f"{name}: {im.size} {im.mode}"
    alpha = im.getchannel("A")
    assert all(
        alpha.getpixel(p) == 0 for p in [(0, 0), (499, 0), (0, 499), (499, 499)]
    ), f"{name}: corners are not transparent"
    assert alpha.getbbox(), f"{name}: empty image"
    assert (ROOT / "assets/relics" / name).stat().st_size < 600_000, (
        f"{name}: too heavy for low-end phones"
    )
    # The old card crop is gone unless a relic without its own picture still shows it (no unused pictures).
    art = content.ART_INFO[key]["art"]
    cid = campaign.BY_NAME[art]["id"]
    assert not (ROOT / f"assets/relics/{cid}.jpg").exists() or any(
        k not in custom and v.get("art") == art for k, v in content.ART_INFO.items()
    ), f"{key}: leftover crop {cid}.jpg"
    checks += 7
# Metal Coating keeps Deds' cutout (user: "for metal coating use the left one").
assert custom["metal_coating"] == "Metal Coating.png"
checks += 1
print(
    f"PASS relic cutouts Dec 12: {len(NORI)} by Nori, Metal Coating kept, {checks} checks"
)
