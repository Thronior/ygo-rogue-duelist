// Shadow Betting "Shuffling decks…" forever (Discord #betting-bugs / #shadow-betting, Dec 13, after Shadow-Betting-v1.11).
// Root cause, reproduced on the live site: a module worker that has not finished loading drops messages posted to it, and
// DuelSupply posted its first duel request right after new Worker() (and again right after every watchdog respawn), so the
// request was never answered and the board waited for good. This test runs DuelSupply against a fake worker that behaves
// like that (drops everything posted before it says 'loaded') and checks:
//  1. nothing but the start data is posted before 'loaded', no duel request before 'ready', and the first duel arrives;
//  2. an engine that fails to start, a worker script that fails to load, a worker that never gets ready, duels that always
//     fail and duel data that cannot be downloaded all end in a real failure (take() rejects with failed:true) after a few
//     tries instead of hanging, and retry() recovers once the cause is gone;
//  3. a failed supply still serves older stored duels, and the board shows the error with a Retry button.
// Run: runtime/ai/node.exe android/test_idle_bets_supply_dec13.mjs
import assert from "node:assert/strict";

let mode = "ok",
  resources = "ok";
const workers = [];
const fakeData = { 1: { code: 1, race: 1 } },
  fakeScripts = { "constant.lua": "", "utility.lua": "" };
globalThis.fetch = async (url) => {
  if (resources !== "ok") throw Error("network down");
  return {
    ok: true,
    json: async () =>
      String(url).includes("engine-data") ? fakeData : fakeScripts,
  };
};
class FakeWorker {
  constructor() {
    this.mode = mode;
    this.loaded = false;
    this.dropped = [];
    this.got = [];
    this.initDone = false;
    workers.push(this);
    // The module graph takes a while; messages posted before then are lost (what Chromium did on the live site).
    setTimeout(() => {
      if (this.dead) return;
      if (this.mode === "broken") {
        this.onerror?.({
          message: "Failed to fetch dynamically imported module",
          preventDefault() {},
        });
        return;
      }
      this.loaded = true;
      this.reply({ type: "loaded" });
    }, 20);
  }
  reply(m) {
    setTimeout(() => {
      if (!this.dead) this.onmessage?.({ data: m });
    }, 1);
  }
  postMessage(m) {
    if (this.dead) return;
    if (!this.loaded) {
      this.dropped.push(m.type);
      return;
    }
    this.got.push(m.type);
    if (m.type === "init") {
      if (this.mode === "init-fails")
        return this.reply({
          type: "failed",
          id: undefined,
          error: "WebAssembly.Memory(): could not allocate memory",
        });
      if (this.mode === "silent") return;
      this.initDone = true;
      return this.reply({ type: "ready" });
    }
    if (m.type === "sim") {
      assert.ok(this.initDone, "a duel request only after the worker is ready");
      if (this.mode === "sim-fails")
        return this.reply({
          type: "failed",
          id: m.id,
          error: "EDOPro core error",
        });
      return this.reply({
        type: "done",
        id: m.id,
        ms: 5,
        tl: {
          v: 4,
          seed: m.seed,
          seats: m.seats.map(({ id, tier }) => ({ id, tier })),
          winner: 0,
          reason: 1,
          turns: 3,
          frames: [],
        },
      });
    }
  }
  terminate() {
    this.dead = true;
  }
}
globalThis.Worker = FakeWorker;
const { DuelSupply } = await import("./web/idle-bets-library.js");
DuelSupply.BOOT_MS = 300;
const pool = [
  { id: 1, tier: 0, label: "Tier 1", key: "1:0" },
  { id: 2, tier: 1, label: "Tier 2", key: "2:1" },
];
const deckList = {
  "1:0": { main: [1], extra: [] },
  "2:1": { main: [1], extra: [] },
};
const supply = () => new DuelSupply({ pool, deckList, cards: [] });
const within = (p, ms, what) =>
  Promise.race([
    p,
    new Promise((_, reject) =>
      setTimeout(() => reject(Error("hung: " + what)), ms),
    ),
  ]);
const failure = async (p, what) => {
  const e = await within(
    p.then(
      () => null,
      (e) => e,
    ),
    3000,
    what,
  );
  assert.ok(e, what + ": rejects");
  assert.equal(e.failed, true, what + ": a real failure (" + e?.message + ")");
  return e;
};

// ---- 0. the duel data cannot be downloaded (first, while engine.js has not cached it yet) ----
{
  resources = "down";
  mode = "ok";
  workers.length = 0;
  const s = supply();
  s.start();
  const e = await failure(s.take(), "duel data download");
  assert.match(e.message, /duel data/);
  resources = "ok";
  s.retry();
  assert.ok(
    await within(s.take(), 3000, "data download then Retry"),
    "Retry loads the data again",
  );
  s.close();
}

// ---- 1. the first duel arrives although the worker loads slower than the board asks ----
{
  mode = "ok";
  workers.length = 0;
  const s = supply();
  s.start();
  const tl = await within(
    s.take(),
    3000,
    "first duel on a slow-loading worker",
  );
  assert.deepEqual(tl.seats.map((x) => x.id).sort(), [1, 2], "a real pair");
  assert.ok(
    workers[0].dropped.every((t) => t === "init"),
    "only the start data may be posted before the worker loaded: " +
      workers[0].dropped,
  );
  assert.ok(
    workers[0].got.includes("sim"),
    "the duel request reached the worker",
  );
  // After the watchdog replaces a stuck worker, the next request also waits for the new worker.
  const before = workers.length;
  s.busy = 1;
  s.busyId = 999;
  s.jobs.set(999, { fresh: true, pair: [pool[0], pool[1]] });
  s.stuck(999);
  const tl2 = await within(s.take(), 3000, "duel after a watchdog respawn");
  assert.ok(tl2, "duel after the respawn");
  assert.ok(
    workers.length > before &&
      workers.at(-1).dropped.every((t) => t === "init"),
    "nothing lost on the new worker",
  );
  s.close();
}

// ---- 2. real failures end in an error, and retry() recovers ----
for (const bad of ["init-fails", "broken", "silent", "sim-fails"]) {
  mode = bad;
  workers.length = 0;
  const s = supply();
  s.start();
  const e = await failure(s.take(), bad);
  assert.ok(e.message.length > 5, "a reason to show: " + e.message);
  assert.ok(
    workers.length >= 2,
    bad + ": the worker was replaced before giving up",
  );
  await failure(s.take(), bad + " (asking again)");
  await failure(s.record([pool[0], pool[1]]), bad + " (a bracket duel)");
  mode = "ok";
  s.retry();
  assert.ok(
    await within(s.take(), 3000, bad + " then Retry"),
    bad + ": Retry brings the duels back",
  );
  s.close();
}

// ---- 3. a failed supply replays a stored duel; the board shows the error and Retry ----
{
  mode = "silent";
  const s = supply();
  s.start();
  await failure(s.take(), "no library");
  const stored = {
    v: 4,
    seed: 7,
    seats: [
      { id: 1, tier: 0 },
      { id: 2, tier: 1 },
    ],
    winner: 1,
    reason: 1,
    turns: 2,
    frames: [],
  };
  s.db = {
    close() {},
    transaction: () => ({ objectStore: () => ({ put() {} }) }),
  };
  s.index = [1, 2, 3, 4];
  s.fromLibrary = async () => stored;
  assert.equal(
    await within(s.take(), 1000, "library fallback"),
    stored,
    "an older stored duel instead of the error",
  );
  s.close();
}
{
  const rows = new Map();
  globalThis.localStorage = {
    getItem: (k) => rows.get(k) ?? null,
    setItem: (k, v) => rows.set(k, String(v)),
    removeItem: (k) => rows.delete(k),
  };
  globalThis.location ??= {
    hostname: "127.0.0.1",
    href: "http://127.0.0.1/",
    search: "",
  };
  globalThis.window ??= { addEventListener() {} };
  globalThis.addEventListener ??= () => {};
  globalThis.document ??= {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    documentElement: { classList: { contains: () => false } },
    createElement: () => ({}),
  };
  globalThis.matchMedia ??= () => ({ matches: true });
  const { Board } = await import("./web/idle-bets.js");
  let shown = "",
    takes = 0;
  const sup = {
    take: () => (
      ++takes,
      Promise.reject(
        Object.assign(
          Error("The duel engine failed to start (out of memory)"),
          { failed: true },
        ),
      )
    ),
  };
  const b = Object.create(Board.prototype);
  Object.assign(b, {
    game: { supply: sup, clock: 0, state: {} },
    slot: 1,
    level: 1,
    replay: null,
    next: null,
    view: {
      setStakes() {},
      clear() {},
      show(h) {
        shown = h;
      },
    },
    stakeText: () => "",
  });
  b.fetch();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(b.phase, "error", 'the board leaves "Shuffling decks…"');
  assert.match(shown, /could not start/);
  assert.match(shown, /out of memory/, "the reason is shown");
  assert.match(shown, /data-db="duel-retry"/, "with a Retry button");
  assert.doesNotMatch(shown, /Shuffling/);
  sup.take = () => new Promise(() => {});
  b.fetch();
  b.paint();
  assert.match(shown, /Shuffling decks/, "Retry goes back to shuffling");
  assert.equal(takes, 1);
}
console.log(
  "Shadow Betting duel supply Dec 13: no lost requests, real failures show Retry, Retry recovers: ok",
);
