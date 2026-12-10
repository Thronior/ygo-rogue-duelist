"""Cards and packs are permanently available; only characters have unlock rules.

The compatibility helpers remain shared by drafting, shops and old saves. Callers (campaign_expansion pack lists,
shop_rewards, drafting, run-end rewards) still call these, so they stay as small stubs instead of being deleted.
"""

# Empty on purpose: no pack or card has an unlock rule any more (names kept so old callers still find them).
PACK_RULES = {}
CARD_RULES = {}


def available(kind, key, p=None):
    """True unless a mod locked this pack (or other kind of thing) behind an achievement."""
    # Packs (and other things) a mod locks behind an achievement (mod_unlocks.py).
    import mod_unlocks

    return mod_unlocks.available(kind, key, p) if mod_unlocks.LOCKS else True


def card_allowed(card, p=None):
    """Every card is allowed; kept for callers written when cards could be locked."""
    return True


def entries():
    """No unlock entries exist any more; an empty iterator for old callers."""
    return iter(())


def award(profile, run, opponent=None):
    """Clears the run's list of collection unlocks earned (there are none now)."""
    # Old collection unlock receipts are obsolete, not new achievement rewards.
    run['content_unlocks_earned'] = []
