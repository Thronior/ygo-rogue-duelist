"""Stall opponents appear half as often (Thronior, Discord 2026-12-15; user, Dec 15: "put a 0.5x weight on the stall
decks so they only appear half as often"). data/stall-opponents.json names each stall deck: the opponent and the tiers
whose deck stalls. Every draw of opponents goes through here: the opponent screen (campaign_expansion.routes), the next
boss (boss_preview.ensure_opponent) and Tag's fill-ups (tag_campaign). A draw with no stall deck among the choices uses
rng.sample / rng.choice exactly as before, so seeded runs without one are unchanged."""

import json
import game_path

_DATA = json.loads(
    (game_path.ROOT / "data/stall-opponents.json").read_text(
        encoding="utf8"
    )
)
WEIGHT = float(_DATA.get("weight", 0.5))
STALL = {
    (int(row["opponent"]), int(tier)) for row in _DATA["decks"] for tier in row["tiers"]
}


def tier(run):
    """The deck tier this run's duel plays: 0 for the tutorial opener, 1-3 by round, 4 in later loops."""
    import content

    rd = content.deck_round(run)
    if run.get("loop"):
        return 4
    return 0 if rd == 0 else min(3, rd // 3 + 1)


def weight(opponent, deck_tier):
    return WEIGHT if (opponent, deck_tier) in STALL else 1.0


def sample(rng, choices, k, deck_tier):
    """k different opponents from choices, each stall deck half as likely to be drawn."""
    choices = list(choices)
    k = min(k, len(choices))
    if not any((c, deck_tier) in STALL for c in choices):
        return rng.sample(choices, k)
    pool, out = choices[:], []
    while len(out) < k:
        weights = [weight(c, deck_tier) for c in pool]
        r = rng.random() * sum(weights)
        for i, w in enumerate(weights):
            r -= w
            if r < 0 or i == len(pool) - 1:
                out.append(pool.pop(i))
                break
    return out


def choice(rng, choices, deck_tier):
    choices = list(choices)
    if not choices or not any((c, deck_tier) in STALL for c in choices):
        return rng.choice(choices)
    return sample(rng, choices, 1, deck_tier)[0]
