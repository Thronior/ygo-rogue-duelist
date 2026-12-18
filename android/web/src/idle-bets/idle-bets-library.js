// Duel Bets: the duel supply. A worker records real CPU duels (idle-bets-worker.js); each one is kept in
// IndexedDB (up to LIBRARY_CAP) so a phone that can't record as fast as nine boards play reuses older duels,
// and every recorded result feeds the per-deck stats that settle unwatched bracket duels.
import { loadDuelResources } from "../engine/engine.js";
export const LIBRARY_CAP = 300;
const sig = (tl) =>
  tl.seed + ":" + tl.seats.map((s) => s.id + "." + s.tier).join(":");
const DB = "ygo-duel-bets",
  STORE = "timelines",
  META = "meta";
// Each version bump drops the stored duels: 2 added the top Graveyard card and Extra/banished counts,
// 3 removed the 40-turn limit (older duels could end as turn-limit draws), 4 records phases, 5 the events behind Duel Feats.
function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 5);
    r.onupgradeneeded = () => {
      const db = r.result; // Only the stored duels are dropped; the per-deck stats (META) carry over.
      if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE);
      db.createObjectStore(STORE, { keyPath: "key", autoIncrement: true });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const done = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export class DuelSupply {
  // pool: [{id,tier,label,key}] · deckList: {key: {main,extra}} · cards: content cards (+ tokens)
  // modsFor(seats [{id,tier}],ctx): the character upgrades a duel between these decks is played with ({lp,passives,sig}; sig '' = none).
  // ctx ({pick,champion}, idle-bets-model upgradeIds) leaves some out: Fair Fight and Champion's Stage. A duel recorded with a ctx
  // keeps it (tl.ctx), so it still fits and can be cheated on; it joins the library only when it equals the plain duel.
  // weight(entry): how often a deck is picked (Spotlight; only the tier a character is upgraded in).
  constructor({
    pool,
    deckList,
    cards,
    modsFor = () => ({ sig: "" }),
    weight = () => 1,
    featured = () => [],
  }) {
    Object.assign(this, { pool, deckList, cards, modsFor, weight, featured });
    this.fresh = [];
    this.waiting = [];
    this.jobs = new Map();
    this.nextId = 1;
    this.index = [];
    this.stats = {};
    this.busy = 0;
    this.target = 1;
    this.msAvg = 600;
    this.closed = false;
    this.recent = [];
    this.queue = [];
    this.active = new Set();
    this.workerReady = false;
    this.boots = 0;
    this.streak = 0;
    this.failed = null;
    this.ready = new Promise((r) => (this.readyResolve = r));
  }
  async start() {
    try {
      this.db = await open();
      this.index =
        (await done(
          this.db.transaction(STORE).objectStore(STORE).getAllKeys(),
        )) || [];
      this.stats =
        (await done(
          this.db.transaction(META).objectStore(META).get("stats"),
        )) || {};
    } catch {
      this.db = null;
    }
    if (this.closed) return;
    this.spawn();
    await this.prepare();
  }
  // Shared with the game's duels (cached once loaded); the worker gets only the scripts these decks need. A download that
  // fails (flaky connection, full storage) is a real failure: the boards say so and offer Retry (retry() loads again).
  prepare() {
    return (this.preparing ??= (async () => {
      let data, all;
      try {
        [data, all] = await loadDuelResources();
      } catch (e) {
        if (!this.closed)
          this.fail(
            "Could not load the duel data" +
              (e?.message ? " (" + e.message + ")" : ""),
          );
        return;
      } finally {
        this.preparing = null;
      }
      if (this.closed) return;
      const needed = new Set(
        [
          ...Object.values(this.deckList).flatMap((d) => [
            ...d.main,
            ...d.extra,
          ]),
          ...this.cards
            .filter(
              (c) =>
                c.token || c.type === "Token" || Number(c.data?.type) & 0x4000,
            )
            .map((c) => c.id),
        ].map((id) => `c${id}.lua`),
      );
      const scripts = {};
      for (const [name, text] of Object.entries(all))
        if (!/^c\d+\.lua$/.test(name) || needed.has(name)) scripts[name] = text;
      this.allScripts = all;
      this.initMessage = {
        type: "init",
        cards: this.cards,
        deckList: this.deckList,
        data,
        scripts,
      };
      this.sendInit();
      this.pump();
    })());
  }
  // The start data goes out when the worker says it listens ('loaded'), or after 3 s anyway: a worker file cached from an
  // older version never says 'loaded' (the new worker ignores a second 'init'). A worker that is not 'ready' within
  // BOOT_MS (its engine failed to load, or it never got the start data) is replaced; see crash().
  sendInit() {
    if (!this.initMessage || !this.worker || this.closed) return;
    clearTimeout(this.initTimer);
    const worker = this.worker;
    clearTimeout(this.bootTimer);
    this.bootTimer = setTimeout(() => {
      if (this.worker === worker && !this.workerReady && !this.closed)
        this.crash("The duel engine did not start");
    }, DuelSupply.BOOT_MS);
    this.bootTimer?.unref?.();
    if (this.workerLoaded) {
      worker.postMessage(this.initMessage);
      return;
    }
    this.initTimer = setTimeout(() => {
      if (this.worker === worker && !this.workerLoaded && !this.closed)
        worker.postMessage(this.initMessage);
    }, 3000);
    this.initTimer?.unref?.();
  }
  // Nothing but the start data is ever posted before the worker says 'ready' (pump checks workerReady). Shadow Betting 1.8-1.11
  // posted the first duel request right after new Worker(): a module worker that has not finished loading drops messages
  // posted to it (Chromium, reproduced on the live site on Dec 13: 3 of 3 early messages never answered). That duel never
  // came back, the board waited the 90 s watchdog, and stuck() then posted the next request to the new worker in the same
  // tick, so it was dropped too: "Shuffling decks…" forever, whenever the worker loaded slower than the first board asked
  // (first start, slow phones; players with 4+ stored duels still saw old ones replayed).
  spawn() {
    this.workerLoaded = false;
    this.workerReady = false;
    clearTimeout(this.bootTimer);
    const worker = (this.worker = new Worker(
      new URL("./idle-bets-worker.js", import.meta.url),
      { type: "module" },
    ));
    worker.onmessage = (e) => {
      if (this.worker === worker) this.message(e.data);
    };
    worker.onerror = (e) => {
      e?.preventDefault?.();
      if (this.worker === worker)
        this.crash(
          "The duel engine could not load" +
            (e?.message ? " (" + e.message + ")" : ""),
        );
    };
  }
  // The worker died, failed to start or never got ready: replace it (twice), then give up and say so (fail). A board's
  // own duel (bracket, Destiny Duel) waits in line for the next worker; a spare one is dropped.
  crash(reason) {
    if (this.closed) return;
    clearTimeout(this.bootTimer);
    clearTimeout(this.initTimer);
    clearTimeout(this.stuckTimer);
    const id = this.busyId;
    this.busy = 0;
    this.busyId = null;
    this.failures = (this.failures || 0) + 1;
    try {
      this.worker?.terminate();
    } catch {}
    this.worker = null;
    this.workerReady = false;
    if (id != null) {
      const j = this.jobs.get(id);
      if (j && !j.fresh) this.queue.unshift(id);
      else this.jobs.delete(id);
    }
    if (++this.boots <= DuelSupply.BOOT_TRIES) {
      this.spawn();
      this.sendInit();
      return;
    }
    this.fail(reason);
  }
  // A real failure: every board waiting for a duel gets an older stored one if there is one, else the error (Board shows it
  // with a Retry button). Nothing hangs on "Shuffling decks…".
  fail(reason) {
    this.failed = String(reason || "Duels could not start");
    this.flushWaiting();
  }
  // Retry button: a fresh worker (and the duel data again if that was what failed).
  retry() {
    if (this.closed) return;
    this.failed = null;
    this.boots = 0;
    this.streak = 0;
    if (!this.worker) this.spawn();
    if (!this.initMessage) this.prepare();
    else if (!this.workerReady) this.sendInit();
    this.pump();
  }
  // (In Node tests the timer is unref'd, so it never keeps the process alive.)
  // A duel that never ends (a CPU freeze such as Panther Warrior under Barbarian's Rage, fixed in duel.js on Dec 10) kept the
  // worker busy for good: on a first start, with no older duels to replay, every board said "Shuffling decks…" forever (Discord
  // Dec 10, Riku; the language switch only reloaded into another random pair). After far longer than a duel takes, the worker
  // is replaced and the duel dropped; a board waiting for it gets another pair.
  // The next request goes out once the new worker is ready (pump). Duels that keep getting stuck count as failures (fail).
  stuck(id) {
    if (this.closed || this.busyId !== id) return;
    const job = this.jobs.get(id);
    this.jobs.delete(id);
    this.busy = 0;
    this.busyId = null;
    this.failures = (this.failures || 0) + 1;
    try {
      this.worker?.terminate();
    } catch {}
    this.worker = null;
    job?.reject?.(Error("Duel took too long"));
    if (++this.streak >= DuelSupply.FAIL_LIMIT) {
      this.fail("Duels keep failing (the last one took too long)");
      return;
    }
    this.spawn();
    this.sendInit();
  }
  setTarget(n) {
    this.target = Math.max(0, n);
    this.pump();
  }
  randomSeat() {
    let total = 0;
    for (const d of this.pool) total += this.weight(d);
    let r = Math.random() * total;
    for (const d of this.pool) {
      r -= this.weight(d);
      if (r <= 0) return d;
    }
    return this.pool[this.pool.length - 1];
  }
  // A stored duel still fits when it was played with the upgrades these two characters have now.
  fits(tl) {
    return (tl.mods || "") === this.modsFor(tl.seats, tl.ctx).sig;
  }
  // Roster duelists (featured) come up in at least 1 of 10 duels each (user, 2026-11-27).
  randomPair() {
    const f = this.featured() || [];
    const a =
      f.length && Math.random() < Math.min(0.8, 0.1 * f.length)
        ? f[Math.floor(Math.random() * f.length)]
        : this.randomSeat();
    let b = this.randomSeat(),
      guard = 0;
    while (b.id === a.id && guard++ < 20) b = this.randomSeat();
    return [a, b];
  }
  // One duel between these two decks (bracket boards). Resolves with the timeline.
  // alive() false = the board no longer needs it (settled meanwhile), so it is dropped unplayed.
  // opts.ctx: whose upgrades apply (see modsFor); opts.seed: the same duel again (rerecord).
  record(
    pair,
    priority = true,
    alive = () => true,
    { ctx = null, seed = null } = {},
  ) {
    return new Promise((resolve, reject) => {
      if (this.failed) return reject(this.failure());
      const id = this.nextId++;
      this.jobs.set(id, {
        resolve,
        reject,
        pair,
        priority,
        alive,
        ctx,
        seed: seed ?? undefined,
      });
      priority ? this.queue.unshift(id) : this.queue.push(id);
      this.pump();
    });
  }
  // A duel for a free board: a fresh one if ready, else an older one from the library, else wait.
  async take() {
    while (this.fresh.length) {
      const tl = this.fresh.shift();
      if (this.fits(tl)) return this.use(tl);
    }
    // Duels cannot be recorded (fail): an older stored one if there is one, else the error for the board to show.
    if (this.failed) {
      const old = await this.fromLibrary();
      if (old) return this.use(old);
      throw this.failure();
    }
    // Wait a little for a new duel; a phone that can't keep up replays an older one instead.
    return new Promise((resolve, reject) => {
      const w = { resolve, reject };
      this.waiting.push(w);
      this.pump();
      w.timer = setTimeout(
        async () => {
          if (!this.waiting.includes(w)) return;
          const old = await this.fromLibrary();
          if (old && this.waiting.includes(w)) {
            this.waiting.splice(this.waiting.indexOf(w), 1);
            resolve(this.use(old));
          }
        },
        Math.min(4000, Math.max(800, this.msAvg * 2)),
      );
    });
  }
  async fromLibrary() {
    if (!this.db || this.index.length < 4) return null;
    // Never a duel that is already playing on another board, and not one shown moments ago.
    for (let tries = 0; tries < 6; tries++) {
      const choices = this.index.filter((k) => !this.recent.includes(k));
      const key = choices[Math.floor(Math.random() * choices.length)];
      if (key == null) return null;
      this.recent.push(key);
      if (this.recent.length > Math.min(40, this.index.length >> 1))
        this.recent.shift();
      try {
        const tl = (
          await done(this.db.transaction(STORE).objectStore(STORE).get(key))
        )?.tl;
        if (tl && !this.active.has(sig(tl)) && this.fits(tl)) return tl;
      } catch {
        return null;
      }
    }
    return null;
  }
  use(tl) {
    this.active.add(sig(tl));
    return tl;
  }
  release(tl) {
    if (tl) this.active.delete(sig(tl));
  }
  // Duration and result of a random library duel: the stand-in for a bracket duel nobody is watching.
  async sample() {
    if (!this.db || !this.index.length) return null;
    const key = this.index[Math.floor(Math.random() * this.index.length)];
    try {
      return (
        (await done(this.db.transaction(STORE).objectStore(STORE).get(key)))
          ?.tl || null
      );
    } catch {
      return null;
    }
  }
  pump() {
    if (
      this.closed ||
      !this.worker ||
      !this.workerReady ||
      this.busy ||
      this.failed
    )
      return;
    while (this.queue.length) {
      const id = this.queue.shift(),
        j = this.jobs.get(id);
      if (!j) continue;
      if (!j.alive()) {
        this.jobs.delete(id);
        j.reject(Error("stale"));
        continue;
      }
      this.send(id, j.pair);
      return;
    }
    if (this.fresh.length + 0 < this.target + this.waiting.length) {
      const id = this.nextId++;
      this.jobs.set(id, { fresh: true, pair: this.randomPair() });
      this.send(id, this.jobs.get(id).pair);
    }
  }
  send(id, pair) {
    this.busy = 1;
    this.busyId = id;
    clearTimeout(this.stuckTimer);
    this.stuckTimer = setTimeout(
      () => this.stuck(id),
      Math.max(90000, this.msAvg * 20),
    );
    this.stuckTimer?.unref?.();
    const j = this.jobs.get(id) || {},
      m = this.modsFor(pair, j.ctx);
    this.worker.postMessage({
      type: "sim",
      id,
      seats: pair.map((d) => ({ id: d.id, tier: d.tier, key: d.key })),
      seed: j.seed ?? (Math.random() * 2 ** 32) >>> 0,
      lp: m.lp,
      passives: m.passives + (j.extra ? String.fromCharCode(10) + j.extra : ""),
      sig: m.sig,
      cheat: !!j.cheat,
    });
  }
  // Cheats (user, 2026-11-28): the same duel again (same seed and upgrades, so identical up to the cheat) with the cheat
  // scripts added; ahead of everything else, and never kept in the library.
  recordCheat(tl, extra) {
    return new Promise((resolve, reject) => {
      if (this.failed) return reject(this.failure());
      const id = this.nextId++;
      this.jobs.set(id, {
        resolve,
        reject,
        pair: tl.seats.map((s) => ({
          id: s.id,
          tier: s.tier,
          key: s.id + ":" + s.tier,
        })),
        seed: tl.seed,
        extra,
        cheat: true,
        priority: true,
        alive: () => true,
        ctx: tl.ctx || null,
      });
      this.queue.unshift(id);
      this.pump();
    });
  }
  canCheat(tl) {
    return tl && tl.seed != null && this.fits(tl);
  }
  // The same duel (same seed) played with the upgrades ctx allows, ahead of everything else (Fair Fight, Champion's Stage).
  rerecord(tl, ctx, alive = () => true) {
    return this.record(
      tl.seats.map((s) => ({
        id: s.id,
        tier: s.tier,
        key: s.id + ":" + s.tier,
      })),
      true,
      alive,
      { ctx, seed: tl.seed },
    );
  }
  // Whether a recorded duel was played with the upgrades ctx allows now.
  fitsCtx(tl, ctx) {
    return !!tl && (tl.mods || "") === this.modsFor(tl.seats, ctx || null).sig;
  }
  message(m) {
    // The worker says it is listening ('loaded'); only then does it get the start data, once (a message posted before its
    // onmessage was set was dropped on slow loads: the worker never got ready, found by the incremental-minigame session).
    if (m.type === "loaded") {
      this.workerLoaded = true;
      this.sendInit();
      return;
    }
    if (m.type === "ready") {
      this.workerReady = true;
      clearTimeout(this.bootTimer);
      this.readyResolve?.();
      this.pump();
      return;
    }
    // The worker's engine could not start ('failed' without a duel id: MobileDuel init threw, e.g. out of memory). This used to
    // be ignored, and every later request failed at once in a silent loop.
    if (m.type === "failed" && m.id == null) {
      this.crash(
        "The duel engine failed to start" +
          (m.error ? " (" + m.error + ")" : ""),
      );
      return;
    }
    if (m.type === "missing") {
      this.worker?.postMessage({
        type: "script",
        name: m.name,
        text: this.allScripts?.[m.name],
      });
      return;
    }
    if (m.id !== this.busyId) return; // a duel dropped as stuck answering late (its worker is gone, so this cannot happen; kept as a guard)
    clearTimeout(this.stuckTimer);
    this.busyId = null;
    const job = this.jobs.get(m.id);
    this.jobs.delete(m.id);
    this.busy = 0;
    if (m.type === "done") {
      this.streak = 0;
      this.boots = 0;
      this.msAvg = this.msAvg * 0.8 + m.ms * 0.2;
      if (job?.ctx) m.tl.ctx = job.ctx;
      // A duel played again (same seed) is not counted twice; one with some upgrades left out is kept only when it is the plain duel.
      if (!job?.cheat) {
        if (job?.seed == null) this.learn(m.tl);
        if (!job?.ctx) this.store(m.tl);
        else if (
          job.seed == null &&
          (m.tl.mods || "") === this.modsFor(m.tl.seats).sig
        ) {
          const { ctx, ...plain } = m.tl;
          this.store(plain);
        }
      }
      if (job?.resolve) job.resolve(m.tl);
      else {
        const w = this.waiting.shift();
        if (w) {
          clearTimeout(w.timer);
          w.resolve(this.use(m.tl));
        } else this.fresh.push(m.tl);
      }
    } else {
      job?.reject?.(Error(m.error || "Duel failed"));
      this.failures = (this.failures || 0) + 1;
      // Every duel failing (a broken core: WebAssembly memory on phones) used to loop for good. Two in a row get a fresh worker
      // (a new core); FAIL_LIMIT in a row is a real failure.
      if (++this.streak >= DuelSupply.FAIL_LIMIT) {
        try {
          this.worker?.terminate();
        } catch {}
        this.worker = null;
        this.workerReady = false;
        this.fail("Duels keep failing (" + (m.error || "Duel failed") + ")");
        return;
      }
      if (this.streak >= 2) {
        try {
          this.worker?.terminate();
        } catch {}
        this.spawn();
        this.sendInit();
        return;
      }
    }
    // A phone that records slowly rests between spare duels instead of running hot; duels a board is waiting for go straight on.
    const rest =
      this.closed || this.queue.length
        ? 0
        : Math.min(1500, Math.max(30, this.msAvg * 0.5));
    setTimeout(() => this.pump(), rest);
  }
  failure() {
    return Object.assign(Error(this.failed || "Duels could not start"), {
      failed: true,
    });
  }
  flushWaiting() {
    const error = this.failure();
    for (const w of this.waiting.splice(0)) {
      clearTimeout(w.timer);
      this.fromLibrary().then(
        (tl) => (tl ? w.resolve(this.use(tl)) : w.reject(error)),
        () => w.reject(error),
      );
    }
    for (const [, j] of this.jobs) j.reject?.(error);
    this.jobs.clear();
    this.queue.length = 0;
  }
  learn(tl) {
    for (const p of [0, 1]) {
      const k = tl.seats[p].id + ":" + tl.seats[p].tier,
        st = (this.stats[k] ??= { g: 0, w: 0, ex: 0, de: 0 });
      st.g++;
      if (tl.winner === p) {
        st.w++;
        if ([16, 20, 31, 33].includes(tl.reason)) st.ex++;
        if (tl.reason === 21) st.de++;
      }
    }
    clearTimeout(this.statsTimer);
    this.statsTimer = setTimeout(() => {
      try {
        this.db
          ?.transaction(META, "readwrite")
          .objectStore(META)
          .put(this.stats, "stats");
      } catch {}
    }, 2000);
  }
  async store(tl) {
    if (!this.db) return;
    try {
      const key = await done(
        this.db
          .transaction(STORE, "readwrite")
          .objectStore(STORE)
          .add({ tl, at: Date.now() }),
      );
      this.index.push(key);
      while (this.index.length > LIBRARY_CAP) {
        const old = this.index.shift();
        this.db.transaction(STORE, "readwrite").objectStore(STORE).delete(old);
      }
    } catch {}
  }
  close() {
    this.closed = true;
    clearTimeout(this.stuckTimer);
    clearTimeout(this.initTimer);
    clearTimeout(this.bootTimer);
    clearTimeout(this.statsTimer);
    try {
      this.db
        ?.transaction(META, "readwrite")
        .objectStore(META)
        .put(this.stats, "stats");
    } catch {}
    this.worker?.terminate();
    this.worker = null;
    for (const w of this.waiting.splice(0)) w.reject(Error("closed"));
    for (const [, j] of this.jobs) j.reject?.(Error("closed"));
    this.jobs.clear();
    this.db?.close();
  }
}
// Worker start-up: ready within BOOT_MS (the module, the core and the card scripts; slow phones take seconds), replaced up to
// BOOT_TRIES times before the boards show the error; FAIL_LIMIT failed or stuck duels in a row are a real failure too.
DuelSupply.BOOT_MS = 45000;
DuelSupply.BOOT_TRIES = 2;
DuelSupply.FAIL_LIMIT = 5;
