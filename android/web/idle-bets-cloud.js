// Used by idle-bets-standalone.js.
// Shadow Betting cloud save for the standalone page and app (user, 2026-11-29: "add cloud saving to shadow betting, make it
// save after every minute of runtime"). It uses the main game's cloud save as is (device-backup.js): the same /backup
// Worker, the same 10-character code and the same encryption on the device, so the server only ever holds an id, a hash
// of the write password and ciphertext. What is saved is the minigame's own state (its localStorage save).
// Inside the main game this module is not used: the minigame's save rides along in the game's own cloud save
// (device-backup.js EXTRAS) and the game uploads it every minute while Shadow Betting is open.
import { newCloudCode, normalizeCloudCode, cloudKeys, sealSave, openSave } from './device-backup.js';
import { SAVE_KEY } from './idle-bets-model.js';

// localStorage keys of this device's cloud-save settings (on/off, code, hash of the last upload, "already asked" and
// the time of the last upload). They are save data: the names must stay.
export const CLOUD_KEYS = {
  on: 'sb-cloud-enabled',
  code: 'sb-cloud-code',
  sent: 'sb-cloud-sent',
  asked: 'sb-cloud-asked',
  at: 'sb-cloud-updated'
};
// Written into every uploaded blob, so a code from another game is refused when it is restored.
export const SAVE_FORMAT = 'shadow-betting-save-v1';
// Hex string of a byte buffer, for the SHA-256 digest used to tell whether the save changed.
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

// Worth a cloud save: some progress a player would miss (user: ask "after the player has some progress").
export const hasProgress = state =>
  !!state &&
  ((state.stats?.bets || 0) >= 20 ||
    (state.earned || 0) >= 1000 ||
    (state.regresses || 0) > 0 ||
    (state.destinyPlayed || 0) > 0);
// The opt-in question: once, after some progress, never again once answered or turned on.
export const cloudPromptDue = (state, cloud) => !!cloud && !cloud.isEnabled() && !cloud.asked() && hasProgress(state);

// Builds the cloud-save object. Every outside thing (storage, fetch, clock, online check) can be swapped for tests.
export function createSbCloud({
  storage = localStorage,
  request = fetch,
  now = Date.now,
  online = () => navigator.onLine,
  configUrl = 'multiplayer-config.json',
  digest = sha256
} = {}) {
  let base = null,
    busy = false,
    lastError = '';
  const isEnabled = () => storage.getItem(CLOUD_KEYS.on) === 'true';
  const code = () => normalizeCloudCode(storage.getItem(CLOUD_KEYS.code));
  // POST to the rooms Worker's /backup/ route (the address comes from multiplayer-config.json, signalingUrl).
  async function post(op, body) {
    if (!base) {
      const config = await request(configUrl).then(r => {
        if (!r.ok) throw Error('Cloud save is unavailable right now.');
        return r.json();
      });
      base = String(config.signalingUrl).replace(/\/$/, '') + '/backup/';
    }
    // text/plain keeps these simple CORS requests (no preflight); the Worker reads the raw body (as device-backup.js does).
    return request(base + op, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body)
    });
  }
  // Methods: isEnabled/code/status read state; setEnabled, upload, fetchSave, restore change it.
  const cloud = {
    isEnabled,
    code,
    normalize: normalizeCloudCode,
    promptDue: state => cloudPromptDue(state, cloud),
    asked: () => storage.getItem(CLOUD_KEYS.asked) === 'true',
    markAsked() {
      storage.setItem(CLOUD_KEYS.asked, 'true');
    },
    // Turning it on creates this device's code (kept if it is turned off and on again).
    setEnabled(on) {
      storage.setItem(CLOUD_KEYS.on, on ? 'true' : 'false');
      storage.setItem(CLOUD_KEYS.asked, 'true');
      if (on && !code()) {
        storage.setItem(CLOUD_KEYS.code, newCloudCode());
        storage.removeItem(CLOUD_KEYS.sent);
      }
      return code();
    },
    status: () => ({
      on: isEnabled(),
      code: isEnabled() ? code() : null,
      updatedAt: Number(storage.getItem(CLOUD_KEYS.at)) || 0,
      error: lastError
    }),
    // One upload, called once a minute of play: nothing is sent when the save has not changed since the last upload.
    async upload() {
      if (!isEnabled() || busy || !online()) return 'skip';
      const save = storage.getItem(SAVE_KEY);
      if (!save) return 'empty';
      JSON.parse(save);
      const current = code();
      if (!current) return 'skip';
      const hash = await digest(current + '\n' + save);
      if (storage.getItem(CLOUD_KEYS.sent) === hash) return 'unchanged';
      busy = true;
      try {
        const { id, auth } = await cloudKeys(current),
          blob = await sealSave(current, { format: SAVE_FORMAT, save, savedAt: now() });
        const r = await post('save', { id, auth, blob });
        // Another save already uses this code (about a one-in-a-quadrillion chance): pick a new one.
        if (r.status === 409) {
          storage.setItem(CLOUD_KEYS.code, newCloudCode());
          storage.removeItem(CLOUD_KEYS.sent);
          throw Error('That code was taken, so this device has a new one. Copy it again.');
        }
        if (!r.ok) throw Error('Cloud save is unavailable right now.');
        storage.setItem(CLOUD_KEYS.sent, hash);
        storage.setItem(CLOUD_KEYS.at, String(now()));
        lastError = '';
        return 'sent';
      } catch (error) {
        lastError = error.message;
        return 'error';
      } finally {
        busy = false;
      }
    },
    // Download and decrypt the save for a code; nothing on this device changes until restore() is called.
    async fetchSave(text) {
      const normal = normalizeCloudCode(text);
      if (!normal) throw Error('Enter your 10-character cloud save code, like K7QXM-4TB9R.');
      const { id, auth } = await cloudKeys(normal),
        r = await post('load', { id, auth });
      if (r.status === 404) throw Error('No cloud save matches this code. Check it and try again.');
      if (!r.ok) throw Error('Cloud save is unavailable right now. Try again later.');
      const { blob, savedAt } = await r.json(),
        value = await openSave(normal, blob);
      if (value?.format !== SAVE_FORMAT || typeof value.save !== 'string')
        throw Error('This code belongs to a save from another game.');
      const state = JSON.parse(value.save);
      if (!state || typeof state !== 'object') throw Error('This cloud save could not be read.');
      return {
        code: normal,
        save: value.save,
        savedAt: savedAt || value.savedAt || 0,
        coins: Number(state.coins) || 0,
        earned: Number(state.earned) || 0
      };
    },
    // Replace this device's save with a fetched one and keep saving to that code from now on.
    restore(found) {
      storage.setItem(SAVE_KEY, found.save);
      storage.setItem(CLOUD_KEYS.code, found.code);
      storage.setItem(CLOUD_KEYS.on, 'true');
      storage.setItem(CLOUD_KEYS.asked, 'true');
      storage.removeItem(CLOUD_KEYS.sent);
    }
  };
  return cloud;
}
