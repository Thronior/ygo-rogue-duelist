"""Saved decks within a run (TheLarvi on Discord; design picked by the user 2026-11-27).

Three slots in the run save, for this run only. Each slot is None or a list of [pool index, card id] pairs, so a
misprinted copy (card_mods are keyed by pool index) loads as that same copy. android/web/src/deck/deck-slots.js builds the
pairs and turns a slot back into pool indices; this module only checks what the client sends.
"""

SLOTS = 3
MAX_CARDS = 100


def clean(run, value):
    """The slots to store, checked against the run's pool."""
    if not isinstance(value, list) or len(value) != SLOTS:
        raise ValueError("Invalid saved decks.")
    pool = run.get("pool", [])
    out = []
    for slot in value:
        if slot is None:
            out.append(None)
            continue
        if not isinstance(slot, list) or len(slot) > MAX_CARDS:
            raise ValueError("Invalid saved deck.")
        pairs, seen = [], set()
        for pair in slot:
            if (
                not isinstance(pair, list)
                or len(pair) != 2
                or any(type(x) is not int for x in pair)
            ):
                raise ValueError("Invalid saved deck.")
            index, cid = pair
            if not 0 <= index < len(pool) or pool[index] != cid or index in seen:
                raise ValueError("Invalid saved deck.")
            seen.add(index)
            pairs.append([index, cid])
        out.append(pairs)
    return out


def selection(run, value):
    """Pool indices for a loaded deck, checked like the Tag deck message."""
    if (
        not isinstance(value, list)
        or len(value) > MAX_CARDS
        or len(value) != len(set(value))
        or any(
            type(i) is not int or not 0 <= i < len(run.get("pool", [])) for i in value
        )
    ):
        raise ValueError("Invalid deck selection.")
    return value[:]
