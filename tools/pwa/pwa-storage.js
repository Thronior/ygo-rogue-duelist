// Web build only: the game's save kept in IndexedDB instead of localStorage. tools/build_pwa.py copies this file
// into the web build and rewrites mobile.js so every save and load goes through webStorage; pwa.js (the web app
// settings window) also imports it. Never part of the Android APK.
//
// Save data names, never rename: the localStorage key below (also the record key in the database) and the
// IndexedDB database 'ygo-rogue-saves' with its object store 'saves'. The whole save is one JSON text: an object of
// file name ('profile.json', 'run.json', ...) to that file's JSON text.
const KEY = 'shadow-run-mobile';
// saveTime(): a time above this (in seconds that would be the year 5138) must be in milliseconds.
const MILLISECONDS_ABOVE = 1e11;
// exportSave() keeps the download's blob URL alive this long (ms).
const BLOB_URL_LIFETIME_MS = 60000;
let database;
// Opens the save database once and shares the connection; a connection the browser closes is forgotten.
function open() {
  if (database) return database;
  const current = (database = new Promise((resolve, reject) => {
    const request = indexedDB.open('ygo-rogue-saves', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saves');
    // onclose: Chrome reports a connection the browser closed; forget it so the next save opens a new one.
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        if (database === current) database = undefined;
      };
      db.onclose = () => {
        if (database === current) database = undefined;
      };
      resolve(db);
    };
    request.onerror = () => {
      if (database === current) database = undefined;
      reject(request.error);
    };
  }));
  return current;
}
// The browser can close a connection it handed out (iOS Safari does when the tab sits in the background or memory
// runs short: "The database connection is closing", seen on itch.io 2026-11-12). Drop it and open a fresh one.
async function drop() {
  const pending = database;
  database = undefined;
  try {
    (await pending)?.close();
  } catch {}
}
// Runs one request in a 'saves' transaction and resolves with its result once the transaction has committed.
function once(mode, operation) {
  return open().then(
    db =>
      new Promise((resolve, reject) => {
        const tx = db.transaction('saves', mode),
          request = operation(tx.objectStore('saves'));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error || request.error || Error('Could not access game saves.'));
        tx.onabort = () => reject(tx.error || Error('Save interrupted'));
      })
  );
}
// One quiet retry on a fresh connection before anything is shown; a full device is not retried.
async function transaction(mode, operation) {
  try {
    return await once(mode, operation);
  } catch (error) {
    if (error?.name === 'QuotaExceededError') throw error;
    await drop();
    return once(mode, operation);
  }
}
// Caches the game rebuilds on demand, in the order they are given up: translated card pictures (localized-cards.js),
// then the single card-art cache (card-assets.js), then the itch build's artwork bundles (bundle-sw.js), which are
// fetched again the next time a card needs them. The app's own files are never touched.
const FREEABLE = [
  name => name.startsWith('ygo-card-text-'),
  name => name === 'ygo-card-art-v1',
  name => name === 'ygo-artwork-bundles-v1'
];
async function freeCaches(match) {
  if (!globalThis.caches) return false;
  let freed = false;
  for (const name of await caches.keys().catch(() => []))
    if (match(name) && (await caches.delete(name).catch(() => false))) freed = true;
  return freed;
}
// Checks that a text is a save backup (an object of '*.json'/'*.bak' file names to JSON texts); returns the text or
// throws a message the player can read.
export function validateSave(text) {
  const files = JSON.parse(text);
  if (!files || Array.isArray(files) || typeof files !== 'object') throw Error('Not a game save backup.');
  for (const [name, value] of Object.entries(files)) {
    if (!/^[\w-]+\.(json|bak)$/.test(name) || typeof value !== 'string') throw Error('Invalid save file.');
    JSON.parse(value);
  }
  if (!Object.keys(files).length) throw Error('This backup is empty.');
  return text;
}
// Newest time recorded anywhere in a save (run last_played_at, history started_at/finished_at), in seconds; 0 if none.
export function saveTime(text) {
  let newest = 0;
  const visit = (value, key) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key);
      return;
    }
    if (value && typeof value === 'object') {
      for (const [childKey, child] of Object.entries(value)) visit(child, childKey);
      return;
    }
    if (!/(_at|At)$/.test(key || '')) return;
    let seconds = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) / 1000 : NaN;
    if (seconds > MILLISECONDS_ABOVE) seconds /= 1000;
    if (Number.isFinite(seconds) && seconds > newest) newest = seconds;
  };
  try {
    for (const file of Object.values(JSON.parse(text))) visit(JSON.parse(file));
  } catch {
    return 0;
  }
  return newest;
}
// The save a v0.2.44 web build left in localStorage, if it is a valid one.
function legacySave() {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return null;
    validateSave(text);
    return text;
  } catch {
    return null;
  }
}
function dropLegacy() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
// load() resolves the save text ('{}' for none); store() writes it or throws; saveGame() (what mobile.js calls)
// opens the recovery window below instead of throwing.
export const webStorage = {
  async load() {
    const saved = await transaction('readonly', saves => saves.get(KEY)),
      legacy = legacySave();
    // v0.2.44 web builds wrote every save to localStorage while still reading this database first, so progress looked
    // lost after a reload (Discord, 2026-11-25). Whichever copy was played last wins; the other is kept in the database
    // under its own key, and the localStorage copy is cleared so this runs once.
    if (saved !== undefined && legacy && legacy !== saved) {
      const adopt = saveTime(legacy) > saveTime(saved);
      await transaction('readwrite', saves => saves.put(adopt ? saved : legacy, KEY + '-replaced-0.2.44'));
      if (adopt) await this.store(legacy);
      dropLegacy();
      return adopt ? legacy : saved;
    }
    if (saved !== undefined) {
      if (legacy) dropLegacy();
      return saved;
    }
    // An empty '{}' in localStorage (v0.2.44 on a fresh device) counts as no save, so restoring from a code works.
    if (legacy) {
      await this.store(legacy);
      dropLegacy();
      return legacy;
    }
    return '{}';
  },
  async store(text) {
    const write = () => transaction('readwrite', saves => saves.put(text, KEY));
    try {
      await write();
      return true;
    } catch (error) {
      // A full browser storage: card pictures (all re-downloadable) share it with the save, so free them, mildest
      // first, and retry quietly before anything is shown (Discord, yagura99, 2026-11-21).
      if (error?.name === 'QuotaExceededError')
        for (const group of FREEABLE) {
          if (!(await freeCaches(group))) continue;
          try {
            await write();
            return true;
          } catch (next) {
            error = next;
            if (next?.name !== 'QuotaExceededError') break;
          }
        }
      await drop();
      throw new Error(storageError(error), { cause: error });
    }
  },
  async saveGame(text) {
    try {
      return await this.store(text);
    } catch (error) {
      return recoverSave(text, error);
    }
  }
};

// The message shown to the player for a failed save, load or import.
export function storageError(error) {
  if (error?.name === 'QuotaExceededError')
    return 'There is not enough browser storage to save your progress. Free some device space, then retry. Do not clear site data without exporting your save.';
  return (
    error?.message?.trim() || 'Browser storage is unavailable. Check your browser storage permissions, then retry.'
  );
}
// Downloads the save text as YGO-Rogue-save-backup.json (the file the Import buttons and
// tools/web_save_to_recovery.py read).
export function exportSave(text) {
  validateSave(text);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'YGO-Rogue-save-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_LIFETIME_MS);
}
// A save that could not be written: a window that can't be dismissed offers Export and Retry, and the save call
// stays pending until a retry succeeds.
function recoverSave(text, error) {
  // Keep this exact command pending: retry the write, never repeat its game action.
  return new Promise(resolve => {
    const box = document.createElement('dialog');
    box.id = 'web-save-recovery';
    box.innerHTML =
      '<h2>Progress could not be saved</h2><p role="alert"></p><p>Your latest progress is still in this window. Export a backup before closing it. Your previous saved progress has not been replaced.</p><div class="web-actions"><button data-save-export>Export current progress</button><button data-save-retry>Retry saving</button></div>';
    const message = box.querySelector('[role="alert"]'),
      retry = box.querySelector('[data-save-retry]');
    message.textContent = storageError(error);
    box.addEventListener('cancel', event => event.preventDefault());
    box.querySelector('[data-save-export]').onclick = () => {
      try {
        exportSave(text);
      } catch (e) {
        message.textContent = storageError(e);
      }
    };
    retry.onclick = async () => {
      retry.disabled = true;
      try {
        await webStorage.store(text);
        box.close();
        box.remove();
        resolve(true);
      } catch (e) {
        message.textContent = storageError(e);
      } finally {
        retry.disabled = false;
      }
    };
    document.body.append(box);
    box.showModal();
  });
}
