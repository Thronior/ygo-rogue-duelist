// Mod patch notes and updates (android/web/mod-updates.js, user 2026-12-09): changelog formats, the "What's new" window
// after an update, the daily update check against a fake update server (stubbed fetch), sha256 and id checks,
// automatic installs and trust that is asked again when an update changes code.
//   runtime/ai/node.exe tools/tests/test_mod_updates.mjs
import assert from "node:assert/strict";
import crypto from "node:crypto";

// ---- A browser for Node: localStorage, a small IndexedDB, a document with no open windows --------------------------
const noop = () => {};
const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
};
const el = () => ({
  setAttribute: noop,
  append: noop,
  remove: noop,
  addEventListener: noop,
  removeEventListener: noop,
  querySelector: () => null,
  querySelectorAll: () => [],
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  style: {},
  dataset: {},
});
globalThis.document ??= {
  hidden: false,
  addEventListener: noop,
  removeEventListener: noop,
  getElementById: () => null,
  createElement: el,
  querySelector: () => null,
  querySelectorAll: () => [],
  body: el(),
  head: el(),
  documentElement: el(),
};
globalThis.location ??= {
  href: "http://localhost/",
  search: "",
  hostname: "localhost",
};
globalThis.window ??= { addEventListener: noop, removeEventListener: noop };
// One Map per object store (mod-store.js keeps a mod's files in "mods" and the rest in "meta", Dec 12).
const stores = new Map(),
  rows = (name) => stores.get(name) || stores.set(name, new Map()).get(name);
const request = (fn) => {
  const r = {};
  queueMicrotask(() => {
    r.result = fn();
    r.onsuccess?.();
  });
  return r;
};
globalThis.indexedDB = {
  open() {
    const r = {};
    queueMicrotask(() => {
      const db = {
        onversionchange: null,
        onclose: null,
        objectStoreNames: { contains: (s) => stores.has(s) },
        createObjectStore: (s) => {
          rows(s);
        },
        transaction() {
          const store = (name) => ({
            getAll: () =>
              request(() =>
                [...rows(name).values()].map((v) => structuredClone(v)),
              ),
            get: (id) =>
              request(() =>
                rows(name).has(id)
                  ? structuredClone(rows(name).get(id))
                  : undefined,
              ),
            put: (v) =>
              request(() => {
                rows(name).set(v.id, structuredClone(v));
                return v.id;
              }),
            delete: (id) =>
              request(() => {
                rows(name).delete(id);
              }),
          });
          const tx = { objectStore: store };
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

const { writeZip } = await import("../../android/web/mod-zip.js");
const { inspectMod } = await import("../../android/web/mod-format.js");
const { installMod, getMod, updateMod, deleteMod } =
  await import("../../android/web/mod-store.js");
const U = await import("../../android/web/mod-updates.js");

const enc = (v) =>
  new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const manifest = (version, extra = {}) => ({
  format: 1,
  id: "upd-test",
  name: "Update Test",
  version,
  updateUrl:
    "https://raw.githubusercontent.com/modder/upd-test/main/update.json",
  ...extra,
});
const modFiles = (version, { code = "", extra = {}, more = [] } = {}) =>
  new Map([
    ["mod.json", enc(manifest(version, extra))],
    ["cards.json", enc({ cards: [] })],
    ...(code ? [["menu/hello.js", enc(code)]] : []),
    ...more,
  ]);
const zipBytes = async (files) =>
  new Uint8Array(await (await writeZip(files)).arrayBuffer());
const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const install = async (files, trusted = false) => {
  const info = await inspectMod(files);
  return installMod({ files, ...info }, { trusted });
};

// ---- Versions and changelogs ----------------------------------------------------------------------------------------
assert.equal(U.compareVersions("1.10.0", "1.9.2"), 1);
assert.equal(U.compareVersions("1.2", "1.2.0"), 0);
assert.equal(U.compareVersions("1.2.0-beta", "1.2.0"), -1);
assert.equal(U.compareVersions("v2.0.0", "1.99"), 1);
const md =
  "# Changes\n\n## 1.2.0 (2026-12-09)\n- New card\n- Fixed a crash\n\n## 1.1.0\n- Shop tweak\n";
assert.deepEqual(U.parseChangesMd(md), [
  {
    version: "1.2.0",
    date: "2026-12-09",
    notes: ["New card", "Fixed a crash"],
  },
  { version: "1.1.0", date: "", notes: ["Shop tweak"] },
]);
const log = [
  { version: "1.0.0", notes: ["First"] },
  { version: "1.2.0", date: "2026-12-09", notes: "One note" },
  { version: "1.1.0", notes: ["B"] },
];
assert.deepEqual(
  U.changelog(new Map(), { changelog: log }).map((e) => e.version),
  ["1.2.0", "1.1.0", "1.0.0"],
  "mod.json changelog, newest first",
);
assert.deepEqual(
  U.changelog(new Map([["changes.json", enc({ versions: log })]]), {}).map(
    (e) => e.notes,
  ),
  [["One note"], ["B"], ["First"]],
  "changes.json",
);
assert.equal(
  U.changelog(new Map([["CHANGES.md", enc(md)]]), {})[0].notes.length,
  2,
  "CHANGES.md",
);
assert.deepEqual(
  U.notesBetween(
    U.changelog(new Map(), { changelog: log }),
    "1.0.0",
    "1.2.0",
  ).map((e) => e.version),
  ["1.2.0", "1.1.0"],
);
assert.match(
  U.notesMarkup([{ version: "1.2.0", date: "", notes: ["<b>x</b>"] }]),
  /&lt;b&gt;x&lt;\/b&gt;/,
  "notes are escaped",
);

// ---- The update file ---------------------------------------------------------------------------------------------------
// Updates come from GitHub only (user 2026-12-09: "Keep GitHub only").
const ZIP = "https://github.com/a/b/releases/download/v1.1.0/m.zip";
assert.deepEqual(
  U.readUpdateFile({ version: "1.1.0", url: ZIP, notes: ["a", "b"] }),
  {
    version: "1.1.0",
    url: "https://gh-proxy.org/" + ZIP,
    notes: "a\nb",
    sha256: "",
  },
);
assert.throws(
  () => U.readUpdateFile({ version: "1.1.0", url: "https://a.example/m.zip" }),
  /GitHub/,
  "a ZIP elsewhere is refused",
);
assert.throws(
  () =>
    U.readUpdateFile({ version: "1.1.0", url: "http://github.com/a/b/m.zip" }),
  /GitHub/,
);
assert.throws(() => U.readUpdateFile({ url: ZIP }), /version/);
assert.throws(
  () => U.readUpdateFile({ version: "1", url: ZIP, sha256: "abc" }),
  /64 hex/,
);
assert.deepEqual(U.updateSource("https://github.com/modder/my-mod"), {
  kind: "release",
  api: "https://api.github.com/repos/modder/my-mod/releases/latest",
});
assert.deepEqual(
  U.updateSource("https://github.com/modder/my-mod/releases/latest/"),
  {
    kind: "release",
    api: "https://api.github.com/repos/modder/my-mod/releases/latest",
  },
);
assert.deepEqual(
  U.updateSource("https://api.github.com/repos/m/x/releases/latest"),
  { kind: "release", api: "https://api.github.com/repos/m/x/releases/latest" },
);
assert.deepEqual(
  U.updateSource("https://raw.githubusercontent.com/m/x/main/u.json"),
  {
    kind: "file",
    url: "https://gh-proxy.org/https://raw.githubusercontent.com/m/x/main/u.json",
  },
);
assert.match(
  U.updateSource("https://mods.example/u.json").error,
  /must come from GitHub/,
);
assert.match(U.updateSource("http://github.com/m/x").error, /https/);
assert.match(
  U.updateSource("https://api.github.com/users/m").error,
  /latest release/,
);
assert.equal(U.downloadURL("https://evil.example/x.zip"), null);
const digest = "a".repeat(64);
assert.deepEqual(
  U.readRelease({
    tag_name: "v1.3.0",
    body: "Notes",
    assets: [
      { name: "notes.txt" },
      {
        name: "my-mod.zip",
        browser_download_url: ZIP,
        digest: "sha256:" + digest,
      },
    ],
  }),
  {
    version: "1.3.0",
    url: "https://gh-proxy.org/" + ZIP,
    notes: "Notes",
    sha256: digest,
  },
);
assert.throws(() => U.readRelease({ tag_name: "v2", assets: [] }), /no \.zip/);
assert.throws(() => U.readRelease({ assets: [] }), /no tag/);

// ---- A fake update server ---------------------------------------------------------------------------------------------
const UPD =
  "https://gh-proxy.org/https://raw.githubusercontent.com/modder/upd-test/main/update.json";
const server = new Map();
let hits = [];
U.setFetch(async (url) => {
  hits.push(url);
  const body = server.get(url);
  if (body === undefined)
    return {
      ok: false,
      status: 404,
      text: async () => "",
      arrayBuffer: async () => new ArrayBuffer(0),
    };
  if (body instanceof Error) throw body;
  return {
    ok: true,
    status: 200,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    arrayBuffer: async () =>
      body instanceof Uint8Array ? body.slice().buffer : enc(body).buffer,
  };
});

const T = 1.8e12;
// v1.0.0 installed, trusted, with code. The server has v1.1.0 with the same code.
const CODE = "export default 1;";
await install(modFiles("1.0.0", { code: CODE }), true);
const v11 = await zipBytes(
  modFiles("1.1.0", {
    code: CODE,
    extra: {
      changelog: [
        { version: "1.1.0", date: "2026-12-09", notes: ["Two new cards"] },
        { version: "1.0.0", notes: ["First"] },
      ],
    },
  }),
);
server.set(UPD, {
  version: "1.1.0",
  url: "https://github.com/modder/upd-test/releases/download/v/upd-test-1.1.0.zip",
  notes: "Server notes",
  sha256: sha(v11),
});
server.set(
  "https://gh-proxy.org/https://github.com/modder/upd-test/releases/download/v/upd-test-1.1.0.zip",
  v11,
);

let result = await U.checkModUpdates({ now: T });
assert.deepEqual(result.problems, []);
assert.equal(result.offers["upd-test"].version, "1.1.0", "v1.1.0 is offered");
assert.equal(
  result.installed.length,
  0,
  'not installed without "Update automatically"',
);
hits = [];
result = await U.checkModUpdates({ now: T + 1000 });
assert.equal(hits.length, 0, "checked at most once a day");
result = await U.checkModUpdates({ now: T + 86400000 });
assert.equal(hits.length, 1, "checked again the next day");

// The Mod Manager row.
const button = (label, act) => `[${act}:${label}]`;
const row = U.updateRowMarkup(await getMod("upd-test"), button);
assert.match(row, /\[update:Update to v1\.1\.0\]/);
assert.match(row, /\[auto-update:Update automatically: Off\]/);
assert.equal(
  U.updateRowMarkup({ id: "x", manifest: { version: "1" } }, button),
  "",
  "no row without an update address",
);

// Downloading: the window shows the notes since the installed version; a bad hash is refused.
const { files: dl, info, old } = await U.downloadUpdate("upd-test");
assert.equal(info.manifest.version, "1.1.0");
assert.equal(old.manifest.version, "1.0.0");
assert.match(
  U.updateNotesMarkup(dl, info.manifest, "1.0.0"),
  /What's new.*v1\.1\.0.*Two new cards/s,
);
assert.doesNotMatch(
  U.updateNotesMarkup(dl, info.manifest, "1.0.0"),
  /First/,
  "only the notes after the installed version",
);
const offers = JSON.parse(localStorage.getItem(U.OFFERS_KEY));
localStorage.setItem(
  U.OFFERS_KEY,
  JSON.stringify({
    ...offers,
    "upd-test": { ...offers["upd-test"], sha256: "0".repeat(64) },
  }),
);
await assert.rejects(U.downloadUpdate("upd-test"), /sha256/);
localStorage.setItem(U.OFFERS_KEY, JSON.stringify(offers));

// Installing it: same code, so the mod stays trusted; the offer is used up; "What's new" shows once.
let record = await U.installUpdate("upd-test");
assert.equal(record.manifest.version, "1.1.0");
assert.equal(record.trusted, true, "unchanged code keeps the trust");
assert.equal(record.needsTrust, false);
assert.equal(U.updateOffer("upd-test"), null);
const shown = [];
assert.equal(
  await U.showModNews(
    { dialog: (title, body) => shown.push({ title, body }) },
    { wait: false },
  ),
  true,
);
assert.equal(shown[0].title, "What's new in Update Test v1.1.0");
assert.match(shown[0].body, /Two new cards/);
assert.doesNotMatch(shown[0].body, /First/);
assert.equal(
  await U.showModNews(
    { dialog: (t, b) => shown.push({ t, b }) },
    { wait: false },
  ),
  false,
  "shown only once",
);

// "Update automatically": v1.2.0 changes the code, so it installs but needs trust again; no changelog, so the update
// file's notes are shown.
await U.setAutoUpdate("upd-test", true);
assert.match(
  U.updateRowMarkup(await getMod("upd-test"), button),
  /Update automatically: On/,
);
const v12 = await zipBytes(modFiles("1.2.0", { code: "export default 2;" }));
server.set(UPD, {
  version: "1.2.0",
  url: "https://github.com/modder/upd-test/releases/download/v/upd-test-1.2.0.zip",
  notes: ["Faster shop", "New art"],
});
server.set(
  "https://gh-proxy.org/https://github.com/modder/upd-test/releases/download/v/upd-test-1.2.0.zip",
  v12,
);
result = await U.checkModUpdates({ force: true, now: 5 });
assert.deepEqual(result.problems, []);
assert.deepEqual(result.installed, ["Update Test v1.2.0"]);
record = await getMod("upd-test");
assert.equal(record.manifest.version, "1.2.0");
assert.equal(record.trusted, false, "changed code asks for trust again");
assert.equal(record.autoUpdate, true, "the switch stays on");
assert.deepEqual(result.offers, {}, "the offer is used up");
shown.length = 0;
await U.showModNews(
  { dialog: (title, body) => shown.push({ title, body }) },
  { wait: false },
);
assert.match(
  shown[0].body,
  /Faster shop\nNew art/,
  "the update file's notes when the mod has no changelog",
);
assert.equal(
  U.codeChanged(
    new Map([["a.lua", enc("x")]]),
    new Map([
      ["a.lua", enc("x")],
      ["b.png", enc("y")],
    ]),
  ),
  false,
  "pictures are not code",
);
assert.equal(
  U.codeChanged(new Map(), new Map([["a.py", enc("x")]])),
  true,
  "new code is a change",
);

// A GitHub repository as the update address: the latest release's tag, its .zip and GitHub's sha256; the API directly,
// then through gh-proxy.org when the API does not answer.
await updateMod("upd-test", { autoUpdate: false });
const relFiles = new Map([
  [
    "mod.json",
    enc({
      format: 1,
      id: "rel-test",
      name: "Release Test",
      version: "1.0.0",
      updateUrl: "https://github.com/modder/rel-test",
    }),
  ],
  ["cards.json", enc({ cards: [] })],
]);
await install(relFiles);
const rel2 = await zipBytes(
  new Map([
    [
      "mod.json",
      enc({
        format: 1,
        id: "rel-test",
        name: "Release Test",
        version: "2.0.0",
        updateUrl: "https://github.com/modder/rel-test",
      }),
    ],
    ["cards.json", enc({ cards: [] })],
  ]),
);
const relZip =
    "https://github.com/modder/rel-test/releases/download/v2.0.0/rel-test.zip",
  API = "https://api.github.com/repos/modder/rel-test/releases/latest";
server.set(API, new TypeError("Failed to fetch"));
server.set("https://gh-proxy.org/" + API, {
  tag_name: "v2.0.0",
  body: "Big update",
  assets: [
    {
      name: "rel-test.zip",
      browser_download_url: relZip,
      digest: "sha256:" + sha(rel2),
    },
  ],
});
server.set("https://gh-proxy.org/" + relZip, rel2);
result = await U.checkModUpdates({ force: true, now: 5.5 });
assert.equal(
  result.offers["rel-test"]?.version,
  "2.0.0",
  "the latest GitHub release is offered (through gh-proxy.org when the API fails)",
);
assert.equal((await U.installUpdate("rel-test")).manifest.version, "2.0.0");
const blocked = new Map([
  [
    "mod.json",
    enc({
      format: 1,
      id: "off-github",
      name: "Off GitHub",
      version: "1.0.0",
      updateUrl: "https://mods.example/x.json",
    }),
  ],
  ["cards.json", enc({ cards: [] })],
]);
await install(blocked);
hits = [];
result = await U.checkModUpdates({ force: true, now: 5.6 });
assert.ok(
  result.problems.some((p) =>
    /Off GitHub: updates must come from GitHub/.test(p),
  ),
  "an address off GitHub is reported",
);
assert.ok(!hits.some((h) => h.includes("mods.example")), "and never fetched");
await deleteMod("off-github");
await deleteMod("rel-test");

// Wrong mod in the ZIP, an older version, a server error, a blocked host (the game's CSP blocks unknown hosts: fetch
// throws a TypeError), plain http.
await updateMod("upd-test", { autoUpdate: false });
const other = await zipBytes(
  new Map([
    [
      "mod.json",
      enc({ format: 1, id: "someone-else", name: "Else", version: "9.0.0" }),
    ],
    ["cards.json", enc({ cards: [] })],
  ]),
);
server.set(UPD, {
  version: "9.0.0",
  url: "https://github.com/modder/upd-test/releases/download/v/other.zip",
});
server.set(
  "https://gh-proxy.org/https://github.com/modder/upd-test/releases/download/v/other.zip",
  other,
);
await U.checkModUpdates({ force: true, now: 6 });
await assert.rejects(U.downloadUpdate("upd-test"), /someone-else/);
server.set(UPD, {
  version: "1.0.5",
  url: "https://github.com/modder/upd-test/releases/download/v/old.zip",
});
result = await U.checkModUpdates({ force: true, now: 7 });
assert.deepEqual(result.offers, {}, "an older version is not offered");
server.delete(UPD);
result = await U.checkModUpdates({ force: true, now: 8 });
assert.match(
  result.problems[0],
  /Update Test: could not check for updates \(GitHub answered 404\)/,
);
server.set(UPD, new TypeError("Failed to fetch"));
result = await U.checkModUpdates({ force: true, now: 9 });
assert.match(result.problems[0], /Failed to fetch/);
const httpFiles = new Map([
  [
    "mod.json",
    enc({
      format: 1,
      id: "plain-http",
      name: "Plain",
      version: "1.0.0",
      updateUrl: "http://mods.example/x.json",
    }),
  ],
  ["cards.json", enc({ cards: [] })],
]);
const httpInfo = await inspectMod(httpFiles);
assert.equal(
  httpInfo.manifest.updateUrl,
  undefined,
  "mod.json drops an update address that is not https",
);

// A changelog entry in mod.json survives the manifest check.
assert.equal(
  (
    await inspectMod(
      modFiles("1.3.0", {
        extra: { changelog: [{ version: "1.3.0", notes: ["x"] }] },
      }),
    )
  ).manifest.changelog[0].version,
  "1.3.0",
);
console.log(
  "PASS mod updates: changelogs, What's new once, daily check, offers, sha256, auto-update, trust on code changes",
);
