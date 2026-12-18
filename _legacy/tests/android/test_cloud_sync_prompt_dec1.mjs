// Discord 2026-12-01 (NickDemon): cloud save on two PCs. Back on the first PC its older save went up over the other PC's
// progress. Now every start compares this device's save with the cloud save once (one load) before anything uploads:
// same -> nothing; only this device changed -> upload as before; only the cloud changed -> download silently; both
// changed -> the player picks "Use cloud save" or "Keep this device's save"; offline -> no prompt and no upload yet.
import assert from "node:assert/strict";
const shared = new Map();
const mkStore = (map) => ({
  getItem: (k) => map.get(k) ?? null,
  setItem: (k, v) => map.set(k, String(v)),
  removeItem: (k) => map.delete(k),
});
globalThis.localStorage = mkStore(shared);
globalThis.location = { hostname: "127.0.0.1" };
globalThis.window = { addEventListener() {} };
globalThis.document = { hidden: false, addEventListener() {} };
const B = await import("./web/device-backup.js");
const { cloudSyncMarkup } = await import("./web/cloud-save-ui.js");

// A fake Worker with what the real one keeps (id, password hash, blob, save time) and its 20-second gap between saves.
const server = new Map(),
  seen = [];
let time = 1_000_000,
  down = false;
const hash = async (t) =>
  Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)),
  ).toString("hex");
async function worker(url, options) {
  if (url === "multiplayer-config.json")
    return Response.json({ signalingUrl: "https://approved.example" });
  if (down) throw Error("network down");
  const op = url.split("/").at(-1),
    body = JSON.parse(options.body);
  seen.push(op);
  const row = server.get(body.id),
    owned = row && row.authHash === (await hash(body.auth));
  if (op === "save") {
    if (row && !owned) return Response.json({}, { status: 409 });
    if (row && time - row.at < 20000)
      return Response.json({ error: "Retry later" }, { status: 429 });
    server.set(body.id, {
      authHash: await hash(body.auth),
      blob: body.blob,
      at: time,
    });
    return Response.json({ updatedAt: time });
  }
  if (!owned)
    return Response.json(
      { error: "No cloud save matches this code." },
      { status: 404 },
    );
  if (op === "load") return Response.json({ savedAt: row.at, blob: row.blob });
}
const count = (op) => seen.filter((x) => x === op).length;
const cloudFiles = async (code) => {
  const { id } = await B.cloudKeys(code);
  return (await B.openSave(code, server.get(id).blob)).files;
};

// One device: its own storage, its save files, a client as a fresh start would make it.
function device() {
  const rows = new Map(),
    storage = mkStore(rows),
    timers = new Map();
  let next = 0,
    online = true;
  const d = {
    rows,
    storage,
    timers,
    files: null,
    found: [],
    text: () => JSON.stringify(d.files),
    start() {
      d.client?.destroy();
      d.found = [];
      d.client = B.createBackupClient({
        storage,
        enabled: true,
        online: () => online,
        visible: () => true,
        platform: () => "Windows app",
        version: "test",
        now: () => time,
        setTimer: (f, ms) => {
          timers.set(++next, { f, ms });
          return next;
        },
        clearTimer: (id) => timers.delete(id),
        request: worker,
      });
      d.client.setSyncHandler((f) => d.found.push(f));
      return d.client;
    },
    setOnline(v) {
      online = v;
    },
    async boot() {
      const c = d.start();
      const r = await c.syncCheck(async () => d.text());
      c.queue(d.text());
      return r;
    },
    async runTimers() {
      const list = [...timers.values()];
      timers.clear();
      for (const t of list) await t.f();
      for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 2));
    },
  };
  return d;
}
const profile = (unlocked, wins, achievements = []) =>
  JSON.stringify({
    schema: 1,
    sha256: "x",
    payload: { unlocked, wins, runs: wins, achievements },
  });

// Device A turns cloud save on and makes the first upload (nothing in the cloud yet: no prompt).
const A = device();
A.files = { "profile.json": profile([0, 1, 2], 3, ["a1"]) };
A.start();
const code = A.client.setEnabled(true);
A.storage.setItem("ygo-duel-bets-v1", JSON.stringify({ coins: 2_500_000 }));
let r = await A.boot();
assert.equal(r.action, "none", "no cloud save yet");
await A.client.saveNow();
assert.equal(count("save"), 1);
assert.equal(A.found.length, 0);

// Device B restores from the code: the restored save is where both agree, so its next start does not ask.
const Bd = device();
Bd.start();
const got = await Bd.client.fetchSave(code);
Bd.client.adopt(code, got);
Bd.files = { ...got.recovery.backup.files };
for (const [k, v] of Object.entries(got.recovery.backup.extras))
  Bd.storage.setItem(k, v);
time += 60000;
r = await Bd.boot();
assert.equal(r.action, "same", "a restored device is in sync");
assert.equal(Bd.found.length, 0);

// 1. Same save on both sides: no prompt, no upload.
time += 60000;
let loads = count("load");
r = await A.boot();
assert.equal(r.action, "same");
assert.equal(count("load"), loads + 1, "one load per start");
await A.client.saveNow();
assert.equal(count("save"), 1, "nothing re-sent");
assert.equal(A.found.length, 0);

// 2. Only this device changed: no prompt, the upload goes out as before.
A.files["profile.json"] = profile([0, 1, 2, 3], 5, ["a1"]);
time += 60000;
r = await A.boot();
assert.equal(r.action, "upload");
assert.equal(A.found.length, 0);
await A.client.saveNow();
assert.equal(count("save"), 2);
assert.equal(
  JSON.parse((await cloudFiles(code))["profile.json"]).payload.wins,
  5,
);

// 3. Only the cloud changed (B played and uploaded): A downloads silently, keeps its old save as the replaced copy, uploads nothing.
time += 60000;
r = await Bd.boot();
assert.equal(r.action, "download", "B is behind and unchanged");
let applied = null;
await Bd.client.resolveSync("cloud", async (f) => {
  applied = f;
  Bd.files = { ...f.recovery.backup.files };
});
assert.equal(
  JSON.parse(applied.recovery.backup.files["profile.json"]).payload.wins,
  5,
);
Bd.files["profile.json"] = profile([0, 1, 2, 3, 4], 9, ["a1", "b1"]);
time += 60000;
r = await Bd.boot();
assert.equal(r.action, "upload");
await Bd.client.saveNow();
assert.equal(count("save"), 3);
time += 60000;
const savesBefore = count("save");
r = await A.boot();
assert.equal(r.action, "download");
assert.equal(A.found.length, 1, "the game is told once");
assert.equal(A.found[0].action, "download");
await A.client.saveNow();
await A.runTimers();
assert.equal(
  count("save"),
  savesBefore,
  "held: nothing uploads before it is settled",
);
applied = null;
assert.equal(
  await A.client.resolveSync("cloud", async (f) => {
    applied = f;
    A.files = { ...f.recovery.backup.files };
  }),
  true,
);
assert.equal(
  JSON.parse(applied.recovery.backup.files["profile.json"]).payload.wins,
  9,
  "the cloud save replaces this device's",
);
assert.equal(A.client.replaced().side, "device");
const keptA = await A.client.openReplaced();
assert.equal(keptA.summary.wins, 5, "A's replaced save stays on A");
assert.equal(keptA.replaced, true);
await A.client.saveNow();
await A.runTimers();
assert.equal(count("save"), savesBefore, "no upload after a download");
time += 60000;
r = await A.boot();
assert.equal(r.action, "same", "in sync after the download");

// 4. Both changed: A plays offline-ish progress, B uploads more. A's start asks; nothing uploads while the window is open.
async function diverge(aWins, bWins) {
  A.files["profile.json"] = profile([0, 1, 2, 3, 4, 5], aWins, [
    "a1",
    "b1",
    "a2",
  ]);
  time += 60000;
  await Bd.boot();
  if (Bd.client.syncPending())
    await Bd.client.resolveSync("cloud", async (f) => {
      Bd.files = { ...f.recovery.backup.files };
    });
  Bd.files["profile.json"] = profile([0, 1, 2, 3, 4, 6], bWins, ["a1", "b1"]);
  time += 60000;
  Bd.client.queue(Bd.text());
  await Bd.client.saveNow();
  time += 5000;
  const before = count("save");
  const r = await A.boot();
  assert.equal(r.action, "ask");
  assert.equal(A.found.at(-1).action, "ask");
  await A.client.saveNow();
  await A.runTimers();
  assert.equal(
    count("save"),
    before,
    "no automatic upload before the player answers",
  );
  return r;
}
let ask = await diverge(12, 20);
assert.equal(ask.cloud.wins, 20);
assert(ask.cloud.savedAt > 0, "cloud side shows when it was saved");
assert.equal(ask.device.wins, 12);
assert.equal(ask.cloud.characters, 6);
assert.equal(ask.device.achievements, 3);
assert.equal(ask.cloud.platform, "Windows app");
assert.equal(ask.cloud.coins, 2_500_000, "Shadow Betting coins ride along");
const html = cloudSyncMarkup(ask, (s) => String(s));
for (const text of [
  "Your cloud save and this device's save are different.",
  'data-cloud-sync="cloud">Use cloud save<',
  'data-cloud-sync="device">Keep this device\'s save<',
  "Wins: 20",
  "Wins: 12",
  "Duelists unlocked: 6",
  "Achievements: 3",
  "Shadow Betting coins: 2.5M",
])
  assert(html.includes(text), text);
assert(!/border:/.test(html), "no box borders in the markup");

// 4a. "Keep this device's save": uploads A's save over the cloud. B saved 5 s ago, so the server's 20-second gap answers
// "Retry later": no quota pause, and the retry waits SERVER_GAP. The cloud save it replaced stays on A.
let saves = count("save");
await A.client.resolveSync("device");
await A.runTimers();
assert.equal(count("save"), saves + 1);
assert.equal(
  JSON.parse((await cloudFiles(code))["profile.json"]).payload.wins,
  20,
  "refused within the gap",
);
const { quotaPausedUntil } = await import("./web/quota-pause.js");
assert.equal(
  quotaPausedUntil("backup", { storage: A.storage, now: time }),
  0,
  "the gap is not the daily limit",
);
const retry = [...A.timers.values()].at(-1);
assert(
  retry && retry.ms >= 20000 && retry.ms <= 21000,
  "retried after the 20-second gap: " + retry?.ms,
);
// (the client's own 30-second spacing between uploads may add a few seconds after the server's gap)
for (let i = 0; i < 3 && count("save") === saves + 1; i++) {
  time += [...A.timers.values()].at(-1)?.ms || 0;
  await A.runTimers();
}
assert.equal(count("save"), saves + 2);
assert.equal(
  JSON.parse((await cloudFiles(code))["profile.json"]).payload.wins,
  12,
  "this device's save is now the cloud save",
);
assert.equal(A.client.replaced().side, "cloud");
assert.equal(
  (await A.client.openReplaced()).summary.wins,
  20,
  "the replaced cloud save stays on A",
);
time += 60000;
r = await A.boot();
assert.equal(r.action, "same");

// 4b. Both changed again; "Use cloud save": A's save is replaced by the cloud one and nothing uploads.
ask = await diverge(30, 40);
saves = count("save");
applied = null;
await A.client.resolveSync("cloud", async (f) => {
  applied = f;
  A.files = { ...f.recovery.backup.files };
});
await A.runTimers();
assert.equal(
  JSON.parse(applied.recovery.backup.files["profile.json"]).payload.wins,
  40,
);
assert.equal(count("save"), saves, "nothing uploaded");
assert.equal(
  (await A.client.openReplaced()).summary.wins,
  30,
  "A's own save stays on A",
);
time += 60000;
r = await A.boot();
assert.equal(r.action, "same");

// 4c. The window closed without an answer: nothing uploads for the rest of this session, and the next start asks again.
await diverge(50, 60);
A.client.queue(A.text());
time += 60000;
await A.client.saveNow();
await A.runTimers();
assert.equal(
  JSON.parse((await cloudFiles(code))["profile.json"]).payload.wins,
  60,
);
time += 60000;
r = await A.boot();
assert.equal(r.action, "ask", "asked again next start");
await A.client.resolveSync("device");
time += 30000;
await A.runTimers();

// 4d. If a failed apply (the restore) throws, the choice stays open and nothing uploads.
await diverge(70, 80);
saves = count("save");
await assert.rejects(
  A.client.resolveSync("cloud", async () => {
    throw Error("disk full");
  }),
  /disk full/,
);
assert(A.client.syncPending(), "still waiting for a choice");
await A.client.saveNow();
await A.runTimers();
assert.equal(count("save"), saves);
await A.client.resolveSync("device");
time += 30000;
await A.runTimers();

// 5. Offline at the start: no prompt and no upload until a check succeeds; then the usual decision.
time += 60000;
A.files["profile.json"] = profile([0, 1, 2, 3, 4, 5, 6], 90, ["a1"]);
const offStart = count("load");
A.setOnline(false);
r = await A.boot();
assert.equal(r.action, "offline");
assert.equal(count("load"), offStart, "no request while offline");
assert.equal(A.found.length, 0);
A.setOnline(true);
down = true;
r = await A.client.syncCheck();
assert.equal(r.action, "offline", "a failed request skips quietly");
saves = count("save");
await A.client.saveNow();
assert.equal(count("save"), saves, "no unchecked upload");
down = false;
time += 60000;
await A.runTimers();
assert.equal(
  count("save"),
  saves + 1,
  "once the cloud answers, only-local-changed uploads",
);
assert.equal(A.found.length, 0, "no prompt for that");

// 6. An upload whose reply was lost still counts as this device's own save at the next start (no needless prompt).
time += 60000;
A.files["profile.json"] = profile([0, 1, 2, 3, 4, 5, 6], 95, ["a1"]);
A.start();
A.client.queue(A.text());
const realWorker = worker;
let lose = true;
A.client.destroy();
const lossy = B.createBackupClient({
  storage: A.storage,
  enabled: true,
  online: () => true,
  visible: () => true,
  platform: () => "test",
  version: "test",
  now: () => time,
  setTimer: () => 0,
  clearTimer: () => {},
  request: async (u, o) => {
    const res = await realWorker(u, o);
    if (lose && u.endsWith("/save")) throw Error("reply lost");
    return res;
  },
});
lossy.queue(A.text());
await lossy.saveNow();
lose = false;
A.files["profile.json"] = profile([0, 1, 2, 3, 4, 5, 6], 96, ["a1"]);
time += 60000;
r = await A.boot();
assert.equal(r.action, "upload", "the lost reply's save is this device's");

// 7. Cloud save off: no check, no request.
const C = device();
C.files = { "profile.json": profile([0, 1, 2], 1) };
loads = count("load");
r = await C.boot();
assert.equal(r.action, "none");
assert.equal(count("load"), loads);

console.log(
  "PASS cloud sync prompt dec1: same -> nothing, only local -> upload, only cloud -> silent download, both -> prompt (Use cloud / Keep this device, replaced save kept, 20 s gap), no answer -> no upload, offline -> no prompt and no unchecked upload, lost reply, cloud save off",
);
