// Discord 2026-11-30 (Teq): "Cloud save is paused: the online servers are at today's limit" while they were not.
// The backup Worker answers 429 "Retry later" to a second save of one code within 20 seconds; since cloud save runs
// after every duel (2026-11-29) a quick duel hit that gap, and the client read any 429 as the day's limit.
import assert from "node:assert/strict";
const rows = new Map();
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: (k) => rows.delete(k),
};
globalThis.location = { hostname: "127.0.0.1" };
globalThis.window = { addEventListener() {} };
globalThis.document = { hidden: false, addEventListener() {} };
const { quotaExhausted, retryLater, quotaPausedUntil } =
  await import("./web/quota-pause.js");
const { createBackupClient } = await import("./web/device-backup.js");

assert.equal(retryLater(429, { error: "Retry later" }), true);
assert.equal(
  quotaExhausted(429, "Retry later", { error: "Retry later" }),
  false,
  "the 20-second gap is not the daily limit",
);
assert.equal(
  quotaExhausted(503, "The online servers have reached today's usage limit.", {
    serverLimit: true,
  }),
  true,
  "the real limit still pauses",
);
assert.equal(
  quotaExhausted(429, "", null),
  true,
  "a bare 429 (Cloudflare itself) still pauses",
);

// A fake Worker with the real 20-second rule.
let time = 100000,
  next = 0,
  lastSave = -1e9;
const timers = new Map(),
  saves = [];
async function worker(url, options) {
  if (url === "multiplayer-config.json")
    return Response.json({ signalingUrl: "https://approved.example" });
  const op = url.split("/").at(-1);
  if (op === "forget") return Response.json({ forgotten: true });
  if (op === "save") {
    if (time - lastSave < 20000)
      return Response.json({ error: "Retry later" }, { status: 429 });
    lastSave = time;
    saves.push(time);
    return Response.json({ updatedAt: time });
  }
  return Response.json({}, { status: 404 });
}
const client = createBackupClient({
  storage: localStorage,
  enabled: true,
  online: () => true,
  visible: () => true,
  platform: () => "test",
  version: "test",
  now: () => time,
  setTimer: (f, ms) => {
    timers.set(++next, { f, ms });
    return next;
  },
  clearTimer: (id) => timers.delete(id),
  request: worker,
});
client.setEnabled(true);
const run = (n) =>
  JSON.stringify({
    "profile.json": '{"unlocked":[0,1,2]}',
    "run.json": `{"round":${n}}`,
  });
client.queue(run(1));
await client.saveNow();
assert.equal(saves.length, 1, "first duel uploads at once");
// A second duel ends 8 seconds later: saveNow waits out the server's gap instead of being refused.
time += 8000;
client.queue(run(2));
await client.saveNow();
assert.equal(saves.length, 1);
const waiting = [...timers.values()].at(-1);
assert(
  waiting && waiting.ms >= 12000 && waiting.ms <= 13000,
  "retries once the 20 seconds are over: " + waiting?.ms,
);
assert.equal(quotaPausedUntil("backup"), 0, "no pause");
assert.equal(client.status().error, "", "no error notice");
time += waiting.ms;
timers.clear();
waiting.f();
for (let i = 0; i < 100 && saves.length < 2; i++)
  await new Promise((r) => setTimeout(r, 10));
assert.equal(saves.length, 2, "the second duel reaches the cloud");

// Even when a refusal does happen (another device on the same code), it is a short retry, not a pause or an error.
time += 31000;
lastSave = time - 1000;
client.queue(run(3));
timers.clear();
await client.saveNow();
assert.equal(quotaPausedUntil("backup"), 0);
assert.equal(client.status().error, "");
const retry = [...timers.values()].at(-1);
assert(retry && retry.ms === 21000, "short retry: " + retry?.ms);
console.log(
  'PASS cloud rate limit nov30: a 429 "Retry later" is not the daily limit; quick duels wait out the 20-second gap',
);
