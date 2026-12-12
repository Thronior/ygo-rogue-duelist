// Shadow Betting progress on linked devices (user, 2026-11-30: "make linking devices also link shadow betting progress (the
// same way it uploads to the cloud essentially)"). Settings › Link devices carries unlocks through the /progress Worker, which
// merges small lists field by field. The minigame's save travels like its cloud save instead (idle-bets-cloud.js): the same
// /backup Worker, the same encryption on the device and the same save format. Its 10-character code is derived from the link's
// shared secret (group + token, device-sync.json), so every device on one link opens the same save and nobody else can.
// One run's coins, items and boards belong together, so two saves are never mixed: the one with more progress (money earned
// over all runs, then bets placed) is kept, and a device whose save is replaced keeps its old one under BEFORE_LINK_KEY.
// A Reset on a linked device starts a new generation (epoch) of the link's save, so the other devices follow the reset.
// mobile.js loads this module only on linked devices; the standalone has no device linking.
import { cloudKeys, sealSave, openSave } from './device-backup.js';

// idle-bets-model.js SAVE_KEY and idle-bets-cloud.js SAVE_FORMAT (not imported, so the menu never loads the minigame).
export const SAVE_KEY = 'ygo-duel-bets-v1',
  SAVE_FORMAT = 'shadow-betting-save-v1';
export const LINK_KEYS = { sent: 'sb-link-sent', epoch: 'sb-link-epoch' };
export const BEFORE_LINK_KEY = 'ygo-duel-bets-v1-before-link';
// Set by idle-bets.js reset() (RESET_MARK there).
export const RESET_KEY = 'sb-link-reset';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ALPHABET_SIZE = 31; // ALPHABET.length
const UNBIASED_BYTES = 248; // 8 x 31: bytes from 248 up are skipped, so every letter is equally likely
const CODE_LENGTH = 10; // letters, shown as two groups of 5
const REQUEST_TIMEOUT_MS = 30000;
const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
const sha256 = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

// The link's Shadow Betting code: K7QXM-4TB9R style, from the link's group id and token.
export async function linkCode({ group, token }) {
  let out = '';
  for (let round = 0; out.length < CODE_LENGTH; round++)
    for (const byte of await sha256(`shadow-betting-link-v1\n${group}\n${token}\n${round}`))
      if (byte < UNBIASED_BYTES && out.length < CODE_LENGTH) out += ALPHABET[byte % ALPHABET_SIZE];
  return out.slice(0, 5) + '-' + out.slice(5);
}

const num = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
// Progress of a save: money earned over all runs (lifetime; older saves only have this run's), bets placed, this run's money.
export function progressOf(text) {
  let save;
  try {
    save = JSON.parse(text);
  } catch {
    return [-1, -1, -1];
  }
  if (!save || typeof save !== 'object') return [-1, -1, -1];
  return [Math.max(num(save.lifetime), num(save.earned)), num(save.stats?.bets), num(save.earned)];
}
// 1 when save a has more progress than save b, -1 when less, 0 when equal (progressOf, compared field by field).
export function compareSaves(a, b) {
  const progressA = progressOf(a),
    progressB = progressOf(b);
  for (let i = 0; i < progressA.length; i++)
    if (progressA[i] !== progressB[i]) return progressA[i] > progressB[i] ? 1 : -1;
  return 0;
}

// The link sync object ({ sync }). Storage, fetch, clock and the config address can be swapped for tests.
export function createSbLink({
  storage = localStorage,
  request = fetch,
  now = Date.now,
  configUrl = 'multiplayer-config.json'
} = {}) {
  let base = null,
    busy = null;
  // POSTs one /backup/ operation to the rooms Worker (its address read once from multiplayer-config.json).
  async function post(op, body) {
    if (!base) {
      const config = await request(configUrl).then(response => {
        if (!response.ok) throw Error('Shadow Betting could not sync right now.');
        return response.json();
      });
      base = String(config.signalingUrl).replace(/\/$/, '') + '/backup/';
    }
    // text/plain keeps these simple CORS requests (no preflight), as device-backup.js does.
    return request(base + op, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  }
  // This device's { code, epoch } for the link's save, or null.
  const record = () => {
    try {
      const entry = JSON.parse(storage.getItem(LINK_KEYS.epoch) || 'null');
      return entry && typeof entry.code === 'string' ? entry : null;
    } catch {
      return null;
    }
  };
  // One sync with the link's save: the one with the newer epoch, then more progress, wins. A winning link save
  // replaces the local one (only when adopt() allows it); a winning local save is uploaded. Returns { status,
  // hasSave, ... }.
  async function run(link, adopt) {
    if (!link?.group || !link?.token) return { status: 'unlinked', hasSave: false };
    const code = await linkCode(link),
      { id, auth } = await cloudKeys(code),
      local = storage.getItem(SAVE_KEY),
      saved = record(),
      onLink = saved?.code === code;
    const reset = onLink && !!storage.getItem(RESET_KEY),
      hashOf = async text => hex(await sha256(code + '\n' + text)),
      localHash = local ? await hashOf(local) : '';
    // While Shadow Betting is open nothing can be replaced, so an unchanged save needs no request at all.
    if (adopt === null && local && !reset && onLink && storage.getItem(LINK_KEYS.sent) === localHash)
      return { status: 'unchanged', hasSave: true };
    let remote = null;
    const response = await post('load', { id, auth });
    if (response.ok) {
      const { blob, savedAt } = await response.json(),
        value = await openSave(code, blob);
      if (value?.format === SAVE_FORMAT && typeof value.save === 'string') {
        JSON.parse(value.save);
        remote = {
          save: value.save,
          savedAt: num(savedAt || value.savedAt),
          epoch: Math.max(0, Math.floor(num(value.epoch)))
        };
      }
    } else if (response.status !== 404) throw Error('Shadow Betting could not sync right now.');
    // A device new to this link compares progress only; one that reset here starts the next generation.
    let epoch = onLink ? Math.max(0, Math.floor(num(saved.epoch))) : remote?.epoch || 0;
    if (reset) epoch = Math.max(epoch, remote?.epoch || 0) + 1;
    // Records the epoch this device is on and clears the reset mark.
    const keep = kept => {
      storage.setItem(LINK_KEYS.epoch, JSON.stringify({ code, epoch: kept }));
      storage.removeItem(RESET_KEY);
    };
    if (!local && !remote) {
      keep(epoch);
      return { status: 'empty', hasSave: false };
    }
    const remoteWins =
      !!remote && (!local || remote.epoch > epoch || (remote.epoch === epoch && compareSaves(remote.save, local) > 0));
    if (remoteWins) {
      // Checked right before writing: Shadow Betting may have opened while the save was on its way.
      if (!adopt?.()) return { status: 'waiting', hasSave: true };
      if (local) storage.setItem(BEFORE_LINK_KEY, local);
      storage.setItem(SAVE_KEY, remote.save);
      storage.setItem(LINK_KEYS.sent, await hashOf(remote.save));
      keep(remote.epoch);
      return { status: 'adopted', hasSave: true, before: local, save: remote.save };
    }
    // This device's save stays. Equal progress and nothing new here: leave the link's copy alone (no back and forth).
    if (
      remote &&
      remote.epoch === epoch &&
      (remote.save === local ||
        (compareSaves(remote.save, local) === 0 && storage.getItem(LINK_KEYS.sent) === localHash))
    ) {
      storage.setItem(LINK_KEYS.sent, localHash);
      keep(epoch);
      return { status: 'same', hasSave: true };
    }
    const blob = await sealSave(code, { format: SAVE_FORMAT, save: local, savedAt: now(), epoch }),
      upload = await post('save', { id, auth, blob });
    // The server takes one save per code every 20 seconds: the next sync sends it.
    if (upload.status === 429) return { status: 'later', hasSave: !!remote };
    if (!upload.ok) throw Error('Shadow Betting could not sync right now.');
    storage.setItem(LINK_KEYS.sent, localHash);
    keep(epoch);
    return { status: 'sent', hasSave: true };
  }
  return {
    // adopt: a function asked right before this device's save would be replaced (false while Shadow Betting is open);
    // null uploads only (Shadow Betting's minute ticks). One sync at a time.
    sync(link, { adopt = () => true } = {}) {
      if (busy) return busy;
      busy = run(link, adopt).finally(() => {
        busy = null;
      });
      return busy;
    }
  };
}
