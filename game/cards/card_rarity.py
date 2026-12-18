"""Shared rarity weighting; ordinary Rare/Common relative weights stay unchanged."""

import json
import game_path

ROOT = game_path.ROOT
ULTRA = set(
    json.loads((ROOT / "data/champion-ultra.json").read_text(encoding="utf8"))["cards"]
)
ULTRA.update(
    int(cid)
    for cid, limit in json.loads(
        (ROOT / "data/collector-banlist.json").read_text(encoding="utf8")
    )["limits"].items()
    if limit == 1
)
ULTRA_WEIGHT = 0.65

# Calibrated to about 1% inclusion per nine-card All Spells pack (recalibrated 2026-11-05 when the pack grew to every Spell).
ANCIENT_TREASURE_WEIGHT = 0.252393

# 50K survey, Dec 10 (user: "make them a little easier to find"): the five Exodia pieces weigh x1.5 wherever card weights
# apply (shop singles, booster pulls), on top of their Ultra Rare weight.
EXODIA_IDS = frozenset({33396948, 7902349, 44519536, 70903634, 8124921})
EXODIA_WEIGHT = 1.5

# Card weights from mods (weights.json card_weights, mod_weights.py), multiplied on top.
MOD_WEIGHTS = {}


def weight(cid):
    w = (
        ANCIENT_TREASURE_WEIGHT
        if cid == 190000050
        else ULTRA_WEIGHT
        if cid in ULTRA
        else 1.0
    )
    if cid in EXODIA_IDS:
        w *= EXODIA_WEIGHT
    return w * MOD_WEIGHTS[cid] if MOD_WEIGHTS and cid in MOD_WEIGHTS else w


def choose(pool, rng, overrides=None):
    overrides = overrides or {}
    return rng.choices(
        pool,
        weights=[
            weight(cid) * float(overrides.get(str(cid), overrides.get(cid, 1)))
            for cid in pool
        ],
        k=1,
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
