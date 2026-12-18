// A start that stops while it reads the mods skips them at the next start (mod-loader.js, Dec 14).
// A Windows app crash-log from Discord (Dec 14, a large mod): "BrowserProcessExited ... 0xE0000008" (the browser out of
// memory) 11 times in 10 minutes, each time restarted. The start mark ("ygo-mods-booting") was set only after the mods'
// files were read and merged, and only in localStorage, which the browser writes to disk a few seconds late: a start
// that stopped while reading a large mod was never seen, so every start after it stopped the same way.
//   1. The mark is set, in localStorage and in IndexedDB, before the first mod's files are read.
//   2. A mark only IndexedDB kept (localStorage's write lost with the browser) skips the mods once, then is cleared.
//   3. A start without mods on does not open the mark's database.
//   runtime/ai/node.exe tools/tests/test_mod_boot_mark_dec14.mjs
import assert from "node:assert/strict";

const noop = () => {};
const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
};

// An IndexedDB for Node: in-line keys (keyPath id) and out-of-line keys (put(value, key)).
const idb = new Map(),
  opened = [],
  reads = [];
const req = (fn) => {
  const r = {};
  queueMicrotask(() => {
    try {
      r.result = fn();
      r.onsuccess?.();
    } catch (e) {
      r.error = e;
      r.onerror?.();
    }
  });
  return r;
};
const rowsOf = (key) => idb.get(key) || idb.set(key, new Map()).get(key);
const bootMarked = () => rowsOf("ygo-mods-boot/mark").has("booting");
const storeOf = (name, s) => {
  const rows = rowsOf(name + "/" + s);
  return {
    getAll: () => req(() => [...rows.values()].map((v) => structuredClone(v))),
    getAllKeys: () => req(() => [...rows.keys()]),
    get: (k) =>
      req(() => {
        // Reading a mod's files: what the start has marked by then.
        if (name === "ygo-mods" && s === "mods") {
          reads.push({
            local: !!memory.get("ygo-mods-booting"),
            stored: bootMarked(),
          });
          return undefined;
        }
        return rows.has(k) ? structuredClone(rows.get(k)) : undefined;
      }),
    put: (v, k) =>
      req(() => {
        const key = k ?? v.id;
        rows.set(key, structuredClone(v));
        return key;
      }),
    delete: (k) =>
      req(() => {
        rows.delete(k);
      }),
    openCursor() {
      const r = {};
      queueMicrotask(() => {
        r.result = null;
        r.onsuccess?.();
      });
      return r;
    },
  };
};
globalThis.indexedDB = {
  open(name) {
    opened.push(name);
    const r = {};
    queueMicrotask(() => {
      const db = {
        close: noop,
        objectStoreNames: { contains: (s) => idb.has(name + "/" + s) },
        createObjectStore(s) {
          rowsOf(name + "/" + s);
          return storeOf(name, s);
        },
        transaction() {
          const tx = { objectStore: (s) => storeOf(name, s) };
          setTimeout(() => tx.oncomplete?.(), 2);
          return tx;
        },
      };
      r.result = db;
      if (!idb.has(name + "/meta") && !idb.has(name + "/mark")) {
        r.transaction = { objectStore: (s) => storeOf(name, s) };
        r.onupgradeneeded?.();
      }
      setTimeout(() => r.onsuccess?.(), 2);
    });
    return r;
  },
};

// One large mod on, as the Mods window lists it (mod-store.js meta record).
const metas = rowsOf("ygo-mods/meta");
const meta = {
  id: "big",
  manifest: {
    format: 1,
    id: "big",
    name: "Big mod",
    version: "1.0",
    requires: [],
    loadAfter: [],
  },
  code: [],
  hash: "h",
  size: 9e8,
  enabled: true,
  trusted: false,
  order: 0,
  installedAt: 1,
  fileCount: 11000,
};
const start = async (n) => {
  reads.length = 0;
  opened.length = 0;
  return import(`../../android/web/mod-loader.js?start=${n}`);
};

// ---- 1. Marked before the files are read ----------------------------------------------------------------------------------
{
  metas.set("big", structuredClone(meta));
  const loader = await start(1);
  assert.equal(reads.length, 1, "the mod that is on is read");
  assert.deepEqual(
    reads[0],
    { local: true, stored: true },
    "the start is marked in localStorage and in IndexedDB before the mod's files are read",
  );
  assert.ok(
    loader.modsInfo().problems.some((p) => /Big mod could not be read/.test(p)),
  );
  assert.equal(
    memory.has("ygo-mods-booting"),
    false,
    "nothing was read, so the mark is taken away again",
  );
  assert.equal(bootMarked(), false);
}

// ---- 2. A mark only IndexedDB kept ----------------------------------------------------------------------------------------
{
  rowsOf("ygo-mods-boot/mark").set("booting", 1);
  memory.delete("ygo-mods-booting");
  const loader = await start(2);
  assert.equal(reads.length, 0, "the mods are not read");
  assert.deepEqual(
    loader.modsInfo().skipped,
    ["Big mod"],
    "the start that stopped is seen: its mods are skipped once",
  );
  assert.equal(bootMarked(), false, "and the mark is cleared");
  const again = await start(3);
  assert.equal(
    again.modsInfo().skipped,
    null,
    "the start after that loads them again",
  );
  assert.equal(reads.length, 1);
}

// ---- 3. No mods on: the mark's database is not opened ---------------------------------------------------------------------
{
  metas.clear();
  const loader = await start(4);
  loader.bootFinished();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(
    opened.filter((n) => n === "ygo-mods-boot").length,
    0,
    "a start without mods opens no extra database",
  );
}
console.log(
  "PASS mod start mark: set in localStorage and IndexedDB before the mods are read, a mark only IndexedDB kept skips them once, no extra database without mods",
);
