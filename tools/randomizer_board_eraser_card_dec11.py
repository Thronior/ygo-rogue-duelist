"""Builds a randomized Counter Trap whose effect is the real Trap of Board Eraser's (condition
damage_or_reversed_recover_to_you, act trap_of_board_eraser) for _legacy/tests/frontend/test_randomizer_board_eraser_dec11.mjs.
  python/python.exe tools/randomizer_board_eraser_card_dec11.py <out.json>"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import randomizer as R

base = None
for seed in range(400):
    for c in R.make_cards(seed, [("trap", "Counter")] * 6):
        if c.get("slot") == "t_counter":
            base = c
            break
    if base:
        break
card = json.loads(json.dumps(base))
card["id"] = R.FIRST_ID + 990001
card["effects"] = [
    {
        "kind": "activated",
        "conds": [{"k": "damage_or_reversed_recover_to_you"}],
        "costs": [],
        "acts": [{"k": "trap_of_board_eraser"}],
        "limits": [],
        "others": [],
    }
]
card["desc"] = R._deal_text(card)
card["strings"] = R._strings(card)
Path(sys.argv[1]).write_text(
    json.dumps(R.as_game_card(card), ensure_ascii=False), encoding="utf8"
)
