import { replayVersion } from "../generated/replay-version.js";
import {
  quotaExhausted,
  retryLater,
  pauseForQuota,
  quotaPausedUntil,
  clearQuotaPause,
} from "../core/quota-pause.js";
const SERVER_GAP = 21000;
const OPT_IN = "ygo-cloud-saves-enabled";
export function hasEarnedUnlock(profile) {
  return (
    (profile.unlocked || []).some(
      (id) => Number(id) !== 0 && Number(id) !== 1,
    ) ||
    Object.values(profile.character_levels || {}).some(
      (level) => Number(level) >= 0,
    ) ||
    [
      "gallery_unlocked",
      "relicless_unlocked",
      "cpu_viewer_unlocked",
      "shadow_betting_unlocked",
    ].some((k) => profile[k] === true)
  );
}
// LEGACY is the pre-v0.2.10 unencrypted backup identity; it is only read to delete that backup after migrating.
// Shadow Betting's save (idle-bets-model.js SAVE_KEY) rides along in the cloud save (user, 2026-11-29). A backup without it
// leaves this device's minigame progress alone when restored.
const LEGACY = "ygo-device-backup-v1",
  DUEL_BETS_SAVE = "ygo-duel-bets-v1",
  EXTRAS = ["ygo-global-stats-v1", "cpu-deck-suggestions-v1", DUEL_BETS_SAVE];
export const NOT_UPLOADED =
  "This is this device's own code, and its save has not reached the cloud yet. Stay online for a minute, then try again.";
const CODE = "ygo-cloud-save-code-v1",
  STATE = "ygo-cloud-save-state-v1",
  NOTICE = "ygo-cloud-save-code-notice",
  SENT = "ygo-cloud-save-sent-v1";
// Two devices on one code (NickDemon, Discord 2026-12-01): PENDING is the save being uploaded (so a reply lost on the way
// still counts as this device's), REPLACED the encrypted copy of the save a sync choice replaced, LOCAL_AT when this
// device's save last changed (mobile.js persist).
const PENDING = "ygo-cloud-save-pending-v1",
  REPLACED = "ygo-cloud-save-replaced-v1",
  LOCAL_AT = "ygo-save-changed-at";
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
const REPLACED_SEEN = "ygo-cloud-save-replaced-seen-v1";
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
    let r = null;
    try {
      r = JSON.parse(raw);
    } catch {}
    if (!r?.blob) {
      dropReplacedSave(storage);
      return null;
    }
    let at = Number(r.at) || 0;
    // No time of its own (or one in the future from a wrong clock): count from the first start that saw it.
    if (!(at > 0 && at <= now + 86400000)) {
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
    return { ...r, at };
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
// What decides whether a save is worth re-sending (2026-11-11): the save files and extras, minus the play-time
// counter that ticks every minute. Kept on the device, so restarting the app does not force an upload.
export function backupFingerprint(backup) {
  const extras = { ...backup.extras };
  if (extras["ygo-global-stats-v1"]) {
    try {
      const v = JSON.parse(extras["ygo-global-stats-v1"]);
      if (v?.counts) {
        const { seconds, ...counts } = v.counts;
        const { playUntil, ...rest } = v;
        extras["ygo-global-stats-v1"] = JSON.stringify({ ...rest, counts });
      }
    } catch {}
  }
  return JSON.stringify({ files: backup.files, extras });
}
// .bak files are last-known-good copies the game only reads when a save file is damaged; a restore writes fresh
// files and the game makes new .bak copies on its next save, so they are not uploaded (about half the size).
// The device link (device-sync.json) belongs to this device: a backup restored elsewhere must not move that device to this
// one's link, or unlink it (Sir Renity, 2026-11-26).
export const backupFiles = (files) =>
  Object.fromEntries(
    Object.entries(files).filter(
      ([name]) => !name.endsWith(".bak") && name !== "device-sync.json",
    ),
  );

// Cloud save code (2026-10-29): 10 characters without look-alikes (no 0/O, 1/I/L), shown as K7QXM-4TB9R.
// PBKDF2 turns it into an AES-GCM key, a lookup id and a write password. The save is encrypted on the device,
// so the server only ever holds the id, a hash of the password and ciphertext.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789",
  SALT = "ygo-rogue-cloud-save-v1",
  ROUNDS = 200000;
// Modded play (user, 2026-12-12: "make cloud saves work when modded too (but only if modded with the ingame modloader)
// mark them somehow though and make sure they don't break the non modded save file"): a save played with mods from the
// game's Mods window goes to its own cloud copy of the same code, a "slot" ("mods:normal" for the normal save with mods,
// "mods:<mod ids>" for mods on their own save). The slot joins the key stretching, so it has its own id, password and key:
// the server sees one more unrelated save, and a modded save can never overwrite or be read as the normal cloud save.
// The normal save has no slot ('') and the same keys as before.
export function newCloudCode(
  random = (n) => crypto.getRandomValues(new Uint8Array(n)),
) {
  let out = "";
  while (out.length < 10)
    for (const b of random(16))
      if (b < 248 && out.length < 10) out += ALPHABET[b % 31];
  return out.slice(0, 5) + "-" + out.slice(5);
}
export function normalizeCloudCode(text) {
  const raw = String(text ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return raw.length === 10 && [...raw].every((c) => ALPHABET.includes(c))
    ? raw.slice(0, 5) + "-" + raw.slice(5)
    : null;
}
const hexOf = (bytes) =>
  [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const toBase64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (text) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const pipe = async (bytes, stream) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(stream),
    ).arrayBuffer(),
  );
// Key stretching runs once per code per session (about a tenth of a second on a phone).
const keyCache = new Map();
export function cloudKeys(code, slot = "") {
  const normal = normalizeCloudCode(code);
  if (!normal)
    return Promise.reject(
      Error("Enter your 10-character cloud save code, like K7QXM-4TB9R."),
    );
  const cached = slot ? normal + "|" + slot : normal;
  if (!keyCache.has(cached))
    keyCache.set(
      cached,
      (async () => {
        const base = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode(normal.replace("-", "")),
          "PBKDF2",
          false,
          ["deriveBits"],
        );
        const bits = new Uint8Array(
          await crypto.subtle.deriveBits(
            {
              name: "PBKDF2",
              hash: "SHA-256",
              salt: new TextEncoder().encode(slot ? SALT + "|" + slot : SALT),
              iterations: ROUNDS,
            },
            base,
            768,
          ),
        );
        return {
          key: await crypto.subtle.importKey(
            "raw",
            bits.slice(0, 32),
            "AES-GCM",
            false,
            ["encrypt", "decrypt"],
          ),
          id: hexOf(bits.slice(32, 64)),
          auth: hexOf(bits.slice(64, 96)),
        };
      })().catch((error) => {
        keyCache.delete(cached);
        throw error;
      }),
    );
  return keyCache.get(cached);
}
export async function sealSave(code, backup, slot = "") {
  const { key } = await cloudKeys(code, slot);
  let data = new TextEncoder().encode(JSON.stringify(backup)),
    flag = "n";
  if (typeof CompressionStream === "function") {
    data = await pipe(data, new CompressionStream("gzip"));
    flag = "g";
  }
  const iv = crypto.getRandomValues(new Uint8Array(12)),
    sealed = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data),
    );
  return `ygo1${flag}.${toBase64(iv)}.${toBase64(sealed)}`;
}
export async function openSave(code, blob, slot = "") {
  const m = /^ygo1([gn])\.([A-Za-z0-9+/]+=*)\.([A-Za-z0-9+/]+=*)$/.exec(
    blob || "",
  );
  if (!m) throw Error("This cloud save could not be read.");
  const { key } = await cloudKeys(code, slot);
  let data;
  try {
    data = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromBase64(m[2]) },
        key,
        fromBase64(m[3]),
      ),
    );
  } catch {
    throw Error("This code does not open that cloud save.");
  }
  if (m[1] === "g") {
    if (typeof DecompressionStream !== "function")
      throw Error(
        "This browser is too old to open this cloud save. Try another browser.",
      );
    data = await pipe(data, new DecompressionStream("gzip"));
  }
  return JSON.parse(new TextDecoder().decode(data));
}
const unwrap = (text) => {
  try {
    const v = JSON.parse(text || "{}");
    return v?.payload || v || {};
  } catch {
    return {};
  }
};
// What the restore window shows before replacing this device's progress.
// modded: the mods' names when the save was played with mods (backup.modded, written by collect), else null.
export const moddedNames = (backup) =>
  Array.isArray(backup?.modded?.mods)
    ? backup.modded.mods
        .map((m) => String(m?.name || "").slice(0, 60))
        .filter(Boolean)
        .slice(0, 20)
    : null;
export function saveSummary(backup) {
  const p = unwrap(backup?.files?.["profile.json"]);
  return {
    wins: Number(p.wins) || 0,
    runs: Number(p.runs) || 0,
    characters: (p.unlocked || []).length,
    inRun: "run.json" in (backup?.files || {}),
    modded: moddedNames(backup),
  };
}
// What the "saves are different" window shows for each side: unlocked duelists, achievements, wins, Shadow Betting coins.
export function syncSummary(backup) {
  const p = unwrap(backup?.files?.["profile.json"]),
    a = p.achievements;
  let bets = null;
  try {
    bets = JSON.parse(backup?.extras?.[DUEL_BETS_SAVE] || "null");
  } catch {}
  return {
    ...saveSummary(backup),
    achievements: Array.isArray(a)
      ? a.length
      : a && typeof a === "object"
        ? Object.keys(a).length
        : 0,
    coins: Number.isFinite(Number(bets?.coins)) ? Number(bets.coins) : null,
    platform: String(backup?.platform || ""),
  };
}
// Anything a player would miss: an unlock, a finished run or a run in progress.
const worthSaving = (files) =>
  !!files["profile.json"] &&
  ("run.json" in files ||
    hasEarnedUnlock(unwrap(files["profile.json"])) ||
    Number(unwrap(files["profile.json"]).runs) > 0);

export function validateRecovery(value) {
  if (value?.format !== "ygo-device-recovery-v1" || value.backup?.schema !== 1)
    throw Error("Choose a save file exported from the game.");
  const { files, extras } = value.backup;
  if (
    !files ||
    typeof files !== "object" ||
    Array.isArray(files) ||
    !files["profile.json"] ||
    Object.keys(files).length > 100
  )
    throw Error("Missing progress in recovery file.");
  for (const [name, text] of Object.entries(files)) {
    if (!/^[\w-]+\.(json|bak)$/.test(name) || typeof text !== "string")
      throw Error("Invalid save file.");
    const v = JSON.parse(text);
    if (!v || typeof v !== "object") throw Error("Invalid saved progress.");
  }
  if (!extras || typeof extras !== "object" || Array.isArray(extras))
    throw Error("Invalid recovery extras.");
  for (const [key, text] of Object.entries(extras)) {
    if (!EXTRAS.includes(key) || typeof text !== "string")
      throw Error("Invalid recovery extras.");
    JSON.parse(text);
  }
  return { files, extras };
}
// A modded save's recovery keeps this device's extras (global stats, CPU suggestions, Shadow Betting): they are the
// device's, not the mod's.
const recoveryOf = (backup) => ({
  format: "ygo-device-recovery-v1",
  backup,
  ...(backup?.modded ? { keepExtras: true } : {}),
});
export function createBackupClient({
  storage = localStorage,
  online = () => navigator.onLine,
  visible = () => !document.hidden,
  request = fetch,
  version = replayVersion,
  platform = () =>
    window.ShadowDesktop?.platform === "linux"
      ? "Linux app"
      : window.ShadowDesktop
        ? "Windows app"
        : window.ShadowNative
          ? "Android"
          : navigator.standalone
            ? "Home Screen"
            : "Web",
  enabled = !/^(localhost|127\.0\.0\.1)$/.test(location.hostname),
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let uploadGuard = () => true,
    slotInfo = () => null;
  const optedIn = () => storage.getItem(OPT_IN) === "true";
  // The cloud copy this play uses (see SALT above): '' for the normal save, else the mods' slot. Its records on this device
  // (what was last sent, what is being sent, when it was last saved) are its own.
  const slot = () => {
    const s = slotInfo();
    return s && typeof s.key === "string" ? s.key : "";
  };
  const own = (key) => (slot() ? key + ":" + slot() : key);
  let latest = null,
    timer = null,
    busy = false,
    closed = false,
    last = 0,
    failures = 0,
    base,
    lastError = "",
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
  const sent = () => {
    try {
      return JSON.parse(storage.getItem(own(SENT)) || "null");
    } catch {
      return null;
    }
  };
  const readJSON = (key) => {
    try {
      return JSON.parse(storage.getItem(key) || "null");
    } catch {
      return null;
    }
  };
  // The replaced save is offered back only in the play it came from (the normal save, or the same mods' save).
  const replacedInfo = () => {
    const r = pruneReplacedSave(storage, now());
    return r && (r.slot || "") === slot()
      ? { side: r.side, at: r.at, savedAt: Number(r.savedAt) || 0 }
      : null;
  };
  const forgetSent = () => storage.removeItem(own(SENT));
  const digest = async (text) =>
    hexOf(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
      ),
    );
  const code = () => normalizeCloudCode(storage.getItem(CODE));
  const legacy = () => {
    try {
      const v = JSON.parse(storage.getItem(LEGACY) || "null");
      return /^SB-[A-F0-9]{24}$/.test(v?.code || "") &&
        /^[a-f0-9]{64}$/.test(v?.token || "")
        ? v
        : null;
    } catch {
      return null;
    }
  };
  function assignCode(notice) {
    const c = newCloudCode();
    storage.setItem(CODE, c);
    storage.removeItem(own(STATE));
    forgetSent();
    if (notice) storage.setItem(NOTICE, notice);
    return c;
  }
  // Players who used the old backups get a code once, shown to them at the next start.
  function migrate() {
    if (optedIn() && !code()) assignCode("migrated");
    return code();
  }
  async function post(op, body) {
    if (!base) {
      const config = await request("multiplayer-config.json", {
        signal: AbortSignal.timeout(10000),
      }).then((r) => {
        if (!r.ok) throw Error("Cloud save is unavailable right now.");
        return r.json();
      });
      base = config.signalingUrl.replace(/\/$/, "") + "/backup/";
    }
    // text/plain keeps these simple CORS requests (no OPTIONS preflight); the Worker reads the raw body.
    return request(base + op, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(
        op === "save" || op === "load" ? 30000 : 15000,
      ),
    });
  }
  async function forgetLegacy() {
    const old = legacy();
    if (!old) return;
    const r = await post("forget", { code: old.code, token: old.token });
    if (r.ok || r.status === 404) storage.removeItem(LEGACY);
  }
  const GAP = 60000; // at most one cloud upload a minute (user, 2026-12-08)
  function schedule(delay = GAP) {
    if (
      !enabled ||
      !optedIn() ||
      closed ||
      !latest ||
      timer !== null ||
      decision
    )
      return;
    timer = setTimer(() => {
      timer = null;
      void flush();
    }, delay);
  }
  // A modded save is marked with its mods (name and version) and which save they play on; it carries no extras.
  function collect(text = latest) {
    const info = slot() ? slotInfo() : null,
      extras = {};
    if (!info)
      for (const k of EXTRAS) {
        const v = storage.getItem(k);
        if (v !== null) {
          JSON.parse(v);
          extras[k] = v;
        }
      }
    const backup = {
      schema: 1,
      files: backupFiles(JSON.parse(text)),
      extras,
      version,
      platform: platform(),
    };
    if (info)
      backup.modded = {
        save: info.own ? "own" : "normal",
        mods: (info.mods || []).map((m) => ({
          name: String(m?.name || ""),
          version: String(m?.version || ""),
        })),
      };
    return backup;
  }
  function markSynced(current, hash, savedAt) {
    storage.setItem(own(SENT), JSON.stringify({ code: current, hash }));
    storage.removeItem(own(PENDING));
    if (savedAt)
      storage.setItem(own(STATE), JSON.stringify({ updatedAt: savedAt }));
  }
  // Out of sync (2026-12-01): one load at the start compares this device's save with the cloud save by content (the same
  // fingerprint uploads use). SENT is the save both last agreed on. Same content: nothing to do. Only this device changed
  // since: upload as before. Only the cloud changed (another device saved): download. Both changed, or no common point:
  // ask. Offline, a server error or the day's limit: no answer yet, so uploads wait and the next upload tries again.
  async function runCheck(source) {
    if (!enabled || !optedIn() || !code()) {
      checked = true;
      return { action: "none" };
    }
    if (!online() || quotaPausedUntil("backup", { storage, now: now() }))
      return { action: "offline" };
    const current = code(),
      { id, auth } = await cloudKeys(current, slot()),
      r = await post("load", { id, auth });
    // Nothing uploaded for this code yet: the first upload creates it.
    if (r.status === 404) {
      checked = true;
      return { action: "none" };
    }
    if (!r.ok) return { action: "offline" };
    const { savedAt, blob } = await r.json();
    let cloud;
    // A cloud save this code cannot open is no progress to keep: the next upload replaces it.
    try {
      cloud = await openSave(current, blob, slot());
      validateRecovery({ format: "ygo-device-recovery-v1", backup: cloud });
    } catch {
      checked = true;
      return { action: "none" };
    }
    const text = source ? await source() : latest;
    let files = null;
    try {
      files = JSON.parse(text || "null");
    } catch {}
    // This device has nothing worth keeping yet (a fresh or reset save): nothing uploads, nothing is asked. The first upload
    // worth making checks again.
    if (!files || typeof files !== "object" || !worthSaving(files))
      return { action: "none" };
    const local = collect(text),
      localHash = await digest(backupFingerprint(local)),
      cloudHash = await digest(backupFingerprint(cloud));
    if (code() !== current || !optedIn()) return { action: "offline" };
    const base = sent(),
      synced = base?.code === current ? base.hash : null,
      pending = readJSON(own(PENDING)),
      at = Number(savedAt) || 0;
    if (localHash === cloudHash) {
      markSynced(current, cloudHash, at);
      checked = true;
      return { action: "same" };
    }
    if (
      cloudHash === synced ||
      (pending?.code === current && pending.hash === cloudHash)
    ) {
      markSynced(current, cloudHash, at);
      checked = true;
      return { action: "upload" };
    }
    return {
      action: localHash === synced ? "download" : "ask",
      code: current,
      slot: slot(),
      savedAt: at,
      blob,
      cloudHash,
      local,
      recovery: recoveryOf(cloud),
      cloud: { ...syncSummary(cloud), savedAt: at },
      device: {
        ...syncSummary(local),
        savedAt: Number(storage.getItem(LOCAL_AT)) || 0,
      },
    };
  }
  // One check at a time; a found difference is kept (and nothing uploads) until resolveSync. source: reads this device's
  // save when the check runs before the game has queued it (boot).
  function syncCheck(source) {
    if (checked) return Promise.resolve({ action: "none" });
    if (decision) return Promise.resolve(decision);
    if (!checking)
      checking = runCheck(source)
        .catch(() => ({ action: "offline" }))
        .then((found) => {
          checking = null;
          if (found.action === "download" || found.action === "ask") {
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
      const blob =
        side === "cloud"
          ? found.blob
          : await sealSave(found.code, found.local, found.slot || "");
      text = JSON.stringify({
        side,
        at: now(),
        savedAt: side === "cloud" ? found.savedAt : found.device.savedAt,
        code: found.code,
        slot: found.slot || "",
        blob,
      });
    } catch (error) {
      console.warn("Cloud save: replaced save not kept:", error.message);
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
        console.warn("Cloud save: replaced save not kept:", error.message);
      }
    }
  }
  // hidden: the page is going away (Discord 2026-12-08, Stylish Alastor): upload even though it is no longer visible. An
  // upload already on its way is returned, so a caller can wait for it.
  async function flush(hidden = false) {
    if (busy) return uploading;
    if (!enabled || !optedIn() || closed || !latest || decision) return;
    const paused = quotaPausedUntil("backup", { storage, now: now() });
    if (paused) {
      schedule(Math.min(paused - now(), 3600000));
      return;
    }
    if (!online() || (!hidden && !visible()) || !uploadGuard()) {
      schedule(30000);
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
      if (new TextEncoder().encode(text).length > 15 * 1024 * 1024)
        throw Error("Backup too large");
      const { id, auth } = await cloudKeys(current, slot()),
        blob = await sealSave(current, backup, slot());
      if (
        !optedIn() ||
        closed ||
        !uploadGuard() ||
        code() !== current ||
        decision
      )
        return;
      last = now();
      storage.setItem(own(PENDING), JSON.stringify({ code: current, hash }));
      const r = await post("save", { id, auth, blob });
      // Another save already uses this code (about a one-in-a-quadrillion chance): pick a new one and show it.
      if (r.status === 409) {
        assignCode("changed");
        throw Error("Code in use");
      }
      if (!r.ok) {
        const detail = await r.json().catch(() => null);
        if (retryLater(r.status, detail)) {
          rateLimited = true;
          return;
        }
        if (quotaExhausted(r.status, detail?.error, detail))
          pauseForQuota("backup", { storage, now: now() });
        throw Error("Backup unavailable");
      }
      const result = await r.json();
      clearQuotaPause("backup", { storage });
      storage.setItem(own(SENT), JSON.stringify({ code: current, hash }));
      storage.removeItem(own(PENDING));
      if (latest === queued) latest = null;
      failures = 0;
      lastError = "";
      storage.setItem(
        own(STATE),
        JSON.stringify({ updatedAt: result.updatedAt }),
      );
      await forgetLegacy().catch(() => {});
    } catch (error) {
      failures++;
      lastError = error.message;
    } finally {
      busy = false;
      if (!closed)
        schedule(
          rateLimited
            ? SERVER_GAP
            : failures
              ? Math.min(300000, 30000 * 2 ** Math.min(failures, 4))
              : 60000,
        );
      rateLimited = false;
    }
  }
  const state = () => {
    try {
      return JSON.parse(storage.getItem(own(STATE)) || "{}");
    } catch {
      return {};
    }
  };
  return {
    isEnabled: optedIn,
    // Turning cloud save on creates this device's code (kept if it is turned off and on again).
    // Turning it back on (with the code kept) compares again before the first upload.
    setEnabled(value) {
      storage.setItem(OPT_IN, value ? "true" : "false");
      if (value) {
        checked = false;
        return code() || assignCode("");
      }
      latest = null;
      clearTimer(timer);
      timer = null;
      return code();
    },
    code,
    migrate,
    syncCheck,
    // fn(found) runs once when the saves differ: found.action 'download' (only the cloud changed) or 'ask'.
    setSyncHandler(fn) {
      onSync = fn;
    },
    // choice 'cloud': apply(found) replaces this device's save, which stays on the device as the replaced save. choice
    // 'device': this device's save is uploaded over the cloud save, whose copy stays on the device.
    async resolveSync(choice, apply) {
      const found = decision;
      if (!found || (choice !== "cloud" && choice !== "device")) return false;
      await keepReplaced(choice === "cloud" ? "device" : "cloud", found);
      // The save queued before the choice is the replaced one: it must never go up after the download.
      if (choice === "cloud") {
        if (apply) await apply(found);
        markSynced(found.code, found.cloudHash, found.savedAt);
        latest = null;
        clearTimer(timer);
        timer = null;
        decision = null;
        checked = true;
        return true;
      }
      storage.removeItem(own(PENDING));
      forgetSent();
      decision = null;
      checked = true;
      clearTimer(timer);
      timer = null;
      last = 0;
      schedule(1000);
      return true;
    },
    syncPending() {
      return decision;
    },
    replaced: replacedInfo,
    async openReplaced() {
      const r = pruneReplacedSave(storage, now());
      if (!r) throw Error("No replaced save is kept on this device.");
      if ((r.slot || "") !== slot())
        throw Error("No replaced save is kept on this device.");
      const backup = await openSave(r.code, r.blob, r.slot || ""),
        recovery = recoveryOf(backup);
      validateRecovery(recovery);
      return {
        code: r.code,
        savedAt: Number(r.savedAt) || Number(r.at) || 0,
        recovery,
        summary: saveSummary(backup),
        replaced: true,
      };
    },
    notice() {
      return optedIn() && code() ? storage.getItem(NOTICE) || "" : "";
    },
    clearNotice() {
      storage.removeItem(NOTICE);
    },
    setUploadGuard(fn) {
      uploadGuard = fn;
    },
    // fn() -> null for the normal save, or {key, own, mods:[{name, version}]} while mods from the Mods window are on
    // (mod-loader.js cloudSlot). Set once at the start, before the first check or upload.
    setSlot(fn) {
      slotInfo = typeof fn === "function" ? fn : () => null;
    },
    // Every local save queues an upload since Discord 2026-12-08 (Stylish Alastor; before, only finished duels did): a
    // change goes up 2 seconds after the session's first upload chance, then at most once every 60 seconds (user, 2026-12-08; was 30), and only when the
    // save's content differs from the last upload. While an upload is already waiting, the save is not parsed again.
    queue(text) {
      if (!optedIn()) return;
      if (latest === null && !worthSaving(JSON.parse(text))) return;
      latest = text;
      schedule(last ? GAP : 2000);
    },
    wake() {
      clearTimer(timer);
      timer = null;
      schedule(1000);
    },
    flush,
    // A finished duel uploads at once (user, 2026-11-11 for won runs; every duel since 2026-11-29): no waiting for the timer or the 30 seconds between uploads, so the
    // result is in the cloud even if the player goes straight on or closes the game. A failed try keeps the
    // usual retries.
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
      if (!enabled || !optedIn())
        return { enabled: false, ok: false, error: "" };
      await uploading;
      clearTimer(timer);
      timer = null;
      const gap = last ? SERVER_GAP - (now() - last) : 0;
      if (gap > 0 && latest) await new Promise((done) => setTimer(done, gap));
      if (latest) {
        last = 0;
        await flush(true);
      }
      return {
        enabled: true,
        ok: !latest && !lastError && !decision,
        error: lastError,
      };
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
        replaced: replacedInfo(),
        modded: slot()
          ? (slotInfo().mods || [])
              .map((m) => String(m?.name || ""))
              .filter(Boolean)
          : null,
      };
    },
    // Download and decrypt the save for a code; nothing on this device changes until the player confirms.
    async fetchSave(text) {
      const normal = normalizeCloudCode(text);
      if (!normal)
        throw Error(
          "Enter your 10-character cloud save code, like K7QXM-4TB9R.",
        );
      const { id, auth } = await cloudKeys(normal, slot());
      const r = await post("load", { id, auth });
      // This device's own code with nothing uploaded yet (Knightbloo, 2026-11-28): say so, and upload now.
      if (r.status === 404 && optedIn() && normal === code()) {
        clearTimer(timer);
        timer = null;
        schedule(1000);
        throw Error(NOT_UPLOADED);
      }
      if (r.status === 404 && slot())
        throw Error(
          "No modded cloud save matches this code with these mods. Your normal cloud save opens when you start the game without mods.",
        );
      if (r.status === 404)
        throw Error("No cloud save matches this code. Check it and try again.");
      if (!r.ok)
        throw Error("Cloud save is unavailable right now. Try again later.");
      const { savedAt, blob } = await r.json(),
        backup = await openSave(normal, blob, slot()),
        recovery = recoveryOf(backup);
      validateRecovery(recovery);
      return {
        code: normal,
        savedAt,
        recovery,
        summary: saveSummary(backup),
        hash: await digest(backupFingerprint(backup)),
      };
    },
    // After a restore this device keeps backing up to the same code. found (fetchSave's result): the restored save is the
    // point both sides agree on, so the next start does not ask which save to keep.
    adopt(text, found) {
      const normal = normalizeCloudCode(text);
      if (!normal) throw Error("Invalid cloud save code.");
      storage.setItem(CODE, normal);
      storage.setItem(OPT_IN, "true");
      storage.removeItem(NOTICE);
      storage.removeItem(own(STATE));
      forgetSent();
      if (found?.hash)
        markSynced(normal, found.hash, Number(found.savedAt) || 0);
    },
    async deleteCloud() {
      // Deleting removes the normal cloud save and, while mods are on, this mods' cloud copy too.
      const current = code();
      if (!current) return false;
      for (const s of [...new Set(["", slot()])]) {
        const { id, auth } = await cloudKeys(current, s),
          r = await post("delete", { id, auth });
        if (!r.ok && r.status !== 404)
          throw Error("Cloud save is unavailable right now. Try again later.");
      }
      storage.setItem(OPT_IN, "false");
      storage.removeItem(CODE);
      storage.removeItem(STATE);
      storage.removeItem(own(STATE));
      storage.removeItem(own(SENT));
      storage.removeItem(NOTICE);
      forgetSent();
      latest = null;
      clearTimer(timer);
      timer = null;
      return true;
    },
    resume() {
      closed = false;
      schedule(2000);
    },
    destroy() {
      closed = true;
      clearTimer(timer);
      timer = null;
    },
  };
}
export const deviceBackup = createBackupClient();
window.addEventListener("online", () => deviceBackup.wake());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) deviceBackup.wake();
  else deviceBackup.pageHidden();
});
window.addEventListener("pagehide", () => deviceBackup.pageHidden());

// Players' own save files (2026-11-14): the browser's "Export save" backup is a plain map of save files. It is wrapped
// as a recovery that leaves this device's stats alone; admin recovery files pass through unchanged.
export function recoveryFromFile(value) {
  if (value?.format) return value;
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !value["profile.json"]
  )
    throw Error("Choose a save file exported from the game.");
  return {
    format: "ygo-device-recovery-v1",
    keepExtras: true,
    backup: { schema: 1, files: value, extras: {} },
  };
}
export async function restoreRecovery(
  value,
  { loadSave, storeSave, storage = localStorage },
) {
  // The current save is read only to put it back if the import fails: an unreadable one must not block the import
  // (v0.2.44 web: an empty save made this throw "This backup is empty.", so Settings › Devices & App imports failed).
  const { files, extras } = validateRecovery(value),
    before = await Promise.resolve()
      .then(loadSave)
      .catch(() => null),
    previous = Object.fromEntries(EXTRAS.map((k) => [k, storage.getItem(k)]));
  try {
    if (!value.keepExtras)
      for (const key of EXTRAS) {
        if (key in extras) storage.setItem(key, extras[key]);
        else if (key !== DUEL_BETS_SAVE) storage.removeItem(key);
      }
    let own = null;
    try {
      own = before && JSON.parse(before)["device-sync.json"];
    } catch {}
    const restored = { ...files };
    delete restored["device-sync.json"];
    if (own) restored["device-sync.json"] = own;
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
