"""DEF relics scale with high-DEF monsters (user, 2026-12-01): a monster counts when its DEF is 2000+ at Level 4 or lower,
or 2500+ at Level 5 or higher. Shield Bash and the other HIGH_DEF_RELICS share a card-count theme that grows with them.
"""

import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import relic_affinity as ra
import storage

storage.ROOT = Path(tempfile.mkdtemp(dir=ROOT / "temp", prefix="high-def-"))
g.SAVE = storage.ROOT / "run.json"
card = lambda n: g.BY_NAME[n]
tags = lambda n: ra.card_tags(card(n))
# Thresholds: Level 4 at DEF 2000 (Big Shield Gardna 2600), Level 5+ at DEF 2500 (Millennium Shield 3000, Labyrinth Wall 3000).
assert (
    "high_def" in tags("Big Shield Gardna")
    and "high_def" in tags("Millennium Shield")
    and "high_def" in tags("Labyrinth Wall")
)
assert "high_def" not in tags("Vorse Raider"), "1200 DEF"
assert "high_def" not in tags("Pot of Greed"), "Spells never count"
# Level 5+ needs 2500: a Level 5+ monster with DEF 2000-2499 does not count, a Level 4 with DEF 2000 does.
lv5 = next(
    c
    for c in g.CARDS
    if c["data"]["type"] & 1
    and not c["data"]["type"] & 0x4000
    and int(c.get("level") or 0) >= 5
    and 2000 <= int(c.get("defense") or 0) < 2500
)
lv4 = next(
    c
    for c in g.CARDS
    if c["data"]["type"] & 1
    and not c["data"]["type"] & 0x4000
    and int(c.get("level") or 0) <= 4
    and int(c.get("defense") or 0) == 2000
)
assert "high_def" not in ra.card_tags(lv5), lv5["name"]
assert "high_def" in ra.card_tags(lv4), lv4["name"]
# Every DEF relic is in the high-DEF theme, and Shield Bash keeps its wall theme too.
groups = ra.theme_groups()
theme = [
    members
    for gid, (parts, members) in groups.items()
    if any(spec == ("high_def",) for kind, spec in parts.values())
]
assert len(theme) == 1 and set(ra.HIGH_DEF_RELICS) <= set(theme[0]), theme
assert ra.RULES["cursed_shield_bash"][0] == ("wall",)
# The theme's chance grows with the Deck's high-DEF monsters.
VORSE = card("Vorse Raider")["id"]
GARDNA = card("Big Shield Gardna")["id"]
SHIELD = card("Millennium Shield")["id"]


def chance(pool):
    ch = ra.theme_chances(
        dict(
            character=1,
            artifacts=[],
            round=4,
            pool=pool,
            selected=list(range(len(pool))),
        )
    )
    vals = [
        v[0] for v in ch.values() if "cursed_shield_bash" in v[1] and "buckler" in v[1]
    ]
    return max(vals, default=0.0)


none, few, many = (
    chance([VORSE] * 40),
    chance([GARDNA] * 2 + [VORSE] * 38),
    chance([GARDNA] * 3 + [SHIELD] * 3 + [VORSE] * 34),
)
assert none < few < many, (none, few, many)
# Single shop cards are unaffected (the tag is skipped there like 'wall').
assert "high_def" in ra.CARD_TAG_SKIP
print(
    f"PASS high-DEF relics: thresholds (L4 2000+, L5+ 2500+), {len(ra.HIGH_DEF_RELICS)} DEF relics in one theme, chance {none:.3f} < {few:.3f} < {many:.3f}"
)
