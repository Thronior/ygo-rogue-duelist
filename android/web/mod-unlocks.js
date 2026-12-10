// Things a mod locks behind an achievement (mod_unlocks.py, user 2026-12-09). Python fills profile.mod_locks:
// {"kind:key": {id, text, done}} (kinds: duelist, loadout, relic, pack, sleeve...). A key missing there is not locked.
export function modLocked(profile, kind, key) {
  const lock = profile?.mod_locks?.[`${kind}:${key}`];
  return lock && !lock.done ? lock : null;
}
export function modLockText(profile, kind, key) {
  const lock = modLocked(profile, kind, key);
  return lock ? `Locked: ${lock.text}` : '';
}
