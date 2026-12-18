"""Name Changer offers "The Agent" (Discord, Dave, 2026-12-12; Thronior: "Will fix"). The Dec 9 Agent relics (The Divine
Knowledge from Agents, Blessing of Mars, Agents of Heaven) check the archetype in relics_dec9b.py, which
tools/generate_archetypes.py now scans, so data/archetypes.json marks it for Name Changer.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))  # tools/ helpers (source_text, ...)
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import choice_relics

data = json.loads((ROOT / "data/archetypes.json").read_text(encoding="utf8"))
rows = data["archetypes"] if isinstance(data, dict) else data
agent = next(a for a in rows if a["setcode"] == 0x44)
assert agent["name_changer"] is True, agent
assert 0x44 in {
    a["setcode"] for a in choice_relics.archetypes() if a.get("name_changer", True)
}
from source_text import has

gen = (ROOT / "tools/generate_archetypes.py").read_text(encoding="utf8")
assert has(gen, "'relics_dec9b'")
print("PASS Name Changer offers The Agent")
