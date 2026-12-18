"""The first Thousand Dragon sleeve shows Deds' Hundred Dragon picture, so it is named Hundred Dragon (ShepShaoShep,
Discord Dec 14: "the art for Hundred Dragon is also listed under Thousand Dragon"), in every language.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sleeves = {
    s["id"]: s
    for s in json.loads((ROOT / "data/card-sleeves.json").read_text(encoding="utf8"))[
        "sleeves"
    ]
}
assert sleeves["thousand-dragon"]["art"] == "Hundred Dragon", sleeves["thousand-dragon"]
assert all(
    sleeves[f"thousand-dragon-{n}"]["art"] == "Thousand Dragon" for n in (2, 3, 4)
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
    ui = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    bundle = json.loads(
        (ROOT / f"android/web/i18n/{lang}.json").read_text(encoding="utf8")
    )["ui"]
    assert (
        ui.get("Hundred Dragon")
        and bundle.get("Hundred Dragon") == ui["Hundred Dragon"]
    ), lang
print("PASS Hundred Dragon sleeve: named Hundred Dragon in all 10 languages")
