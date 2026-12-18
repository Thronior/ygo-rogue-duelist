// Mod fixes of Dec 12 (Discord mod reports and the readable-code review's list of bugs on main):
//   1. mod-store.js: a mod's files stay in "mods"; lists, switches, order and options use a small "meta" record, so the
//      start and the Mods window never read every mod's files (17 mods stayed "On after restart", the Mods window
//      crashed, a large mod would not turn off). Mods installed before get their meta record when the database opens.
//      An update keeps the player's options.
//   2. mod-manager.js: Turn on/off, Trust and Update automatically on a mod that is gone redraw the window (TypeError).
//   3. mod_hooks.item_bought: a bought pack fires pack_opened once (it never did), one level deep like a reward pack.
//   4. mod_events: card ids from mods may be names; anything else is a Mods-window problem, not a raw ValueError.
//   4b. A duelist whose starting relic is missing keeps its number; a missing required mod is named as off or not installed;
//       turning a mod on turns its required mods on (and they load first).
//   5. Mod Maker (and effect names for Lua cards): the icon size check works on an ArrayBuffer, the CPU hint summary takes unknown values, relic text
//      says "1 coin", one more copy of a card stays next to its other copies, and mod-maker/lib is the game's files.
//   runtime/ai/node.exe tools/tests/test_mod_fixes_dec12.mjs      (android/web/campaign-files.json must be current)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const enc = (v) =>
  new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

// ---- A browser for Node: storage, a document that keeps its listeners, IndexedDB with stores and cursors --------------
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
const listeners = new Map();
globalThis.document = {
  hidden: false,
  addEventListener: (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  },
  removeEventListener: noop,
  getElementById: () => null,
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
const idb = new Map(); // "db/store" -> Map(key -> value)
const versions = new Map();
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
      const r = {},
        keys = [...rows.keys()];
      let i = 0;
      const step = () =>
        queueMicrotask(() => {
          r.result =
            i < keys.length
              ? {
                  value: structuredClone(rows.get(keys[i])),
                  continue() {
                    i++;
                    step();
                  },
                }
              : null;
          r.onsuccess?.();
        });
      step();
      return r;
    },
  };
};
globalThis.indexedDB = {
  open(name, version = 1) {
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
      if ((versions.get(name) || 0) < version) {
        r.transaction = { objectStore: (s) => storeOf(name, s) };
        r.onupgradeneeded?.();
        versions.set(name, version);
      }
      setTimeout(() => r.onsuccess?.(), 10);
    });
    return r;
  },
};

// ---- 1. The mod store ---------------------------------------------------------------------------------------------------
// A mod installed by the game before Dec 12: database version 1, only the "mods" store.
versions.set("ygo-mods", 1);
const iconBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
idb.set(
  "ygo-mods/mods",
  new Map([
    [
      "old-mod",
      {
        id: "old-mod",
        manifest: {
          format: 1,
          id: "old-mod",
          name: "Old Mod",
          version: "1.0.0",
          icon: "icon.png",
          requires: [],
          loadAfter: [],
        },
        files: new Map([
          ["mod.json", enc({ id: "old-mod" })],
          ["icon.png", iconBytes],
          [
            "packs.json",
            enc({ add: [{ id: "P1", name: "Pack", cards: [1, 2, 3] }] }),
          ],
        ]),
        code: [],
        hash: "h1",
        size: 10,
        enabled: true,
        trusted: false,
        order: 0,
        installedAt: 1,
      },
    ],
  ]),
);
const S = await import("../../android/web/mod-store.js");
const { inspectMod } = await import("../../android/web/mod-format.js");
let list = await S.listMods();
assert.deepEqual(
  list.map((m) => m.id),
  ["old-mod"],
  "a mod installed before gets its meta record when the database opens",
);
assert.equal(list[0].files, undefined, "the list holds no files");
assert.equal(
  list[0].icon instanceof Blob,
  true,
  "the icon is kept as a picture",
);
assert.equal(list[0].looksOnly, false);
assert.ok(list[0].changes.length, "what the mod changes is kept");
assert.ok(
  idb.get("ygo-mods/mods").get("old-mod").files instanceof Map,
  'nothing in "mods" changed',
);

const files = new Map([
  [
    "mod.json",
    enc({
      format: 1,
      id: "new-mod",
      name: "New Mod",
      version: "1.0.0",
      options: [{ id: "hard", label: "Hard", type: "bool", default: false }],
    }),
  ],
  ["sound/music/a.mp3", new Uint8Array(9)],
]);
await S.installMod({ files, ...(await inspectMod(files)) });
list = await S.listMods();
assert.deepEqual(
  list.map((m) => m.id),
  ["old-mod", "new-mod"],
);
assert.equal(list[1].looksOnly, true);
const before = idb.get("ygo-mods/mods").get("new-mod");
await S.updateMod("new-mod", { enabled: false, options: { hard: true } });
assert.equal(
  idb.get("ygo-mods/mods").get("new-mod"),
  before,
  "turning a mod off does not rewrite its files",
);
assert.equal((await S.getModInfo("new-mod")).enabled, false);
const full = await S.getMod("new-mod");
assert.equal(
  full.enabled,
  false,
  "getMod takes the choices from the meta record",
);
assert.ok(
  full.files instanceof Map && full.files.has("sound/music/a.mp3"),
  'and the files from "mods"',
);
await S.moveMod("new-mod", -1);
assert.deepEqual(
  (await S.listMods()).map((m) => m.id),
  ["new-mod", "old-mod"],
);
assert.equal(
  idb.get("ygo-mods/mods").get("new-mod"),
  before,
  "moving a mod does not rewrite its files",
);
const files2 = new Map([
  ...files,
  [
    "mod.json",
    enc({
      format: 1,
      id: "new-mod",
      name: "New Mod",
      version: "1.1.0",
      options: [{ id: "hard", label: "Hard", type: "bool", default: false }],
    }),
  ],
]);
await S.installMod({ files: files2, ...(await inspectMod(files2)) });
const updated = await S.getModInfo("new-mod");
assert.equal(updated.manifest.version, "1.1.0");
assert.deepEqual(
  updated.options,
  { hard: true },
  "an update keeps the player's options",
);
assert.equal(updated.enabled, false, "and the mod stays off");
assert.equal(await S.updateMod("gone", { enabled: true }), null);
await S.deleteMod("old-mod");
assert.equal(await S.getModInfo("old-mod"), null);
assert.equal(await S.getMod("old-mod"), undefined);
assert.equal(
  idb.get("ygo-mods/mods").has("old-mod"),
  false,
  "removing deletes both records",
);

// ---- 2. The Mods window with a mod that is gone -------------------------------------------------------------------------
const M = await import("../../android/web/mod-manager.js");
const toasts = [],
  dialogs = [];
await M.openModManager({
  toast: (t) => toasts.push(String(t)),
  dialog: (title, body) => dialogs.push({ title, body }),
});
assert.match(
  dialogs.at(-1).body,
  /New Mod/,
  "the window lists the installed mods from their meta records",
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
for (const act of [
  "toggle",
  "trust",
  "auto-update",
  "options",
  "remove",
  "save-choice",
]) {
  const n = dialogs.length;
  await click(act, "gone");
  assert.ok(dialogs.length >= n);
}
assert.deepEqual(
  toasts.filter((t) => /TypeError|Cannot read/.test(t)),
  [],
  "no TypeError for a mod that is gone",
);
await click("toggle", "new-mod");
assert.equal(
  (await S.getModInfo("new-mod")).enabled,
  true,
  "a mod that only changes looks turns on at once (looksOnly from the meta record)",
);
assert.equal(
  idb.get("ygo-mods/mods").get("new-mod").files.size,
  files2.size,
  "its files are untouched",
);

// ---- 3 and 4. Python: a bought pack's moments, card ids from mods -------------------------------------------------------
const { patchCampaign } = await import("../../android/web/mod-merge.js");
const MOD = "fix-sample";
const rulesFiles = new Map(
  Object.entries({
    "mod.json": { format: 1, id: MOD, name: "Fix Sample", version: "1.0.0" },
    "run.json": {
      rules: [
        { when: "pack_bought", do: { count: "bought" } },
        { when: "pack_opened", do: { count: "opened", pack: "EN-LOB" } },
      ],
    },
  }).map(([k, v]) => [k, enc(v)]),
);
const rulesInfo = await inspectMod(rulesFiles);
const problems = [],
  campaign = patchCampaign(
    readJson(path.join(WEB, "campaign-files.json")),
    [
      {
        id: MOD,
        manifest: rulesInfo.manifest,
        trusted: false,
        files: rulesFiles,
      },
    ],
    problems,
  );
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-fixes-"));
let out;
try {
  for (const [name, text] of Object.entries(campaign)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  // The Python this checkout has (campaign-files.json is a build copy).
  for (const name of ["game/mod_hooks.py", "game/mod_events.py"])
    fs.copyFileSync(path.join(ROOT, name), path.join(dir, name));
  out = JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", path.join(ROOT, "tools/tests/mod_fixes_dec12_check.py"), dir, MOD],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
assert.deepEqual(
  out.bought.counts,
  { bought: 1, opened: 1 },
  "a bought pack: pack_bought, then pack_opened once (the pack it gives opens no more)",
);
assert.equal(out.bought.added, 9, "the pack pack_opened gives is opened");
assert.equal(out.bought.depth, 0);
assert.deepEqual(
  out.single,
  { bought: 1, opened: 1 },
  "a single opens no pack",
);
assert.equal(
  out.reward.error,
  undefined,
  "bad card ids are no error for the player",
);
assert.deepEqual(
  out.reward_added,
  [46986414, 89631139, 46986414],
  "ids, digits and exact names are cards",
);
assert.equal(out.random.ok, 2);
assert.equal(out.remove.error, undefined);
assert.deepEqual(out.holds_bad, { ok: false });
assert.deepEqual(out.holds_name, { ok: true });
assert.deepEqual(out.trade_bad, { ok: false });
assert.deepEqual(out.trade_ok, { ok: true });
assert.ok(
  out.problems.some((p) => p.includes('"Not A Card"')) &&
    out.problems.some((p) => p.includes('"nope"')),
  "bad ids are named in the Mods window",
);
assert.deepEqual(
  out.relic_row,
  { starting_relic: "random", more_starting_relics: ["random"] },
  "a duelist with missing relics keeps its place",
);
assert.equal(out.relic_problems.length, 2);
assert.ok(
  out.relic_problems.every(
    (p) =>
      p.startsWith("Era Jaden starts with the relic") &&
      p.includes("is the mod that adds it on?"),
  ),
);

// A mod that needs another mod: the Mods window says whether that mod is off or not installed.
const { loadOrder } = await import("../../android/web/mod-format.js");
const needer = {
  id: "era-gx",
  manifest: {
    id: "era-gx",
    name: "Era GX",
    requires: ["era-core"],
    loadAfter: [],
  },
};
const off = loadOrder(
  [needer],
  [
    needer,
    {
      id: "era-core",
      manifest: {
        id: "era-core",
        name: "Era Core",
        requires: [],
        loadAfter: [],
      },
    },
  ],
).problems;
assert.deepEqual(off, [
  "Era GX needs the mod Era Core, which is off: turn it on in Mods.",
]);
const missing = loadOrder([needer]).problems;
assert.equal(missing.length, 1);
assert.equal(
  missing[0],
  'Era GX needs the mod "era-core", which is not installed: get it where you got Era GX.',
);

// Required mods (user, Dec 12: "forces the other mod as well if players try to turn it on"): turning a mod on turns on
// the mods it needs and the mods those need, on its save; missing and untrusted ones are named; they load before it.
const fake = new Map([
  [
    "era-core",
    {
      id: "era-core",
      manifest: { name: "Era Core", requires: ["era-art"] },
      enabled: false,
    },
  ],
  [
    "era-art",
    {
      id: "era-art",
      manifest: { name: "Era Art", requires: [] },
      enabled: false,
      code: ["code/main.js"],
      trusted: false,
    },
  ],
]);
const said = [],
  updates = [];
const turned = await M.turnOnRequired(
  {
    id: "era-gx",
    manifest: {
      name: "Era GX",
      requires: ["era-core", "era-missing", "era-gx"],
    },
    saveChoice: "own",
  },
  {
    info: async (id) => fake.get(id) || null,
    update: async (id, change) => {
      updates.push([id, change]);
      Object.assign(fake.get(id), change);
    },
    toast: (t) => said.push(t),
  },
);
assert.deepEqual(turned.turned, ["Era Core", "Era Art"]);
assert.deepEqual(updates, [
  ["era-core", { enabled: true, saveChoice: "own" }],
  ["era-art", { enabled: true, saveChoice: "own" }],
]);
assert.deepEqual(said, [
  "Era GX needs Era Core and Era Art, so they are on too.",
  'Era GX needs "era-missing", which is not installed: get it where you got Era GX.',
  "Era Art has code: choose Trust… on it to use Era GX.",
]);
assert.deepEqual(
  loadOrder([
    needer,
    {
      id: "era-core",
      manifest: {
        id: "era-core",
        name: "Era Core",
        requires: [],
        loadAfter: [],
      },
    },
  ]).order.map((m) => m.manifest.id),
  ["era-core", "era-gx"],
  "a required mod loads first",
);
// The same through the Mods window: two looks-only mods, the one that needs the other turned on with a click.
for (const [id, requires] of [
  ["look-base", []],
  ["look-needs", ["look-base"]],
]) {
  const f = new Map([
    ["mod.json", enc({ format: 1, id, name: id, version: "1.0.0", requires })],
    ["sound/music/a.mp3", new Uint8Array(9)],
  ]);
  await S.installMod({ files: f, ...(await inspectMod(f)) });
  await S.updateMod(id, { enabled: false });
}
await click("toggle", "look-needs");
assert.equal((await S.getModInfo("look-needs")).enabled, true);
assert.equal(
  (await S.getModInfo("look-base")).enabled,
  true,
  "the required mod turned on with it",
);
assert.ok(
  toasts.includes("look-needs needs look-base, so it is on too."),
  toasts.join(" | "),
);

// ---- 5. Mod Maker ---------------------------------------------------------------------------------------------------------
const store = await import("../../mod-maker/store.js");
// Effect names for a Lua card (B7, user Dec 12: "Fix the activate effect thing"): the Maker writes card.strings, which
// aux.Stringid(id,n) reads, the game keeps them on the card (mod-merge normalizeCard) and the duel engine shows them.
const studio = await import("../../mod-maker/card-studio.js");
assert.deepEqual(
  studio.usedStrings(
    "e1:SetDescription(aux.Stringid(id,0))\ne2:SetDescription(aux.Stringid( id , 2 ))\naux.Stringid(id,0) aux.Stringid(id,16)",
  ),
  [0, 2],
);
const named = { id: 201000123, name: "Two Ways" };
studio.setEffectName(named, 1, "Destroy 1 monster");
assert.deepEqual(named.strings, ["", "Destroy 1 monster"]);
studio.setEffectName(named, 0, "Draw 1 card");
studio.setEffectName(named, 1, " ");
assert.deepEqual(
  named.strings,
  ["Draw 1 card"],
  "empty names at the end are dropped",
);
studio.setEffectName(named, 0, "");
assert.equal(named.strings, undefined, "no names: no strings");
const { normalizeCard } = await import("../../android/web/mod-merge.js");
assert.deepEqual(
  normalizeCard({
    id: 201000123,
    name: "Two Ways",
    type: "Effect Monster",
    race: "Warrior",
    attribute: "DARK",
    strings: ["Draw 1 card", "Destroy 1 monster"],
  }).card.strings,
  ["Draw 1 card", "Destroy 1 monster"],
);
const engineSource = fs.readFileSync(path.join(WEB, "engine.js"), "utf8");
assert.match(
  engineSource,
  /modern\.strings\?\.\[Number\(n&0xfffffn\)\]/,
  "the engine reads a card's strings for aux.Stringid",
);
assert.match(
  fs.readFileSync(path.join(ROOT, "mod-maker/card-studio.js"), "utf8"),
  /e1:SetDescription\(aux\.Stringid\(id,0\)\)/,
  "the Lua template names its effect",
);
const game = readJson(path.join(ROOT, "mod-maker/data/game-data.json"));
store.project.files = {
  "mod.json": {
    format: 1,
    id: "icon-test",
    name: "Icon Test",
    version: "1.0.0",
    icon: "icon.png",
  },
};
store.project.text = {};
store.project.assets = {
  "icon.png": { bytes: new ArrayBuffer(1048577), type: "image/png" },
};
assert.ok(
  store.check(game).some((c) => /larger than 1 MB/.test(c.text)),
  "the icon check works on an ArrayBuffer",
);
store.project.assets = {
  "icon.png": { bytes: new Uint8Array(1048577), type: "image/png" },
};
assert.ok(store.check(game).some((c) => /larger than 1 MB/.test(c.text)));
assert.equal(store.byteSize(new Blob([new Uint8Array(5)])), 5);

// An imported real card switched to "One Lua script" starts from its official script, not the example (Kageaki on
// Discord, Dec 12: imported Mitsurugi Ritual Monsters were "bricks with no effect"); an example left on a real card is
// an export warning.
const studioSource = fs.readFileSync(
  path.join(ROOT, "mod-maker/card-studio.js"),
  "utf8",
);
assert.match(
  studioSource,
  /if\(project\.text\[script\]===undefined&&isRealCard\(id\)&&!card\.effects\?\.length\)\{\n\s*const text=await officialScript\(id\);/,
  "Lua mode loads a real card's official script",
);
assert.match(
  studioSource,
  /if\(!isRealCard\(id\)\)project\.text\[script\]\?\?=LUA_TEMPLATE\(id,card\.name\)/,
  "and never puts the example on a real card",
);
store.project.files = {
  "mod.json": { format: 1, id: "real-lua", name: "Real Lua", version: "1.0.0" },
  "cards/cards.json": {
    add: [
      {
        id: 13332685,
        name: "Ame no Habakiri no Mitsurugi",
        type: "Ritual Effect Monster",
        race: "Reptile",
        attribute: "LIGHT",
        level: 8,
        atk: 3000,
        defense: 0,
      },
    ],
  },
};
store.project.assets = {};
store.project.text = {
  "cards/scripts/c13332685.lua":
    "-- Ame\nlocal s,id=GetID()\nfunction s.initial_effect(c)\n  -- Example: when this card is Normal Summoned, draw 1 card.\nend\n",
};
assert.ok(
  store
    .check(game)
    .some(
      (c) =>
        c.level === "warning" &&
        /Card 13332685 .*the Maker's example/.test(c.text),
    ),
  "the example on a real card is a warning",
);
store.project.text = {
  "cards/scripts/c13332685.lua":
    "--Ame no Habakiri no Mitsurugi\nlocal s,id=GetID()\nfunction s.initial_effect(c)\n\tc:EnableReviveLimit()\nend\n",
};
assert.ok(
  !store.check(game).some((c) => /the Maker's example/.test(c.text)),
  "its official script is not",
);
// Mods exported before: the game keeps a real card's official script when the mod's is the untouched example.
{
  const { patchScripts } = await import("../../android/web/mod-merge.js");
  const example = enc(
    "-- Ame\nlocal s,id=GetID()\nfunction s.initial_effect(c)\n  -- Example: when this card is Normal Summoned, draw 1 card.\nend\n",
  );
  const base = () => ({
    "c13332685.lua": "--official Habakiri",
    "c18176525.lua": "--official Saji",
  });
  const mod = {
    id: "m",
    trusted: true,
    files: new Map([
      ["cards/scripts/c13332685.lua", example],
      ["cards/scripts/c18176525.lua", enc("--my own Saji")],
      ["cards/scripts/c201000005.lua", example],
    ]),
  };
  const out = patchScripts(base(), [mod]);
  assert.equal(
    out["c13332685.lua"],
    "--official Habakiri",
    "an imported real card keeps its official script over the example",
  );
  assert.equal(
    out["c18176525.lua"],
    "--my own Saji",
    "a script written for a real card still replaces it",
  );
  assert.match(
    out["c201000005.lua"],
    /Example/,
    "a mod's own card keeps the example it was given",
  );
}

// Packs from .ydk files (Discord, Dec 12): each card once, Extra and Side Deck cards Rare by default, unique pack IDs.
{
  const edo = await import("../../mod-maker/edopro.js");
  const deck = { name: "Sky", main: [1, 1, 2, 3], extra: [4], side: [2, 5] };
  assert.deepEqual(
    edo.ydkPackLists([deck]),
    [{ name: "Sky", common: [1, 3], rare: [4, 2, 5] }],
    "Main Common, Extra and Side Rare, a card once (Rare wins)",
  );
  assert.deepEqual(edo.ydkPackLists([deck], "common")[0], {
    name: "Sky",
    common: [1, 2, 3, 4, 5],
    rare: [],
  });
  assert.deepEqual(edo.ydkPackLists([deck], "rare")[0].common, []);
  assert.equal(
    edo.packIdFor("Mitsurugi Test Pack!", new Set()),
    "MOD-MITSURUGI-TEST-PACK",
  );
  assert.equal(
    edo.packIdFor("sky", new Set(["MOD-SKY", "MOD-SKY-2"])),
    "MOD-SKY-3",
  );
  assert.equal(edo.packIdFor("???", new Set()), "MOD-PACK");
  assert.match(
    fs.readFileSync(path.join(ROOT, "mod-maker/schemas.js"), "utf8"),
    /openYdkPacks\(rerender,changed\)/,
    "the Packs page has the button",
  );
}

const { hintSummary } = await import("../../mod-maker/cpu-hints-editor.js");
assert.equal(
  hintSummary({ summon: "attack", targets: "weakest" }),
  "Attack Position · targets: the weakest monster",
);
assert.equal(
  hintSummary({ summon: "sideways", targets: "random", set: "sometimes" }),
  'set "sometimes" (unknown) · summon "sideways" (unknown) · targets "random" (unknown)',
  "unknown values from a hand-written cpu.json",
);
assert.equal(
  hintSummary({ summon: "auto", set: "auto" }),
  "The game decides",
  '"auto" is the game deciding',
);

const blocks = await import("../../mod-maker/blocks-editor.js");
blocks.setupBlocks(game);
assert.equal(
  blocks.relicText([
    { when: { k: "always" }, do: [{ k: "duel_coins", n: 1 }] },
  ]),
  "Earn 1 additional coin after each victory.",
);
assert.equal(
  blocks.relicText([
    { when: { k: "always" }, do: [{ k: "duel_coins", n: 11 }] },
  ]),
  "Earn 11 additional coins after each victory.",
);
assert.ok(
  !/\x08/.test(
    fs.readFileSync(path.join(ROOT, "mod-maker/blocks-editor.js"), "utf8"),
  ),
  "no backspace character in a regular expression",
);

const { addCopy } = await import("../../mod-maker/card-picker.js");
assert.deepEqual(
  addCopy([1, 2, 3], 2),
  [1, 2, 2, 3],
  "one more copy goes next to the others",
);
assert.deepEqual(addCopy(["A", "B", "A"], "A"), ["A", "B", "A", "A"]);
assert.deepEqual(addCopy([1, 2], 4), [1, 2, 4], "a new card goes to the end");
assert.deepEqual(addCopy(undefined, 4), [4]);

for (const name of [
  "mod-zip.js",
  "mod-format.js",
  "mod-options.js",
  "mod-cosmetics.js",
  "randomized-card-art.js",
])
  assert.ok(
    fs
      .readFileSync(path.join(ROOT, "mod-maker/lib", name))
      .equals(fs.readFileSync(path.join(WEB, name))),
    `mod-maker/lib/${name} is the game's file (python tools/sync_mod_maker_lib.py)`,
  );

console.log(
  'PASS mod fixes Dec 12: meta records for installed mods (old installs moved over, switches never rewrite files, options kept through updates), the Mods window with a missing mod, bought packs open once, card ids from mods, Maker icon check, CPU hint summary, "1 coin", copies kept together, Maker lib copies',
);
process.exit(0);
