// "Phantom mod" after 0.2.61 (Discord #bugs-and-glitches, Dec 14, and the Rogue Duelist Expanded server): tKwNw's All in
// One has mod.json "id": 1013. Versions before 0.2.61 stored it under the number 1013; 0.2.61 stores ids as text, so its
// update went in under "1013" next to the old copy, which stayed installed and on: two copies of the largest mod were
// listed, both loaded at the start, and the old one could not be told apart in the Mods window.
//   1. Installing the update replaces the copy stored under the number (both stores, one transaction).
//   2. Players who already have both copies: the list (start and Mods window) keeps the text-key copy and removes the
//      old one; files of an old copy with no meta record are removed, not listed again.
//   runtime/ai/node.exe tools/tests/test_mod_phantom_dec14.mjs
import assert from "node:assert/strict";

const noop = () => {};
const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
};

// An IndexedDB for Node that keeps keys as they are (a number key is not the same as its text), as in test_mod_fixes_dec13.
const idb = new Map();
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
const storeOf = (name, s) => {
  const rows = rowsOf(name + "/" + s);
  return {
    getAll: () => req(() => [...rows.values()].map((v) => structuredClone(v))),
    getAllKeys: () => req(() => [...rows.keys()]),
    get: (k) =>
      req(() => (rows.has(k) ? structuredClone(rows.get(k)) : undefined)),
    put: (v) =>
      req(() => {
        rows.set(v.id, structuredClone(v));
        return v.id;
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
      if (!idb.has(name + "/meta")) {
        r.transaction = { objectStore: (s) => storeOf(name, s) };
        r.onupgradeneeded?.();
      }
      setTimeout(() => r.onsuccess?.(), 2);
    });
    return r;
  },
};

const FMT = await import("../../android/web/mod-format.js");
const S = await import("../../android/web/mod-store.js");
const mods = rowsOf("ygo-mods/mods"),
  metas = rowsOf("ygo-mods/meta");
const bytes = (text) => new TextEncoder().encode(text);
// As a version before 0.2.61 stored it: key 1013 (a number) in both stores.
const oldCopy = (version = "1.0.25") => ({
  id: 1013,
  manifest: {
    format: 1,
    id: 1013,
    name: "All in One",
    version,
    requires: [],
    loadAfter: [],
  },
  files: new Map([
    ["mod.json", bytes('{"id":1013}')],
    ["cards/art/100.jpg", bytes("old")],
  ]),
  code: [],
  hash: "old",
  size: 14,
  enabled: true,
  trusted: false,
  order: 0,
  installedAt: 1,
  saveChoice: "own",
  autoUpdate: true,
});
const clear = () => {
  mods.clear();
  metas.clear();
};

// ---- 1. The update replaces the old copy ------------------------------------------------------------------------------------
{
  clear();
  await S.putMod(oldCopy());
  const manifest = FMT.checkManifest({
    id: 1013,
    name: "All in One",
    version: "1.3",
  });
  assert.equal(manifest.id, "1013");
  await S.installMod({
    files: new Map([
      ["mod.json", bytes('{"id":1013}')],
      ["cards/art/100.jpg", bytes("new")],
    ]),
    manifest,
    code: [],
    hash: "new",
    size: 14,
  });
  assert.deepEqual(
    [...mods.keys()],
    ["1013"],
    "one copy of the files, under the text id",
  );
  assert.deepEqual([...metas.keys()], ["1013"], "one meta record");
  const list = await S.listMods({ repair: true });
  assert.equal(list.length, 1, "listed once");
  assert.equal(list[0].manifest.version, "1.3", "the update is the one kept");
  assert.equal(
    list[0].saveChoice,
    "own",
    "the player's choices carry over from the old copy",
  );
  assert.equal(list[0].autoUpdate, true);
  assert.equal(
    new TextDecoder().decode(
      (await S.getMod("1013")).files.get("cards/art/100.jpg"),
    ),
    "new",
  );
  // Remove then leaves nothing behind.
  await S.deleteMod("1013");
  assert.equal(mods.size + metas.size, 0, "removed");
}

// ---- 2. Both copies already installed (0.2.61 before this fix) -----------------------------------------------------------
{
  clear();
  await S.putMod(oldCopy());
  const fresh = {
    ...oldCopy("1.3"),
    id: "1013",
    manifest: { ...oldCopy().manifest, id: "1013", version: "1.3" },
    hash: "new",
    installedAt: 1,
    updatedAt: 5,
  };
  // As 0.2.61 saved it: a second record next to the first.
  mods.set("1013", structuredClone(fresh));
  metas.set("1013", structuredClone(S.metaOf(fresh)));
  assert.equal(metas.size, 2);
  const atStart = await S.listMods();
  assert.equal(atStart.length, 1, "the start loads one copy");
  assert.equal(atStart[0].manifest.version, "1.3", "the text-key (newer) copy");
  assert.deepEqual([...mods.keys()], ["1013"], "the old copy's files are gone");
  assert.deepEqual([...metas.keys()], ["1013"]);
}
{
  // The old copy's files without a meta record next to the listed update: removed, not listed a second time.
  clear();
  const fresh = {
    ...oldCopy("1.3"),
    id: "1013",
    manifest: { ...oldCopy().manifest, id: "1013", version: "1.3" },
  };
  await S.putMod(fresh);
  mods.set(1013, structuredClone(oldCopy()));
  const list = await S.listMods({ repair: true });
  assert.equal(list.length, 1, "not listed twice");
  assert.deepEqual(
    [...mods.keys()],
    ["1013"],
    "the orphaned old files are removed",
  );
}
{
  // Different mods are left alone.
  clear();
  await S.putMod({
    ...oldCopy(),
    id: "era-core",
    manifest: { ...oldCopy().manifest, id: "era-core" },
  });
  await S.putMod({
    ...oldCopy(),
    id: "era-duelist",
    manifest: { ...oldCopy().manifest, id: "era-duelist" },
  });
  await S.putMod(oldCopy());
  assert.equal((await S.listMods({ repair: true })).length, 3);
  assert.equal(mods.size, 3);
}
console.log("test_mod_phantom_dec14: ok");
