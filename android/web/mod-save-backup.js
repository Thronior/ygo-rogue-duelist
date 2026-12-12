// Save backups for modded play (user, 2026-12-11: "make it so that the modloader always keeps a backup as a fallback ...
// and when things are changed with a mod it never deletes the old versions. That way turning the mods on and off can't
// cause the game to break with mods off").
// Mods never change the game's own files: mod-loader.js lays them over the game in memory (blob: URLs, patched fetch
// answers, Python files rebuilt on every start), so a start with mods off is the plain game. The one thing modded play
// writes for good is the save, when the mods play on the normal save. So:
//   - the first start with mods on the normal save copies that save, as it was, into its own database first
//     ("ygo-save-backups"); the copy is not taken again until a start with no mod on the normal save;
//   - the Mod Manager lists the copies and can put one back. The save being replaced is copied too, so nothing is lost;
//     the swap happens at the next start, before the game reads the save.
// The newest 12 copies are kept. Mods on their own save (or a Mod Maker test) never touch the normal save.
// Imported by mod-loader.js (guardSave, applyPendingRestore) and mod-manager.js (the backups window).
// MARK: localStorage key holding {at, mods} once the normal save was copied before modded play (cleared by a start
// with no mod on it). RESTORE: localStorage key holding the id of the copy to put back at the next start. Both
// names are saved data: keep them.
const DB = 'ygo-save-backups',
  STORE = 'backups',
  MARK = 'ygo-save-mods-v1',
  RESTORE = 'ygo-save-restore-v1',
  KEEP = 12;
const BYTES_PER_KB = 1024;
const BYTES_PER_MB = 1024 * 1024;

// Opens the backups database (one object store keyed by id).
function db() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(Error('this browser cannot keep save copies'));
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// Runs one request in a transaction and resolves with its result once the transaction completes.
async function run(mode, operation) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, mode),
      request = operation(tx.objectStore(STORE));
    let result;
    if (request)
      request.onsuccess = () => {
        result = request.result;
      };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || Error('aborted'));
  });
}
const mark = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(MARK) || 'null');
    } catch {
      return null;
    }
  },
  set(value) {
    try {
      value ? localStorage.setItem(MARK, JSON.stringify(value)) : localStorage.removeItem(MARK);
    } catch {}
  }
};

// The normal save, exactly as mobile.js stores it (localStorage on the web, the app's file on Android).
async function readSave() {
  return globalThis.ShadowNative
    ? String((await ShadowNative.load()) || '{}')
    : localStorage.getItem('shadow-run-mobile') || '{}';
}
// Overwrites the normal save where mobile.js keeps it.
async function writeSave(text) {
  if (globalThis.ShadowNative) {
    if (!(await ShadowNative.store(text))) throw Error('the app could not write the save');
    return;
  }
  localStorage.setItem('shadow-run-mobile', text);
}

// Newest first, without the save text: [{id, kind: 'before-mods' | 'replaced', at, mods: [names], size}].
export async function listBackups() {
  const rows = await run('readonly', store => store.getAll());
  return (rows || []).map(({ text, ...row }) => ({ ...row, size: text.length })).sort((a, b) => b.at - a.at);
}
// Stores a save copy, then deletes the oldest past the newest KEEP. Returns the new copy's id.
async function addBackup(kind, text, mods, now) {
  const row = { id: `${kind}-${now}-${Math.random().toString(36).slice(2, 8)}`, kind, at: now, mods, text };
  await run('readwrite', store => store.put(row));
  const old = (await listBackups()).slice(KEEP);
  for (const oldRow of old) await run('readwrite', store => store.delete(oldRow.id));
  return row.id;
}

// Called by mod-loader.js on every start once it knows which mods are on. onNormalSave: mods are on and play on the
// normal save. Returns a problem text, or ''.
export async function guardSave({ onNormalSave, mods = [], now = Date.now() }) {
  if (!onNormalSave) {
    if (mark.get()) mark.set(null);
    return '';
  }
  if (mark.get()) return '';
  const text = await readSave();
  if (text && text !== '{}') await addBackup('before-mods', text, mods, now);
  mark.set({ at: now, mods });
  return '';
}

// The Mod Manager's "Restore": the swap waits for the next start (reload the page after this).
export function requestRestore(id) {
  localStorage.setItem(RESTORE, String(id));
}
// Called first thing on a start: puts the chosen copy back and keeps the replaced save as a copy. Returns the restored
// backup, or null.
export async function applyPendingRestore({ now = Date.now() } = {}) {
  let id = null;
  try {
    id = localStorage.getItem(RESTORE);
  } catch {}
  if (!id) return null;
  try {
    localStorage.removeItem(RESTORE);
  } catch {}
  const row = await run('readonly', store => store.get(id));
  if (!row) throw Error('that save copy is gone');
  const current = await readSave();
  if (current && current !== '{}' && current !== row.text) await addBackup('replaced', current, [], now);
  await writeSave(row.text);
  return { id: row.id, kind: row.kind, at: row.at, mods: row.mods };
}

// ---- The Mod Manager's window --------------------------------------------------------------------------------------
export function backupsMarkup(rows, { esc, button }) {
  const when = time => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const kb = bytes =>
    bytes < BYTES_PER_MB
      ? `${Math.max(1, Math.round(bytes / BYTES_PER_KB))} KB`
      : `${(bytes / BYTES_PER_MB).toFixed(1)} MB`;
  const what = row =>
    row.kind === 'before-mods'
      ? `Before ${row.mods?.length ? row.mods.map(esc).join(', ') : 'mods'} played on this save`
      : 'The save replaced by a restore';
  return `<div class="mod-manager">
  <p class="muted">Mods never change the game's own files. When mods play on your normal save, the game first keeps a copy of
  that save here, so you can always go back to it. Restoring keeps your current save as a copy too.</p>
  ${
    rows.length
      ? `<ol class="mod-list">${rows
          .map(
            row => `<li class="mod-row"><div class="mod-main"><b>${esc(when(row.at))}</b><p>${what(row)}</p><p class="muted">${kb(row.size)}</p></div>
   <div class="mod-actions">${button('Restore', 'backup-restore', row.id, 'primary')}</div></li>`
          )
          .join('')}</ol>`
      : '<p class="muted">No copies yet: one is made the first time mods play on your normal save.</p>'
  }
  <div class="actions">${button('Back', 'back')}</div></div>`;
}
