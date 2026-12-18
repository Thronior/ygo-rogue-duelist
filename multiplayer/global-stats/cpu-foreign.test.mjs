// Foreign CPU rows are removed once (user, 2026-12-08): never below zero, never twice, totals untouched.
import assert from "node:assert/strict";
import { GlobalStats } from "./worker.mjs";
const rows = new Map([
  ["migration:aggregate-v2", { baseline: "kept" }],
  ["migration:cpu-seed-v1", { duels: 1 }],
  ["total", { since: "x", runs: 5, duels: 9 }],
  [
    "cpu:t1",
    { since: "s", counts: { "151:0:w": 2, "151:4:l": 1, "12:3:w": 7 } },
  ],
  ["cpu:t3", { since: "s", counts: { "138:2:w": 1 } }],
]);
let puts = 0;
const storage = {
  get: async (k) => structuredClone(rows.get(k)),
  put: async (o) => {
    puts++;
    for (const [k, v] of Object.entries(o)) rows.set(k, structuredClone(v));
  },
  transaction: (fn) => fn(storage),
};
const foreign = {
  cpu: {
    t1: { "151:0:w": 3, "151:4:l": 1, "999:1:w": 4 },
    t3: { "138:2:w": 1 },
  },
};
const stats = new GlobalStats(
  { storage, blockConcurrencyWhile: (fn) => fn() },
  {},
  null,
  foreign,
);
await stats.ready;
assert.deepEqual(
  rows.get("cpu:t1").counts,
  { "12:3:w": 7 },
  "foreign keys gone, others kept",
);
assert.deepEqual(rows.get("cpu:t3").counts, {}, "off-tier row gone");
assert.equal(
  rows.get("migration:cpu-foreign-v1").duels,
  4,
  "only what was stored is counted (2 of 3, 1, 1)",
);
assert.deepEqual(
  rows.get("total"),
  { since: "x", runs: 5, duels: 9 },
  "totals untouched",
);
assert.deepEqual(rows.get("migration:aggregate-v2"), { baseline: "kept" });
assert.equal(puts, 1, "rows and marker in one write");
rows.set("cpu:t1", { since: "s", counts: { "151:0:w": 5 } });
const again = new GlobalStats(
  { storage, blockConcurrencyWhile: (fn) => fn() },
  {},
  null,
  foreign,
);
await again.ready;
assert.deepEqual(
  rows.get("cpu:t1").counts,
  { "151:0:w": 5 },
  "never applied twice",
);
console.log("cpu foreign cleanup ok");
