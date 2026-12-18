// Shadow Betting progress on linked devices (user, 2026-11-30: "make linking devices also link shadow betting progress (the
// same way it uploads to the cloud essentially)"): idle-bets-link.js keeps one encrypted Shadow Betting save per link on the
// /backup Worker, in the cloud save's own format. The save with more progress wins and nothing is lost: a replaced save stays on
// its device. A Reset on a linked device reaches the others. DeviceSync runs it after every unlock sync.
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
// From the branch worktree, the game's own files (mobile.js, translations, the Workers) are the main checkout's.
const main = (p) => {
  const root = new URL("../../../../" + p, import.meta.url);
  return fs.existsSync(root) ? root : new URL("../" + p, import.meta.url);
};
const rows = new Map();
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: (k) => rows.delete(k),
};
globalThis.location = {
  hostname: "127.0.0.1",
  href: "http://127.0.0.1/",
  search: "",
};
globalThis.window = { addEventListener() {} };
globalThis.addEventListener = () => {};
globalThis.document = {
  hidden: false,
  addEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({}),
};
if (!globalThis.navigator) globalThis.navigator = {};
const L = await import("./web/idle-bets-link.js");
const M = await import("./web/idle-bets-model.js");
const C = await import("./web/idle-bets-cloud.js");
const DB = await import("./web/device-backup.js");

// ---- the same keys and format as the minigame and its cloud save ----
assert.equal(L.SAVE_KEY, M.SAVE_KEY);
assert.equal(L.SAVE_FORMAT, C.SAVE_FORMAT);
const linkA = {
    group: "0b6c3f1e-1111-4222-8333-944455556666",
    token: "a".repeat(72),
  },
  linkB = { group: linkA.group, token: "b".repeat(72) };
const code = await L.linkCode(linkA);
assert.equal(
  DB.normalizeCloudCode(code),
  code,
  "a valid 10-character cloud save code",
);
assert.equal(
  await L.linkCode({ ...linkA }),
  code,
  "the same on every device of the link",
);
assert.notEqual(await L.linkCode(linkB), code, "another token, another code");

// ---- the /backup Worker: id, a hash of the write password and the blob, as the real one keeps ----
const server = new Map(),
  seen = [];
let busyServer = false;
const hash = async (t) =>
  Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)),
  ).toString("hex");
async function worker(url, options) {
  if (url === "multiplayer-config.json")
    return Response.json({ signalingUrl: "https://approved.example/" });
  assert.ok(
    url.startsWith("https://approved.example/backup/"),
    "the game's own /backup Worker",
  );
  const op = url.split("/").at(-1),
    body = JSON.parse(options.body);
  seen.push(op);
  const row = server.get(body.id),
    owned = row && row.authHash === (await hash(body.auth));
  if (op === "save") {
    if (busyServer)
      return Response.json({ error: "Retry later" }, { status: 429 });
    if (row && !owned) return Response.json({}, { status: 409 });
    server.set(body.id, { authHash: await hash(body.auth), blob: body.blob });
    return Response.json({ updatedAt: 1 });
  }
  if (op === "load") {
    if (!owned) return Response.json({}, { status: 404 });
    return Response.json({ blob: row.blob, savedAt: 1 });
  }
  return Response.json({}, { status: 400 });
}
const store = () => {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    m,
  };
};
const save = (lifetime, bets = 0, extra = {}) => {
  const s = M.newState();
  s.lifetime = lifetime;
  s.earned = lifetime;
  s.stats.bets = bets;
  return JSON.stringify({ ...s, ...extra });
};
const device = () => {
  const storage = store();
  return {
    storage,
    link: L.createSbLink({
      storage,
      request: worker,
      now: () => 1700000000000,
    }),
  };
};
const ops = () => seen.splice(0).join(",");

// ---- progress decides: money earned over all runs, then bets ----
assert.equal(L.compareSaves(save(10), save(5)), 1);
assert.equal(L.compareSaves(save(5, 9), save(5, 3)), 1);
assert.equal(L.compareSaves(save(5, 3), save(5, 3)), 0);
assert.equal(
  L.compareSaves(save(1), "not json"),
  1,
  "an unreadable save never wins",
);

const A = device(),
  B = device();
// Not linked: nothing happens.
assert.equal((await A.link.sync(null)).status, "unlinked");
assert.equal(ops(), "");
// The first device uploads its save; the link's save opens with the same code as a cloud save (same data, same format).
A.storage.setItem(L.SAVE_KEY, save(1000, 40));
let r = await A.link.sync(linkA);
assert.equal(r.status, "sent");
assert.equal(r.hasSave, true);
assert.equal(ops(), "load,save");
{
  const cloud = C.createSbCloud({
      storage: store(),
      request: worker,
      online: () => true,
    }),
    found = await cloud.fetchSave(code);
  assert.equal(
    found.earned,
    1000,
    "Shadow Betting's own cloud restore reads it",
  );
  ops();
}
// A second device with no save takes the link's save.
r = await B.link.sync(linkA);
assert.equal(r.status, "adopted");
assert.equal(B.storage.getItem(L.SAVE_KEY), A.storage.getItem(L.SAVE_KEY));
assert.equal(ops(), "load");
// Unchanged: the minute tick sends nothing at all.
r = await B.link.sync(linkA, { adopt: null });
assert.equal(r.status, "unchanged");
assert.equal(ops(), "");
// B plays on; its minute tick uploads, and A takes the newer save, keeping its own under BEFORE_LINK_KEY.
B.storage.setItem(L.SAVE_KEY, save(2500, 90));
r = await B.link.sync(linkA, { adopt: null });
assert.equal(r.status, "sent");
assert.equal(ops(), "load,save");
const oldA = A.storage.getItem(L.SAVE_KEY);
r = await A.link.sync(linkA);
assert.equal(r.status, "adopted");
assert.equal(JSON.parse(A.storage.getItem(L.SAVE_KEY)).lifetime, 2500);
assert.equal(
  A.storage.getItem(L.BEFORE_LINK_KEY),
  oldA,
  "the replaced save stays on the device",
);
// Same save everywhere: a menu sync only reads.
r = await A.link.sync(linkA);
assert.equal(r.status, "same");
assert.equal(ops(), "load,load");
// While Shadow Betting is open the save is never replaced: the newer one waits, and the open game's older save is not sent.
B.storage.setItem(L.SAVE_KEY, save(4000, 120));
await B.link.sync(linkA);
ops();
A.storage.setItem(L.SAVE_KEY, save(2600, 95));
r = await A.link.sync(linkA, { adopt: null });
assert.equal(r.status, "waiting");
assert.equal(JSON.parse(A.storage.getItem(L.SAVE_KEY)).lifetime, 2600);
assert.equal(ops(), "load", "the better save on the link is not overwritten");
r = await A.link.sync(linkA, { adopt: () => false });
assert.equal(r.status, "waiting");
r = await A.link.sync(linkA);
assert.equal(r.status, "adopted");
assert.equal(JSON.parse(A.storage.getItem(L.SAVE_KEY)).lifetime, 4000);
ops();
// Equal progress but other settings: only a device whose save changed sends it (no back and forth).
{
  const twin = JSON.parse(A.storage.getItem(L.SAVE_KEY));
  twin.settings.fx = "off";
  A.storage.setItem(L.SAVE_KEY, JSON.stringify(twin));
  r = await A.link.sync(linkA, { adopt: null });
  assert.equal(r.status, "sent", "a changed save with equal progress is sent");
  ops();
  r = await B.link.sync(linkA);
  assert.equal(
    r.status,
    "same",
    "B made no change, so it neither sends nor replaces",
  );
  assert.equal(ops(), "load");
}

// ---- a device joining the link compares progress only ----
{
  const C1 = device();
  C1.storage.setItem(L.SAVE_KEY, save(9000, 300));
  r = await C1.link.sync(linkA);
  assert.equal(r.status, "sent", "more progress than the link: it uploads");
  ops();
  r = await A.link.sync(linkA);
  assert.equal(r.status, "adopted");
  assert.equal(JSON.parse(A.storage.getItem(L.SAVE_KEY)).lifetime, 9000);
  ops();
  const C2 = device(),
    mine = save(50, 3);
  C2.storage.setItem(L.SAVE_KEY, mine);
  r = await C2.link.sync(linkA);
  assert.equal(r.status, "adopted", "less progress: it takes the link's save");
  assert.equal(C2.storage.getItem(L.BEFORE_LINK_KEY), mine);
  ops();
}

// ---- a Reset on a linked device reaches the others ----
{
  rows.clear();
  const g = Object.create(
    (await import("./web/idle-bets.js")).DuelBets.prototype,
  );
  Object.assign(g, {
    boards: [],
    brackets: [],
    state: M.newState(),
    save() {},
    paintTotal() {},
    renderShop() {},
    layout() {},
  });
  g.reset();
  assert.ok(rows.get(L.RESET_KEY), "Reset marks the save for linked devices");
  A.storage.setItem(L.SAVE_KEY, save(0, 0));
  A.storage.setItem(L.RESET_KEY, "1");
  r = await A.link.sync(linkA, { adopt: null });
  assert.equal(
    r.status,
    "sent",
    "the reset save goes up although it has less progress",
  );
  ops();
  assert.equal(A.storage.getItem(L.RESET_KEY), null);
  const beforeB = B.storage.getItem(L.SAVE_KEY);
  r = await B.link.sync(linkA);
  assert.equal(r.status, "adopted", "B follows the reset");
  assert.equal(JSON.parse(B.storage.getItem(L.SAVE_KEY)).lifetime, 0);
  assert.equal(B.storage.getItem(L.BEFORE_LINK_KEY), beforeB);
  ops();
  // After the reset, progress counts again within the new generation.
  B.storage.setItem(L.SAVE_KEY, save(30, 2));
  r = await B.link.sync(linkA, { adopt: null });
  assert.equal(r.status, "sent");
  ops();
  r = await A.link.sync(linkA);
  assert.equal(r.status, "adopted");
  ops();
  // A reset mark from before this device was on the link does not overwrite the link's save.
  const D = device();
  D.storage.setItem(L.SAVE_KEY, save(0, 0));
  D.storage.setItem(L.RESET_KEY, "1");
  r = await D.link.sync(linkA);
  assert.equal(r.status, "adopted");
  ops();
}

// ---- the server's 20-second limit: try again next time ----
busyServer = true;
A.storage.setItem(L.SAVE_KEY, save(99999, 999));
r = await A.link.sync(linkA, { adopt: null });
assert.equal(r.status, "later");
busyServer = false;
ops();
r = await A.link.sync(linkA, { adopt: null });
assert.equal(r.status, "sent");
ops();
// No save anywhere: nothing is sent.
{
  const E = device();
  r = await E.link.sync(linkB);
  assert.equal(r.status, "empty");
  assert.equal(r.hasSave, false);
  assert.equal(ops(), "load");
}

// ---- DeviceSync runs it after every successful create/join/sync, never after status/unlink, and its failure is harmless ----
const { DeviceSync } = await import(main("android/web/device-sync.js").href);
{
  let file = { link: {} };
  const calls = [];
  const backend = async (action, value) => {
    if (action === "device-sync-read")
      return {
        link: file.link,
        progress: { characters: [0], achievements: [], levels: {}, flags: [] },
      };
    if (action === "device-sync-link") {
      file.link = value;
      return true;
    }
    if (action === "device-sync-unlink") {
      file.link = {};
      return true;
    }
    return {};
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) =>
    url === "multiplayer-config.json"
      ? Response.json({ signalingUrl: "https://approved.example/" })
      : Response.json({
          group: linkA.group,
          token: linkA.token,
          progress: {
            characters: [0],
            achievements: [],
            levels: {},
            flags: [],
          },
          code: "ABCDEFGH",
        });
  try {
    const sync = new DeviceSync(backend, {
      afterSync: async (link, op) => {
        calls.push([op, link.group]);
        if (op === "sync") throw Error("offline");
      },
    });
    assert.equal(
      (await sync.run("sync")).linked,
      false,
      "not linked: no request",
    );
    assert.equal(sync.link, null);
    assert.deepEqual(calls, []);
    await sync.run("create");
    assert.deepEqual(calls, [["create", linkA.group]]);
    assert.deepEqual(sync.link, { group: linkA.group, token: linkA.token });
    const res = await sync.run("sync");
    assert.equal(
      res.linked,
      true,
      "a Shadow Betting failure never fails the unlock sync",
    );
    assert.equal(calls.length, 2);
    await sync.run("status");
    assert.equal(calls.length, 2);
    await sync.run("unlink");
    assert.equal(sync.link, null);
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
}

// ---- the game wires it: menus, the minute tick, leaving and opening Shadow Betting; never the standalone ----
{
  const src = fs.readFileSync(main("android/web/mobile.js"), "utf8");
  assert.match(
    src,
    /new DeviceSync\(command,\{afterSync:link=>sbLinkSync\(\{link\}\)\}\)/,
  );
  assert.match(
    src,
    /function duelBetsCloud\(\)\{[^\n]*sbLinkSync\(\{adopt:null\}\)/,
    "every minute in Shadow Betting: upload only",
  );
  assert.match(
    src,
    /if\(!SB_MODE&&!extra\.destinyResult&&deviceSync\.link\)\{let gate=true;/,
    "before opening, not when back from a Destiny Duel",
  );
  assert.match(
    src,
    /async function sbLinkSync[^\n]*\n if\(SB_MODE\|\|!link\?\.group\)return null;/,
    "the standalone has no device linking",
  );
  assert.match(
    src,
    /const sbClosed=\(\)=>screen!=='duel-bets'&&!duelBets&&!sandbox\?\.setup\?\.destiny;/,
    "never replaced while open or during a Destiny Duel",
  );
  assert.match(
    src,
    /command\('device-sync-merge',\{flags:\['shadow_betting_unlocked'\]\}\)/,
    "a save on the link unlocks Shadow Betting here",
  );
  assert.match(
    src,
    /shadow_betting_unlocked\?'<p>Shadow Betting progress syncs too\./,
    "Link devices says so once Shadow Betting is unlocked",
  );
  const ui = fs.readFileSync(main("data/i18n/ui/de.json"), "utf8");
  assert.ok(
    ui.includes(
      '"Shadow Betting progress syncs too. The save with the most progress is kept."',
    ),
  );
}

// ---- the unlock flag itself syncs too (progress_sync.py and the /progress Worker) ----
{
  const py = fs.readFileSync(main("game/progress_sync.py"), "utf8");
  assert.match(squash(py), /FLAGS=\([^)]*'shadow_betting_unlocked'/);
  const { cleanProgress } = await import(
    main("multiplayer/cloudflare/progress.mjs").href
  );
  assert.deepEqual(
    cleanProgress({ flags: ["shadow_betting_unlocked"] }).flags,
    ["shadow_betting_unlocked"],
  );
}

console.log(
  "PASS Shadow Betting on linked devices: one encrypted save per link in the cloud save format, the most progress wins, replaced saves are kept, resets follow, no upload while unchanged, nothing replaced while open, wired after every unlock sync",
);
