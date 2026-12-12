"""Unlocks tied to achievements (user 2026-12-09: "tie the unlock conditions to achievements, so that every new unlock
condition also gets a new achievement").

Anything a mod can lock (duelists, loadouts, relics, packs, sleeves...) takes "unlock":
  {"achievement": "<id>"}     unlocks when that achievement is done: an id of any mod's achievements.json (bare or
                              "mod:<mod name>:<id>"), or a game row such as "character:12".
  {"metric": "mod:bosses_beaten", "target": 3, "description": "Beat 3 bosses", "name": "..."}
                              an inline condition: it makes its own achievement row, id "unlock:<kind>:<key>".
Locked things are not offered; the screens show them locked with the achievement's text (profile['mod_locks'], filled
by mod_hooks.profile_loaded). Each achievement's reward text lists what it unlocks. API: notes/api-C.md.

Called by unlocks.py (packs), campaign_expansion.py and approved_relics.py (relics in the shop and offers) through
available(), and by mod_hooks.py and mod_shop.py (registering the locks).
"""

LOCKS = {}  # (kind, key) -> dict(name, unlock, mod, id)
# What each kind of locked thing is called in the "Unlocks ..." reward text.
KIND_WORDS = {
    'duelist': 'the duelist',
    'loadout': 'the loadout',
    'relic': 'the relic',
    'pack': 'the pack',
    'sleeve': 'the sleeve',
}


def _problem(text):
    """Records a mod's mistake once for mod_hooks to show the player."""
    import mod_hooks

    if text not in mod_hooks.problems:
        mod_hooks.problems.append(text)


def register(kind, key, name, unlock, mod=''):
    """Locks a thing behind an achievement. Returns the achievement id, or None (bad spec: reported, left open)."""
    kind, key = str(kind), str(key)
    LOCKS.pop((kind, key), None)
    if not unlock:
        return None
    if not isinstance(unlock, dict):
        _problem(f'{mod}: the unlock of {kind} "{key}" is an object ({{"achievement": id}} or {{"metric", "target"}})')
        return None
    if unlock.get('achievement'):
        aid = str(unlock['achievement'])
    elif unlock.get('metric'):
        try:
            int(unlock.get('target', 1))
        except (TypeError, ValueError):
            _problem(f'{mod}: the unlock of {kind} "{key}" needs a whole-number "target"')
            return None
        aid = f'unlock:{kind}:{key}'
    else:
        _problem(f'{mod}: the unlock of {kind} "{key}" needs "achievement" or "metric"')
        return None
    LOCKS[(kind, key)] = dict(name=str(name or key), unlock=dict(unlock), mod=str(mod or ''), id=aid)
    return aid


def _mod_rows():
    """The achievement rows of the enabled mods (empty when mods are off)."""
    import mod_hooks

    return mod_hooks._rule_files()['achievements'] if mod_hooks.enabled() else []


def find_achievement(aid, mod=''):
    """The achievements.json row an id names: "mod:<mod>:<id>", or a bare id (the same mod's first)."""
    rows = _mod_rows()
    for row in rows:
        if aid == f"mod:{row['mod']}:{row.get('id', row.get('name'))}":
            return row
    bare = [row for row in rows if str(row.get('id', row.get('name'))) == aid]
    return next((row for row in bare if row['mod'] == mod), bare[0] if bare else None)


def full_id(aid, mod=''):
    """The long id "mod:<mod name>:<id>" of a mod achievement; ids it cannot find (game rows) are returned unchanged."""
    row = find_achievement(aid, mod)
    return f"mod:{row['mod']}:{row.get('id', row.get('name'))}" if row else aid


def metric_value(metric, profile):
    """The profile's number for a metric name (0 when missing); "won_as:<duelist>" is 1 if that duelist has won a run."""
    import mod_hooks

    metric = str(metric)
    if metric.startswith('won_as:'):
        # [7:] is the duelist after the 'won_as:' prefix.
        return int(mod_hooks._ref_id(metric[7:]) in (profile.get('won_as') or []))
    try:
        return int(profile.get(metric, 0) or 0)
    except (TypeError, ValueError):
        return 0


def achievement_done(aid, profile, mod=''):
    """True / False, or None when no achievement has that id."""
    if aid in (profile.get('synced_achievements') or []):
        return True
    if aid.startswith('unlock:'):
        lock = next((entry for entry in LOCKS.values() if entry['id'] == aid), None)
        if not lock:
            return None
        unlock = lock['unlock']
        return metric_value(unlock['metric'], profile) >= int(unlock.get('target', 1))
    if aid.startswith('character:'):
        ref = aid.split(':', 1)[1]
        return ref.isdigit() and int(ref) in (profile.get('unlocked') or [0, 1])
    row = find_achievement(aid, mod)
    if row is None:
        return None
    return metric_value(row.get('metric', ''), profile) >= int(row.get('target', 1))


def _text(lock):
    """The sentence shown on a locked thing: how to unlock it."""
    unlock = lock['unlock']
    if unlock.get('metric'):
        return str(unlock.get('description') or f"Reach {int(unlock.get('target', 1))} {unlock['metric']}")
    aid = unlock['achievement']
    if aid.startswith('character:') and aid.split(':', 1)[1].isdigit():
        try:
            from content import CHARACTERS

            return f"Unlock {CHARACTERS[int(aid.split(':', 1)[1])]['name']}"
        except (ImportError, IndexError, KeyError):
            return 'Unlock a duelist'
    row = find_achievement(aid, lock['mod'])
    return str((row or {}).get('description') or (row or {}).get('name') or f'Achievement {aid}')


def available(kind, key, profile=None):
    """Whether a thing may be offered: not locked, already unlocked, or its achievement is done (or unknown, so never stuck)."""
    lock = LOCKS.get((str(kind), str(key)))
    if not lock:
        return True
    if profile is None:
        profile = _profile()
    if f'{kind}:{key}' in (profile.get('mod_unlocked') or []):
        return True
    done = achievement_done(lock['id'], profile, lock['mod'])
    return True if done is None else bool(done)


_cached = (None, None)


def _profile():
    """The profile, read again only when its file changed: the shop asks about every relic in a row."""
    global _cached
    import storage

    try:
        info = (storage.ROOT / 'profile.json').stat()
        stamp = (info.st_mtime_ns, info.st_size)
    except OSError:
        stamp = None
    if _cached[1] is None or stamp is None or stamp != _cached[0]:
        _cached = (stamp, storage.profile())
    return _cached[1]


def lock_text(kind, key):
    """The unlock sentence for a locked thing, or '' when it is not locked."""
    lock = LOCKS.get((str(kind), str(key)))
    return _text(lock) if lock else ''


def what(kind, key, lock):
    """The thing named for a reward line, e.g. "the relic <name>"."""
    return f"{KIND_WORDS.get(kind, kind)} {lock['name']}"


def client_locks(profile):
    """profile['mod_locks'] for the client: {"kind:key": {id, text, done}}; done things are added to mod_unlocked."""
    out, unlocked = {}, set(profile.get('mod_unlocked') or [])
    for (kind, key), lock in LOCKS.items():
        done = available(kind, key, profile)
        if done:
            unlocked.add(f'{kind}:{key}')
        out[f'{kind}:{key}'] = dict(id=full_id(lock['id'], lock['mod']), text=_text(lock), done=bool(done))
    if unlocked:
        profile['mod_unlocked'] = sorted(unlocked)
    return out


def rows(achievement_rows, profile):
    """Adds the inline conditions' own achievement rows to the mods' rows, and "Unlocks ..." to every reward text."""
    unlocks = {}
    for (kind, key), lock in LOCKS.items():
        unlocks.setdefault(full_id(lock['id'], lock['mod']), []).append(what(kind, key, lock))
    for row in achievement_rows:
        if row['id'] in unlocks:
            row['unlocks'] = unlocks[row['id']]
            row['reward'] = '; '.join(
                part for part in (row.get('reward'), 'Unlocks ' + ', '.join(unlocks[row['id']])) if part
            )
    for (kind, key), lock in LOCKS.items():
        unlock = lock['unlock']
        if not unlock.get('metric'):
            continue
        target = int(unlock.get('target', 1))
        value = metric_value(unlock['metric'], profile)
        done = (
            value >= target
            or lock['id'] in (profile.get('synced_achievements') or [])
            or f'{kind}:{key}' in (profile.get('mod_unlocked') or [])
        )
        achievement_rows.append(
            dict(
                id=lock['id'],
                name=str(unlock.get('name') or lock['name']),
                reward='Unlocks ' + what(kind, key, lock),
                unlocks=[what(kind, key, lock)],
                description=_text(lock),
                value=min(value, target),
                target=target,
                done=bool(done),
                cumulative=True,
                testing=False,
                image=str(unlock.get('image', 'card-back.jpg')),
            )
        )
    return achievement_rows


def character_rule(unlock, mod=''):
    """A mod duelist's unlock (characters.json "unlock") as the game's progression rule (metric, target, description).
    {"achievement": id} takes that achievement's metric and target, so the duelist unlocks with it."""
    if unlock.get('achievement'):
        aid = str(unlock['achievement'])
        if aid.startswith('character:'):
            import content

            rule = content.PROGRESSION['unlocks'].get(aid.split(':', 1)[1])
            if not rule:
                raise ValueError(f'the unlock names the achievement "{aid}", which does not exist')
            return dict(
                metric=rule['metric'],
                target=int(rule['target']),
                achievement=aid,
                description=str(unlock.get('description') or rule.get('description') or ''),
            )
        row = find_achievement(aid, mod)
        if row is None:
            raise ValueError(f'the unlock names the achievement "{aid}", which no mod adds')
        return dict(
            metric=str(row.get('metric', '')),
            target=int(row.get('target', 1)),
            description=str(unlock.get('description') or row.get('description') or row.get('name') or ''),
            achievement=f"mod:{row['mod']}:{row.get('id', row.get('name'))}",
        )
    return dict(
        metric=str(unlock['metric']),
        target=int(unlock.get('target', 1)),
        description=str(unlock.get('description', '')),
    )


def content_loaded(content):
    """Packs and loadouts with an "unlock" (packs.json rows, characters.json loadouts); relics register themselves
    (mod_shop.relics_loaded), duelists keep the game's progression rows (character_rule)."""
    for pack in content.PACKS:
        if pack.get('unlock'):
            register('pack', pack['id'], pack.get('name'), pack['unlock'], pack.get('unlock_mod', ''))
    for cid, character in enumerate(content.CHARACTERS):
        for row in character.get('extra_loadouts') or []:
            if row.get('unlock'):
                register(
                    'loadout',
                    f"{cid}:{row.get('name')}",
                    f"{row.get('name')} ({character.get('name')})",
                    row['unlock'],
                    row.get('unlock_mod', ''),
                )
