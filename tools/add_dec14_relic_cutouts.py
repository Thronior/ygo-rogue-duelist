"""Nori's and Deds' relic cutouts of Dec 13-14 (Discord #Relic Cutouts, 19:31 Dec 13 to 10:06 UTC Dec 14), made for the
dev's "Relic cutouts: status after Dec 13" sheet of relics still showing a square card crop. Each card id maps to the
one relic showing that card's art; the cut is fitted onto a 500x500 transparent square (longest side 486, centred, the
Dec 10 recipe), saved as assets/relics/<Relic name>.png and listed in data/relic-custom-art.json; the old square crop
is removed and old patch notes point to the cutout.
Not used here (the user picks): cuts that would replace art a relic already has (Scorpion Emblem, Harpie Feather,
Speed Duelist, Phoenix Feather), Deds' full-frame Sudden Death pictures, and the other versions noted below.
  python/python.exe -B tools/add_dec14_relic_cutouts.py <Discord export images folder>
  python/python.exe -B tools/add_dec14_relic_cutouts.py --relink   (old patch notes only)
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import add_dec13_relic_cutouts as dec13

# card id -> (relic key, Discord image file '<message id>-<attachment index>.png')
NORI = {
    5556668: ("resupply", "1581755498410279052-0"),
    65064143: ("pollinator", "1581783146259554525-0"),
    # Three versions; Nori's favourite is the 2nd and the dev answered "i'll use your preferred version".
    31066283: ("corpse_ritual", "1581799418443862077-1"),
    74137509: ("cursed_graceful_skull_dice", "1581805032628682845-0"),
    73125233: ("cyclone_crown", "1581809901670367324-0"),
    3643300: ("ocean_dominion", "1581812130410143814-0"),
}
DEDS = {
    57046845: ("ultimate_armory", "1581894058534506577-0"),
    # Deds: the high-pass version's outline is thicker, "so maybe the original is better".
    23401839: ("thousand_hand_rite", "1581904039178936400-0"),
    # Two swords posted ("masterwork blade maybe"); the winged golden one is used, the sword in the stone is the other pick.
    61854111: ("masterwork_blade", "1581922549837594745-1"),
    71544954: ("living_monolith", "1581924880515862570-0"),
    30170981: ("final_message", "1581943816603045928-0"),
    # Two versions; the flat board is used, the tilted one is the other pick.
    94212438: ("sealed_fate", "1581943984555556935-0"),
    71283180: ("tailwind", "1581946032021831802-0"),
    12183332: ("cursed_cursed_restock", "1581952148575625217-0"),
    89628781: ("substitution_jutsu", "1581964153042509854-0"),
    5318639: ("typhoon", "1581969255807852564-0"),
    60399954: ("unionize", "1581972720055222364-0"),
    91998119: ("union_buster", "1581975034488946780-0"),
    26931058: ("union_hangar", "1581975788880789504-0"),
}
ALL = {**NORI, **DEDS}


def main(images):
    import json
    import urllib.parse

    from safe_write import write_bytes

    content, campaign = dec13.content, dec13.campaign
    path = ROOT / "data/relic-custom-art.json"
    custom = json.loads(path.read_text(encoding="utf8"))
    for cid, (key, img) in ALL.items():
        assert campaign.BY_NAME[content.ART_INFO[key]["art"]]["id"] == cid, key
        assert key not in custom, f"{key} already has its own art"
        name = content.ARTIFACTS[key][0] + ".png"
        assert not (ROOT / "assets/relics" / name).exists(), name
        write_bytes(
            ROOT / "assets/relics" / name, dec13.fit(Path(images) / f"{img}.png")
        )
        custom[key] = name
    write_bytes(
        path, (json.dumps(custom, indent=2, ensure_ascii=False) + "\n").encode("utf8")
    )
    for cid, (key, _) in ALL.items():
        art = content.ART_INFO[key]["art"]
        crop = ROOT / f"assets/relics/{cid}.jpg"
        if crop.exists() and not any(
            k not in custom and v.get("art") == art for k, v in content.ART_INFO.items()
        ):
            crop.unlink()
    relink()


def relink():
    """Old patch notes point to the cutout instead of the removed crop. The sheets' source is data/patch-notes (the
    build copies it into android/web/public/patch-notes), so both are fixed; the Dec 13 script only fixed the copy, and the
    0.2.61 build brought its 0.2.42 link to Living Traps' removed crop back. Safe to run again.
    """
    import json
    import urllib.parse

    from safe_write import write_bytes

    custom = json.loads(
        (ROOT / "data/relic-custom-art.json").read_text(encoding="utf8")
    )
    for cid, (key, _) in {**dec13.NORI, **ALL}.items():
        link = "relics/" + urllib.parse.quote(custom[key])
        for folder in ("data/patch-notes", "android/web/public/patch-notes"):
            for page in (ROOT / folder).rglob("*.html"):
                s = page.read_text(encoding="utf8")
                if f"relics/{cid}.jpg" in s:
                    write_bytes(
                        page, s.replace(f"relics/{cid}.jpg", link).encode("utf8")
                    )


if __name__ == "__main__":
    if sys.argv[1:] == ["--relink"]:
        relink()
    else:
        main(sys.argv[1])
