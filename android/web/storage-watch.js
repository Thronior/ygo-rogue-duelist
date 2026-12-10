// Discord Dec 10 (Jackseth3, iPad, iOS browser): mid-run the card pictures vanished, Settings showed cloud save off, and
// turning it back on gave a new code; progress was lost. The browser had cleared this site's storage while the game was
// open (iOS can do this to web pages, most of all to games embedded in another site). The game keeps the save in memory
// while it runs, but Settings reads the cloud switch and code straight from storage, and a reload before the next save
// found nothing.
//
// A small marker key is written at start. If it is gone later, the storage was wiped under the running game: every small
// key seen before (settings, cloud save switch and code, stats) is written back if it is still missing, then the save
// itself from memory, and the player is told once. Checks cost one getItem of the marker: before each save, when the app
// comes back or goes to the background, and every 30 s while visible. The copy of the small keys is refreshed only when
// the storage is known to be intact (at start and when the app goes to the background), so a wipe is never copied.
// localStorage key whose disappearance means the browser wiped this site's storage (the name must stay)
export const STORAGE_MARKER = 'ygo-storage-alive';
// Largest value (characters) copied for restoring; the big save itself is written back from memory instead
const SMALL = 256 * 1024;

// Returns {arm, refresh, check, armed, restored}. mobile.js passes the real storage, a save() that returns the save text and
// onRestored (shows the notice); tests inject fakes.
export function createStorageWatch({
  storage = () => globalThis.localStorage,
  saveKey = 'shadow-run-mobile',
  save = () => null,
  now = Date.now,
  onRestored = () => {}
} = {}) {
  let copy = new Map(),
    armed = false,
    restored = 0;
  function read(store) {
    const out = new Map();
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key === null || key === saveKey || key === STORAGE_MARKER) continue;
      const value = store.getItem(key);
      if (value !== null && value.length <= SMALL) out.set(key, value);
    }
    return out;
  }
  const intact = store => store.getItem(STORAGE_MARKER) !== null;
  return {
    // Once, after the save is loaded. A storage that refuses writes is not watched.
    arm() {
      try {
        const store = storage();
        store.setItem(STORAGE_MARKER, String(now()));
        copy = read(store);
        armed = true;
      } catch {
        armed = false;
      }
      return armed;
    },
    // Updates the copy of the small keys, but only while the marker proves the storage is intact.
    refresh() {
      if (!armed) return;
      try {
        const store = storage();
        if (intact(store)) copy = read(store);
      } catch {}
    },
    // True when a wipe was found and repaired. Only missing keys are written: anything set since the wipe stays.
    check() {
      if (!armed) return false;
      let store;
      try {
        store = storage();
        if (!store || intact(store)) return false;
      } catch {
        return false;
      }
      let put = 0;
      for (const [key, value] of copy) {
        try {
          if (store.getItem(key) === null) {
            store.setItem(key, value);
            put++;
          }
        } catch {}
      }
      const data = save();
      if (data) {
        try {
          if (store.getItem(saveKey) === null) {
            store.setItem(saveKey, data);
            put++;
          }
        } catch {}
      }
      try {
        store.setItem(STORAGE_MARKER, String(now()));
      } catch {
        return false;
      }
      restored++;
      try {
        onRestored({ keys: put, restored });
      } catch {}
      return true;
    },
    get armed() {
      return armed;
    },
    get restored() {
      return restored;
    }
  };
}
