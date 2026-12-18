// Large mods on Android and in the Mods window (Discord, Dec 11-12; user, Dec 12: "fix how the modloader works, imports
// things on android, and make it not crash when uninstalling or disabling a large mod"):
//   1. mod-zip.js tells how many files it has read (onProgress), in memory and in slices.
//   2. mod-folder.js on Android streams a mods folder ZIP (ShadowNative.modsFolderFileUrl, MainActivity modFileResponse)
//      instead of Base64 text through the bridge, which ran card mods out of memory ("Java exception was raised during
//      method invocation") and stopped at 64 MB. Older apps without it keep the Base64 read and its 64 MB limit.
//   3. Each folder ZIP's mark is saved as soon as it is done ("trying N" while it is read): a start that stops during a
//      large ZIP no longer tries every ZIP again, a mod removed in the Mods window stays removed, and a ZIP that stopped
//      two starts is skipped with a message. The mod remembers the ZIP it came from (Remove says so).
//   4. The Mods window says what it is doing while a large mod is read (files read so far), saved and removed.
//   5. MainActivity streams the ZIP and never lets an OutOfMemoryError reach the game.
//   runtime/ai/node.exe tools/tests/test_mod_big_mods_dec12.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const enc = (v) =>
  new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

// ---- A browser for Node: storage, a document that keeps its listeners, IndexedDB ---------------------------------------
const noop = () => {};
const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
};
globalThis.sessionStorage = globalThis.localStorage;
const node = () =>
  new Proxy(
    {},
    {
      get: (t, k) =>
        k in t
          ? t[k]
          : k === "style" || k === "dataset"
            ? (t[k] = {})
            : k === "classList"
              ? (t[k] = {
                  add: noop,
                  remove: noop,
                  toggle: noop,
                  contains: () => false,
                })
              : noop,
      set: (t, k, v) => ((t[k] = v), true),
    },
  );
const listeners = new Map(),
  elements = new Map();
globalThis.document = {
  hidden: false,
  addEventListener: (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  },
  removeEventListener: noop,
  getElementById: (id) => elements.get(id) || null,
  createElement: node,
  createElementNS: node,
  createTextNode: node,
  querySelector: () => null,
  querySelectorAll: () => [],
  body: node(),
  head: node(),
  documentElement: node(),
  fonts: [],
};
globalThis.location = {
  href: "http://localhost/",
  search: "",
  hostname: "localhost",
  protocol: "http:",
  origin: "http://localhost",
};
globalThis.window = globalThis;
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.MutationObserver = class {
  observe() {}
  disconnect() {}
};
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
const storeOf = (name, s) => {
  const rows =
    idb.get(name + "/" + s) ||
    idb.set(name + "/" + s, new Map()).get(name + "/" + s);
  return {
    getAll: () => req(() => [...rows.values()].map((v) => structuredClone(v))),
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
        onversionchange: null,
        onclose: null,
        close: noop,
        objectStoreNames: { contains: (s) => idb.has(name + "/" + s) },
        createObjectStore(s) {
          if (!idb.has(name + "/" + s)) idb.set(name + "/" + s, new Map());
          return storeOf(name, s);
        },
        transaction() {
          const tx = { objectStore: (s) => storeOf(name, s) };
          setTimeout(() => tx.oncomplete?.(), 5);
          return tx;
        },
      };
      r.result = db;
      if (!idb.has(name + "/meta")) {
        r.transaction = { objectStore: (s) => storeOf(name, s) };
        r.onupgradeneeded?.();
      }
      setTimeout(() => r.onsuccess?.(), 5);
    });
    return r;
  },
};

const Z = await import("../../android/web/mod-zip.js");
const S = await import("../../android/web/mod-store.js");

// A mod ZIP: mod.json, a card list and `pictures` pictures.
async function modZip(id, pictures = 3, bytes = 64) {
  const entries = new Map([
    ["mod.json", JSON.stringify({ format: 1, id, name: id, version: "1.0.0" })],
    [
      "cards/cards.json",
      JSON.stringify({
        add: [
          {
            id: 201000001,
            name: id + " card",
            type: "Normal Monster",
            race: "Warrior",
            attribute: "DARK",
            level: 4,
            atk: 1000,
            defense: 1000,
            desc: "x",
          },
        ],
      }),
    ],
  ]);
  for (let i = 0; i < pictures; i++) {
    const b = new Uint8Array(bytes);
    b[0] = i & 255;
    b[1] = i >> 8;
    entries.set(`pics/${201000001 + i}.jpg`, b);
  }
  return Z.writeZip(entries);
}

// ---- 1. Progress while a ZIP is read -------------------------------------------------------------------------------------
{
  const zip = await modZip("progress-mod", 250),
    total = 252;
  for (const [label, input, options] of [
    ["in memory", new Uint8Array(await zip.arrayBuffer()), {}],
    ["in slices", zip, { blobs: true }],
  ]) {
    const calls = [];
    await Z.readZip(input, {
      ...options,
      onProgress: (done, count) => calls.push([done, count]),
    });
    assert.deepEqual(
      calls,
      [
        [0, total],
        [100, total],
        [200, total],
        [total, total],
      ],
      `readZip ${label}: progress every 100 files, then done`,
    );
  }
}

// ---- 1b. WebKit: stored files are copied out of the ZIP, not kept as slices of it ----------------------------------------
{
  assert.equal(
    Z.slicesCopyWholeFile(
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15 YGORogueDuelistLinux/6",
    ),
    true,
    "the Linux app (WebKitGTK)",
  );
  assert.equal(
    Z.slicesCopyWholeFile(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1",
    ),
    true,
    "any iPhone browser",
  );
  for (const ua of [
    "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
    "Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0",
  ])
    assert.equal(
      Z.slicesCopyWholeFile(ua),
      false,
      "Chromium and Firefox keep slices: " + ua,
    );
  const zip = await modZip("webkit-mod", 3),
    SLICE = Symbol("slice"),
    slice = Blob.prototype.slice;
  Blob.prototype.slice = function (...args) {
    const part = slice.apply(this, args);
    part[SLICE] = true;
    return part;
  };
  try {
    const kept = await Z.readZip(zip, { blobs: true, copySlices: false }),
      copied = await Z.readZip(zip, { blobs: true, copySlices: true });
    // Since Dec 13 (test_mod_fixes_dec13.mjs) files up to 4 MB are copied out of the one pass over the ZIP everywhere;
    // only larger stored files stay slices on Chromium.
    assert.equal(
      kept.get("pics/201000001.jpg")[SLICE],
      undefined,
      "Chromium: a small stored picture is its own Blob too (Dec 13)",
    );
    assert.equal(
      copied.get("pics/201000001.jpg")[SLICE],
      undefined,
      "WebKit: a stored picture is its own Blob",
    );
    assert.equal(copied.get("pics/201000001.jpg").size, 64);
    assert.equal(copied.get("pics/201000001.jpg").type, "image/jpeg");
    assert.deepEqual(
      new Uint8Array(await copied.get("pics/201000002.jpg").arrayBuffer()),
      new Uint8Array(await kept.get("pics/201000002.jpg").arrayBuffer()),
      "with the same bytes",
    );
  } finally {
    Blob.prototype.slice = slice;
  }
}

// ---- 2. Android streams the mods folder's ZIPs --------------------------------------------------------------------------
const zips = new Map(),
  reads = [],
  fetched = [];
let beforeFetch = null;
const listing = () =>
  JSON.stringify({
    path: "/storage/Android/data/com.shadowrun.game/files/Mods",
    files: [...zips].map(([name, z]) => ({
      name,
      size: z.claimed ?? z.blob.size,
      modified: z.modified,
    })),
  });
const android = {
  modsFolderList: listing,
  readModFile: (name) => {
    reads.push(name);
    throw Error("Java exception was raised during method invocation");
  },
  modsFolderFileUrl: (name) =>
    zips.has(name)
      ? `https://appassets.androidplatform.net/__mods-folder/${encodeURIComponent(name)}`
      : "",
};
globalThis.ShadowNative = android;
globalThis.fetch = async (url) => {
  const name = decodeURIComponent(
    String(url).split("/__mods-folder/")[1] || "",
  );
  fetched.push(name);
  beforeFetch?.(name);
  const z = zips.get(name);
  return z ? new Response(z.blob) : new Response("", { status: 404 });
};
const F = await import("../../android/web/mod-folder.js");
const SEEN = "ygo-mods-folder-v1",
  seen = () => JSON.parse(localStorage.getItem(SEEN) || "{}");

// A ZIP the folder lists as 100 MB: over the old 64 MB limit, read as a stream, never through readModFile.
zips.set("era-cards.zip", {
  blob: await modZip("era-cards"),
  claimed: 100 * 1048576,
  modified: 1,
});
let got = await F.syncModsFolder();
assert.deepEqual(got.problems, [], "no problem for a large ZIP");
assert.deepEqual(got.installed, ["era-cards"], "the large ZIP is installed");
assert.deepEqual(
  reads,
  [],
  "Android does not read the ZIP through the bridge any more",
);
assert.deepEqual(fetched, ["era-cards.zip"], "it is streamed once");
assert.equal(
  (await S.getModInfo("era-cards")).from,
  "era-cards.zip",
  "the mod remembers its ZIP",
);
assert.equal(
  seen()["era-cards.zip"],
  `${100 * 1048576}:1`,
  "its mark is saved",
);

// Removed in the Mods window: the unchanged ZIP does not bring it back.
await S.deleteMod("era-cards");
fetched.length = 0;
got = await F.syncModsFolder();
assert.deepEqual(
  [got.installed, fetched],
  [[], []],
  "a removed mod stays removed while its ZIP is unchanged",
);

// Marks are saved after each ZIP: while the second ZIP is read, the first one's mark is already stored.
zips.set("b-relics.zip", { blob: await modZip("b-relics"), modified: 2 });
zips.set("c-duelists.zip", { blob: await modZip("c-duelists"), modified: 3 });
const during = {};
beforeFetch = (name) => {
  during[name] = seen();
};
got = await F.syncModsFolder();
beforeFetch = null;
assert.deepEqual(got.installed, ["b-relics", "c-duelists"]);
assert.equal(
  during["c-duelists.zip"]["b-relics.zip"],
  `${zips.get("b-relics.zip").blob.size}:2`,
  "the first ZIP is marked done before the next is read",
);
assert.equal(
  during["c-duelists.zip"]["c-duelists.zip"],
  `trying 1 ${zips.get("c-duelists.zip").blob.size}:3`,
  'the ZIP being read is marked "trying"',
);

// A start that stopped during a ZIP tries it once more; two stopped starts skip it with a message.
zips.set("d-huge.zip", { blob: await modZip("d-huge"), modified: 4 });
const dMark = `${zips.get("d-huge.zip").blob.size}:4`;
localStorage.setItem(
  SEEN,
  JSON.stringify({ ...seen(), "d-huge.zip": `trying 1 ${dMark}` }),
);
got = await F.syncModsFolder();
assert.deepEqual(
  got.installed,
  ["d-huge"],
  "one stopped start: the ZIP is tried again",
);
await S.deleteMod("d-huge");
localStorage.setItem(
  SEEN,
  JSON.stringify({ ...seen(), "d-huge.zip": `trying 2 ${dMark}` }),
);
fetched.length = 0;
got = await F.syncModsFolder();
assert.deepEqual(fetched, [], "two stopped starts: the ZIP is not read again");
assert.match(
  got.problems.join("\n"),
  /d-huge\.zip stopped the game twice.*Install a mod/,
  "and the player is told to install it from the Mods window",
);
assert.equal(
  seen()["d-huge.zip"],
  dMark,
  "it is not skipped again at every start",
);

// A ZIP that left the folder is forgotten.
zips.delete("d-huge.zip");
await F.syncModsFolder();
assert.equal(
  "d-huge.zip" in seen(),
  false,
  "a ZIP no longer in the folder is forgotten",
);

// An older app (no modsFolderFileUrl): Base64 through the bridge, up to 64 MB, and a failed read is a message.
delete android.modsFolderFileUrl;
zips.set("e-old.zip", {
  blob: await modZip("e-old"),
  claimed: 70 * 1048576,
  modified: 5,
});
got = await F.syncModsFolder();
assert.match(
  got.problems.join("\n"),
  /e-old\.zip was not installed: larger than 64 MB/,
  "older apps keep the 64 MB limit",
);
zips.set("f-old.zip", { blob: await modZip("f-old"), modified: 6 });
reads.length = 0;
android.readModFile = (name) => {
  reads.push(name);
  return "";
};
got = await F.syncModsFolder();
assert.deepEqual(reads, ["f-old.zip"]);
assert.match(
  got.problems.join("\n"),
  /f-old\.zip was not installed: it could not be read/,
  "an empty answer is a message, not a damaged ZIP",
);
delete globalThis.ShadowNative;

// ---- 4. The Mods window while a large mod is read, saved and removed ---------------------------------------------------
{
  const M = await import("../../android/web/mod-manager.js");
  const toasts = [],
    dialogs = [];
  await M.openModManager({
    toast: (t) => toasts.push(String(t)),
    dialog: (title, body) => dialogs.push({ title, body }),
  });
  const line = { textContent: "" },
    seenLines = [];
  Object.defineProperty(line, "text", { get: () => seenLines });
  const watch = new Proxy(line, {
    set: (t, k, v) => {
      t[k] = v;
      if (k === "textContent") seenLines.push(v);
      return true;
    },
  });
  const big = await modZip("big-pics", 300, 32 * 1024); // about 9.4 MB: a large mod
  assert.ok(big.size > 8 * 1048576);
  const realDialog = dialogs.push.bind(dialogs);
  dialogs.push = (d) => {
    if (/id="mod-progress"/.test(d.body)) elements.set("mod-progress", watch);
    else elements.delete("mod-progress");
    return realDialog(d);
  };
  const file = new File([big], "big-pics.zip", { type: "application/zip" });
  for (const fn of listeners.get("change") || [])
    await fn({ target: { id: "mod-file", files: [file], value: "" } });
  const reading = dialogs.find((d) => /Reading big-pics\.zip/.test(d.body));
  assert.ok(reading, "reading a large mod shows a window that says so");
  assert.ok(
    seenLines.some((t) => /^\d+ of 302 files read$/.test(t)) &&
      seenLines.at(-1) === "Checking the mod…",
    "with the files read so far, then the check",
  );
  assert.match(
    dialogs.at(-1).body,
    /install-confirm/,
    "then the install window",
  );
  const click = async (act, id) => {
    const el = { dataset: { modDo: act, mod: id } };
    for (const fn of listeners.get("click") || [])
      await fn({
        target: { closest: () => el },
        preventDefault: noop,
        stopPropagation: noop,
      });
  };
  await click("install-confirm");
  assert.ok(
    dialogs.some((d) => /Saving big-pics…/.test(d.body)),
    "saving a large mod says so",
  );
  assert.ok(await S.getModInfo("big-pics"), "the mod is installed");
  await click("remove", "big-pics");
  assert.doesNotMatch(
    dialogs.at(-1).body,
    /mods folder/,
    "a mod picked in the window has no folder note",
  );
  await click("remove-confirm", "big-pics");
  assert.ok(
    dialogs.some((d) => /Removing big-pics…/.test(d.body)),
    "removing a large mod says so",
  );
  assert.equal(await S.getModInfo("big-pics"), null, "and it is removed");
  // A mod from the mods folder: Remove says its ZIP is still there.
  await click("remove", "b-relics");
  assert.match(
    dialogs.at(-1).body,
    /It came from b-relics\.zip in the mods folder/,
    "Remove names the folder ZIP",
  );
  // A damaged large ZIP: the reading window goes back to the list, with the reason.
  const n = dialogs.length;
  const broken = new File([big.slice(0, big.size - 200)], "broken.zip");
  for (const fn of listeners.get("change") || [])
    await fn({ target: { id: "mod-file", files: [broken], value: "" } });
  assert.match(
    toasts.at(-1),
    /not a ZIP|damaged/,
    "a damaged ZIP is a message",
  );
  assert.ok(
    dialogs.slice(n).at(-1).title !== "Install mod" ||
      !/mod-progress/.test(dialogs.at(-1).body),
    "and the reading window does not stay open",
  );
}

// ---- 5. MainActivity ------------------------------------------------------------------------------------------------------
{
  const java = fs.readFileSync(
    path.join(ROOT, "android/src/com/shadowrun/game/MainActivity.java"),
    "utf8",
  );
  assert.match(
    java,
    /@JavascriptInterface public String modsFolderFileUrl\(String name\)/,
    "the bridge gives the stream address",
  );
  assert.match(
    java,
    /path\.startsWith\(MODS_FOLDER_PATH\)\) return store\.modFileResponse/,
    "requests for it are answered with the file",
  );
  assert.match(
    java,
    /new WebResourceResponse\("application\/zip",null,200,"OK",headers,in\)/,
    "as a stream",
  );
  assert.match(java, /MAX_MOD_BYTES=2L\*1024\*1024\*1024/, "up to 2 GB");
  assert.equal(
    (java.match(/OutOfMemoryError/g) || []).length >= 2,
    true,
    "the old Base64 read cannot throw out of memory into the game",
  );
  assert.match(
    java,
    /ZIPs up to 2 GB are installed from here/,
    "the folder README says so",
  );
  const loader = fs.readFileSync(
    path.join(ROOT, "android/web/mod-loader.js"),
    "utf8",
  );
  assert.match(
    loader,
    /a large mod is still being installed/,
    "a start that does not wait for a large ZIP says so",
  );
}

console.log(
  "PASS big mods: progress while reading, WebKit copies stored files out of the ZIP, Android streams folder ZIPs past 64 MB without the Java error, marks saved per ZIP, stopped ZIPs skipped after two starts, removed mods stay removed, the Mods window says reading/saving/removing, Remove names the folder ZIP",
);
