"""Order of the Deck Spyglass window (Discord, Nori, 2026-11-23): Monsters, then Spells, then Traps, then the Extra Deck,
copies of a card side by side (by name).

Used by the mobile backend (android/mobile_backend.py) and tag_campaign.py when they list a deck for the viewer."""

# EDOPro TYPE_ bit flags that put a monster in the Extra Deck.
EXTRA = 0x40 | 0x2000 | 0x800000 | 0x4000000  # Fusion, Synchro, Xyz, Link


def ordered(ids, by_id):
    """Return card ids sorted for display; by_id maps card id to its card record (with data.type and name)."""

    def key(cid):
        card = by_id.get(cid) or {}
        t = int((card.get('data') or {}).get('type', 0))
        # Group: 0 Monster, 1 Spell, 2 Trap, 3 Extra Deck monster, 4 anything else. Type bits: 1 monster, 2 spell, 4 trap.
        group = 3 if t & 1 and t & EXTRA else 0 if t & 1 else 1 if t & 2 else 2 if t & 4 else 4
        return group, card.get('name', ''), cid

    return sorted(ids, key=key)
