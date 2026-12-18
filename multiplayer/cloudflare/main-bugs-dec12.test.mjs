// Bugs found by the readable-code pass and fixed on main (Dec 12): room codes never held '9', the room tool saw only
// seats 0-1 of a 2v2 Draft match, and the backup Worker refused everyone once it tracked 10,000 addresses.
import test from "node:test";
import assert from "node:assert/strict";
import { FakeContext } from "../../android/net_test_harness.mjs";
import { DraftRegistry } from "./collector.mjs";
import { MatchHub } from "./hub.mjs";
import { BackupRegistry } from "./backup.mjs";
import cards from "./collector-cards.json" with { type: "json" };

test("room codes use the whole 32-character alphabet, 9 included", async () => {
  const values = new Map(),
    storage = {
      list: async () => values,
      put: async (k, v) => values.set(k, v),
      delete: async (k) => values.delete(k),
      setAlarm: async () => {},
    };
  storage.transaction = (fn) => fn(storage);
  let ready;
  const registry = new DraftRegistry({
    storage,
    blockConcurrencyWhile: (fn) => (ready = fn()),
  });
  await ready;
  const deck = {
    main: cards
      .filter((c) => c.data.type === 17)
      .slice(0, 40)
      .map((c) => c.id),
    side: [],
    extra: [],
  };
  registry.data.players.p0 = {
    id: "p0",
    token: "t0",
    name: "Player",
    character: 0,
    pool: deck.main,
    deck: structuredClone(deck),
    wins: 0,
    status: "alive",
    history: [],
    room: null,
  };
  const real = crypto.getRandomValues;
  // Byte 31 is the alphabet's last letter, '9'; byte 63 wraps to it as well.
  crypto.getRandomValues = (array) => {
    array.set([31, 63, 0, 32, 31].slice(0, array.length));
    return array;
  };
  try {
    const r = await registry.fetch(
      new Request("https://test/draft/host", {
        method: "POST",
        body: JSON.stringify({ id: "p0", token: "t0" }),
      }),
    );
    const data = await r.json();
    assert.equal(r.status, 200, JSON.stringify(data));
    assert.equal(data.room.code, "99AA9");
  } finally {
    crypto.getRandomValues = real;
  }
});

test("the room tool sees all four seats of a 2v2 Draft match, and two in a two-seat match", async () => {
  for (const size of [2, 4]) {
    const hub = new MatchHub(new FakeContext(), {});
    await new Promise((r) => setTimeout(r));
    hub.meta = {
      kind: "draft",
      code: "ABCDE",
      phase: "lobby",
      game: 0,
      players: [],
      ...(size === 4 ? { size: 4 } : {}),
      open: [],
      openFrom: 0,
      openBytes: 0,
      count: 0,
    };
    const response = await hub.admin({ kind: "text", text: "Hello" });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(data.online, Array(size).fill(false), "size " + size);
  }
});

test("past 10,000 tracked addresses only new addresses wait; known ones keep their own limit", async () => {
  const rows = new Map(),
    storage = {
      async get(k) {
        return rows.get(k);
      },
      async put(k, v) {
        rows.set(k, v);
      },
      async delete(k) {
        rows.delete(k);
      },
      async list() {
        return new Map();
      },
    };
  const registry = new BackupRegistry({ storage }, {});
  const now = Date.now();
  for (let i = 0; i < 10000; i++)
    registry.rates.set("ip-" + i, { n: 1, until: now + 60000 });
  const call = (ip) =>
    registry.fetch(
      new Request("https://test/backup/load", {
        method: "POST",
        headers: { "CF-Connecting-IP": ip },
        body: JSON.stringify({ id: "d".repeat(64), auth: "e".repeat(64) }),
      }),
    );
  assert.equal(
    (await call("a-new-address")).status,
    429,
    "a new address waits while the table is full",
  );
  assert.notEqual(
    (await call("ip-7")).status,
    429,
    "a known address still gets through",
  );
  registry.rates.get("ip-7").n = 40;
  assert.equal(
    (await call("ip-7")).status,
    429,
    "and still meets its own 40-a-minute limit",
  );
});
