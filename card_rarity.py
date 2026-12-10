"""Shared rarity weighting; ordinary Rare/Common relative weights stay unchanged.

Gives every card a draw weight for packs, shop slots and rewards (content.py, shop_rewards.py, pack_odds.py,
campaign_expansion.py, mod_shop.py use it). Mods adjust it through mod_weights.py."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# Cards drawn less often: the Champion list plus every card the Ultimate Collector banlist limits to 1.
ULTRA = set(json.loads((ROOT / 'data/champion-ultra.json').read_text(encoding='utf8'))['cards'])
ULTRA.update(
    int(cid)
    for cid, limit in json.loads((ROOT / 'data/collector-banlist.json').read_text(encoding='utf8'))['limits'].items()
    if limit == 1
)
# Draw weight of an ULTRA card relative to 1.0 for an ordinary card.
ULTRA_WEIGHT = 0.65

# Card 190000050 is Ancient Treasure (the 50-coin card, exclusive to the All Spells pack) and has its own weight.
# Calibrated to about 1% inclusion per nine-card All Spells pack (recalibrated 2026-11-05 when the pack grew to every Spell).
ANCIENT_TREASURE_WEIGHT = 0.252393

# Card weights from mods (weights.json card_weights, mod_weights.py), multiplied on top.
MOD_WEIGHTS = {}


def weight(cid):
    """Draw weight of one card id: its base weight times any mod weight."""
    w = ANCIENT_TREASURE_WEIGHT if cid == 190000050 else ULTRA_WEIGHT if cid in ULTRA else 1.0
    return w * MOD_WEIGHTS[cid] if MOD_WEIGHTS and cid in MOD_WEIGHTS else w


def choose(pool, rng, overrides=None):
    """Pick one card id from pool by weight; overrides maps card id (str or int) to an extra multiplier."""
    overrides = overrides or {}
    return rng.choices(
        pool, weights=[weight(cid) * float(overrides.get(str(cid), overrides.get(cid, 1))) for cid in pool], k=1
    )[0]


def sample(pool, count, rng):
    """Pick count different card ids from pool by weight (without replacement)."""
    remaining = list(pool)
    out = []
    for _ in range(min(count, len(remaining))):
        cid = choose(remaining, rng)
        out.append(cid)
        remaining.remove(cid)
    return out


# Let mods replace the weighting; install_rarity gets this module itself.
import mod_weights as _mod_weights

_mod_weights.install_rarity(__import__(__name__))
