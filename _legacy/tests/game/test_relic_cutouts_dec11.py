"""Relic cutouts by Nori and Deds (Discord #Relic Cutouts, 2026-12-10/11; the user, Dec 11: "start a new subsession for
adding the new relic cutouts to the game"). Each of these relics shows a transparent 500x500 cutout from assets/relics
instead of the square crop of its card art (Dark Lotus: instead of its square picture; the dev asked for Deds' cut).
"""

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
    "all_for_one_terrorking": "All for One Terrorking.png",
    "black_chaos_rite": "Black Chaos Rite.png",
    "blessing_of_mars": "Blessing of Mars.png",
    "bond_of_egypt": "Bond of Egypt.png",
    "broken_limiter": "Broken Limiter.png",
    # Posted later on Dec 11 (King's Knight, Valkyrion the Magna Warrior); the user: "Yes, add both".
    "court_audience": "Court Audience.png",
    "field_of_attraction": "Field of Attraction.png",
}
DEDS = {
    "dark_lotus": "Dark Lotus.png",
    "overkill_streak": "XxOverkillstreak420xX.png",
    "metal_coating": "Metal Coating.png",
    "wildfire": "Wildfire.png",
    "unstable_dna": "Unstable DNA.png",
    "unbound_rite": "Unbound Rite.png",
    "titans_covenant": "Titan's Covenant.png",
    "toon_kingdom": "Toon Kingdom.png",
    "parasite_infestation": "Parasite Infestation.png",
    "insect_swarm": "Insect Swarm.png",
    "perfect_adaptation": "Perfect Adaptation.png",
    "pack_of_tyrants": "Pack of Tyrants.png",
    "terrorking_magnus": "Terrorking Magnus.png",
    "storm_conduit": "Storm Conduit.png",
    "overwhelming_power": "Overwhelming Power.png",
    "sacred_phoenix": "Sacred Phoenix.png",
    # Deds posted two Solar Covenant cuts; the user picked the Solar Ray angel (Dec 11: "A: angel"), not the floating island.
    "solar_covenant": "Solar Covenant.png",
}
custom = json.loads((ROOT / "data/relic-custom-art.json").read_text(encoding="utf8"))
checks = 0
for key, name in {**NORI, **DEDS}.items():
    assert key in content.ART_INFO, f"{key} is not a relic"
    assert custom.get(key) == name, (
        f"{key}: custom art {custom.get(key)!r}, want {name!r}"
    )
    im = Image.open(ROOT / "assets/relics" / name)
    assert im.size == (500, 500) and im.mode == "RGBA", f"{name}: {im.size} {im.mode}"
    alpha = im.getchannel("A")
    assert all(
        alpha.getpixel(p) == 0 for p in [(0, 0), (499, 0), (0, 499), (499, 499)]
    ), f"{name}: corners are not transparent (not a cutout)"
    assert alpha.getbbox(), f"{name}: empty image"
    assert (ROOT / "assets/relics" / name).stat().st_size < 600_000, (
        f"{name}: too heavy for low-end phones"
    )
    # Their old card crops are gone (no unused relic pictures, user Dec 10).
    art = content.ART_INFO[key]["art"]
    if art in campaign.BY_NAME:
        assert not (
            ROOT / f"assets/relics/{campaign.BY_NAME[art]['id']}.jpg"
        ).exists() or any(
            k not in custom and v["art"] == art for k, v in content.ART_INFO.items()
        ), f"{key}: leftover crop"
    checks += 5
# Left as they are (Dec 11): Absolute Random (the dev has his own crop), Masterwork Blade (its Legendary Sword is
# Warrior Blade's picture too; the dev will change the artwork).
for key in ("absolute_random", "masterwork_blade"):
    assert key in content.ART_INFO and key not in NORI and key not in DEDS
    checks += 1
print(
    f"PASS relic cutouts Dec 11: {len(NORI)} by Nori, {len(DEDS)} by Deds, {checks} checks"
)
