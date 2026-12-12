// Cloud save: the encrypted backup of the player's save files (and a few extra localStorage items) on the rooms Worker's
// /backup/ route, plus the recovery-file import. Used by mobile.js, idle-bets-cloud.js (shares the code and
// encryption) and idle-bets-link.js. Every localStorage key named below is save data: the names must stay.
import { replayVersion } from './replay-version.js';
import { quotaExhausted, retryLater, pauseForQuota, quotaPausedUntil, clearQuotaPause } from './quota-pause.js';
// The Worker refuses a second save of one code within 20 seconds, so 21 s is the shortest gap used after an upload.
const SERVER_GAP = 21000;
// localStorage key; 'true' once the player has turned cloud saves on.
const OPT_IN = 'ygo-cloud-saves-enabled';
const ONE_DAY_MS = 86400000;
// Request timeouts (ms): reading the Worker's address, a save or load, and the other operations.
const CONFIG_TIMEOUT_MS = 10000,
  TRANSFER_TIMEOUT_MS = 30000,
  REQUEST_TIMEOUT_MS = 15000;
// Upload timing (ms): the first upload chance of a session, a soon retry (after a wake or a choice), a retry while
// offline or hidden, the longest wait for a quota pause before looking again, and the longest back-off after failures
// (RETRY_MS doubled per failure, at most 4 times).
const FIRST_UPLOAD_MS = 2000,
  SOON_MS = 1000,
  RETRY_MS = 30000,
  MAX_PAUSE_WAIT_MS = 3600000,
  MAX_BACKOFF_MS = 300000;
// Largest backup sent (15 MB).
const MAX_BACKUP_BYTES = 15 * 1024 * 1024;
// A recovery file holds at most this many save files.
const MAX_SAVE_FILES = 100;
// True when the profile holds progress a player would miss (an unlocked id other than 0 and 1, a completed challenge
// level, or one of the unlock flags).
export function hasEarnedUnlock(profile) {
  return (
    (profile.unlocked || []).some(id => Number(id) !== 0 && Number(id) !== 1) ||
    Object.values(profile.character_levels || {}).some(level => Number(level) >= 0) ||
    ['gallery_unlocked', 'relicless_unlocked', 'cpu_viewer_unlocked', 'shadow_betting_unlocked'].some(
      flag => profile[flag] === true
    )
  );
}
// LEGACY is the pre-v0.2.10 unencrypted backup identity; it is only read to delete that backup after migrating.
// Shadow Betting's save (idle-bets-model.js SAVE_KEY) rides along in the cloud save (user, 2026-11-29). A backup without it
// leaves this device's minigame progress alone when restored.
// EXTRAS: the extra localStorage items stored beside the save files (global stats, CPU deck suggestions and Shadow Betting).
const LEGACY = 'ygo-device-backup-v1',
  DUEL_BETS_SAVE = 'ygo-duel-bets-v1',
  EXTRAS = ['ygo-global-stats-v1', 'cpu-deck-suggestions-v1', DUEL_BETS_SAVE];
export const NOT_UPLOADED =
  "This is this device's own code, and its save has not reached the cloud yet. Stay online for a minute, then try again.";
// This device's cloud code, the last sync state ({updatedAt}), a "show the code" notice and the hash of the last save
// both sides agreed on (SENT).
const CODE = 'ygo-cloud-save-code-v1',
  STATE = 'ygo-cloud-save-state-v1',
  NOTICE = 'ygo-cloud-save-code-notice',
  SENT = 'ygo-cloud-save-sent-v1';
// Two devices on one code (NickDemon, Discord 2026-12-01): PENDING is the save being uploaded (so a reply lost on the way
// still counts as this device's), REPLACED the encrypted copy of the save a sync choice replaced, LOCAL_AT when this
// device's save last changed (mobile.js persist).
const PENDING = 'ygo-cloud-save-pending-v1',
  REPLACED = 'ygo-cloud-save-replaced-v1',
  LOCAL_AT = 'ygo-save-changed-at';
// Records when this device's save last changed (the time used to say which save is newer in the sync window).
export function noteLocalSave(storage = localStorage, now = Date.now()) {
  try {
    storage.setItem(LOCAL_AT, String(now));
  } catch {}
}
// The replaced save is a safety net, bounded (2026-12-08: a desktop player's freezes; a full save copy that never left
// could fill the browser's storage): one copy (the newest choice overwrites it), kept 7 days from `at`, the time it was
// replaced. A copy without a usable `at` ages from REPLACED_SEEN, the first start that saw it. A copy that cannot be
// written (storage full) is dropped, and the real save always comes first: storeWithRoom drops the copy to make room.
export const REPLACED_KEEP_MS = 7 * 24 * 3600 * 1000;
const REPLACED_SEEN = 'ygo-cloud-save-replaced-seen-v1';
// Deletes the kept copy of a replaced save; returns whether there was one.
export function dropReplacedSave(storage = localStorage) {
  try {
    const had = storage.getItem(REPLACED) !== null;
    storage.removeItem(REPLACED);
    storage.removeItem(REPLACED_SEEN);
    return had;
  } catch {
    return false;
  }
}
// The kept copy if it is still due ({...copy, at}), or null after removing an expired or unreadable one.
export function pruneReplacedSave(storage = localStorage, now = Date.now()) {
  try {
    const raw = storage.getItem(REPLACED);
    if (raw === null) {
      storage.removeItem(REPLACED_SEEN);
      return null;
    }
    let copy = null;
    try {
      copy = JSON.parse(raw);
    } catch {}
    if (!copy?.blob) {
      dropReplacedSave(storage);
      return null;
    }
    let at = Number(copy.at) || 0;
    // No time of its own (or one more than a day in the future from a wrong clock): count from the first start that saw it.
    if (!(at > 0 && at <= now + ONE_DAY_MS)) {
      at = Number(storage.getItem(REPLACED_SEEN)) || 0;
      if (!at) {
        at = now;
        try {
          storage.setItem(REPLACED_SEEN, String(now));
        } catch {}
      }
    }
    if (now - at > REPLACED_KEEP_MS) {
      dropReplacedSave(storage);
      return null;
    }
    return { ...copy, at };
  } catch {
    return null;
  }
}
// The real save's own write: if storage is full and a replaced save is kept, that copy goes and the write is tried again.
export function storeWithRoom(storage, key, text) {
  try {
    storage.setItem(key, text);
  } catch (error) {
    if (!dropReplacedSave(storage)) throw error;
    storage.setItem(key, text);
  }
}
// What decides whether a save is worth re-sending (2026-11-11): the save files and extras as one string, minus the
// play-time counters that tick every minute. Kept on the device, so restarting the app does not force an upload.
export function backupFingerprint(backup) {
  const extras = { ...backup.extras };
  if (extras['ygo-global-stats-v1']) {
    try {
      const stats = JSON.parse(extras['ygo-global-stats-v1']);
      if (stats?.counts) {
        const { seconds, ...counts } = stats.counts;
        const { playUntil, ...rest } = stats;
        extras['ygo-global-stats-v1'] = JSON.stringify({ ...rest, counts });
      }
    } catch {}
  }
  return JSON.stringify({ files: backup.files, extras });
}
// .bak files are last-known-good copies the game only reads when a save file is damaged; a restore writes fresh
// files and the game makes new .bak copies on its next save, so they are not uploaded (about half the size).
// The device link (device-sync.json) belongs to this device: a backup restored elsewhere must not move that device to this
// one's link, or unlink it (Sir Renity, 2026-11-26).
// The files that go into a backup (see the note above).
export const backupFiles = files =>
  Object.fromEntries(Object.entries(files).filter(([name]) => !name.endsWith('.bak') && name !== 'device-sync.json'));

// Cloud save code (2026-10-29): 10 characters without look-alikes (no 0/O, 1/I/L), shown as K7QXM-4TB9R.
// PBKDF2 turns it into an AES-GCM key, a lookup id and a write password. The save is encrypted on the device,
// so the server only ever holds the id, a hash of the password and ciphertext.
// 31 characters, so a random byte below 248 (31 x 8) maps without bias; SALT and ROUNDS are for PBKDF2.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  SALT = 'ygo-rogue-cloud-save-v1',
  ROUNDS = 200000;
// Characters in a code, random bytes drawn per batch, and the bias-free byte limit (ALPHABET.length x 8).
const CODE_CHARS = 10,
  RANDOM_BATCH = 16,
  UNBIASED_BELOW = 248;
// PBKDF2 output: 96 bytes = the AES key, the lookup id and the write password, 32 bytes each.
const DERIVED_BITS = 768;
// AES-GCM nonce length in bytes.
const IV_BYTES = 12;
// String.fromCharCode gets the bytes in chunks of 32768 (0x8000) to stay within the argument limit.
const BASE64_CHUNK = 0x8000;
// A random code in the form XXXXX-XXXXX.
export function newCloudCode(random = count => crypto.getRandomValues(new Uint8Array(count))) {
  let out = '';
  while (out.length < CODE_CHARS)
    for (const byte of random(RANDOM_BATCH))
      if (byte < UNBIASED_BELOW && out.length < CODE_CHARS) out += ALPHABET[byte % 31];
  return out.slice(0, 5) + '-' + out.slice(5);
}
// The code in its XXXXX-XXXXX form, or null when the text is not a valid code.
export function normalizeCloudCode(text) {
  const raw = String(text ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return raw.length === CODE_CHARS && [...raw].every(character => ALPHABET.includes(character))
    ? raw.slice(0, 5) + '-' + raw.slice(5)
    : null;
}
const hexOf = bytes => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
const toBase64 = bytes => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK)
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK));
  return btoa(binary);
};
const fromBase64 = text => Uint8Array.from(atob(text), character => character.charCodeAt(0));
// Runs bytes through a stream transform (gzip CompressionStream / DecompressionStream).
const pipe = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
// Key stretching runs once per code per session (about a tenth of a second on a phone).
const keyCache = new Map();
// Cached per code. Returns { key, id, auth }: the AES-GCM key, the lookup id and the write password (hex).
export function cloudKeys(code) {
  const normal = normalizeCloudCode(code);
  if (!normal) return Promise.reject(Error('Enter your 10-character cloud save code, like K7QXM-4TB9R.'));
  if (!keyCache.has(normal))
    keyCache.set(
      normal,
      (async () => {
        const passwordKey = await crypto.subtle.importKey(
          'raw',
          new TextEncoder().encode(normal.replace('-', '')),
          'PBKDF2',
          false,
          ['deriveBits']
        );
        const bits = new Uint8Array(
          await crypto.subtle.deriveBits(
            { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(SALT), iterations: ROUNDS },
            passwordKey,
            DERIVED_BITS
          )
        );
        return {
          key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']),
          id: hexOf(bits.slice(32, 64)),
          auth: hexOf(bits.slice(64, 96))
        };
      })().catch(error => {
        keyCache.delete(normal);
        throw error;
      })
    );
  return keyCache.get(normal);
}
// Blob format: "ygo1" + 'g' (gzip) or 'n' (none) + "." + base64 iv + "." + base64 ciphertext. openSave only accepts this shape.
export async function sealSave(code, backup) {
  const { key } = await cloudKeys(code);
  let data = new TextEncoder().encode(JSON.stringify(backup)),
    flag = 'n';
  if (typeof CompressionStream === 'function') {
    data = await pipe(data, new CompressionStream('gzip'));
    flag = 'g';
  }
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES)),
    sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  return `ygo1${flag}.${toBase64(iv)}.${toBase64(sealed)}`;
}
// Reverses sealSave. A wrong code fails the decryption and gives "This code does not open that cloud save."
export async function openSave(code, blob) {
  const parts = /^ygo1([gn])\.([A-Za-z0-9+/]+=*)\.([A-Za-z0-9+/]+=*)$/.exec(blob || '');
  if (!parts) throw Error('This cloud save could not be read.');
  const { key } = await cloudKeys(code);
  let data;
  try {
    data = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(parts[2]) }, key, fromBase64(parts[3]))
    );
  } catch {
    throw Error('This code does not open that cloud save.');
  }
  if (parts[1] === 'g') {
    if (typeof DecompressionStream !== 'function')
      throw Error('This browser is too old to open this cloud save. Try another browser.');
    data = await pipe(data, new DecompressionStream('gzip'));
  }
  return JSON.parse(new TextDecoder().decode(data));
}
// profile.json may be wrapped as { payload }; this returns the profile itself, or {} when unreadable.
const unwrap = text => {
  try {
    const parsed = JSON.parse(text || '{}');
    return parsed?.payload || parsed || {};
  } catch {
    return {};
  }
};
// What the restore window shows before replacing this device's progress.
export function saveSummary(backup) {
  const profile = unwrap(backup?.files?.['profile.json']);
  return {
    wins: Number(profile.wins) || 0,
    runs: Number(profile.runs) || 0,
    characters: (profile.unlocked || []).length,
    inRun: 'run.json' in (backup?.files || {})
  };
}
// What the "saves are different" window shows for each side: unlocked duelists, achievements, wins, Shadow Betting coins.
export function syncSummary(backup) {
  const profile = unwrap(backup?.files?.['profile.json']),
    achievements = profile.achievements;
  let bets = null;
  try {
    bets = JSON.parse(backup?.extras?.[DUEL_BETS_SAVE] || 'null');
  } catch {}
  return {
    ...saveSummary(backup),
    achievements: Array.isArray(achievements)
      ? achievements.length
      : achievements && typeof achievements === 'object'
        ? Object.keys(achievements).length
        : 0,
    coins: Number.isFinite(Number(bets?.coins)) ? Number(bets.coins) : null,
    platform: String(backup?.platform || '')
  };
}
// Anything a player would miss: an unlock, a finished run or a run in progress.
const worthSaving = files =>
  !!files['profile.json'] &&
  ('run.json' in files ||
    hasEarnedUnlock(unwrap(files['profile.json'])) ||
    Number(unwrap(files['profile.json']).runs) > 0);

// Checks a recovery file ({format, backup: {schema 1, files, extras}}) before anything is written; only known extras.
export function validateRecovery(value) {
  if (value?.format !== 'ygo-device-recovery-v1' || value.backup?.schema !== 1)
    throw Error('Choose a save file exported from the game.');
  const { files, extras } = value.backup;
  if (
    !files ||
    typeof files !== 'object' ||
    Array.isArray(files) ||
    !files['profile.json'] ||
    Object.keys(files).length > MAX_SAVE_FILES
  )
    throw Error('Missing progress in recovery file.');
  for (const [name, text] of Object.entries(files)) {
    if (!/^[\w-]+\.(json|bak)$/.test(name) || typeof text !== 'string') throw Error('Invalid save file.');
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') throw Error('Invalid saved progress.');
  }
  if (!extras || typeof extras !== 'object' || Array.isArray(extras)) throw Error('Invalid recovery extras.');
  for (const [key, text] of Object.entries(extras)) {
    if (!EXTRAS.includes(key) || typeof text !== 'string') throw Error('Invalid recovery extras.');
    JSON.parse(text);
  }
  return { files, extras };
}
// Builds the cloud save client; everything it touches (storage, network, clock, timers) can be replaced for tests.
// `enabled` is false on localhost. Methods: queue(text) (a save is waiting), uploadNow, saveNow, pageHidden, status,
// fetchSave, adopt, setSyncHandler, replaced/openReplaced (the kept copy of a replaced save), deleteCloud, destroy.
export function createBackupClient({
  storage = localStorage,
  online = () => navigator.onLine,
  visible = () => !document.hidden,
  request = fetch,
  version = replayVersion,
  platform = () =>
    window.ShadowDesktop?.platform === 'linux'
      ? 'Linux app'
      : window.ShadowDesktop
        ? 'Windows app'
        : window.ShadowNative
          ? 'Android'
          : navigator.standalone
            ? 'Home Screen'
            : 'Web',
  enabled = !/^(localhost|127\.0\.0\.1)$/.test(location.hostname),
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout
} = {}) {
  // mobile.js may hold uploads back (setUploadGuard); true lets them go.
  let uploadGuard = () => true;
  const optedIn = () => storage.getItem(OPT_IN) === 'true';
  let latest = null,
    timer = null,
    busy = false,
    closed = false,
    last = 0,
    failures = 0,
    base,
    lastError = '',
    rateLimited = false,
    uploading = Promise.resolve();
  // checked: this session compared this device's save with the cloud save (or there was nothing to compare). Until then no
  // upload goes out. decision: the two saves differ and only the player (or a silent download) may settle it; held until then.
  let checked = false,
    checking = null,
    decision = null,
    onSync = null;
  // On load: an expired replaced save goes, and an old copy without a time starts its 7 days now.
  pruneReplacedSave(storage, now());
  // { code, hash } of the save this device and the cloud last agreed on, or null.
  const sent = () => {
    try {
      return JSON.parse(storage.getItem(SENT) || 'null');
    } catch {
      return null;
    }
  };
  const readJSON = key => {
    try {
      return JSON.parse(storage.getItem(key) || 'null');
    } catch {
      return null;
    }
  };
  // Which side's save was replaced and when, after expired copies are pruned; null when no copy is kept.
  const replacedInfo = () => {
    const copy = pruneReplacedSave(storage, now());
    return copy ? { side: copy.side, at: copy.at, savedAt: Number(copy.savedAt) || 0 } : null;
  };
  const forgetSent = () => storage.removeItem(SENT);
  // SHA-256 of a string, as hex.
  const digest = async text =>
    hexOf(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
  // This device's cloud code, or null when it has none.
  const code = () => normalizeCloudCode(storage.getItem(CODE));
  // The pre-v0.2.10 backup identity { code, token }, or null when absent or malformed.
  const legacy = () => {
    try {
      const identity = JSON.parse(storage.getItem(LEGACY) || 'null');
      return /^SB-[A-F0-9]{24}$/.test(identity?.code || '') && /^[a-f0-9]{64}$/.test(identity?.token || '')
        ? identity
        : null;
    } catch {
      return null;
    }
  };
  // Gives this device a new cloud code and forgets the old sync state; `notice` ('migrated', 'changed') makes the next
  // start show the code.
  function assignCode(notice) {
    const newCode = newCloudCode();
    storage.setItem(CODE, newCode);
    storage.removeItem(STATE);
    forgetSent();
    if (notice) storage.setItem(NOTICE, notice);
    return newCode;
  }
  // Players who used the old backups get a code once, shown to them at the next start.
  function migrate() {
    if (optedIn() && !code()) assignCode('migrated');
    return code();
  }
  // POSTs one /backup/ operation to the rooms Worker (its address read once from multiplayer-config.json).
  async function post(op, body) {
    if (!base) {
      const config = await request('multiplayer-config.json', { signal: AbortSignal.timeout(CONFIG_TIMEOUT_MS) }).then(
        response => {
          if (!response.ok) throw Error('Cloud save is unavailable right now.');
          return response.json();
        }
      );
      base = config.signalingUrl.replace(/\/$/, '') + '/backup/';
    }
    // text/plain keeps these simple CORS requests (no OPTIONS preflight); the Worker reads the raw body.
    return request(base + op, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(op === 'save' || op === 'load' ? TRANSFER_TIMEOUT_MS : REQUEST_TIMEOUT_MS)
    });
  }
  // Deletes the old unencrypted backup on the Worker, then its local identity.
  async function forgetLegacy() {
    const old = legacy();
    if (!old) return;
    const response = await post('forget', { code: old.code, token: old.token });
    if (response.ok || response.status === 404) storage.removeItem(LEGACY);
  }
  const GAP = 60000; // at most one cloud upload a minute (user, 2026-12-08)
  // Queues the next upload in `delay` ms, unless one is queued, cloud save is off or a sync choice is still open.
  function schedule(delay = GAP) {
    if (!enabled || !optedIn() || closed || !latest || timer !== null || decision) return;
    timer = setTimer(() => {
      timer = null;
      void flush();
    }, delay);
  }
  // The backup object: the save files, the EXTRAS items (each must parse as JSON), the game version and the platform.
  function collect(text = latest) {
    const extras = {};
    for (const key of EXTRAS) {
      const value = storage.getItem(key);
      if (value !== null) {
        JSON.parse(value);
        extras[key] = value;
      }
    }
    return { schema: 1, files: backupFiles(JSON.parse(text)), extras, version, platform: platform() };
  }
  // Records that this device and the cloud agree on save `hash`.
  function markSynced(current, hash, savedAt) {
    storage.setItem(SENT, JSON.stringify({ code: current, hash }));
    storage.removeItem(PENDING);
    if (savedAt) storage.setItem(STATE, JSON.stringify({ updatedAt: savedAt }));
  }
  // Out of sync (2026-12-01): one load at the start compares this device's save with the cloud save by content (the same
  // fingerprint uploads use). SENT is the save both last agreed on. Same content: nothing to do. Only this device changed
  // since: upload as before. Only the cloud changed (another device saved): download. Both changed, or no common point:
  // ask. Offline, a server error or the day's limit: no answer yet, so uploads wait and the next upload tries again.
  async function runCheck(source) {
    if (!enabled || !optedIn() || !code()) {
      checked = true;
      return { action: 'none' };
    }
    if (!online() || quotaPausedUntil('backup', { storage, now: now() })) return { action: 'offline' };
    const current = code(),
      { id, auth } = await cloudKeys(current),
      response = await post('load', { id, auth });
    // Nothing uploaded for this code yet: the first upload creates it.
    if (response.status === 404) {
      checked = true;
      return { action: 'none' };
    }
    if (!response.ok) return { action: 'offline' };
    const { savedAt, blob } = await response.json();
    let cloud;
    // A cloud save this code cannot open is no progress to keep: the next upload replaces it.
    try {
      cloud = await openSave(current, blob);
      validateRecovery({ format: 'ygo-device-recovery-v1', backup: cloud });
    } catch {
      checked = true;
      return { action: 'none' };
    }
    const text = source ? await source() : latest;
    let files = null;
    try {
      files = JSON.parse(text || 'null');
    } catch {}
    // This device has nothing worth keeping yet (a fresh or reset save): nothing uploads, nothing is asked. The first upload
    // worth making checks again.
    if (!files || typeof files !== 'object' || !worthSaving(files)) return { action: 'none' };
    const local = collect(text),
      localHash = await digest(backupFingerprint(local)),
      cloudHash = await digest(backupFingerprint(cloud));
    if (code() !== current || !optedIn()) return { action: 'offline' };
    const agreed = sent(),
      synced = agreed?.code === current ? agreed.hash : null,
      pending = readJSON(PENDING),
      at = Number(savedAt) || 0;
    if (localHash === cloudHash) {
      markSynced(current, cloudHash, at);
      checked = true;
      return { action: 'same' };
    }
    if (cloudHash === synced || (pending?.code === current && pending.hash === cloudHash)) {
      markSynced(current, cloudHash, at);
      checked = true;
      return { action: 'upload' };
    }
    return {
      action: localHash === synced ? 'download' : 'ask',
      code: current,
      savedAt: at,
      blob,
      cloudHash,
      local,
      recovery: { format: 'ygo-device-recovery-v1', backup: cloud },
      cloud: { ...syncSummary(cloud), savedAt: at },
      device: { ...syncSummary(local), savedAt: Number(storage.getItem(LOCAL_AT)) || 0 }
    };
  }
  // One check at a time; a found difference is kept (and nothing uploads) until resolveSync. source: reads this device's
  // save when the check runs before the game has queued it (boot).
  function syncCheck(source) {
    if (checked) return Promise.resolve({ action: 'none' });
    if (decision) return Promise.resolve(decision);
    if (!checking)
      checking = runCheck(source)
        .catch(() => ({ action: 'offline' }))
        .then(found => {
          checking = null;
          if (found.action === 'download' || found.action === 'ask') {
            decision = found;
            clearTimer(timer);
            timer = null;
            try {
              onSync?.(found);
            } catch {}
          }
          return found;
        });
    return checking;
  }
  // The replaced save stays on this device, encrypted with its code (a cloud copy as downloaded, this device's sealed).
  // One copy, the newest (pruneReplacedSave): a write refused for space is tried once more without the older copy, then
  // dropped. It never throws, so the choice and the real save go on either way.
  async function keepReplaced(side, found) {
    let text;
    try {
      const blob = side === 'cloud' ? found.blob : await sealSave(found.code, found.local);
      text = JSON.stringify({
        side,
        at: now(),
        savedAt: side === 'cloud' ? found.savedAt : found.device.savedAt,
        code: found.code,
        blob
      });
    } catch (error) {
      console.warn('Cloud save: replaced save not kept:', error.message);
      return;
    }
    try {
      storage.setItem(REPLACED, text);
      storage.removeItem(REPLACED_SEEN);
    } catch (error) {
      dropReplacedSave(storage);
      try {
        storage.setItem(REPLACED, text);
      } catch {
        dropReplacedSave(storage);
        console.warn('Cloud save: replaced save not kept:', error.message);
      }
    }
  }
  // hidden: the page is going away (Discord 2026-12-08, Stylish Alastor): upload even though it is no longer visible. An
  // upload already on its way is returned, so a caller can wait for it.
  async function flush(hidden = false) {
    if (busy) return uploading;
    if (!enabled || !optedIn() || closed || !latest || decision) return;
    const paused = quotaPausedUntil('backup', { storage, now: now() });
    if (paused) {
      schedule(Math.min(paused - now(), MAX_PAUSE_WAIT_MS));
      return;
    }
    if (!online() || (!hidden && !visible()) || !uploadGuard()) {
      schedule(RETRY_MS);
      return;
    }
    const elapsed = now() - last;
    if (last && elapsed < GAP) {
      schedule(GAP - elapsed);
      return;
    }
    busy = true;
    return (uploading = upload());
  }
  // One upload: waits for the session's sync check, skips a save the cloud already has, encrypts and sends it, then
  // schedules the next try (back-off after failures, SERVER_GAP after a rate limit, otherwise a minute).
  async function upload() {
    const queued = latest;
    try {
      const backup = collect();
      if (!worthSaving(backup.files)) return;
      if (!checked) {
        await syncCheck();
        if (!checked) return;
      }
      const text = JSON.stringify(backup),
        current = migrate(),
        hash = await digest(backupFingerprint(backup)),
        previous = sent();
      if (previous?.code === current && previous.hash === hash) {
        if (latest === queued) latest = null;
        return;
      }
      if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw Error('Backup too large');
      const { id, auth } = await cloudKeys(current),
        blob = await sealSave(current, backup);
      if (!optedIn() || closed || !uploadGuard() || code() !== current || decision) return;
      last = now();
      storage.setItem(PENDING, JSON.stringify({ code: current, hash }));
      const response = await post('save', { id, auth, blob });
      // Another save already uses this code (about a one-in-a-quadrillion chance): pick a new one and show it.
      if (response.status === 409) {
        assignCode('changed');
        throw Error('Code in use');
      }
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        if (retryLater(response.status, detail)) {
          rateLimited = true;
          return;
        }
        if (quotaExhausted(response.status, detail?.error, detail)) pauseForQuota('backup', { storage, now: now() });
        throw Error('Backup unavailable');
      }
      const result = await response.json();
      clearQuotaPause('backup', { storage });
      storage.setItem(SENT, JSON.stringify({ code: current, hash }));
      storage.removeItem(PENDING);
      if (latest === queued) latest = null;
      failures = 0;
      lastError = '';
      storage.setItem(STATE, JSON.stringify({ updatedAt: result.updatedAt }));
      await forgetLegacy().catch(() => {});
    } catch (error) {
      failures++;
      lastError = error.message;
    } finally {
      busy = false;
      if (!closed)
        schedule(
          rateLimited ? SERVER_GAP : failures ? Math.min(MAX_BACKOFF_MS, RETRY_MS * 2 ** Math.min(failures, 4)) : GAP
        );
      rateLimited = false;
    }
  }
  // The last sync state ({ updatedAt }), or {}.
  const state = () => {
    try {
      return JSON.parse(storage.getItem(STATE) || '{}');
    } catch {
      return {};
    }
  };
  return {
    isEnabled: optedIn,
    // Turning cloud save on creates this device's code (kept if it is turned off and on again).
    // Turning it back on (with the code kept) compares again before the first upload.
    setEnabled(value) {
      storage.setItem(OPT_IN, value ? 'true' : 'false');
      if (value) {
        checked = false;
        return code() || assignCode('');
      }
      latest = null;
      clearTimer(timer);
      timer = null;
      return code();
    },
    code,
    migrate,
    syncCheck,
    // handler(found) runs once when the saves differ: found.action 'download' (only the cloud changed) or 'ask'.
    setSyncHandler(handler) {
      onSync = handler;
    },
    // choice 'cloud': apply(found) replaces this device's save, which stays on the device as the replaced save. choice
    // 'device': this device's save is uploaded over the cloud save, whose copy stays on the device.
    async resolveSync(choice, apply) {
      const found = decision;
      if (!found || (choice !== 'cloud' && choice !== 'device')) return false;
      await keepReplaced(choice === 'cloud' ? 'device' : 'cloud', found);
      // The save queued before the choice is the replaced one: it must never go up after the download.
      if (choice === 'cloud') {
        if (apply) await apply(found);
        markSynced(found.code, found.cloudHash, found.savedAt);
        latest = null;
        clearTimer(timer);
        timer = null;
        decision = null;
        checked = true;
        return true;
      }
      storage.removeItem(PENDING);
      forgetSent();
      decision = null;
      checked = true;
      clearTimer(timer);
      timer = null;
      last = 0;
      schedule(SOON_MS);
      return true;
    },
    syncPending() {
      return decision;
    },
    replaced: replacedInfo,
    async openReplaced() {
      const copy = pruneReplacedSave(storage, now());
      if (!copy) throw Error('No replaced save is kept on this device.');
      const backup = await openSave(copy.code, copy.blob),
        recovery = { format: 'ygo-device-recovery-v1', backup };
      validateRecovery(recovery);
      return {
        code: copy.code,
        savedAt: Number(copy.savedAt) || Number(copy.at) || 0,
        recovery,
        summary: saveSummary(backup),
        replaced: true
      };
    },
    notice() {
      return optedIn() && code() ? storage.getItem(NOTICE) || '' : '';
    },
    clearNotice() {
      storage.removeItem(NOTICE);
    },
    setUploadGuard(guard) {
      uploadGuard = guard;
    },
    // Every local save queues an upload since Discord 2026-12-08 (Stylish Alastor; before, only finished duels did): a
    // change goes up 2 seconds after the session's first upload chance, then at most once every 60 seconds (user,
    // 2026-12-08; was 30), and only when the save's content differs from the last upload. While an upload is already
    // waiting, the save is not parsed again.
    queue(text) {
      if (!optedIn()) return;
      if (latest === null && !worthSaving(JSON.parse(text))) return;
      latest = text;
      schedule(last ? GAP : FIRST_UPLOAD_MS);
    },
    wake() {
      clearTimer(timer);
      timer = null;
      schedule(SOON_MS);
    },
    flush,
    // A finished duel uploads at once (user, 2026-11-11 for won runs; every duel since 2026-11-29): no waiting for the
    // timer or the gap between uploads, so the result is in the cloud even if the player goes straight on or closes the
    // game. A failed try keeps the usual retries.
    // The server refuses a second save of one code within 20 seconds, so a duel that ends sooner after the last upload
    // waits out that gap instead (Discord 2026-11-30).
    saveNow() {
      clearTimer(timer);
      timer = null;
      const gap = last ? SERVER_GAP - (now() - last) : 0;
      if (gap > 0) {
        if (enabled && !closed)
          timer = setTimer(() => {
            timer = null;
            last = 0;
            void flush();
          }, gap);
        return Promise.resolve();
      }
      last = 0;
      return flush();
    },
    // "Your progress is saved. Close this tab" (Discord 2026-12-08, Stylish Alastor on iOS Safari, where the browser later
    // deleted itch.io's local data: his cloud save was 3 duels behind). Uploads what is waiting now, waiting out the server's
    // 20-second gap if needed, and says whether the cloud copy matches this device afterwards: {enabled, ok, error}.
    async uploadNow() {
      if (!enabled || !optedIn()) return { enabled: false, ok: false, error: '' };
      await uploading;
      clearTimer(timer);
      timer = null;
      const gap = last ? SERVER_GAP - (now() - last) : 0;
      if (gap > 0 && latest) await new Promise(resolve => setTimer(resolve, gap));
      if (latest) {
        last = 0;
        await flush(true);
      }
      return { enabled: true, ok: !latest && !lastError && !decision, error: lastError };
    },
    // The page is being hidden or closed (iOS gives a few seconds): a waiting change goes up now if the server's gap allows.
    // Nothing is sent when nothing changed, so switching apps does not add requests.
    pageHidden() {
      if (!latest || busy || decision) return;
      const gap = last ? SERVER_GAP - (now() - last) : 0;
      if (gap > 0) {
        clearTimer(timer);
        timer = null;
        schedule(gap);
        return;
      }
      clearTimer(timer);
      timer = null;
      last = 0;
      void flush(true);
    },
    status() {
      return {
        code: optedIn() ? code() : null,
        updatedAt: state().updatedAt,
        error: lastError,
        replaced: replacedInfo()
      };
    },
    // Download and decrypt the save for a code; nothing on this device changes until the player confirms.
    async fetchSave(text) {
      const normal = normalizeCloudCode(text);
      if (!normal) throw Error('Enter your 10-character cloud save code, like K7QXM-4TB9R.');
      const { id, auth } = await cloudKeys(normal);
      const response = await post('load', { id, auth });
      // This device's own code with nothing uploaded yet (Knightbloo, 2026-11-28): say so, and upload now.
      if (response.status === 404 && optedIn() && normal === code()) {
        clearTimer(timer);
        timer = null;
        schedule(SOON_MS);
        throw Error(NOT_UPLOADED);
      }
      if (response.status === 404) throw Error('No cloud save matches this code. Check it and try again.');
      if (!response.ok) throw Error('Cloud save is unavailable right now. Try again later.');
      const { savedAt, blob } = await response.json(),
        backup = await openSave(normal, blob),
        recovery = { format: 'ygo-device-recovery-v1', backup };
      validateRecovery(recovery);
      return {
        code: normal,
        savedAt,
        recovery,
        summary: saveSummary(backup),
        hash: await digest(backupFingerprint(backup))
      };
    },
    // After a restore this device keeps backing up to the same code. found (fetchSave's result): the restored save is the
    // point both sides agree on, so the next start does not ask which save to keep.
    adopt(text, found) {
      const normal = normalizeCloudCode(text);
      if (!normal) throw Error('Invalid cloud save code.');
      storage.setItem(CODE, normal);
      storage.setItem(OPT_IN, 'true');
      storage.removeItem(NOTICE);
      storage.removeItem(STATE);
      forgetSent();
      if (found?.hash) markSynced(normal, found.hash, Number(found.savedAt) || 0);
    },
    async deleteCloud() {
      const current = code();
      if (!current) return false;
      const { id, auth } = await cloudKeys(current),
        response = await post('delete', { id, auth });
      if (!response.ok && response.status !== 404) throw Error('Cloud save is unavailable right now. Try again later.');
      storage.setItem(OPT_IN, 'false');
      storage.removeItem(CODE);
      storage.removeItem(STATE);
      storage.removeItem(NOTICE);
      forgetSent();
      latest = null;
      clearTimer(timer);
      timer = null;
      return true;
    },
    resume() {
      closed = false;
      schedule(FIRST_UPLOAD_MS);
    },
    destroy() {
      closed = true;
      clearTimer(timer);
      timer = null;
    }
  };
}
// The one client the game uses.
export const deviceBackup = createBackupClient();
window.addEventListener('online', () => deviceBackup.wake());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) deviceBackup.wake();
  else deviceBackup.pageHidden();
});
window.addEventListener('pagehide', () => deviceBackup.pageHidden());

// Players' own save files (2026-11-14): the browser's "Export save" backup is a plain map of save files. It is wrapped
// as a recovery that leaves this device's stats alone; recovery files (admin ones too) pass through unchanged.
export function recoveryFromFile(value) {
  if (value?.format) return value;
  if (!value || typeof value !== 'object' || Array.isArray(value) || !value['profile.json'])
    throw Error('Choose a save file exported from the game.');
  return { format: 'ygo-device-recovery-v1', keepExtras: true, backup: { schema: 1, files: value, extras: {} } };
}
// Imports a recovery: writes its save files (keeping this device's own device-sync.json link) and, unless keepExtras,
// its extra items. On failure the previous save and items are put back.
export async function restoreRecovery(value, { loadSave, storeSave, storage = localStorage }) {
  // The current save is read only to put it back if the import fails: an unreadable one must not block the import
  // (v0.2.44 web: an empty save made this throw "This backup is empty.", so Settings › Devices & App imports failed).
  const { files, extras } = validateRecovery(value),
    before = await Promise.resolve()
      .then(loadSave)
      .catch(() => null),
    previous = Object.fromEntries(EXTRAS.map(key => [key, storage.getItem(key)]));
  try {
    if (!value.keepExtras)
      for (const key of EXTRAS) {
        if (key in extras) storage.setItem(key, extras[key]);
        else if (key !== DUEL_BETS_SAVE) storage.removeItem(key);
      }
    let own = null;
    try {
      own = before && JSON.parse(before)['device-sync.json'];
    } catch {}
    const restored = { ...files };
    delete restored['device-sync.json'];
    if (own) restored['device-sync.json'] = own;
    await storeSave(JSON.stringify(restored));
  } catch (error) {
    for (const [key, text] of Object.entries(previous)) {
      try {
        if (text === null) storage.removeItem(key);
        else storage.setItem(key, text);
      } catch {}
    }
    if (before !== null)
      try {
        await storeSave(before);
      } catch {}
    throw error;
  }
}
