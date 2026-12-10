// Duel Bets: the duel supply. A worker records real CPU duels (idle-bets-worker.js); each one is kept in
// IndexedDB (up to LIBRARY_CAP) so a phone that can't record as fast as nine boards play reuses older duels,
// and every recorded result feeds the per-deck stats that settle unwatched bracket duels.
import { loadDuelResources } from './engine.js';
// Most recorded duels kept in IndexedDB; the oldest are deleted first.
export const LIBRARY_CAP = 300;
// Identity of a recorded duel (seed plus both decks), used so one duel never plays on two boards at once.
const sig = tl => tl.seed + ':' + tl.seats.map(s => s.id + '.' + s.tier).join(':');
// IndexedDB 'ygo-duel-bets' (save data, keep the name): store 'timelines' = recorded duels {tl, at}; store 'meta' key 'stats'
// = per-deck results {deck key: {g games, w wins, ex, de}}.
const DB = 'ygo-duel-bets',
  STORE = 'timelines',
  META = 'meta';
// Each version bump drops the stored duels: 2 added the top Graveyard card and Extra/banished counts,
// 3 removed the 40-turn limit (older duels could end as turn-limit draws), 4 records phases, 5 the events behind Duel Feats.
// Opens the database (version 5, see the note above).
function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 5);
    r.onupgradeneeded = () => {
      const db = r.result; // Only the stored duels are dropped; the per-deck stats (META) carry over.
      if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE);
      db.createObjectStore(STORE, { keyPath: 'key', autoIncrement: true });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
// Promise wrapper for an IndexedDB request.
const done = req =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

// Keeps Duel Bets supplied with recorded CPU duels (timelines): a Worker plays them, fresh ones go to boards first,
// the stored library fills in when the phone is too slow. Used by idle-bets.js.
export class DuelSupply {
  // pool: [{id,tier,label,key}] · deckList: {key: {main,extra}} · cards: content cards (+ tokens)
  // modsFor(seats [{id,tier}],ctx): the character upgrades a duel between these decks is played with ({lp,passives,sig}; sig '' = none).
  // ctx ({pick,champion}, idle-bets-model upgradeIds) leaves some out: Fair Fight and Champion's Stage. A duel recorded with a ctx
  // keeps it (tl.ctx), so it still fits and can be cheated on; it joins the library only when it equals the plain duel.
  // weight(entry): how often a deck is picked (Spotlight; only the tier a character is upgraded in).
  constructor({ pool, deckList, cards, modsFor = () => ({ sig: '' }), weight = () => 1, featured = () => [] }) {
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
  }
  // Opens the database, starts the recording worker and sends it the card data and the scripts the decks need.
  async start() {
    try {
      this.db = await open();
      this.index = (await done(this.db.transaction(STORE).objectStore(STORE).getAllKeys())) || [];
      this.stats = (await done(this.db.transaction(META).objectStore(META).get('stats'))) || {};
    } catch {
      this.db = null;
    }
    this.spawn();
    // Shared with the game's duels (cached once loaded); the worker gets only the scripts these decks need.
    const [data, all] = await loadDuelResources();
    if (this.closed) return;
    const needed = new Set(
      [
        ...Object.values(this.deckList).flatMap(d => [...d.main, ...d.extra]),
        ...this.cards.filter(c => c.token || c.type === 'Token' || Number(c.data?.type) & 0x4000).map(c => c.id)
      ].map(id => `c${id}.lua`)
    );
    const scripts = {};
    for (const [name, text] of Object.entries(all))
      if (!/^c\d+\.lua$/.test(name) || needed.has(name)) scripts[name] = text;
    this.allScripts = all;
    this.initMessage = { type: 'init', cards: this.cards, deckList: this.deckList, data, scripts };
    this.sendInit();
    this.ready = new Promise(r => (this.readyResolve = r));
    this.pump();
  }
  // The start data goes out when the worker says it listens ('loaded'), or after 3 s anyway: a worker file cached from an
  // older version never says 'loaded' (the new worker ignores a second 'init').
  sendInit() {
    if (!this.initMessage || !this.worker) return;
    clearTimeout(this.initTimer);
    if (this.workerLoaded) {
      this.worker.postMessage(this.initMessage);
      return;
    }
    const worker = this.worker;
    this.initTimer = setTimeout(() => {
      if (this.worker === worker && !this.workerLoaded && !this.closed) worker.postMessage(this.initMessage);
    }, 3000);
    this.initTimer?.unref?.();
  }
  // Starts (or restarts) the recording Worker.
  spawn() {
    this.workerLoaded = false;
    this.worker = new Worker(new URL('./idle-bets-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = e => this.message(e.data);
    this.worker.onerror = e => {
      this.failed = String(e.message || 'Worker failed');
      this.flushWaiting();
    };
  }
  // (In Node tests the timer is unref'd, so it never keeps the process alive.)
  // A duel that never ends (a CPU freeze such as Panther Warrior under Barbarian's Rage, fixed in duel.js on Dec 10) kept the
  // worker busy for good: on a first start, with no older duels to replay, every board said "Shuffling decks…" forever (Discord
  // Dec 10, Riku; the language switch only reloaded into another random pair). After far longer than a duel takes, the worker
  // is replaced and the duel dropped; a board waiting for it gets another pair.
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
    this.spawn();
    this.sendInit();
    job?.reject?.(Error('Duel took too long'));
    this.pump();
  }
  // How many spare finished duels to keep ready ahead of the boards.
  setTarget(n) {
    this.target = Math.max(0, n);
    this.pump();
  }
  // A random deck from the pool, weighted by weight(entry).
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
  // A stored duel still fits when it was played with the upgrades these two characters have now.
  fits(tl) {
    return (tl.mods || '') === this.modsFor(tl.seats, tl.ctx).sig;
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
  record(pair, priority = true, alive = () => true, { ctx = null, seed = null } = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.jobs.set(id, { resolve, reject, pair, priority, alive, ctx, seed: seed ?? undefined });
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
        Math.min(4000, Math.max(800, this.msAvg * 2))
      );
    });
  }
  async fromLibrary() {
    if (!this.db || this.index.length < 4) return null;
    // Never a duel that is already playing on another board, and not one shown moments ago.
    for (let tries = 0; tries < 6; tries++) {
      const choices = this.index.filter(k => !this.recent.includes(k));
      const key = choices[Math.floor(Math.random() * choices.length)];
      if (key == null) return null;
      this.recent.push(key);
      if (this.recent.length > Math.min(40, this.index.length >> 1)) this.recent.shift();
      try {
        const tl = (await done(this.db.transaction(STORE).objectStore(STORE).get(key)))?.tl;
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
      return (await done(this.db.transaction(STORE).objectStore(STORE).get(key)))?.tl || null;
    } catch {
      return null;
    }
  }
  // Gives the worker its next job: a queued request first, else a spare duel while fewer than `target` are ready.
  pump() {
    if (this.closed || !this.worker || this.busy) return;
    while (this.queue.length) {
      const id = this.queue.shift(),
        j = this.jobs.get(id);
      if (!j) continue;
      if (!j.alive()) {
        this.jobs.delete(id);
        j.reject(Error('stale'));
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
  // Posts a 'sim' job to the worker. A watchdog (at least 90 s) replaces the worker if it never answers (see stuck()).
  send(id, pair) {
    this.busy = 1;
    this.busyId = id;
    clearTimeout(this.stuckTimer);
    this.stuckTimer = setTimeout(() => this.stuck(id), Math.max(90000, this.msAvg * 20));
    this.stuckTimer?.unref?.();
    const j = this.jobs.get(id) || {},
      m = this.modsFor(pair, j.ctx);
    this.worker.postMessage({
      type: 'sim',
      id,
      seats: pair.map(d => ({ id: d.id, tier: d.tier, key: d.key })),
      seed: j.seed ?? (Math.random() * 2 ** 32) >>> 0,
      lp: m.lp,
      passives: m.passives + (j.extra ? String.fromCharCode(10) + j.extra : ''),
      sig: m.sig,
      cheat: !!j.cheat
    });
  }
  // Cheats (user, 2026-11-28): the same duel again (same seed and upgrades, so identical up to the cheat) with the cheat
  // scripts added; ahead of everything else, and never kept in the library.
  recordCheat(tl, extra) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.jobs.set(id, {
        resolve,
        reject,
        pair: tl.seats.map(s => ({ id: s.id, tier: s.tier, key: s.id + ':' + s.tier })),
        seed: tl.seed,
        extra,
        cheat: true,
        priority: true,
        alive: () => true,
        ctx: tl.ctx || null
      });
      this.queue.unshift(id);
      this.pump();
    });
  }
  // A duel can be replayed with cheats only if its seed is known and it still fits the current upgrades.
  canCheat(tl) {
    return tl && tl.seed != null && this.fits(tl);
  }
  // The same duel (same seed) played with the upgrades ctx allows, ahead of everything else (Fair Fight, Champion's Stage).
  rerecord(tl, ctx, alive = () => true) {
    return this.record(
      tl.seats.map(s => ({ id: s.id, tier: s.tier, key: s.id + ':' + s.tier })),
      true,
      alive,
      { ctx, seed: tl.seed }
    );
  }
  // Whether a recorded duel was played with the upgrades ctx allows now.
  fitsCtx(tl, ctx) {
    return !!tl && (tl.mods || '') === this.modsFor(tl.seats, ctx || null).sig;
  }
  // Worker replies: 'loaded' (it listens), 'ready', 'missing' (it needs a script), 'done' {tl, ms} or an error.
  message(m) {
    // The worker says it is listening ('loaded'); only then does it get the start data, once (a message posted before its
    // onmessage was set was dropped on slow loads: the worker never got ready, found by the incremental-minigame session).
    if (m.type === 'loaded') {
      this.workerLoaded = true;
      this.sendInit();
      return;
    }
    if (m.type === 'ready') {
      this.readyResolve?.();
      return;
    }
    if (m.type === 'missing') {
      this.worker?.postMessage({ type: 'script', name: m.name, text: this.allScripts?.[m.name] });
      return;
    }
    if (m.id !== this.busyId) return; // a duel dropped as stuck answering late (its worker is gone, so this cannot happen; kept as a guard)
    clearTimeout(this.stuckTimer);
    this.busyId = null;
    const job = this.jobs.get(m.id);
    this.jobs.delete(m.id);
    this.busy = 0;
    if (m.type === 'done') {
      this.msAvg = this.msAvg * 0.8 + m.ms * 0.2;
      if (job?.ctx) m.tl.ctx = job.ctx;
      // A duel played again (same seed) is not counted twice; one with some upgrades left out is kept only when it is the plain duel.
      if (!job?.cheat) {
        if (job?.seed == null) this.learn(m.tl);
        if (!job?.ctx) this.store(m.tl);
        else if (job.seed == null && (m.tl.mods || '') === this.modsFor(m.tl.seats).sig) {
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
      job?.reject?.(Error(m.error || 'Duel failed'));
      this.failures = (this.failures || 0) + 1;
    }
    // A phone that records slowly rests between spare duels instead of running hot; duels a board is waiting for go straight on.
    const rest = this.closed || this.queue.length ? 0 : Math.min(1500, Math.max(30, this.msAvg * 0.5));
    setTimeout(() => this.pump(), rest);
  }
  // Fails every waiting board and job (the worker crashed).
  flushWaiting() {
    for (const w of this.waiting.splice(0)) w.reject(Error(this.failed || 'No duels'));
    for (const [, j] of this.jobs) j.reject?.(Error(this.failed || 'No duels'));
    this.jobs.clear();
  }
  // Adds a finished duel to the per-deck stats (games, wins, and wins by two special win reasons) and saves them after 2 s.
  learn(tl) {
    for (const p of [0, 1]) {
      const k = tl.seats[p].id + ':' + tl.seats[p].tier,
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
        this.db?.transaction(META, 'readwrite').objectStore(META).put(this.stats, 'stats');
      } catch {}
    }, 2000);
  }
  // Saves a duel in the library, trimming it to LIBRARY_CAP.
  async store(tl) {
    if (!this.db) return;
    try {
      const key = await done(this.db.transaction(STORE, 'readwrite').objectStore(STORE).add({ tl, at: Date.now() }));
      this.index.push(key);
      while (this.index.length > LIBRARY_CAP) {
        const old = this.index.shift();
        this.db.transaction(STORE, 'readwrite').objectStore(STORE).delete(old);
      }
    } catch {}
  }
  // Stops everything and releases the database.
  close() {
    this.closed = true;
    clearTimeout(this.stuckTimer);
    clearTimeout(this.initTimer);
    clearTimeout(this.statsTimer);
    try {
      this.db?.transaction(META, 'readwrite').objectStore(META).put(this.stats, 'stats');
    } catch {}
    this.worker?.terminate();
    this.worker = null;
    for (const w of this.waiting.splice(0)) w.reject(Error('closed'));
    for (const [, j] of this.jobs) j.reject?.(Error('closed'));
    this.jobs.clear();
    this.db?.close();
  }
}
