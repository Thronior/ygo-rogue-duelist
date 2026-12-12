"""Duel feats of mods (feats.json, user 2026-12-09): a mod's own coin rewards for things done in a won duel, paid and
listed beside the game's (duel_rewards.score and progress).

mods/feats.json (mod-events-merge.js): [{"mod": name, "id", "feats": [{"id", "label", "metric", "threshold", "coins",
"hidden"}]}]. metric is one of the game's public duel numbers (PUBLIC_METRICS; never a hidden feat of the game) or
card_played:<id> / card_summoned:<id> / card_activated:<id>. A hidden mod feat is not listed until the player earns it
once (profile['mod_feats_found']); the after-duel coin list shows it when earned.
"""

import json
from pathlib import Path

ROOT = Path(__file__).parent
# Metric prefixes that count one card: 'card_played:<card id>' etc.
CARD_METRICS = ('card_played', 'card_summoned', 'card_activated')
# Cache of feats(): None until the first call.
_feats = None
MAX_LABEL_LENGTH = 60  # characters of a feat's label
MAX_FEAT_COINS = 1000  # a feat pays between -1000 and 1000 coins


def public_metrics():
    """The duel numbers a mod feat may count: every metric duel_rewards.metrics makes, without the game's hidden feats."""
    import duel_rewards

    hidden = set(duel_rewards.SECRET) | {'no_monster_summary'}
    counted = {
        'summons',
        'normal_summons',
        'special_summons',
        'flip_summons',
        'tribute_summons',
        'spells',
        'traps',
        'effects',
        'damage',
        'damage_taken',
        'draw',
        'recover',
        'attacks',
        'battle_destroy',
        'destroy',
        'banish',
        'sets',
        'monster_sets',
        'spell_trap_sets',
        'normal_monsters',
        'effect_monsters',
        'fusion',
        'ritual',
        'high_level',
        'level_eight',
        'low_level',
        'big_hit',
        'turns',
        'peak_attack',
        'peak_defense',
        'peak_field',
        'quick_spells',
        'equip',
        'field',
        'continuous',
        'counter',
    }
    return sorted(metric for metric in counted | {rule[0] for rule in duel_rewards.RULES} if metric not in hidden)


def labels():
    """{metric: a plain name} for the Mod Maker's list."""
    return {metric: metric.replace('_', ' ').capitalize() for metric in public_metrics()}


def feats():
    """[(mod, feat)] of every enabled mod, checked once."""
    global _feats
    if _feats is not None:
        return _feats
    _feats = []
    import mod_hooks

    path = ROOT / 'mods/feats.json'
    if not mod_hooks.enabled() or not path.exists():
        return _feats
    allowed = set(public_metrics())
    for entry in json.loads(path.read_text(encoding='utf8')):
        for index, feat in enumerate(entry.get('feats') or []):
            try:
                metric = str(feat.get('metric', ''))
                kind, _, card = metric.partition(':')
                if metric not in allowed and not (kind in CARD_METRICS and card.isdigit()):
                    raise ValueError(f'counts "{metric}", which is not a duel number mods can use')
                label = str(feat.get('label') or '').strip()[:MAX_LABEL_LENGTH]
                if not label:
                    raise ValueError('needs a "label"')
                _feats.append(
                    dict(
                        mod=entry.get('mod'),
                        id=str(feat.get('id') or index),
                        label=label,
                        metric=metric,
                        threshold=max(1, int(feat.get('threshold', 1))),
                        # Coins are kept between -1000 and 1000 and the threshold at 1 or more.
                        coins=max(-MAX_FEAT_COINS, min(MAX_FEAT_COINS, int(feat.get('coins', 0)))),
                        hidden=bool(feat.get('hidden')),
                    )
                )
            except (ValueError, TypeError) as error:
                message = f"{entry.get('mod')}: duel feat {index + 1} {error}"
                if message not in mod_hooks.problems:
                    mod_hooks.problems.append(message)
    return _feats


def _value(feat, m, events):
    # m holds the duel's numbers (duel_rewards.metrics); events is the duel's list of summon/activate events, used for the
    # per-card metrics.
    kind, _, card = feat['metric'].partition(':')
    if kind not in CARD_METRICS or not card.isdigit():
        return m.get(feat['metric'], 0)
    kinds = {'card_played': ('summon', 'activate'), 'card_summoned': ('summon',), 'card_activated': ('activate',)}[kind]
    return sum(1 for event in events if event.get('kind') in kinds and event.get('card') == int(card))


def add(tally, m, run, events, victory=True):
    """Adds each mod feat the duel reached to a coin tally ({label: coins})."""
    if not feats():
        return
    import duel_rewards

    for feat in feats():
        if not victory and feat['metric'] in duel_rewards.VICTORY_ONLY:
            continue
        if _value(feat, m, events) >= feat['threshold'] and feat['label'] not in tally:
            tally[feat['label']] = feat['coins']


def found(profile, earned):
    """update_profile: hidden mod feats earned in the last duel ({label: coins}) are remembered, so the lists show them."""
    if not feats():
        return
    new = {feat['label'] for feat in feats() if feat['hidden'] and feat['label'] in earned}
    if new - set(profile.get('mod_feats_found', [])):
        profile['mod_feats_found'] = sorted(set(profile.get('mod_feats_found', [])) | new)


def ui():
    """The mod feats the coin lists show (content.modCoinRules): every visible one and the hidden ones found."""
    if not feats():
        return []
    import storage, duel_rewards

    seen = set(storage.profile().get('mod_feats_found', []))
    return [
        dict(
            label=feat['label'],
            coins=feat['coins'],
            metric=feat['metric'],
            threshold=feat['threshold'],
            mod=feat['mod'],
            victoryOnly=feat['metric'] in duel_rewards.VICTORY_ONLY,
        )
        for feat in feats()
        if not feat['hidden'] or feat['label'] in seen
    ]
