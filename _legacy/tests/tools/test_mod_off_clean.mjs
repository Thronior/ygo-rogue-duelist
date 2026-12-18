// Turning mods off gives the plain game back (user, 2026-12-11: "the modloader always keeps a backup as a fallback ...
// when things are changed with a mod it never deletes the old versions. That way turning the mods on and off can't cause
// the game to break with mods off"). The real mod-loader.js starts three times on one fake device:
//   1. mods on: a mod that replaces a card picture, a menu picture, a sound, pack data, a card, a card script and a
//      translation; the modded "session" fetches every file, fills the card-art cache and saves on the normal save;
//   2. mods off: every game file, the card-art cache and the browser storage are byte-identical to before the mod, and
//      the save from before the mod is kept as a copy;
//   3. a restore of that copy: the save is byte-identical to before the mod, and the modded save is kept as a copy.
//   runtime/ai/node.exe tools/tests/test_mod_off_clean.mjs
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { resolveObjectURL } from "node:buffer";

// ---- A device: storage, IndexedDB (several databases), CacheStorage, a page --------------------------------------------
const noop = () => {};
const storage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    _map: m,
  };
};
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
const el = () => ({
  setAttribute: noop,
  getAttribute: () => null,
  append: noop,
  appendChild: noop,
  remove: noop,
  addEventListener: noop,
  removeEventListener: noop,
  querySelector: () => null,
  querySelectorAll: () => [],
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  style: {},
  dataset: {},
  textContent: "",
});
globalThis.document = {
  hidden: false,
  addEventListener: noop,
  removeEventListener: noop,
  getElementById: () => null,
  createElement: el,
  querySelector: () => null,
  querySelectorAll: () => [],
  body: el(),
  head: el(),
  documentElement: { ...el(), lang: "en" },
};
globalThis.location = {
  href: "http://localhost/",
  search: "",
  hostname: "localhost",
  protocol: "http:",
  origin: "http://localhost",
};
globalThis.window = globalThis;
globalThis.MutationObserver = class {
  observe() {}
  disconnect() {}
};
const idb = new Map(); // "db/store" -> Map(key -> value)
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
globalThis.indexedDB = {
  open(name) {
    const r = {};
    queueMicrotask(() => {
      const keyPaths = new Map();
      const db = {
        onversionchange: null,
        onclose: null,
        close: noop,
        objectStoreNames: { contains: (s) => idb.has(name + "/" + s) },
        createObjectStore(s, opts = {}) {
          keyPaths.set(s, opts.keyPath);
          if (!idb.has(name + "/" + s)) idb.set(name + "/" + s, new Map());
          idb.get(name + "/" + s).keyPath = opts.keyPath;
        },
        transaction(stores) {
          const tx = {
            objectStore(s) {
              const rows =
                  idb.get(name + "/" + s) ||
                  idb.set(name + "/" + s, new Map()).get(name + "/" + s),
                kp = rows.keyPath ?? keyPaths.get(s);
              return {
                getAll: () =>
                  req(() => [...rows.values()].map((v) => structuredClone(v))),
                get: (k) =>
                  req(() =>
                    rows.has(k) ? structuredClone(rows.get(k)) : undefined,
                  ),
                put: (v, k) =>
                  req(() => {
                    const key = k ?? (kp ? v[kp] : v.id);
                    rows.set(key, structuredClone(v));
                    return key;
                  }),
                delete: (k) =>
                  req(() => {
                    rows.delete(k);
                  }),
                getAllKeys: () => req(() => [...rows.keys()]),
                clear: () => req(() => rows.clear()),
              };
            },
          };
          setTimeout(() => tx.oncomplete?.(), 0);
          return tx;
        },
      };
      r.result = db;
      r.onupgradeneeded?.();
      r.onsuccess?.();
    });
    return r;
  },
};
const cacheStore = new Map(); // cache name -> Map(path -> bytes)
globalThis.caches = {
  async open(name) {
    if (!cacheStore.has(name)) cacheStore.set(name, new Map());
    const c = cacheStore.get(name);
    const key = (r) => String(typeof r === "string" ? r : r.url);
    return {
      async match(r) {
        const b = c.get(key(r));
        return b
          ? new Response(b.slice(), {
              headers: { "content-length": String(b.length) },
            })
          : undefined;
      },
      async put(r, res) {
        c.set(key(r), new Uint8Array(await res.arrayBuffer()));
      },
      async keys() {
        return [...c.keys()].map((url) => ({
          url: new URL(url, "http://localhost/").href,
        }));
      },
      async delete(r) {
        return c.delete(new URL(key(r)).pathname.slice(1)) || c.delete(key(r));
      },
    };
  },
  async keys() {
    return [...cacheStore.keys()];
  },
  async delete(name) {
    return cacheStore.delete(name);
  },
};

// ---- The game's files (the server) -------------------------------------------------------------------------------------
const enc = (v) =>
  new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const jpg = (tag) =>
  new Uint8Array([0xff, 0xd8, 0xff, ...enc(tag), 0xff, 0xd9]);
const GAME = {
  "campaign-files.json": enc({
    "data/packs.json": JSON.stringify([
      {
        id: "LOB",
        name: "Legend of Blue Eyes",
        cards: [1001, 1002],
        common: [1002],
        rare: [1001],
        rarities: {},
      },
    ]),
    "data/custom-cards.json": "[]",
    "data/era-cards.json": JSON.stringify([
      { id: 1001, name: "Plain Dragon", desc: "A dragon." },
      { id: 1002, name: "Plain Elf", desc: "An elf." },
    ]),
    "data/decks/index.json": "{}",
    "game/campaign.py": "X = 1\n",
  }),
  "content.json": enc({
    cards: [
      { id: 1001, name: "Plain Dragon", desc: "A dragon." },
      { id: 1002, name: "Plain Elf", desc: "An elf." },
    ],
    packs: [],
    characters: [],
  }),
  "engine-data.json": enc({
    1001: { code: 1001, type: 17, attack: 3000, defense: 2500 },
    1002: { code: 1002, type: 17, attack: 1400, defense: 1200 },
  }),
  "scripts.json": enc({ "c1002.lua": "--plain elf\n" }),
  "i18n/de.json": enc({ ui: { Shop: "Laden" }, cards: {} }),
  "assets/cards/1001.jpg": jpg("game dragon"),
  "assets/cards/1002.jpg": jpg("game elf"),
  "assets/menu/71625222.jpg": jpg("game menu"),
  "sound/sfx/draw.wav": enc("RIFFgame-draw"),
};
const PATHS = Object.keys(GAME);
const served = [];
const gameFetch = async (input, init) => {
  const url = String(typeof input === "string" ? input : input.url);
  if (url.startsWith("blob:")) {
    const blob = resolveObjectURL(url);
    return new Response(await blob.arrayBuffer(), { status: 200 });
  }
  const path = new URL(url, "http://localhost/").pathname
    .slice(1)
    .split("?")[0];
  served.push(path);
  return GAME[path]
    ? new Response(GAME[path].slice(), {
        status: 200,
        headers: { "content-length": String(GAME[path].length) },
      })
    : new Response("", { status: 404 });
};
globalThis.fetch = gameFetch;
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const filesNow = async () =>
  Object.fromEntries(
    await Promise.all(
      PATHS.map(async (p) => [
        p,
        sha(new Uint8Array(await (await globalThis.fetch(p)).arrayBuffer())),
      ]),
    ),
  );
const cacheNow = () =>
  Object.fromEntries(
    [...cacheStore].map(([n, c]) => [
      n,
      Object.fromEntries([...c].map(([k, b]) => [k, sha(b)])),
    ]),
  );
const STORAGE_OF_THE_LOADER = new Set([
  "ygo-mods-booting",
  "ygo-save-mods-v1",
  "ygo-mod-news-v1",
]);
const storageNow = () =>
  Object.fromEntries(
    [...localStorage._map].filter(([k]) => !STORAGE_OF_THE_LOADER.has(k)),
  );

const { preloadCards, cardImages, artCacheRules } =
  await import("../../android/web/card-assets.js");
const preload = (ids) =>
  preloadCards(
    ids.map((id) => ({ id })),
    noop,
    { validateImage: async () => {}, makeURL: () => "blob:x", revokeURL: noop },
  );
// A fresh page: the modules' memory is gone (a page load), the device keeps its storage.
const freshPage = () => {
  globalThis.fetch = gameFetch;
  cardImages.clear();
  artCacheRules.modsOn = false;
  artCacheRules.modPath = () => false;
};

// ---- Before any mod ------------------------------------------------------------------------------------------------------
const ORIGINAL = JSON.stringify({
  "profile.json": JSON.stringify({
    coins: 120,
    collection: { 1001: 1, 1002: 2 },
  }),
  "run.json": "{}",
});
localStorage.setItem("shadow-run-mobile", ORIGINAL);
await preload([1001, 1002]);
const before = {
  files: await filesNow(),
  cache: cacheNow(),
  storage: storageNow(),
};
assert.ok(
  before.cache["ygo-card-art-v1"]["assets/cards/1001.jpg"],
  "the card-art cache holds the game's pictures",
);

// ---- 1. Mods on: a mod that replaces game files ---------------------------------------------------------------------------
const { writeZip } = await import("../../android/web/mod-zip.js");
const { inspectMod } = await import("../../android/web/mod-format.js");
const { installMod, updateMod } =
  await import("../../android/web/mod-store.js");
const modFiles = new Map([
  [
    "mod.json",
    enc({ format: 1, id: "replacer", name: "Replacer", version: "1.0.0" }),
  ],
  ["assets/cards/1001.jpg", jpg("MOD dragon")], // the game's own path
  ["cards/art/1002.png", jpg("MOD elf")], // the mod way
  ["assets/menu/71625222.jpg", jpg("MOD menu")],
  ["sound/sfx/draw.wav", enc("RIFFmod-draw")],
  [
    "data/packs.json",
    enc({ change: { LOB: { name: "Legend of MODDED Eyes" } } }),
  ],
  [
    "cards/cards.json",
    enc({
      change: { 1001: { name: "Modded Dragon", desc: "Changed by a mod." } },
    }),
  ],
  ["cards/scripts/c1002.lua", enc("--modded elf\n")],
  ["i18n/de.json", enc({ ui: { Shop: "MODLADEN" } })],
]);
const files = new Map([
  ...(await (async () => {
    const { readZip } = await import("../../android/web/mod-zip.js");
    return readZip(
      new Uint8Array(await (await writeZip(modFiles)).arrayBuffer()),
    );
  })()),
]);
const info = await inspectMod(files);
await installMod({ files, ...info }, { trusted: true }); // the card script is code: the player trusted it

freshPage();
const on = await import("../../android/web/mod-loader.js?start=1");
assert.equal(on.modsInfo().active, true, "the mod is on");
const modded = await filesNow();
for (const p of [
  "assets/cards/1001.jpg",
  "assets/menu/71625222.jpg",
  "sound/sfx/draw.wav",
  "campaign-files.json",
  "content.json",
  "scripts.json",
  "i18n/de.json",
])
  assert.notEqual(
    modded[p],
    before.files[p],
    `the mod changes ${p} while it is on`,
  );
// The modded session: the card picture loader runs (the mod hides card 1002 from the pool), then the game saves.
await preload([1001]);
localStorage.setItem(
  "shadow-run-mobile",
  JSON.stringify({
    "profile.json": JSON.stringify({
      coins: 999,
      collection: { 1001: 3 },
      mod_vars: { replacer: { x: 1 } },
    }),
    "run.json": '{"deck":[1001]}',
  }),
);
const { listBackups, requestRestore } =
  await import("../../android/web/mod-save-backup.js");
let copies = await listBackups();
assert.equal(
  copies.length,
  1,
  "a copy of the save was kept before the mod played on it",
);
assert.equal(copies[0].kind, "before-mods");
assert.deepEqual(copies[0].mods, ["Replacer"]);
assert.equal(copies[0].size, ORIGINAL.length);
assert.deepEqual(
  cacheNow(),
  before.cache,
  "the card-art cache is unchanged by modded play (no mod picture, no game picture dropped)",
);

// A second modded start takes no second copy.
freshPage();
await import("../../android/web/mod-loader.js?start=2");
assert.equal(
  (await listBackups()).length,
  1,
  "one copy per stretch of modded play",
);

// ---- 2. Mods off -----------------------------------------------------------------------------------------------------------
await updateMod("replacer", { enabled: false });
freshPage();
const off = await import("../../android/web/mod-loader.js?start=3");
assert.equal(off.modsInfo().active, false, "the mod is off");
assert.equal(globalThis.fetch, gameFetch, "with no mod on, nothing is wrapped");
assert.deepEqual(
  await filesNow(),
  before.files,
  "every game file is byte-identical to before the mod",
);
await preload([1001, 1002]);
assert.equal(
  cardImages.get(1001),
  "assets/cards/1001.jpg",
  "card pictures are the game's own again",
);
assert.deepEqual(
  cacheNow(),
  before.cache,
  "the card-art cache is byte-identical to before the mod",
);
const after = storageNow();
delete after["shadow-run-mobile"];
const was = { ...before.storage };
delete was["shadow-run-mobile"];
assert.deepEqual(
  after,
  was,
  "the browser storage holds nothing else from the mod",
);
assert.equal(
  localStorage.getItem("ygo-save-mods-v1"),
  null,
  "the next modded start will copy the save again",
);

// ---- 3. Restoring the copy -----------------------------------------------------------------------------------------------
const MODDED = localStorage.getItem("shadow-run-mobile");
requestRestore(copies[0].id);
freshPage();
const restored = await import("../../android/web/mod-loader.js?start=4");
assert.equal(
  localStorage.getItem("shadow-run-mobile"),
  ORIGINAL,
  "the save is byte-identical to before the mod",
);
assert.equal(restored.modsInfo().restored?.id, copies[0].id);
copies = await listBackups();
assert.deepEqual(
  copies.map((c) => c.kind).sort(),
  ["before-mods", "replaced"],
  "the replaced save is kept as a copy too",
);
assert.equal(copies.find((c) => c.kind === "replaced").size, MODDED.length);
assert.deepEqual(await filesNow(), before.files);

console.log(
  "PASS mods off: game files, card-art cache and storage byte-identical after a file-replacing mod; the save from before the mod is kept and restores byte-identical, the replaced one is kept too",
);
