"""Dec 15 (user): a relic's text lists the effects it gives monsters like a modern card's: an intro line ("... gain this
effect.") and one "●" line per effect, so players see they become the monsters' own effects. Checks the English, the 10
languages (ui tables, bundles, catalog), the screen's line breaks, and that no fused relic's recipe shows.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
sys.path.insert(0, str(ROOT / "tools/i18n"))
import relic_fusions
from add_dec15_relic_effect_bullets_terms import LANGS, RELICS
from content import ARTIFACTS

checks = 0


def ok(cond, msg):
    global checks
    assert cond, msg
    checks += 1


norm = lambda s: re.sub(r"\s+", " ", s).strip()
BULLETS = {
    "jin_trio": 3,
    "ultimate_gate_combination": 3,
    "mimicry": 1,
    "perfect_adaptation": 1,
    "living_monolith": 1,
    "maelstrom": 1,
    "tainted_goddess_blessing": 1,
}
ok(set(BULLETS) == set(RELICS), "the script covers the seven relics")

# 1. English: an intro sentence, then one "● " line per effect, "this card" for the monster that has it.
for key, n in BULLETS.items():
    text = ARTIFACTS[key][2]
    lines = text.split("\n")
    ok(
        len(lines) == n + 1 and not lines[0].startswith("●"),
        (key, "intro then lines", lines),
    )
    ok(
        re.search(r"gain (this effect|these effects)", lines[0]),
        (key, "the intro says monsters gain them", lines[0]),
    )
    ok(
        all(line.startswith("● ") and len(line) > 20 for line in lines[1:]),
        (key, 'each effect is a "● " line'),
    )
    ok(norm(text) != RELICS[key][0], (key, "not the old text"))
for key in ("mimicry", "living_monolith", "ultimate_gate_combination"):
    ok(
        "this card" in ARTIFACTS[key][2],
        (key, 'the effect names the monster that has it as "this card"'),
    )
ok(
    not any("•" in row[2] for row in ARTIFACTS.values()),
    'no relic text uses "•" instead of "●"',
)

# 2. No fused relic text names its recipe's pieces.
for key in BULLETS:
    for piece in relic_fusions.RECIPES.get(key, ()):
        ok(
            ARTIFACTS[piece][0] not in ARTIFACTS[key][2],
            (key, "recipe piece shown", piece),
        )

# 3. Each language: the key is the text as the screen reads it (line breaks as spaces); the translation keeps one "●"
#    line per effect, written like that language's card texts (no space after it in ja/zh/zh-tw).
catalog = json.loads((ROOT / "data/i18n/catalog.json").read_text(encoding="utf8"))
en_rows = {row["en"] for row in catalog}
for key, n in BULLETS.items():
    ok(norm(ARTIFACTS[key][2]) in en_rows, (key, "catalog row"))
    ok(RELICS[key][0] not in en_rows, (key, "old catalog row retired"))
for lang in LANGS:
    ui = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    bundle = json.loads(
        (ROOT / f"android/web/i18n/{lang}.json").read_text(encoding="utf8")
    )["ui"]
    for key, n in BULLETS.items():
        k = norm(ARTIFACTS[key][2])
        value = ui.get(k)
        ok(
            value and bundle.get(k) == value,
            (lang, key, "translated in the table and the bundle"),
        )
        lines = value.split("\n")
        mark = "●" if lang in ("ja", "zh", "zh-tw") else "● "
        ok(
            len(lines) == n + 1
            and all(
                line.startswith(mark)
                and not line.startswith("● " if mark == "●" else "●  ")
                for line in lines[1:]
            ),
            (lang, key, 'one "●" line per effect', lines),
        )

# 4. The screen keeps the line breaks: relic cards and the route relic window.
css = (ROOT / "android/web/mobile.css").read_text(encoding="utf8")
ok(
    re.search(
        r"\.relic-card-text>p,\.route-relic-detail p\{white-space:pre-line\}", css
    ),
    "relic texts keep their line breaks",
)

print("PASS relic effect bullets Dec 15:", checks, "checks (7 relics, 10 languages)")
