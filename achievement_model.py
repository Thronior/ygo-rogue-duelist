"""Builds the achievements list for the Achievements screen.

entries() is sent to the client with every state (android/mobile_backend.py) and compared before and after a duel by
campaign_expansion to find what a duel newly completed. Rows come from duelist unlocks, sleeve progress
(sleeve_progress.py), the Shadow Betting unlock and mods (mod_hooks.achievements)."""

import campaign as game, storage, unlocks
from content import CHARACTERS, PLAYABLE_IDS

SHADOW_BETTING = 'feature:shadow-betting'  # row id; also pushed into run['content_unlocks_earned'] when earned


def opening_duel_loss(run, won):
    """A lost first duel of a run's first journey, whatever the opponent: Solo Copycat's first duel is a Tier 1 deck and
    counts too (itch.io 2026-11-29, Voidmaster94), as do Tag runs. Secret challenges don't count; Easy runs never reach the
    profile."""
    if won or run.get('stage') != 'gameover' or run.get('loop') or run.get('secret_challenge'):
        return False
    if run.get('round', 0) != 0:
        return False
    last = (run.get('timeline') or [{}])[-1]
    return last.get('duel') == 1 and not last.get('won')


def entries(profile=None):
    """Every achievement row for `profile` (default: the saved one): id, name, reward, description, value/target,
    done, cumulative (progress adds up over runs), testing (unlocked while the target is not met) and image."""
    p = profile or storage.profile()
    rows = []
    import content

    for i in PLAYABLE_IDS[2:]:
        # A mod duelist that unlocks with another achievement (mod_unlocks.py) has no row of its own: that one lists it.
        if content.PROGRESSION['unlocks'].get(str(i), {}).get('achievement'):
            continue
        metric, target = game.unlock_rule(i)
        # won_as:<id> metrics are yes/no (has the player won as that duelist); the rest are counters in the profile.
        value = int(int(metric.split(':')[1]) in p['won_as']) if metric.startswith('won_as:') else p.get(metric, 0)
        if 'character:' + str(i) in p.get('synced_achievements', []):
            value = max(value, target)
        rows.append(
            dict(
                id='character:' + str(i),
                name=CHARACTERS[i]['name'],
                reward='Unlock duelist',
                description=game.unlock_text(i),
                value=value,
                target=target,
                done=value >= target or 'character:' + str(i) in p.get('synced_achievements', []),
                cumulative=metric in ('victories', 'wins', 'singles_bought', 'dice_and_coins'),
                testing=i in p['unlocked'] and value < target,
            )
        )
    import sleeve_progress

    rows += sleeve_progress.achievements(p)
    # Shadow Betting minigame (user, 2026-11-29): the hint stays vague; losing a run's first duel earns it. It said "the
    # weakest opponent" until Copycat's Tier 1 opener counted too (itch.io 2026-11-29).
    done = bool(p.get('shadow_betting_unlocked'))
    rows.append(
        dict(
            id=SHADOW_BETTING,
            name='Shadow Betting',
            reward='Unlock minigame',
            description='Fall at the very first hurdle.',
            value=int(done),
            target=1,
            done=done,
            cumulative=False,
            testing=False,
            image='menu/83241722.jpg',
        )
    )
    for row in rows:
        kind, key = row['id'].split(':', 1)
        # Sleeve and feature rows bring their own image.
        if kind in ('sleeve', 'feature'):
            continue
        row['image'] = (
            CHARACTERS[int(key)]['sprite']
            if kind == 'character'
            else 'packs/' + key + '.jpg'
            if kind == 'pack'
            else 'cards/' + str(game.BY_NAME[key]['id'] if key in game.BY_NAME else key) + '.jpg'
        )
    import mod_hooks

    rows += mod_hooks.achievements(p)
    return rows
