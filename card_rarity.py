"""Shared rarity weighting; ordinary Rare/Common relative weights stay unchanged."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ULTRA = set(json.loads((ROOT / 'data/champion-ultra.json').read_text(encoding='utf8'))['cards'])
ULTRA.update(
    int(cid)
    for cid, limit in json.loads((ROOT / 'data/collector-banlist.json').read_text(encoding='utf8'))['limits'].items()
    if limit == 1
)
ULTRA_WEIGHT = 0.65

# Calibrated to about 1% inclusion per nine-card All Spells pack (recalibrated 2026-11-05 when the pack grew to every Spell).
ANCIENT_TREASURE_WEIGHT = 0.252393

# Card weights from mods (weights.json card_weights, mod_weights.py), multiplied on top.
MOD_WEIGHTS = {}


def weight(cid):
    w = ANCIENT_TREASURE_WEIGHT if cid == 190000050 else ULTRA_WEIGHT if cid in ULTRA else 1.0
    return w * MOD_WEIGHTS[cid] if MOD_WEIGHTS and cid in MOD_WEIGHTS else w


def choose(pool, rng, overrides=None):
    overrides = overrides or {}
    return rng.choices(
        pool, weights=[weight(cid) * float(overrides.get(str(cid), overrides.get(cid, 1))) for cid in pool], k=1
    )[0]


def sample(pool, count, rng):
    remaining = list(pool)
    out = []
    for _ in range(min(count, len(remaining))):
        cid = choose(remaining, rng)
        out.append(cid)
        remaining.remove(cid)
    return out


import mod_weights as _mod_weights

_mod_weights.install_rarity(__import__(__name__))
