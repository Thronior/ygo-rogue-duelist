"""The user's picks from the Dec 14 relic cutout sheet (Discord #Relic Cutouts, Dec 13-14). The user, Dec 15: "don't
replace the scorpion emblem, do replace the rest". Scorpion Emblem keeps Don Zaloog; every other posted option goes in:
- Harpie Feather: Deds' Harpie's Feather Duster instead of the Harpie Lady picture it shared with Harpie's Call;
- Speed Duelist: Deds' full Swift Gaia instead of Nori's cut (which cropped the horn);
- Phoenix Feather: Deds' cut of A Feather of the Phoenix instead of its old picture;
- Sudden Death: Deds' picture labelled "what about this for sudden death" (his second, unlabelled one is not used),
  instead of the Ring of Destruction crop;
- the other posted versions of Masterwork Blade (sword in the stone), Sealed Fate (tilted board), Thousand-Hand Rite
  (high-pass) and Corpse Ritual (Nori's version 1).
Same fit as the earlier rounds (500x500, longest side 486, centred).
  python/python.exe -B tools/add_dec15_relic_picks.py <Discord export images folder>"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
sys.path.insert(0, str(ROOT / "tools"))
import add_dec13_relic_cutouts as dec13
import campaign
import content

# relic key -> (artist, Discord image file '<message id>-<attachment index>')
PICKS = {
    "harpie_feather": ("Deds", "1581949643355586701-0"),
    "cursed_speed_duelist": ("Deds", "1581845010977005690-0"),
    "phoenix_rebirth": ("Deds", "1581871877121646674-0"),
    "sudden_death": ("Deds", "1581887613915369473-0"),
    "masterwork_blade": ("Deds", "1581922549837594745-0"),
    "sealed_fate": ("Deds", "1581943984555556935-1"),
    "thousand_hand_rite": ("Deds", "1581904416066240604-0"),
    "corpse_ritual": ("Nori", "1581799418443862077-0"),
}


def main(images):
    import urllib.parse

    from safe_write import write_bytes

    path = ROOT / "data/relic-custom-art.json"
    custom = json.loads(path.read_text(encoding="utf8"))
    old = {}
    for key, (_, img) in PICKS.items():
        name = content.ARTIFACTS[key][0] + ".png"
        old[key] = custom.get(key)
        write_bytes(
            ROOT / "assets/relics" / name, dec13.fit(Path(images) / f"{img}.png")
        )
        custom[key] = name
    write_bytes(
        path, (json.dumps(custom, indent=2, ensure_ascii=False) + "\n").encode("utf8")
    )
    used = set(custom.values())
    for key, was in old.items():
        if was and was != custom[key] and was not in used:
            (ROOT / "assets/relics" / was).unlink()
        if not was:  # Sudden Death showed its card crop
            art = content.ART_INFO[key]["art"]
            cid = campaign.BY_NAME[art]["id"]
            crop = ROOT / f"assets/relics/{cid}.jpg"
            if crop.exists() and not any(
                k not in custom and v.get("art") == art
                for k, v in content.ART_INFO.items()
            ):
                crop.unlink()
            link = "relics/" + urllib.parse.quote(custom[key])
            for folder in ("data/patch-notes", "android/web/public/patch-notes"):
                for page in (ROOT / folder).rglob("*.html"):
                    s = page.read_text(encoding="utf8")
                    if f"relics/{cid}.jpg" in s:
                        write_bytes(
                            page, s.replace(f"relics/{cid}.jpg", link).encode("utf8")
                        )


if __name__ == "__main__":
    main(sys.argv[1])
