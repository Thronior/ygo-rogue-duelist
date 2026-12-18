// Shadow Betting, Dec 10:
// - One Ultimate Collector (user: "turn the UC characters into just 1 character that can randomly become any UC character rather
//   than all being their own characters since there are too many right now"): pick grids list one Ultimate Collector, its decks
//   together come up as often as one character's, each pick becomes a random one of them, and old saves keep one in the roster.
// - Cheer music off also stops the applause (Onre64, Discord 2026-12-09).
import assert from "node:assert/strict";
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
  createElement: () => ({
    style: {},
    classList: { add() {}, remove() {} },
    append() {},
    setAttribute() {},
  }),
};
let played = 0;
globalThis.Audio = class {
  constructor() {
    this.paused = true;
    this.volume = 1;
  }
  play() {
    this.paused = false;
    played++;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
};
const { DuelBets } = await import("./web/idle-bets.js");
const M = await import("./web/idle-bets-model.js");

// Three Ultimate Collectors (10-12) and two others (3, 4), all Endless; one other is Tier 1 too.
const chars = {
  3: { name: "Yugi", sprite: "y.png" },
  4: { name: "Joey", sprite: "j.png" },
  10: { name: "Zed", sprite: "z.png", ultimate_collector: true },
  11: { name: "Amy", sprite: "a.png", ultimate_collector: true },
  12: { name: "Bo", sprite: "b.png", ultimate_collector: true },
};
const pool = [
  [3, "Tier 1"],
  [3, "Endless"],
  [4, "Endless"],
  [10, "Endless"],
  [11, "Endless"],
  [12, "Endless"],
].map(([id, label], t) => ({ id, tier: t, label, key: id + ":" + t }));
const g = Object.create(DuelBets.prototype);
Object.assign(g, { chars, pool, state: { ...M.newState() } });
g.ucIds = new Set(
  pool.filter((d) => chars[d.id]?.ultimate_collector).map((d) => d.id),
);
g.ucId = g.ucIds.size ? Math.min(...g.ucIds) : null;
g.ucDecks = pool.filter((d) => g.ucIds.has(d.id)).length || 1;

assert.equal(g.ucId, 10, "the smallest UC id stands for them all");
assert.deepEqual(
  [
    ...new Set(
      pool.filter((p) => p.label === "Endless").map((p) => g.who(p.id)),
    ),
  ].sort(),
  [10, 3, 4].sort(),
  "Endless lists Yugi, Joey and one Ultimate Collector",
);
assert.equal(g.charView(11).name, "Ultimate Collector");
assert.equal(g.charView(3).name, "Yugi");
const share = pool
  .filter((p) => p.label === "Endless")
  .reduce((t, d) => t + g.share(d), 0);
assert.ok(
  Math.abs(share - 3) < 1e-9,
  "their decks together weigh as one character",
);
const became = new Set();
for (let i = 0; i < 300; i++) {
  const d = g.deckFor(10, "Endless");
  assert.ok(g.ucIds.has(d.id));
  became.add(d.id);
}
assert.equal(became.size, 3, "each pick becomes a random Ultimate Collector");
assert.equal(g.deckFor(3, "Tier 1").label, "Tier 1");
assert.equal(g.deckFor(3, "Endless").label, "Endless");
let ucFoes = 0;
for (let i = 0; i < 9000; i++)
  if (g.ucIds.has(g.pickFrom(pool.filter((p) => p.label === "Endless")).id))
    ucFoes++;
assert.ok(
  ucFoes > 2400 && ucFoes < 3600,
  "picked about a third of the time: " + ucFoes,
);
// Old saves: several Ultimate Collectors in Endless become one; the slots stay bought.
g.state.roster = { Endless: [11, 3, 12, 10], "Tier 1": [3] };
g.state.slots = { Endless: 4 };
g.collapseUC();
assert.deepEqual(g.state.roster.Endless, [10, 3]);
assert.deepEqual(g.state.roster["Tier 1"], [3]);
// The bracket roster never holds two Ultimate Collectors.
for (let i = 0; i < 200; i++) {
  const r = M.pickRoster(
    pool,
    Math.random,
    3,
    (id) => g.share({ id }),
    (id) => g.who(id),
  );
  assert.ok(r.filter((d) => g.ucIds.has(d.id)).length <= 1);
}

// Applause: plays when the bar fills, not with Cheer music off.
g.volume = () => 1;
g.state.settings = { ...g.state.settings };
g.applause(true);
assert.equal(played, 1, "applause with Cheer music on");
g.applause(false);
g.applauseEl.paused = true;
g.state.settings.noCheerMusic = true;
g.applause(true);
assert.equal(played, 1, "no applause with Cheer music off");
console.log(
  "PASS Shadow Betting: one Ultimate Collector (pick grids, weights, random deck each time, old rosters, brackets); Cheer music off stops the applause",
);
