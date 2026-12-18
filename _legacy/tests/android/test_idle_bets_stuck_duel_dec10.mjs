// Shadow Betting (Discord Dec 10, Riku): "stuck at Shuffling decks… for 10min+". A CPU duel that never ends kept the duel
// worker busy for good, and a first start has no older duels to replay. The supply now replaces a worker that runs one duel
// far too long, drops that duel and plays another pair for the board.
import assert from "node:assert/strict";
import fs from "node:fs";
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
  removeEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({}),
};
if (!globalThis.navigator) globalThis.navigator = {};
const workers = [];
globalThis.Worker = class {
  constructor() {
    this.sent = [];
    this.dead = false;
    workers.push(this);
  }
  postMessage(m) {
    this.sent.push(m);
  }
  terminate() {
    this.dead = true;
  }
};
const { DuelSupply } = await import("./web/idle-bets-library.js");
let checks = 0;
const pool = [
  { id: 1, tier: 0, label: "Tier 1", key: "1:0" },
  { id: 2, tier: 0, label: "Tier 1", key: "2:0" },
];
const supply = new DuelSupply({
  pool,
  deckList: {
    "1:0": { main: [1], extra: [] },
    "2:0": { main: [2], extra: [] },
  },
  cards: [],
});
supply.target = 0; // no spare duels, so each record() goes straight to the worker
supply.spawn();
supply.initMessage = {
  type: "init",
  cards: [],
  deckList: supply.deckList,
  data: {},
  scripts: {},
};
// Handshake (incremental-minigame session, Dec 10): an 'init' posted before the worker module listened was lost, so the start
// data waits for the worker's 'loaded' and goes out exactly once.
assert.equal(
  supply.worker.sent.length,
  0,
  "nothing is posted before the worker is listening",
);
checks++;
supply.message({ type: "loaded" });
assert.deepEqual(
  supply.worker.sent.map((m) => m.type),
  ["init"],
);
checks++;
// Duels go out only after the worker says 'ready' (Dec 13, "Shuffling decks..." fix; test_idle_bets_supply_dec13.mjs).
supply.message({ type: "ready" });
const first = supply.worker;
const stuckDuel = supply.record(pool, true);
assert.equal(supply.busy, 1);
const id = supply.busyId;
assert.ok(id != null);
checks++;
assert.ok(first.sent.some((m) => m.type === "sim" && m.id === id));
checks++;
// The duel never answers: the watchdog fires (called directly here; the timer waits at least 90 s).
supply.stuck(id);
await assert.rejects(stuckDuel, /too long/);
checks++;
assert.ok(first.dead, "the stuck worker is stopped");
checks++;
const second = workers.at(-1);
assert.notEqual(second, first);
assert.ok(
  !second.sent.some((m) => m.type === "init"),
  "no start data before the new worker listens",
);
checks++;
supply.worker === second && supply.message({ type: "loaded" });
assert.equal(
  second.sent.filter((m) => m.type === "init").length,
  1,
  "the new worker gets the same start, once",
);
assert.equal(second.sent[0].type, "init");
checks++;
assert.equal(supply.failures, 1);
checks++;
supply.message({ type: "ready" });
// The board's next duel goes to the new worker and finishes normally.
const next = supply.record(pool, true);
const nid = supply.busyId;
assert.ok(second.sent.some((m) => m.type === "sim" && m.id === nid));
checks++;
supply.message({
  type: "done",
  id: nid,
  ms: 500,
  tl: {
    seed: 1,
    seats: [
      { id: 1, tier: 0 },
      { id: 2, tier: 0 },
    ],
    winner: 0,
    reason: 1,
    frames: [],
  },
});
assert.equal((await next).winner, 0);
checks++;
assert.equal(supply.busy, 0);
checks++;
// A late answer for the dropped duel changes nothing.
const before = supply.msAvg;
supply.message({
  type: "done",
  id,
  ms: 99999,
  tl: {
    seed: 2,
    seats: [
      { id: 1, tier: 0 },
      { id: 2, tier: 0 },
    ],
    winner: 1,
    reason: 1,
    frames: [],
  },
});
assert.equal(supply.msAvg, before);
assert.equal(supply.fresh.length, 0);
checks++;
// The timer itself: armed on send, cleared when the duel ends and on close.
assert.ok(supply.stuckTimer != null);
checks++;
supply.close();
// A worker file cached from before the handshake never says 'loaded': it still gets the start data, after 3 s.
const old = new DuelSupply({ pool, deckList: supply.deckList, cards: [] });
old.target = 0;
old.spawn();
old.initMessage = { type: "init" };
old.sendInit();
assert.equal(old.worker.sent.length, 0);
await new Promise((r) => setTimeout(r, 3200));
assert.deepEqual(
  old.worker.sent.map((m) => m.type),
  ["init"],
);
checks++;
old.message({ type: "loaded" }); // a new worker that was only slow: a second 'init', which the worker ignores (ready ??=)
assert.equal(old.worker.sent.filter((m) => m.type === "init").length, 2);
checks++;
assert.ok(
  fs
    .readFileSync(new URL("./web/idle-bets-worker.js", import.meta.url), "utf8")
    .includes("ready??=init(m)"),
);
checks++;
old.close();
console.log(`PASS Shadow Betting stuck duel watchdog: ${checks} checks`);
