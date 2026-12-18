"""Pack changes from the 50K survey (user, 2026-12-10).

- Item 47: Pandemonium joins Lumis and Umbra's pack (DRAFT-LUMIS-AND-UMBRA) as a common, like the pack's other Field Spell
  (Yami) and its Fiend support cards. tools/rework_dec8_lumis_pack.py lists it too, so a re-run keeps it.
- Item 54: Polymerization is a common in every pack that has it ("make polymerization common in all packs it appears in"):
  EN-LOB (Super Rare), WC4-20 and WC4-23 (Rare) move it from the rare slot to the commons. The shop side of item 54 is
  shop_rewards.polymerization_boost.

Re-running changes nothing. Afterwards run tools/build_android.py --sync-only (tools/build_release.py does it at release).
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PANDEMONIUM, POLYMERIZATION = 94585852, 24094653
LUMIS = "DRAFT-LUMIS-AND-UMBRA"


def make_common(pack, cid):
    """Put cid in the pack's commons (out of the rare slot and its display list) with the Common rarity label."""
    before = json.dumps(pack, sort_keys=True)
    for key in ("rare", "rare_display"):
        if cid in pack.get(key, []):
            pack[key] = [x for x in pack[key] if x != cid]
    if cid not in pack["common"]:
        pack["common"].append(cid)
    pack.setdefault("rarities", {})[str(cid)] = ["Common"]
    return json.dumps(pack, sort_keys=True) != before


def main():
    path = ROOT / "data/packs.json"
    packs = json.loads(path.read_text(encoding="utf8"))
    changed = []
    for pack in packs:
        if pack["id"] == LUMIS and make_common(pack, PANDEMONIUM):
            changed.append(f"{LUMIS}: Pandemonium")
        # Only packs that already hold Polymerization; a pack without it gets nothing.
        if POLYMERIZATION in pack.get("rare", []) + pack.get(
            "common", []
        ) and make_common(pack, POLYMERIZATION):
            changed.append(f"{pack['id']}: Polymerization common")
    if changed:
        path.write_text(
            json.dumps(packs, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
        )
    print("\n".join(changed) or "unchanged")


if __name__ == "__main__":
    main()
