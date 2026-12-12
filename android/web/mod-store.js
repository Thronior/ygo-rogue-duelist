// Installed mods (docs/modding/DESIGN.md, 2026-12-01): IndexedDB "ygo-mods", one record per mod with its files.
// IndexedDB works on every platform the game runs on (webapp, Android WebView, Windows WebView2, Linux WebKitGTK).
// Record: {id, manifest, files: Map(path -> Uint8Array), code: [paths], hash, size, enabled, trusted, order, installedAt}.
// Cached open connection (a promise); reset when the browser closes it or another tab upgrades the database.
let database;
// Opens (or reuses) the "ygo-mods" database; version 1 has one object store, "mods", keyed by mod id.
function open() {
  if (database) return database;
  const current = (database = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(Error('This browser cannot store mods.'));
      return;
    }
    const request = indexedDB.open('ygo-mods', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('mods', { keyPath: 'id' });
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
// Runs one request in a transaction and resolves with its result once the transaction completes (so the write is
// on disk); mode is 'readonly' or 'readwrite'.
function run(mode, operation) {
  return open().then(
    db =>
      new Promise((resolve, reject) => {
        const tx = db.transaction('mods', mode),
          request = operation(tx.objectStore('mods'));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = () => reject(tx.error || request?.error || Error('Could not read the installed mods.'));
        tx.onabort = () => reject(tx.error || Error('Saving the mod was interrupted.'));
      })
  );
}

// All installed mods in load order (the `order` field, then install time).
export const listMods = async () =>
  ((await run('readonly', store => store.getAll())) || []).sort(
    (a, b) => a.order - b.order || a.installedAt - b.installedAt
  );
// One mod record by id (undefined when not installed).
export const getMod = id => run('readonly', store => store.get(id));
// A full device says so in words. Large mods (mod-zip.js, up to 2 GB) ask the browser to keep the mods' storage, so it
// is not cleared when the device runs low on space.
const BIG = 64 * 1024 * 1024; // 64 MB
const BYTES_PER_MB = 1048576; // 1024 * 1024
// Saves a whole record (insert or replace).
export const putMod = async record => {
  if ((record?.size || 0) > BIG)
    try {
      await navigator.storage?.persist?.();
    } catch {}
  try {
    return await run('readwrite', store => store.put(record));
  } catch (error) {
    if (error?.name !== 'QuotaExceededError') throw error;
    let room = '';
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (estimate?.quota)
        room = ` (about ${Math.max(0, Math.round((estimate.quota - estimate.usage) / BYTES_PER_MB))} MB free for the game)`;
    } catch {}
    throw Error(
      `There is not enough space on this device for this mod${room}. Free some space or remove other mods, then try again.`
    );
  }
};
// Removes an installed mod.
export const deleteMod = id => run('readwrite', store => store.delete(id));
// Merges `change` into a mod's record (for example enabled or trusted); null when the mod is not installed.
export async function updateMod(id, change) {
  const mod = await getMod(id);
  if (!mod) return null;
  Object.assign(mod, change);
  await putMod(mod);
  return mod;
}
// Moves one mod up (-1) or down (+1) in the load order; later mods win.
export async function moveMod(id, step) {
  const mods = await listMods(),
    i = mods.findIndex(mod => mod.id === id),
    j = i + step;
  if (i < 0 || j < 0 || j >= mods.length) return;
  [mods[i], mods[j]] = [mods[j], mods[i]];
  await run('readwrite', store => {
    mods.forEach((mod, order) => {
      mod.order = order;
      store.put(mod);
    });
  });
}
// Stores a mod that was read from a folder or file. An update of an installed mod keeps its on/off switch, load
// order, install time, auto-update and save choice. `trusted` is the player's answer to the code-safety question.
export async function installMod({ files, manifest, code, hash, size }, { trusted = false } = {}) {
  const old = await getMod(manifest.id),
    mods = await listMods();
  const record = {
    id: manifest.id,
    manifest,
    files,
    code,
    hash,
    size,
    enabled: old ? old.enabled : true,
    // An update that adds code is asked about again (DESIGN.md: safety rules).
    trusted: code.length ? trusted : false,
    order: old ? old.order : mods.length,
    installedAt: old?.installedAt || Date.now(),
    updatedAt: Date.now(),
    // "Update automatically" (mod-updates.js) stays on through updates.
    ...(old?.autoUpdate ? { autoUpdate: true } : {}),
    // The player's save choice (mod-manager.js) stays through updates.
    ...(old?.saveChoice ? { saveChoice: old.saveChoice } : {})
  };
  await putMod(record);
  // Another version of an installed mod: its "What's new" window opens at the next start (mod-updates.js showModNews).
  if (old && old.manifest.version !== manifest.version)
    try {
      // localStorage 'ygo-mod-news-v1' (name must stay): {modId: {from, to}} versions the player has not seen news for.
      const key = 'ygo-mod-news-v1',
        news = JSON.parse(localStorage.getItem(key) || '{}') || {};
      news[manifest.id] = { from: news[manifest.id]?.from ?? old.manifest.version, to: manifest.version };
      localStorage.setItem(key, JSON.stringify(news));
    } catch {}
  return record;
}
