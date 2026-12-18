"""Card picture for the relics' Clone Token (user, 2026-12-12: "Use an engine token as the card image and print the clone
token as machine"). Machine Duplication and Machine King's Coating summon it as a Machine; the official Clone Token
(86871615) prints [Warrior] and stays Cloning's. The frame, DARK orb and starless Level row come from the official Clone
Token (the relics copy the monster's Attribute and Level), the illustration is the Engine Token's (82556059) unchanged,
and the name, type line and text are drawn by tools/make_moth_lv_card_art.py's make(). ATK/DEF print "?" like the
official token: the relics set them. Its text comes from data/custom-tokens.json.

Usage: python tools/make_clone_token_art.py   (writes assets/cards/190000059.jpg)
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OFFICIAL_CLONE, ENGINE_TOKEN, CLONE_TOKEN = 86871615, 82556059, 190000059

if __name__ == "__main__":
    art = runpy.run_path(
        str(ROOT / "tools/make_moth_lv_card_art.py"), run_name="clone_token"
    )
    art["PLAN"][CLONE_TOKEN] = (OFFICIAL_CLONE, ENGINE_TOKEN, "[Machine/Token]")
    # The user asked for the Engine Token's picture as it is: no hue turn (that is only for the Moth LV cards).
    art["make"].__globals__["shift_hue"] = lambda im, degrees=0: im
    token = {
        t["id"]: t
        for t in json.loads(
            (ROOT / "data/custom-tokens.json").read_text(encoding="utf8")
        )
    }[CLONE_TOKEN]
    art["make"](CLONE_TOKEN, dict(token, atk=-1, defense=-1))
