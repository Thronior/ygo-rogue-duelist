// Final Hour in Draft Duels (TRUANT, Discord 2026-11-27): "When acquired, add 1 "Final Countdown" to your card pool" happens
// at the Draft Screen pick, as in solo runs; before, Draft only put it in the opening hand.
import test from "node:test";
import assert from "node:assert/strict";
import { DraftRegistry } from "./collector.mjs";
import cards from "./collector-cards.json" with { type: "json" };
const byId = new Map(cards.map((c) => [c.id, c]));
const FINAL_COUNTDOWN = cards.find((c) => c.name === "Final Countdown").id;
function deckOf(pool, n) {
  const counts = new Map(),
    main = [];
  for (const id of pool) {
    const c = byId.get(id);
    if (c.data.type & 64) continue;
    const k = counts.get(c.name) || 0;
    if (k < 3 && main.length < n) {
      counts.set(c.name, k + 1);
      main.push(id);
    }
  }
  assert.equal(main.length, n);
  return { main, side: [], extra: [] };
}
async function registry() {
  const values = new Map(),
    storage = {
      list: async () => values,
      put: async (k, v) => values.set(k, v),
      delete: async (k) => values.delete(k),
      setAlarm: async () => {},
    };
  storage.transaction = (fn) => fn(storage);
  let ready;
  const r = new DraftRegistry({
    storage,
    blockConcurrencyWhile: (fn) => {
      ready = fn();
    },
  });
  await ready;
  return r;
}
function caller(reg, draft = 2) {
  return async (i, op, body = {}, status = 200) => {
    const res = await reg.fetch(
      new Request("https://test/v2/draft/" + op, {
        method: "POST",
        body: JSON.stringify({
          id: "p" + i,
          token: "token-" + i + "-".repeat(40),
          net: 3,
          draft,
          version: "0.2.31",
          ...body,
        }),
      }),
    );
    const data = await res.json();
    assert.equal(
      res.status,
      status,
      op + " " + JSON.stringify(data).slice(0, 300),
    );
    return data;
  };
}

test("Draft: picking Final Hour adds Final Countdown to the card pool, before the new boosters", async () => {
  const reg = await registry(),
    call = caller(reg);
  for (let i = 0; i < 2; i++)
    await call(i, "register", {
      duelist: { id: "p" + i, name: "Player " + i, character: i === 0 ? 0 : 2 },
    });
  const host = await call(0, "host");
  await call(1, "join", { code: host.room.code });
  await call(0, "open-ready");
  await call(1, "open-ready");
  const room = reg.data.rooms[host.room.code];
  for (let i = 0; i < 2; i++) {
    await call(i, "deck", { deck: deckOf(reg.data.players["p" + i].pool, 20) });
    await call(i, "ready");
  }
  await call(0, "result", { number: room.events.length, winner: 0 });
  await call(1, "result", { number: room.events.length, winner: 0 });
  assert.equal(room.phase, "picking");
  room.offer.relics = [
    "final_hour",
    ...room.offer.relics.filter((k) => k !== "final_hour").slice(0, 2),
  ];
  const p1 = reg.data.players.p1,
    p0 = reg.data.players.p0;
  const count = (p) => p.pool.filter((id) => id === FINAL_COUNTDOWN).length,
    before = [count(p0), count(p1)],
    size = p1.pool.length;
  await call(1, "pick", { relic: 0, pack: 0 });
  await call(0, "pick", { relic: 1, pack: 1 });
  assert.equal(room.phase, "drafting");
  assert.deepEqual(room.relics[1], ["final_hour"]);
  assert.equal(
    count(p1),
    before[1] + 1,
    "Final Hour adds 1 Final Countdown to its holder's pool",
  );
  assert.equal(count(p0), before[0], "the other player gets none");
  assert.equal(p1.pool.length, size + 1 + 27);
  assert.deepEqual(
    p1.pool.slice(-27),
    p1.packs.flat(),
    "the boosters stay the last cards of the pool",
  );
  assert.equal(p1.pool[size], FINAL_COUNTDOWN);
  // It can go in the Deck: the server's deck check accepts it.
  const deck = deckOf(
    p1.pool.filter((id) => id !== FINAL_COUNTDOWN),
    29,
  );
  deck.main.push(FINAL_COUNTDOWN);
  await call(1, "deck", { deck });
});

test('Draft: a "No relics" room adds no relic cards', async () => {
  const reg = await registry(),
    call = caller(reg, 3);
  for (let i = 0; i < 2; i++)
    await call(i, "register", {
      duelist: { id: "p" + i, name: "Player " + i, character: 0 },
    });
  const host = await call(0, "host", { noRelics: true });
  const room = reg.data.rooms[host.room.code];
  assert.equal(room.noRelics, true);
  await call(1, "join", { code: host.room.code });
  await call(0, "open-ready");
  await call(1, "open-ready");
  for (let i = 0; i < 2; i++) {
    await call(i, "deck", { deck: deckOf(reg.data.players["p" + i].pool, 20) });
    await call(i, "ready");
  }
  await call(0, "result", { number: room.events.length, winner: 0 });
  await call(1, "result", { number: room.events.length, winner: 0 });
  room.offer.relics = ["final_hour"];
  const size = reg.data.players.p1.pool.length;
  await call(1, "pick", { relic: 0, pack: 0 });
  await call(0, "pick", { relic: 0, pack: 1 });
  assert.equal(reg.data.players.p1.pool.length, size + 27);
});
