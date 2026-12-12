"""Unlock-only device sync (duelists, achievements, card sleeves, challenge levels, secret unlocks); never transfers runs, collections, or device statistics.

The page calls dispatch() through the mobile backend (android/mobile_backend.py); the online progress Worker
(multiplayer/cloudflare/progress.mjs) stores the exported data between devices."""

import storage
from content import PLAYABLE_IDS

# Profile flags (all true/false) that sync between devices.
FLAGS = ('gallery_unlocked', 'relicless_unlocked', 'cpu_viewer_unlocked', 'shadow_betting_unlocked', 'sleeves_all')
TOP_LEVEL = 6  # the highest Challenge Level that syncs


def export():
    """Return this device's syncable unlocks as characters, achievements, levels (0-6 per duelist) and flags."""
    import achievement_model

    profile = storage.profile()
    return dict(
        characters=sorted(set(profile['unlocked']) & set(PLAYABLE_IDS)),
        achievements=sorted({row['id'] for row in achievement_model.entries(profile) if row['done']}),
        levels={
            str(duelist): min(TOP_LEVEL, int(level))
            for duelist, level in profile.get('character_levels', {}).items()
            if str(duelist).isdigit()
            and int(duelist) in PLAYABLE_IDS
            and isinstance(level, int)
            and 0 <= level <= TOP_LEVEL
        },
        flags=[flag for flag in FLAGS if profile.get(flag)],
    )


def merge(data):
    """Add the unlocks in data (an export() dict from another device) to this profile, never removing any; returns export()."""
    if not isinstance(data, dict):
        raise ValueError('Invalid unlock data')
    profile = storage.profile()
    valid = set(PLAYABLE_IDS)
    profile['unlocked'] = sorted(
        set(profile['unlocked'])
        | {duelist for duelist in data.get('characters', []) if type(duelist) == int and duelist in valid}
    )
    import sleeve_progress

    sleeves = {sleeve['id'] for sleeve in sleeve_progress.SLEEVES}
    # Duelist unlocks and card-art sleeves (user, 2026-11-14). Duelist sleeves follow the synced challenge levels.
    # [7:] cuts the 'sleeve:' prefix off an achievement id.
    earned = {
        str(achievement)
        for achievement in data.get('achievements', [])
        if str(achievement) in {'character:' + str(duelist) for duelist in valid}
        or str(achievement).startswith('sleeve:')
        and str(achievement)[7:] in sleeves
    }
    profile['synced_achievements'] = sorted(set(profile.get('synced_achievements', [])) | earned)
    profile['unlocked'] = sorted(
        set(profile['unlocked'])
        | {int(achievement.split(':')[1]) for achievement in earned if achievement.startswith('character:')}
    )
    profile['sleeves_earned'] = sorted(
        set(profile.get('sleeves_earned', []))
        | {achievement[7:] for achievement in earned if achievement.startswith('sleeve:')}
    )
    for key, level in data.get('levels', {}).items():
        if str(key).isdigit() and int(key) in valid and type(level) == int and 0 <= level <= TOP_LEVEL:
            profile.setdefault('character_levels', {})[str(key)] = max(
                profile.get('character_levels', {}).get(str(key), -1), level
            )
    for key in data.get('flags', []):
        if key in FLAGS:
            profile[key] = True
    storage.write(storage.ROOT / 'profile.json', profile)
    return export()


def dispatch(action, value):
    """Run one sync action: 'read', 'merge' (value = unlock data), 'link' (value = group and token) or 'unlink'."""
    # device-sync.json holds the group and token that link this device to its sync group.
    path = storage.ROOT / 'device-sync.json'
    if action == 'read':
        return dict(link=storage.read(path, {}) or {}, progress=export())
    if action == 'merge':
        return merge(value)
    if action == 'link':
        if (
            not isinstance(value, dict)
            or not isinstance(value.get('group'), str)
            or not isinstance(value.get('token'), str)
        ):
            raise ValueError('Invalid device link')
        storage.write(path, {'group': value['group'], 'token': value['token']})
        return True
    if action == 'unlink':
        storage.write(path, {})
        return True
    raise ValueError('Unknown sync operation')
