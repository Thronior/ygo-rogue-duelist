// Script test (no node:test) of the stats Durable Object, GlobalStats in worker.mjs, on an in-memory storage that counts
// writes: the aggregate-v2 migration, batch uploads, retry receipts and their cleanup, batched writes, oversized
// bodies, and the Character Stats and relic results.
import assert from 'node:assert/strict';
import { GlobalStats } from './worker.mjs';
let writes = 0,
  alarm = null;
const data = new Map([
  ['total', { since: '2026-09-01', devices: 123, runs: 40, duels: 70, wins: 45, losses: 25, seconds: 7200 }]
]);
const storage = {
  get: async key => structuredClone(data.get(key)),
  put: async rows => {
    writes++;
    for (const [key, value] of Object.entries(rows)) data.set(key, structuredClone(value));
  },
  getAlarm: async () => alarm,
  setAlarm: async at => (alarm = at),
  list: async ({ prefix, limit, startAfter, end }) =>
    new Map(
      [...data]
        .filter(([key]) => key.startsWith(prefix) && (!startAfter || key > startAfter) && (!end || key < end))
        .sort()
        .slice(0, limit)
    ),
  delete: async keys => keys.forEach(key => data.delete(key))
};
storage.transaction = job => job(storage);
const worker = new GlobalStats({ storage, blockConcurrencyWhile: job => job() }),
  id = () => crypto.randomUUID(),
  expiry = Date.now() + 86400000;
// POST one upload batch / GET the totals, straight to the object (no Worker checks).
const post = async body =>
  worker.fetch(new Request('https://example/v2/stats', { method: 'POST', body: JSON.stringify(body) }));
const get = async () => await (await worker.fetch(new Request('https://example/v2/stats'))).json();
assert.equal((await get()).firstTimePlayers, 123);
assert.equal(writes, 1);
assert.equal(data.get('migration:aggregate-v2').baseline.firstTimePlayers, 123);
const batch = { batchId: id(), expiresAt: expiry, counts: { firstTimePlayers: 1, seconds: 600, runs: 1, duels: 1 } };
assert.equal((await post(batch)).status, 200);
let total = await get();
assert.equal(total.firstTimePlayers, 124);
assert.equal(total.seconds, 7800);
assert.equal(total.runs, 41);
assert.equal(total.duels, 71);
const restart = new GlobalStats({ storage, blockConcurrencyWhile: job => job() });
await restart.ready;
assert.equal(data.get('migration:aggregate-v2').baseline.firstTimePlayers, 123);
const before = writes;
await Promise.all([post(batch), post(batch)]);
assert.equal(writes, before, 'lost acknowledgement retries do not write or count again');
assert.equal(
  (await post({ batchId: id(), expiresAt: expiry, counts: { wins: 1 } })).status,
  200,
  'wins may arrive in later batch than duel'
);
assert.equal((await get()).firstTimePlayers, 124, 'baseline added once');
assert.equal((await worker.fetch(new Request('https://example/v1/stats', { method: 'POST', body: '{}' }))).status, 426);
for (const patch of [
  { counts: { seconds: -1 } },
  { counts: { seconds: 0.5 } },
  { counts: { seconds: 1, deviceId: 'x' } },
  { expiresAt: Date.now() - 1 },
  { id: 'legacy-device' },
  { batchId: "'; DROP TABLE total; --" },
  { counts: { seconds: '1; DELETE FROM total' } },
  { counts: JSON.parse('{"__proto__":1}') }
])
  assert.equal((await post({ ...batch, batchId: id(), ...patch })).status, 400);
// Uploads wait in memory until the alarm (or 200 uploads) writes them together (2026-11-12).
await worker.alarm();
const slot = 'rcpt:' + String(Math.floor(expiry / 600000)).padStart(12, '0');
assert(data.get(slot).includes(batch.batchId.replace(/-/g, '')), 'receipt is the batch id in its expiry slot');
assert(!data.has('batch:' + batch.batchId), 'no per-batch receipt row');
// Receipts written by the previous version still stop a retry until they expire.
const legacy = id();
data.set('batch:' + legacy, expiry);
{
  const writesBefore = writes;
  assert.equal((await post({ batchId: legacy, expiresAt: expiry, counts: { runs: 5 } })).status, 200);
  assert.equal(writes, writesBefore, 'legacy receipt honoured');
}
data.set('batch:expired', Date.now() - 1);
data.set('expiry:' + String(Date.now() - 1).padStart(16, '0') + ':expired', 'batch:expired');
data.set('rcpt:000000000001', ['old']);
await worker.alarm();
assert(!data.has('batch:expired'));
assert(!data.has('rcpt:000000000001'), 'expired slot deleted');
assert(data.has(slot), 'live slot kept');
assert(![...data.keys()].some(key => key.startsWith('client:')));
let pulls = 0,
  cancelled = false;
const stream = new ReadableStream({
  pull(controller) {
    pulls++;
    controller.enqueue(new Uint8Array(1100));
  },
  cancel() {
    cancelled = true;
  }
});
assert.equal(
  (await worker.fetch(new Request('https://example/v2/stats', { method: 'POST', body: stream, duplex: 'half' })))
    .status,
  413
);
assert(cancelled && pulls <= 6);
// Character Stats: finished runs per character and challenge level, counted once per batch.
assert.deepEqual((await get()).results, {});
assert.equal((await get()).resultsSince, null);
const finished = {
  batchId: id(),
  expiresAt: expiry,
  counts: { runs: 1 },
  results: { '3:0:w': 1, '3:-1:l': 2, '12:6:w': 1 }
};
assert.equal((await post(finished)).status, 200);
await post(finished);
let stats = await get();
assert.deepEqual(stats.results, { '3:0:w': 1, '3:-1:l': 2, '12:6:w': 1 }, 'a retried batch is not counted twice');
assert(Date.parse(stats.resultsSince) > 0);
assert.equal(stats.runs, 42);
assert.equal(
  (await post({ batchId: id(), expiresAt: expiry, counts: {}, results: { '3:0:w': 2 } })).status,
  200,
  'a results-only batch is accepted'
);
assert.equal((await get()).results['3:0:w'], 3);
for (const results of [
  { '3:7:w': 1 },
  { '3:0:x': 1 },
  { 'abc:0:w': 1 },
  { '3:0:w': 0 },
  { '3:0:w': 1.5 },
  { '3:0:w': 1001 },
  [1],
  Object.fromEntries(Array.from({ length: 33 }, (_, i) => [i + ':0:w', 1]))
])
  assert.equal(
    (await post({ batchId: id(), expiresAt: expiry, counts: {}, results })).status,
    400,
    JSON.stringify(results).slice(0, 40)
  );
assert.equal(
  (
    await post({
      batchId: id(),
      expiresAt: expiry,
      counts: {},
      results: { '3:0:w': 1, 'r:dice_jar:w': 1, 'r:cursed_blood_toll:l': 2 }
    })
  ).status,
  200,
  'relic results are accepted'
);
{
  const results = (await get()).results;
  assert.equal(results['r:dice_jar:w'], 1);
  assert.equal(results['r:cursed_blood_toll:l'], 2);
}
for (const results of [
  { 'r:Dice Jar:w': 1 },
  { 'r::w': 1 },
  { 'r:dice_jar:x': 1 },
  { ['r:' + 'a'.repeat(41) + ':w']: 1 }
])
  assert.equal(
    (await post({ batchId: id(), expiresAt: expiry, counts: {}, results })).status,
    400,
    JSON.stringify(results).slice(0, 40)
  );
console.log(
  'PASS preserved baseline, aggregate counters, concurrent retries, late outcomes, legacy rejection, schema validation, receipt expiry, bounded bodies, character results and relic results'
);
