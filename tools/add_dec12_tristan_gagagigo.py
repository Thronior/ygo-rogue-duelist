"""Tristan Taylor's pack gets every Gagagigo form (Discord 2026-12-12: he starts with Gogiga Gagagigo but his pack has
only Gagagigo; the user: "yeah add what's missing").

- Gigobyte and Giga Gagagigo: Common.
- Gogiga Gagagigo: Rare (as in Rex Raptor's and Mako Tsunami's packs).
Gagagigo is already in the pack (Common). Gagagigo the Risen is not in the game's card pool.

The cards also join data/character-pack-coverage-additions.json, so _legacy/tests/game/test_character_pack_coverage.py checks that
they can be pulled. Re-running changes nothing. The Draft catalog (multiplayer/cloudflare/draft-catalog.json) is
patched the same way; tools/build_android.py regenerates it in full, which means a rooms Worker deploy at release.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = "DRAFT-TRISTAN-TAYLOR"
GIGOBYTE, GIGA_GAGAGIGO, GOGIGA_GAGAGIGO = 53776525, 43793530, 39674352
ADD = {"common": (GIGOBYTE, GIGA_GAGAGIGO), "rare": (GOGIGA_GAGAGIGO,)}
NAMES = {"common": ["Gigobyte", "Giga Gagagigo"], "rare": ["Gogiga Gagagigo"]}


def add_to(packs):
    """Add the missing forms to Tristan's pack in a list of pack dicts; True if anything changed."""
    pack = next(p for p in packs if p["id"] == PACK)
    changed = False
    for pool, ids in ADD.items():
        for cid in ids:
            if cid in pack["common"] or cid in pack["rare"]:
                continue
            pack[pool].append(cid)
            pack.setdefault("rarities", {})[str(cid)] = [
                "Rare" if pool == "rare" else "Common"
            ]
            if pool == "rare":
                pack.setdefault("rare_display", []).append(cid)
            changed = True
    return changed


def add_coverage(assignments):
    """Record the additions in the coverage list; True if anything changed."""
    groups = assignments.setdefault("Tristan Taylor", {})
    changed = False
    for pool, names in NAMES.items():
        for name in names:
            if name not in groups.setdefault(pool, []):
                groups[pool].append(name)
                changed = True
    return changed


def packs_text(packs):
    return json.dumps(packs, ensure_ascii=False, indent=2) + "\n"


def coverage_text(assignments):
    return json.dumps(assignments, ensure_ascii=False, indent=2) + "\n"


def catalog_text(catalog):
    return json.dumps(catalog, separators=(",", ":"))


def main():
    path = ROOT / "data/packs.json"
    packs = json.loads(path.read_text(encoding="utf8"))
    if add_to(packs):
        path.write_text(packs_text(packs), encoding="utf8")
        print("added Gagagigo forms to", PACK)
    path = ROOT / "data/character-pack-coverage-additions.json"
    assignments = json.loads(path.read_text(encoding="utf8"))
    if add_coverage(assignments):
        path.write_text(coverage_text(assignments), encoding="utf8")
    path = ROOT / "multiplayer/cloudflare/draft-catalog.json"
    catalog = json.loads(path.read_text(encoding="utf-8"))
    if add_to(catalog["packs"]):
        path.write_text(catalog_text(catalog), encoding="utf-8")
        print("patched the Draft catalog")


if __name__ == "__main__":
    main()
