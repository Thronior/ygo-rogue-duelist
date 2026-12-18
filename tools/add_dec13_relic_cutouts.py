"""Nori's relic cutouts of Dec 13 (Discord #Relic Cutouts, 15:39-18:39 UTC). The user, Dec 13: "add all the new
cutouts that were submitted". Each card id maps to the one relic showing that card's art; the cut is fitted onto a
500x500 transparent square (longest side 486, centred, the Dec 10 recipe), saved as assets/relics/<Relic name>.png and
listed in data/relic-custom-art.json; the old square crop is removed and old patch notes point to the cutout.
  python/python.exe -B tools/add_dec13_relic_cutouts.py <Discord export images folder>
"""

import io
import json
import re
import sys
import urllib.parse
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
sys.path.insert(0, str(ROOT / "tools"))
import campaign
import content
from safe_write import write_bytes

# card id -> (relic key, Discord message id)
NORI = {
    79852326: ("living_traps", "1581697027304333322"),
    8842266: ("cursed_poison_of_the_old_man", "1581703790418206901"),
    82003859: ("cursed_blood_toll", "1581705018514350132"),
    86327225: ("heavenly_court", "1581715189735096350"),
    74701381: ("genetic_override", "1581716435317821452"),
    22996376: ("apex_predator", "1581717423361490986"),
    91345518: ("agents_of_heaven", "1581718609447751710"),
    10375182: ("banner_of_the_vanguard", "1581720790728974367"),
    87997872: ("chimera_sphinx", "1581723264902758471"),
    16589042: ("cursed_speed_duelist", "1581733639182614558"),
    85605684: ("cursed_barbarians_rage", "1581742449536270507"),
}


def fit(src):
    im = Image.open(src).convert("RGBA")
    im = im.crop(im.getchannel("A").getbbox())
    scale = 486 / max(im.size)
    im = im.resize(
        (max(1, round(im.width * scale)), max(1, round(im.height * scale))),
        Image.LANCZOS,
    )
    out = Image.new("RGBA", (500, 500), (0, 0, 0, 0))
    out.paste(im, ((500 - im.width) // 2, (500 - im.height) // 2), im)
    buf = io.BytesIO()
    out.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def main(images):
    path = ROOT / "data/relic-custom-art.json"
    custom = json.loads(path.read_text(encoding="utf8"))
    for cid, (key, mid) in NORI.items():
        assert campaign.BY_NAME[content.ART_INFO[key]["art"]]["id"] == cid, key
        assert key not in custom, f"{key} already has its own art"
        name = content.ARTIFACTS[key][0] + ".png"
        write_bytes(ROOT / "assets/relics" / name, fit(Path(images) / f"{mid}-0.png"))
        custom[key] = name
    text = json.dumps(custom, indent=2, ensure_ascii=False) + "\n"
    write_bytes(path, text.encode("utf8"))
    for cid, (key, _) in NORI.items():
        art = content.ART_INFO[key]["art"]
        crop = ROOT / f"assets/relics/{cid}.jpg"
        if crop.exists() and not any(
            k not in custom and v.get("art") == art for k, v in content.ART_INFO.items()
        ):
            crop.unlink()
        link = "relics/" + urllib.parse.quote(custom[key])
        for page in (ROOT / "android/web/public/patch-notes").rglob("*.html"):
            s = page.read_text(encoding="utf8")
            if f"relics/{cid}.jpg" in s:
                write_bytes(page, s.replace(f"relics/{cid}.jpg", link).encode("utf8"))


if __name__ == "__main__":
    main(sys.argv[1])
