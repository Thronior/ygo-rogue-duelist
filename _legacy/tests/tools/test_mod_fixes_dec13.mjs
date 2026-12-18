// Mod loader reports after 0.2.60 (Discord #mod threads, Dec 13):
//   1. A big ZIP is read in one pass from its start to its end (mod-zip.js readZipBlob): an 11,000-file mod took 2-6
//      hours on Android, where each file's own reads (header, data, hash) could read a picked ZIP from its start again.
//      The counter counts the mod's files only (it ran to 19,000 for 11,000 files and jumped there), and the files'
//      hashes are taken while they are read, so mod-format.js modHash reads none of them back.
//   2. A mod stored under a number id (mod.json "id": 1013) is found, turned off and removed by the Mods window, which asks
//      for "1013"; ids are text from now on. A mod's files without its meta record are listed again so they can go.
//   3. A mod removed in the Mods window stays out when its mods folder ZIP is unchanged, also after the folder was listed
//      empty once, and when the removal came while the ZIP was still being installed; a changed ZIP installs again.
//   4. Android: a mod whose stored pictures the device lost is named at the start and, from the mods folder, installed
//      again; in another language a mod's card picture is no longer redrawn from the game's own scan (localized-cards.js).
//   5. A won duel always sends its result (mobile.js endStep): a presentation step that fails or never ends is skipped.
//   runtime/ai/node.exe tools/tests/test_mod_fixes_dec13.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const noop = () => {};
const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
};

// ---- An IndexedDB for Node that keeps keys as they are (a number key is not the same as its text) --------------------------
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

const Z = await import("../../android/web/mod-zip.js");
const FMT = await import("../../android/web/mod-format.js");
const S = await import("../../android/web/mod-store.js");

// ---- 1. One pass over a big ZIP ---------------------------------------------------------------------------------------------
// A ZIP as ZIP tools make it (Python's zipfile): folder entries, macOS's __MACOSX copies, deflated pictures (Windows and
// 7-Zip deflate everything), stored pictures, a 5 MB stored and a 5 MB deflated file (read piece by piece), text files.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-mods13-"));
const zipPath = path.join(tmp, "all-in-one.zip"),
  PICTURES = 3000;
execFileSync(path.join(ROOT, "python/python.exe"), [
  "-I",
  "-c",
  `
import zipfile,sys,random
r=random.Random(5)
with zipfile.ZipFile(sys.argv[1],'w') as z:
 z.writestr('all-in-one/','')
 z.writestr('all-in-one/mod.json','{"format":1,"id":"all-in-one","name":"All in one","version":"1.0.13"}',zipfile.ZIP_DEFLATED)
 z.writestr('all-in-one/cards/','')
 z.writestr('all-in-one/cards/cards.json','{"add":[]}',zipfile.ZIP_DEFLATED)
 for i in range(${PICTURES}):
  if i%500==0:z.writestr('all-in-one/pics/set%d/'%i,'')
  z.writestr('all-in-one/pics/%d.jpg'%(201000000+i),bytes([i%256,i//256])+bytes(r.getrandbits(8) for _ in range(40))+b'\\0'*200,zipfile.ZIP_DEFLATED if i%2 else zipfile.ZIP_STORED)
  if i%3==0:z.writestr('__MACOSX/all-in-one/pics/._%d.jpg'%(201000000+i),b'junk')
 z.writestr('all-in-one/sound/big.ogg',bytes(r.getrandbits(8) for _ in range(5*1048576)),zipfile.ZIP_STORED)
 z.writestr('all-in-one/textures/big.bin',b'abc'*(2*1048576),zipfile.ZIP_DEFLATED)
`,
  zipPath,
]);
const zipBytes = fs.readFileSync(zipPath),
  zip = new Blob([zipBytes]);
// Each read of the ZIP is counted: slices read on their own, and passes over it.
const counts = { slices: 0, streams: 0, arrayBuffers: 0 };
const proto = Blob.prototype,
  { slice, stream, arrayBuffer } = proto;
const sliced = new WeakSet();
proto.slice = function (...args) {
  const part = slice.apply(this, args);
  if (this === zip || sliced.has(this)) sliced.add(part);
  return part;
};
proto.stream = function () {
  if (this === zip) counts.streams++;
  else if (sliced.has(this)) counts.slices++;
  return stream.call(this);
};
proto.arrayBuffer = function () {
  if (sliced.has(this)) counts.slices++;
  else if (this !== zip) counts.arrayBuffers++;
  return arrayBuffer.call(this);
};
let files,
  progress = [];
const started = Date.now();
try {
  files = await Z.readZip(zip, {
    blobs: true,
    onProgress: (done, total) => progress.push([done, total]),
  });
} finally {
  proto.slice = slice;
  proto.stream = stream;
  proto.arrayBuffer = arrayBuffer;
}
const fileCount = 2 + PICTURES + 2;
assert.equal(
  files.size,
  fileCount,
  "every file of the mod, from the folder that holds mod.json, without __MACOSX",
);
assert.ok(
  files.has("mod.json") &&
    files.has("pics/201000000.jpg") &&
    files.has("sound/big.ogg"),
  "read from the mod's folder",
);
assert.equal(counts.streams, 1, "the ZIP is read in one pass");
assert.ok(
  counts.slices <= 4,
  `only the end record and the file list are read on their own (${counts.slices} slice reads; one per file before)`,
);
assert.deepEqual(
  progress[0],
  [0, fileCount],
  "the counter counts the mod's files, not folders or left-out files",
);
assert.deepEqual(progress.at(-1), [fileCount, fileCount]);
assert.ok(
  progress.every(([done, total]) => total === fileCount && done <= total),
  "the total never changes",
);
for (let i = 1; i < progress.length - 1; i++)
  assert.equal(progress[i][0] - progress[i - 1][0], 100, "every 100 files");
// The same files as the in-memory reader, which reads the whole ZIP at once.
const whole = await Z.readZip(new Uint8Array(zipBytes));
assert.deepEqual([...files.keys()].sort(), [...whole.keys()].sort());
for (const name of [
  "mod.json",
  "cards/cards.json",
  "pics/201000000.jpg",
  "pics/201000001.jpg",
  "pics/201002999.jpg",
  "sound/big.ogg",
  "textures/big.bin",
]) {
  const a = files.get(name),
    b = whole.get(name),
    bytes = async (v) =>
      v instanceof Uint8Array ? v : new Uint8Array(await v.arrayBuffer());
  assert.deepEqual(await bytes(a), await bytes(b), name);
}
assert.ok(
  files.get("pics/201000001.jpg") instanceof Blob &&
    files.get("pics/201000001.jpg").type === "image/jpeg",
  "pictures are Blobs with their type",
);
assert.ok(files.get("mod.json") instanceof Uint8Array, "text files are bytes");
assert.equal(
  files.get("textures/big.bin").size,
  6 * 1048576,
  "a large deflated file is unpacked piece by piece",
);
// The hashes were taken while reading: inspectMod reads no picture back, and the hash is the in-memory reader's.
counts.arrayBuffers = 0;
proto.arrayBuffer = function () {
  if (this instanceof Blob && this.size <= 4 * 1048576) counts.arrayBuffers++;
  return arrayBuffer.call(this);
};
let info;
try {
  info = await FMT.inspectMod(files);
} finally {
  proto.arrayBuffer = arrayBuffer;
}
assert.equal(counts.arrayBuffers, 0, "no small file is read back to hash it");
assert.equal(
  info.hash,
  (await FMT.inspectMod(whole)).hash,
  "the same hash as the in-memory reader",
);
assert.ok(
  Z.knownHash(files.get("pics/201000002.jpg")),
  "a picture's hash is known",
);
console.log(`  one pass: ${fileCount} files in ${Date.now() - started} ms`);

// Two list entries pointing at the same data (the pass has gone past it): read on its own, same bytes.
{
  const entries = new Map([
    ["mod.json", '{"format":1,"id":"twin","name":"Twin"}'],
    ["a.png", new Uint8Array(300).fill(7)],
  ]);
  const made = new Uint8Array(await (await Z.writeZip(entries)).arrayBuffer()),
    view = new DataView(made.buffer);
  // A second directory entry for a.png's data, named b.png.
  let end = made.length - 22;
  const dirOffset = view.getUint32(end + 16, true),
    dirSize = view.getUint32(end + 12, true);
  let p = dirOffset,
    aEntry = null;
  for (let n = 0; n < 2; n++) {
    const len = view.getUint16(p + 28, true),
      name = new TextDecoder().decode(made.subarray(p + 46, p + 46 + len)),
      size = 46 + len;
    if (name === "a.png") aEntry = made.slice(p, p + size);
    p += size;
  }
  const twin = aEntry.slice();
  twin.set(new TextEncoder().encode("b.png"), 46);
  const out = new Uint8Array(made.length + twin.length),
    ov = new DataView(out.buffer);
  out.set(made.subarray(0, dirOffset + dirSize));
  out.set(twin, dirOffset + dirSize);
  out.set(
    made.subarray(dirOffset + dirSize),
    dirOffset + dirSize + twin.length,
  );
  const e = dirOffset + dirSize + twin.length;
  ov.setUint16(e + 8, 3, true);
  ov.setUint16(e + 10, 3, true);
  ov.setUint32(e + 12, dirSize + twin.length, true);
  const read = await Z.readZip(new Blob([out]), { blobs: true });
  assert.deepEqual(
    new Uint8Array(await read.get("b.png").arrayBuffer()),
    new Uint8Array(300).fill(7),
    "a second entry for the same data",
  );
  assert.deepEqual(
    new Uint8Array(await read.get("a.png").arrayBuffer()),
    new Uint8Array(300).fill(7),
  );
}
// A damaged picture is still refused.
{
  const bad = new Uint8Array(zipBytes);
  const view = new DataView(bad.buffer);
  let dir = view.getUint32(bad.length - 22 + 16, true);
  // The first picture's local header signature broken.
  let p = dir;
  for (;;) {
    const len = view.getUint16(p + 28, true),
      name = new TextDecoder().decode(bad.subarray(p + 46, p + 46 + len));
    if (name.endsWith("201000004.jpg")) {
      view.setUint32(view.getUint32(p + 42, true), 0, true);
      break;
    }
    p += 46 + len + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  await assert.rejects(
    Z.readZip(new Blob([bad]), { blobs: true }),
    /damaged/,
    "a damaged ZIP is refused",
  );
}

// ---- 2. Mods stored under a number id -------------------------------------------------------------------------------------
assert.equal(
  FMT.checkManifest({ id: 1013, name: "Numbered" }).id,
  "1013",
  "a number id is kept as text",
);
{
  // As an older version stored it: key 1013 (a number) in both stores.
  const record = {
    id: 1013,
    manifest: { id: 1013, name: "All in one", version: "1.0.13", requires: [] },
    files: new Map([["mod.json", new Uint8Array([123, 125])]]),
    code: [],
    hash: "h",
    size: 2,
    enabled: true,
    trusted: false,
    order: 0,
    installedAt: 1,
  };
  await S.putMod(record);
  assert.equal((await S.listMods()).length, 1);
  assert.equal(
    (await S.getModInfo("1013"))?.manifest.name,
    "All in one",
    "the Mods window finds it by its text id",
  );
  assert.ok((await S.getMod("1013"))?.files.has("mod.json"), "with its files");
  assert.equal(
    (await S.updateMod("1013", { enabled: false }))?.enabled,
    false,
    "turned off",
  );
  assert.equal((await S.listMods())[0].enabled, false);
  await S.deleteMod("1013");
  assert.deepEqual(await S.listMods(), [], "removed");
  assert.equal(rowsOf("ygo-mods/mods").size, 0, "its files too");
}
{
  // A mod's files without a meta record (not listed before): listed (off) in the Mods window, then removed.
  const record = {
    id: "orphan",
    manifest: { id: "orphan", name: "Orphan", version: "1", requires: [] },
    files: new Map([["mod.json", new Uint8Array([123, 125])]]),
    code: [],
    hash: "h",
    size: 2,
    enabled: true,
    trusted: false,
    order: 0,
    installedAt: 1,
  };
  rowsOf("ygo-mods/mods").set("orphan", structuredClone(record));
  assert.deepEqual(await S.listMods(), [], "the start does not look for them");
  const listed = await S.listMods({ repair: true });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].manifest.name, "Orphan");
  assert.equal(listed[0].enabled, false, "listed off");
  await S.deleteMod("orphan");
  assert.equal(
    rowsOf("ygo-mods/mods").size + rowsOf("ygo-mods/meta").size,
    0,
    "removed from both stores",
  );
}

// ---- 3. Removed mods stay removed with a mods folder ----------------------------------------------------------------------
const zips = new Map();
const modZip = async (id, version = "1.0.0") =>
  Z.writeZip(
    new Map([
      ["mod.json", JSON.stringify({ format: 1, id, name: id, version })],
      ["pics/1.png", new Uint8Array(80).fill(1)],
    ]),
  );
let listEmpty = false,
  beforeFetch = null;
globalThis.ShadowNative = {
  modsFolderList: () =>
    JSON.stringify({
      path: "/Mods",
      files: listEmpty
        ? []
        : [...zips].map(([name, z]) => ({
            name,
            size: z.blob.size,
            modified: z.modified,
          })),
    }),
  modsFolderFileUrl: (name) =>
    zips.has(name)
      ? `https://appassets.androidplatform.net/__mods-folder/${encodeURIComponent(name)}`
      : "",
  readModFile: () => "",
};
globalThis.fetch = async (url) => {
  const name = decodeURIComponent(
    String(url).split("/__mods-folder/")[1] || "",
  );
  await beforeFetch?.(name);
  const z = zips.get(name);
  return z ? new Response(z.blob) : new Response("", { status: 404 });
};
const F = await import("../../android/web/mod-folder.js");
zips.set("all.zip", { blob: await modZip("all-in-one"), modified: 1000 });
let got = await F.syncModsFolder();
assert.deepEqual(got.installed, ["all-in-one"], "installed from the folder");
let mod = await S.getModInfo("all-in-one");
assert.equal(mod.from, "all.zip");
// Removed in the Mods window (mod-manager.js remove-confirm): keepRemoved, then deleteMod.
F.keepRemoved(mod);
await S.deleteMod(mod.id);
got = await F.syncModsFolder();
assert.deepEqual(got.installed, [], "stays removed");
// The folder listed empty once (a chosen folder the app lost access to): the marks of the ZIPs were forgotten, and the
// removed mod came back at the next start.
listEmpty = true;
await F.syncModsFolder();
listEmpty = false;
got = await F.syncModsFolder();
assert.deepEqual(
  got.installed,
  [],
  "stays removed after the folder was listed empty once",
);
assert.equal(await S.getModInfo("all-in-one"), null);
// A new version of the ZIP installs again.
zips.set("all.zip", {
  blob: await modZip("all-in-one", "1.0.14"),
  modified: 2000,
});
got = await F.syncModsFolder();
assert.deepEqual(got.installed, ["all-in-one"], "a changed ZIP installs");
// Removed while its ZIP was still being installed (a large ZIP goes on after the game started): not saved.
zips.set("late.zip", { blob: await modZip("late-mod"), modified: 3000 });
// The mod was installed before by an older version that did not remember its ZIP: found by the ZIP's mod id.
const lateOld = {
  id: "late-mod",
  manifest: { id: "late-mod", name: "late-mod", version: "0.9", requires: [] },
  files: new Map(),
  code: [],
  hash: "old",
  size: 1,
  enabled: true,
  trusted: false,
  order: 5,
  installedAt: 1,
};
await S.putMod(lateOld);
got = await F.syncModsFolder();
assert.deepEqual(
  got.installed,
  ["late-mod"],
  "the newer ZIP replaces the old version",
);
F.keepRemoved({ id: "late-mod", manifest: { id: "late-mod" } });
await S.deleteMod("late-mod");
// The same ZIP in the folder: removed, so not installed again, even though the mod never remembered it.
listEmpty = true;
await F.syncModsFolder();
listEmpty = false;
got = await F.syncModsFolder();
assert.deepEqual(got.installed, [], "found by the ZIP's mod id");
// Removal during an install: the ZIP is read, then removed before it is saved.
zips.set("slow.zip", { blob: await modZip("slow-mod"), modified: 4000 });
beforeFetch = async (name) => {
  if (name === "slow.zip") {
    // The player removes the mod (an older copy of it) while the ZIP is read.
    F.keepRemoved({
      id: "slow-mod",
      from: "slow.zip",
      manifest: { id: "slow-mod" },
    });
  }
};
got = await F.syncModsFolder();
assert.deepEqual(
  got.installed,
  [],
  "removed while its ZIP was read: not saved",
);
assert.equal(await S.getModInfo("slow-mod"), null);
beforeFetch = null;

// The Mods window: Remove of a mod with a number id goes through, and says so.
{
  const src = fs.readFileSync(
    path.join(ROOT, "android/web/mod-manager.js"),
    "utf8",
  );
  assert.match(
    src,
    /if\(mod\)keepRemoved\(mod\);await deleteMod\(mod\?\.id\?\?id\)/,
    "Remove keeps the folder ZIP out and deletes the stored key",
  );
  assert.match(
    src,
    /The mod could not be removed/,
    "a removal that did not happen says so",
  );
  assert.match(
    src,
    /listMods\(\{repair:true\}\)/,
    "the Mods window lists mods without a meta record",
  );
}
// ---- 4. Lost stored files ------------------------------------------------------------------------------------------------
{
  globalThis.location = {
    href: "http://localhost/?nomods",
    search: "?nomods",
    hostname: "localhost",
  };
  const L = await import("../../android/web/mod-loader.js");
  const good = new Blob([new Uint8Array(10)]),
    lost = new Blob([new Uint8Array(10)]);
  lost.slice = () => ({
    arrayBuffer: async () => {
      throw new DOMException("The file was not found", "NotFoundError");
    },
  });
  assert.equal(
    await L.storedFilesReadable({
      files: new Map([
        ["mod.json", new Uint8Array(2)],
        ["a.png", good],
      ]),
    }),
    true,
  );
  assert.equal(
    await L.storedFilesReadable({
      files: new Map([
        ["mod.json", new Uint8Array(2)],
        ["a.png", lost],
      ]),
    }),
    false,
    "a picture that cannot be read",
  );
  assert.equal(
    await L.storedFilesReadable({
      files: new Map([["mod.json", new Uint8Array(2)]]),
    }),
    true,
    "a mod of bytes only",
  );
  // From the mods folder: its ZIP installs again at the next start, though the same version is installed.
  zips.set("pics.zip", { blob: await modZip("pics-mod"), modified: 5000 });
  got = await F.syncModsFolder();
  assert.deepEqual(got.installed, ["pics-mod"]);
  got = await F.syncModsFolder();
  assert.deepEqual(got.installed, [], "the same ZIP once");
  assert.equal(F.installAgain(await S.getModInfo("pics-mod")), true);
  got = await F.syncModsFolder();
  assert.deepEqual(
    got.installed,
    ["pics-mod"],
    "installed again after its files were lost",
  );
  got = await F.syncModsFolder();
  assert.deepEqual(got.installed, [], "and then left alone");
  assert.equal(F.installAgain({ id: "x" }), false, "a mod not from the folder");
  const src = fs.readFileSync(
    path.join(ROOT, "android/web/mod-loader.js"),
    "utf8",
  );
  assert.match(
    src,
    /if\(!await storedFilesReadable\(mod\)\)state\.problems\.push/,
    "the start checks each mod it loads",
  );
}
{
  const C = await import("../../android/web/card-assets.js");
  const src = fs.readFileSync(
    path.join(ROOT, "android/web/localized-cards.js"),
    "utf8",
  );
  assert.match(
    src,
    /&&!modPicture\(id\);/,
    "a card with a mod picture is not redrawn",
  );
  C.artCacheRules.modsOn = true;
  C.artCacheRules.modPath = (p) => p === "assets/cards/46986414.jpg";
  const modPicture = new Function(
    "artCacheRules",
    "return " + /const modPicture=(.*);/.exec(src)[1],
  )(C.artCacheRules);
  assert.equal(modPicture(46986414), true);
  assert.equal(modPicture(89631139), false);
  C.artCacheRules.modsOn = false;
  assert.equal(modPicture(46986414), false, "mods off: every card");
}

// ---- 5. The end of a won duel -------------------------------------------------------------------------------------------
{
  const src = fs.readFileSync(path.join(ROOT, "android/web/mobile.js"), "utf8");
  const endStep = new Function(
    "return " +
      /^async function endStep\(step,ms=20000\)\{.*$/m.exec(src)[0].trim(),
  )();
  const t0 = Date.now();
  await endStep(() => new Promise(() => {}), 200);
  assert.ok(Date.now() - t0 < 1000, "a step that never ends is skipped");
  await endStep(() => {
    throw Error("mod line broke");
  });
  await endStep(async () => {
    throw Error("async");
  });
  let ran = false;
  await endStep(async () => {
    ran = true;
  });
  assert.ok(ran);
  const complete = /async function completeDuel\(winner\)\{.*$/m.exec(src)[0];
  for (const step of [
    "updateCoinMilestones()",
    "finishDuelAnimations(engine)",
    "modDuelEndLine(content,state.run,winner)",
    "duelFinish(winner)",
  ])
    assert.ok(
      complete.includes(`endStep(()=>${step}`),
      step + " cannot stop the result",
    );
  assert.match(
    complete,
    /catch\(error\)\{duelEnding=false;throw error\}/,
    "a failed result leaves Surrender working",
  );
  assert.match(
    src,
    /if\(!snapshot\?\.finished\)throw error;console\.error\('The last answer could not be recorded:'/,
    "the last answer of a finished duel cannot stop it",
  );
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(
  "PASS mod fixes Dec 13: big ZIPs read in one pass (no per-file reads, hashes on the way, file-only counter), number ids found and removed, orphaned mods listed, removed folder mods stay removed, lost mod files named and reinstalled, mod card pictures kept in other languages, duel results always sent",
);
