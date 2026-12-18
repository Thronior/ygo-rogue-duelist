// Replaced cloud save, bounded (2026-12-08): device-backup.js keeps the save a "saves are different" choice replaced in
// localStorage (ygo-cloud-save-replaced-v1). It is one copy (the newest), kept 7 days from its own time, or from the first
// start that saw it when it has none; a write refused for space drops it, and the real save drops it to make room.
import assert from "node:assert/strict";
const REPLACED = "ygo-cloud-save-replaced-v1",
  SEEN = "ygo-cloud-save-replaced-seen-v1",
  DAY = 86400000;
// A storage with a size limit that refuses like a browser (QuotaExceededError).
function store(limit = Infinity) {
  const map = new Map(),
    size = () => [...map].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    removeItem: (k) => map.delete(k),
    setItem(k, v) {
      v = String(v);
      const old = map.get(k);
      if (
        size() -
          (old == null ? 0 : k.length + old.length) +
          k.length +
          v.length >
        limit
      ) {
        const e = Error("The quota has been exceeded.");
        e.name = "QuotaExceededError";
        throw e;
      }
      map.set(k, v);
    },
  };
}
globalThis.localStorage = store();
globalThis.location = { hostname: "127.0.0.1" };
globalThis.window = { addEventListener() {} };
globalThis.document = { hidden: false, addEventListener() {} };
const B = await import("./web/device-backup.js");
assert.equal(B.REPLACED_KEEP_MS, 7 * DAY);
const copy = (at, blob = "ygo1n.AAAA.BBBB") =>
  JSON.stringify(
    at == null
      ? { side: "cloud", savedAt: 5, code: "ABCDE-FGHJK", blob }
      : { side: "cloud", at, savedAt: 5, code: "ABCDE-FGHJK", blob },
  );

// A copy with its own time: kept 7 days, then removed.
let s = store();
const t0 = 1_800_000_000_000;
s.setItem(REPLACED, copy(t0));
assert.equal(B.pruneReplacedSave(s, t0 + 6 * DAY).at, t0);
assert.equal(
  s.getItem(SEEN),
  null,
  "no first-seen time for a copy with its own",
);
assert.equal(
  B.pruneReplacedSave(s, t0 + 7 * DAY).at,
  t0,
  "exactly 7 days is still kept",
);
assert.equal(B.pruneReplacedSave(s, t0 + 7 * DAY + 1), null);
assert.equal(s.getItem(REPLACED), null, "expired copy removed");

// An old copy without a time: the first start that sees it records that time, and it goes 7 days later.
s = store();
s.setItem(REPLACED, copy(null));
assert.equal(B.pruneReplacedSave(s, t0).at, t0);
assert.equal(s.getItem(SEEN), String(t0));
assert.equal(
  B.pruneReplacedSave(s, t0 + 3 * DAY).at,
  t0,
  "first-seen time is kept, not moved",
);
assert.equal(B.pruneReplacedSave(s, t0 + 7 * DAY + 1), null);
assert.equal(s.getItem(REPLACED), null);
assert.equal(s.getItem(SEEN), null);
// A time in the future (wrong clock) counts from first seen too; unreadable copies go at once.
s = store();
s.setItem(REPLACED, copy(t0 + 30 * DAY));
assert.equal(B.pruneReplacedSave(s, t0).at, t0);
s = store();
s.setItem(REPLACED, "{broken");
assert.equal(B.pruneReplacedSave(s, t0), null);
assert.equal(s.getItem(REPLACED), null);
s = store();
s.setItem(SEEN, "5");
assert.equal(B.pruneReplacedSave(s, t0), null);
assert.equal(
  s.getItem(SEEN),
  null,
  "a stray first-seen time goes with no copy",
);

// The client prunes on load, and its status / restore window see only a copy still due.
s = store();
s.setItem(REPLACED, copy(t0 - 8 * DAY));
let clock = t0;
const make = (storage, request) =>
  B.createBackupClient({
    storage,
    enabled: true,
    online: () => true,
    visible: () => true,
    platform: () => "Web",
    version: "test",
    now: () => clock,
    setTimer: () => 0,
    clearTimer() {},
    request,
  });
make(s);
assert.equal(
  s.getItem(REPLACED),
  null,
  "an expired copy is removed when the game starts",
);
s = store();
s.setItem(REPLACED, copy(t0 - DAY));
let c = make(s);
assert.equal(c.replaced().at, t0 - DAY);
assert.equal(c.status().replaced.side, "cloud");
clock = t0 + 7 * DAY;
assert.equal(c.replaced(), null, "expires while the game is open");
await assert.rejects(c.openReplaced(), /No replaced save/);
s = store();
s.setItem(REPLACED, copy(null));
clock = t0;
c = make(s);
assert.equal(
  c.replaced().at,
  t0,
  "an old copy shows its first-seen time, not 1970",
);

// The real save comes first: storeWithRoom drops the copy when storage is full, and only then.
s = store(4000);
s.setItem(REPLACED, copy(t0, "x".repeat(2500)));
assert.throws(() => s.setItem("shadow-run-mobile", "y".repeat(1500)), /quota/);
B.storeWithRoom(s, "shadow-run-mobile", "y".repeat(1500));
assert.equal(s.getItem("shadow-run-mobile").length, 1500);
assert.equal(s.getItem(REPLACED), null);
assert.throws(
  () => B.storeWithRoom(s, "shadow-run-mobile", "y".repeat(5000)),
  (e) => e.name === "QuotaExceededError",
  "no copy to drop: the error still reaches persist",
);
assert.equal(B.dropReplacedSave(s), false);

// keepReplaced through a real "saves are different" choice, with a fake Worker.
const server = new Map();
const hash = async (t) =>
  Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)),
  ).toString("hex");
async function worker(url, options) {
  if (url === "multiplayer-config.json")
    return Response.json({ signalingUrl: "https://approved.example" });
  const op = url.split("/").at(-1),
    body = JSON.parse(options.body),
    row = server.get(body.id),
    owned = row && row.authHash === (await hash(body.auth));
  if (op === "save") {
    server.set(body.id, {
      authHash: await hash(body.auth),
      blob: body.blob,
      at: clock,
    });
    return Response.json({ updatedAt: clock });
  }
  if (!owned) return Response.json({ error: "none" }, { status: 404 });
  if (op === "load") return Response.json({ savedAt: row.at, blob: row.blob });
}
const profile = (wins) =>
  JSON.stringify({
    schema: 1,
    sha256: "x",
    payload: { unlocked: [0, 1, 2], wins, runs: wins },
  });
async function choice(storage, pick) {
  const client = make(storage, worker),
    code = client.setEnabled(true),
    { id, auth } = await B.cloudKeys(code);
  server.set(id, {
    authHash: await hash(auth),
    blob: await B.sealSave(code, {
      schema: 1,
      files: { "profile.json": profile(20) },
      extras: {},
      version: "t",
      platform: "Web",
    }),
    at: clock,
  });
  const found = await client.syncCheck(async () =>
    JSON.stringify({ "profile.json": profile(3) }),
  );
  assert.equal(found.action, "ask");
  assert.equal(
    await client.resolveSync(pick, async () => {}),
    true,
    "the choice always goes on",
  );
  return client;
}
// Room enough: the replaced cloud save is kept with its time, and the first-seen mark goes.
clock = t0;
s = store();
s.setItem(SEEN, "1");
let client = await choice(s, "device");
assert.equal(JSON.parse(s.getItem(REPLACED)).at, t0);
assert.equal(s.getItem(SEEN), null);
assert.equal(
  (await client.openReplaced()).summary.wins,
  20,
  "restore window still opens it",
);
// A second choice: one copy, the newest. With storage too small for both, the older copy is dropped to fit the new one.
const big = store();
for (const [k, v] of s.map) big.map.set(k, v);
let refused = 0;
const set = big.setItem;
big.setItem = (k, v) => {
  if (k === REPLACED && big.map.has(REPLACED)) {
    refused++;
    const e = Error("The quota has been exceeded.");
    e.name = "QuotaExceededError";
    throw e;
  }
  return set(k, v);
};
clock = t0 + DAY;
client = await choice(big, "cloud");
assert.equal(
  refused,
  1,
  "the first write was refused while the older copy was there",
);
assert.equal(
  JSON.parse(big.getItem(REPLACED)).at,
  t0 + DAY,
  "newest copy replaces the older one",
);
assert.equal(JSON.parse(big.getItem(REPLACED)).side, "device");
assert.equal(
  [...big.map.keys()].filter((k) => k.startsWith("ygo-cloud-save-replaced"))
    .length,
  1,
);
// No room at all: the copy is dropped, nothing throws, and the choice still settles.
const tiny = store(),
  tinySet = tiny.setItem;
tiny.setItem = (k, v) => {
  if (k === REPLACED) {
    const e = Error("The quota has been exceeded.");
    e.name = "QuotaExceededError";
    throw e;
  }
  return tinySet(k, v);
};
tiny.map.set(REPLACED, copy(t0));
clock = t0 + 2 * DAY;
await choice(tiny, "device");
assert.equal(
  tiny.getItem(REPLACED),
  null,
  "a copy that does not fit is dropped",
);

// mobile.js: the web save path uses storeWithRoom, so a kept copy never blocks the real save.
const { readFileSync } = await import("node:fs");
const mobile = readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
assert.match(
  mobile,
  /else try\{storeWithRoom\(localStorage,'shadow-run-mobile',data\)\}catch\{throw Error\(SAVE_FAILED\)\}/,
);

console.log(
  "PASS backup cleanup dec8: one replaced copy, 7 days (first-seen for old copies), dropped when storage is full, real save first",
);
