// Duel Bets: the duel supply. A worker records real CPU duels (idle-bets-worker.js); each one is kept in
// IndexedDB (up to LIBRARY_CAP) so a phone that can't record as fast as nine boards play reuses older duels,
// and every recorded result feeds the per-deck stats that settle unwatched bracket duels.
import { loadDuelResources } from './engine.js';
// Most recorded duels kept in IndexedDB; the oldest are deleted first.
export const LIBRARY_CAP = 300;
// Identity of a recorded duel (seed plus both decks), used so one duel never plays on two boards at once.
const sig = timeline => timeline.seed + ':' + timeline.seats.map(seat => seat.id + '.' + seat.tier).join(':');
// IndexedDB 'ygo-duel-bets' (save data, keep the name): store 'timelines' = recorded duels {tl, at}; store 'meta' key 'stats'
// = per-deck results {deck key: {g games, w wins, ex, de}}.
const DB = 'ygo-duel-bets',
  STORE = 'timelines',
  META = 'meta';
// The database version (see the note on open()).
const DB_VERSION = 5;
// A worker that never says 'loaded' still gets the start data after this long.
const INIT_FALLBACK_MS = 3000;
// The first guess of how long a duel takes to record (ms); a moving average of real times replaces it.
const FIRST_DUEL_MS = 600;
// The stuck-duel watchdog: STUCK_FACTOR times the average duel, but at least MIN_STUCK_MS.
const MIN_STUCK_MS = 90000,
  STUCK_FACTOR = 20;
// The library needs this many stored duels before it replays one; a replayed duel is not picked again within the
// last RECENT_LIMIT (or half the library), and LIBRARY_TRIES picks are tried before giving up.
const MIN_LIBRARY = 4,
  RECENT_LIMIT = 40,
  LIBRARY_TRIES = 6;
// Win reasons kept in the per-deck stats: the Exodia family (16, 20, 31, 33) as `ex`, Destiny Board as `de`.
const WIN_REASON_DESTINY_BOARD = 21;
// The per-deck stats are saved this long after the last finished duel.
const STATS_SAVE_MS = 2000;
// Each version bump drops the stored duels: 2 added the top Graveyard card and Extra/banished counts,
// 3 removed the 40-turn limit (older duels could end as turn-limit draws), 4 records phases, 5 the events behind Duel Feats.
// Opens the database (version DB_VERSION, see the note above).
function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result; // Only the stored duels are dropped; the per-deck stats (META) carry over.
      if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE);
      db.createObjectStore(STORE, { keyPath: 'key', autoIncrement: true });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// Promise wrapper for an IndexedDB request.
const done = request =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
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
    this.msAvg = FIRST_DUEL_MS;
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
    const [data, everyScript] = await loadDuelResources();
    if (this.closed) return;
    // Tokens (type bit 0x4000) are made by scripts, so their scripts are needed too.
    const needed = new Set(
      [
        ...Object.values(this.deckList).flatMap(deck => [...deck.main, ...deck.extra]),
        ...this.cards
          .filter(card => card.token || card.type === 'Token' || Number(card.data?.type) & 0x4000)
          .map(card => card.id)
      ].map(id => `c${id}.lua`)
    );
    const scripts = {};
    for (const [name, text] of Object.entries(everyScript))
      if (!/^c\d+\.lua$/.test(name) || needed.has(name)) scripts[name] = text;
    this.allScripts = everyScript;
    this.initMessage = { type: 'init', cards: this.cards, deckList: this.deckList, data, scripts };
    this.sendInit();
    this.ready = new Promise(resolve => (this.readyResolve = resolve));
    this.pump();
  }
  // The start data goes out when the worker says it listens ('loaded'), or after INIT_FALLBACK_MS anyway: a worker file
  // cached from an older version never says 'loaded' (the new worker ignores a second 'init'). In Node tests the timer
  // is unref'd, so it never keeps the process alive.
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
    }, INIT_FALLBACK_MS);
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
  setTarget(count) {
    this.target = Math.max(0, count);
    this.pump();
  }
  // A random deck from the pool, weighted by weight(entry).
  randomSeat() {
    let total = 0;
    for (const entry of this.pool) total += this.weight(entry);
    let roll = Math.random() * total;
    for (const entry of this.pool) {
      roll -= this.weight(entry);
      if (roll <= 0) return entry;
    }
    return this.pool[this.pool.length - 1];
  }
  // A stored duel still fits when it was played with the upgrades these two characters have now.
  fits(timeline) {
    return (timeline.mods || '') === this.modsFor(timeline.seats, timeline.ctx).sig;
  }
  // Roster duelists (featured) come up in at least 1 of 10 duels each (user, 2026-11-27), all of them together in at
  // most 8 of 10.
  randomPair() {
    const featured = this.featured() || [];
    const first =
      featured.length && Math.random() < Math.min(0.8, 0.1 * featured.length)
        ? featured[Math.floor(Math.random() * featured.length)]
        : this.randomSeat();
    let second = this.randomSeat(),
      guard = 0;
    while (second.id === first.id && guard++ < 20) second = this.randomSeat();
    return [first, second];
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
      const timeline = this.fresh.shift();
      if (this.fits(timeline)) return this.use(timeline);
    }
    // Wait a little (twice the average duel, 0.8 to 4 s) for a new duel; a phone that can't keep up replays an older one instead.
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject };
      this.waiting.push(waiter);
      this.pump();
      waiter.timer = setTimeout(
        async () => {
          if (!this.waiting.includes(waiter)) return;
          const old = await this.fromLibrary();
          if (old && this.waiting.includes(waiter)) {
            this.waiting.splice(this.waiting.indexOf(waiter), 1);
            resolve(this.use(old));
          }
        },
        Math.min(4000, Math.max(800, this.msAvg * 2))
      );
    });
  }
  // A random stored duel that fits and is not playing elsewhere, or null.
  async fromLibrary() {
    if (!this.db || this.index.length < MIN_LIBRARY) return null;
    // Never a duel that is already playing on another board, and not one shown moments ago.
    for (let tries = 0; tries < LIBRARY_TRIES; tries++) {
      const choices = this.index.filter(storedKey => !this.recent.includes(storedKey));
      const key = choices[Math.floor(Math.random() * choices.length)];
      if (key == null) return null;
      this.recent.push(key);
      if (this.recent.length > Math.min(RECENT_LIMIT, this.index.length >> 1)) this.recent.shift();
      try {
        const timeline = (await done(this.db.transaction(STORE).objectStore(STORE).get(key)))?.tl;
        if (timeline && !this.active.has(sig(timeline)) && this.fits(timeline)) return timeline;
      } catch {
        return null;
      }
    }
    return null;
  }
  // Marks a duel as playing on a board and returns it.
  use(timeline) {
    this.active.add(sig(timeline));
    return timeline;
  }
  // The board is done with this duel.
  release(timeline) {
    if (timeline) this.active.delete(sig(timeline));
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
        job = this.jobs.get(id);
      if (!job) continue;
      if (!job.alive()) {
        this.jobs.delete(id);
        job.reject(Error('stale'));
        continue;
      }
      this.send(id, job.pair);
      return;
    }
    if (this.fresh.length + 0 < this.target + this.waiting.length) {
      const id = this.nextId++;
      this.jobs.set(id, { fresh: true, pair: this.randomPair() });
      this.send(id, this.jobs.get(id).pair);
    }
  }
  // Posts a 'sim' job to the worker. A watchdog (at least MIN_STUCK_MS) replaces the worker if it never answers (see stuck()).
  send(id, pair) {
    this.busy = 1;
    this.busyId = id;
    clearTimeout(this.stuckTimer);
    this.stuckTimer = setTimeout(() => this.stuck(id), Math.max(MIN_STUCK_MS, this.msAvg * STUCK_FACTOR));
    this.stuckTimer?.unref?.();
    const job = this.jobs.get(id) || {},
      mods = this.modsFor(pair, job.ctx);
    this.worker.postMessage({
      type: 'sim',
      id,
      seats: pair.map(seat => ({ id: seat.id, tier: seat.tier, key: seat.key })),
      seed: job.seed ?? (Math.random() * 2 ** 32) >>> 0,
      lp: mods.lp,
      passives: mods.passives + (job.extra ? String.fromCharCode(10) + job.extra : ''),
      sig: mods.sig,
      cheat: !!job.cheat
    });
  }
  // Cheats (user, 2026-11-28): the same duel again (same seed and upgrades, so identical up to the cheat) with the cheat
  // scripts added; ahead of everything else, and never kept in the library.
  recordCheat(timeline, extra) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.jobs.set(id, {
        resolve,
        reject,
        pair: timeline.seats.map(seat => ({ id: seat.id, tier: seat.tier, key: seat.id + ':' + seat.tier })),
        seed: timeline.seed,
        extra,
        cheat: true,
        priority: true,
        alive: () => true,
        ctx: timeline.ctx || null
      });
      this.queue.unshift(id);
      this.pump();
    });
  }
  // A duel can be replayed with cheats only if its seed is known and it still fits the current upgrades.
  canCheat(timeline) {
    return timeline && timeline.seed != null && this.fits(timeline);
  }
  // The same duel (same seed) played with the upgrades ctx allows, ahead of everything else (Fair Fight, Champion's Stage).
  rerecord(timeline, ctx, alive = () => true) {
    return this.record(
      timeline.seats.map(seat => ({ id: seat.id, tier: seat.tier, key: seat.id + ':' + seat.tier })),
      true,
      alive,
      { ctx, seed: timeline.seed }
    );
  }
  // Whether a recorded duel was played with the upgrades ctx allows now.
  fitsCtx(timeline, ctx) {
    return !!timeline && (timeline.mods || '') === this.modsFor(timeline.seats, ctx || null).sig;
  }
  // Worker replies: 'loaded' (it listens), 'ready', 'missing' (it needs a script), 'done' {tl, ms} or an error.
  message(reply) {
    // The worker says it is listening ('loaded'); only then does it get the start data, once (a message posted before its
    // onmessage was set was dropped on slow loads: the worker never got ready, found by the incremental-minigame session).
    if (reply.type === 'loaded') {
      this.workerLoaded = true;
      this.sendInit();
      return;
    }
    if (reply.type === 'ready') {
      this.readyResolve?.();
      return;
    }
    if (reply.type === 'missing') {
      this.worker?.postMessage({ type: 'script', name: reply.name, text: this.allScripts?.[reply.name] });
      return;
    }
    if (reply.id !== this.busyId) return; // a duel dropped as stuck answering late (its worker is gone, so this cannot happen; kept as a guard)
    clearTimeout(this.stuckTimer);
    this.busyId = null;
    const job = this.jobs.get(reply.id);
    this.jobs.delete(reply.id);
    this.busy = 0;
    if (reply.type === 'done') {
      this.msAvg = this.msAvg * 0.8 + reply.ms * 0.2;
      if (job?.ctx) reply.tl.ctx = job.ctx;
      // A duel played again (same seed) is not counted twice; one with some upgrades left out is kept only when it is the plain duel.
      if (!job?.cheat) {
        if (job?.seed == null) this.learn(reply.tl);
        if (!job?.ctx) this.store(reply.tl);
        else if (job.seed == null && (reply.tl.mods || '') === this.modsFor(reply.tl.seats).sig) {
          const { ctx, ...plain } = reply.tl;
          this.store(plain);
        }
      }
      if (job?.resolve) job.resolve(reply.tl);
      else {
        const waiter = this.waiting.shift();
        if (waiter) {
          clearTimeout(waiter.timer);
          waiter.resolve(this.use(reply.tl));
        } else this.fresh.push(reply.tl);
      }
    } else {
      job?.reject?.(Error(reply.error || 'Duel failed'));
      this.failures = (this.failures || 0) + 1;
    }
    // A phone that records slowly rests between spare duels instead of running hot; duels a board is waiting for go straight on.
    const rest = this.closed || this.queue.length ? 0 : Math.min(1500, Math.max(30, this.msAvg * 0.5));
    setTimeout(() => this.pump(), rest);
  }
  // Fails every waiting board and job (the worker crashed).
  flushWaiting() {
    for (const waiter of this.waiting.splice(0)) waiter.reject(Error(this.failed || 'No duels'));
    for (const [, job] of this.jobs) job.reject?.(Error(this.failed || 'No duels'));
    this.jobs.clear();
  }
  // Adds a finished duel to the per-deck stats (games, wins, and wins by two special win reasons) and saves them after
  // STATS_SAVE_MS.
  learn(timeline) {
    for (const seat of [0, 1]) {
      const deckKey = timeline.seats[seat].id + ':' + timeline.seats[seat].tier,
        record = (this.stats[deckKey] ??= { g: 0, w: 0, ex: 0, de: 0 });
      record.g++;
      if (timeline.winner === seat) {
        record.w++;
        if ([16, 20, 31, 33].includes(timeline.reason)) record.ex++;
        if (timeline.reason === WIN_REASON_DESTINY_BOARD) record.de++;
      }
    }
    clearTimeout(this.statsTimer);
    this.statsTimer = setTimeout(() => {
      try {
        this.db?.transaction(META, 'readwrite').objectStore(META).put(this.stats, 'stats');
      } catch {}
    }, STATS_SAVE_MS);
  }
  // Saves a duel in the library, trimming it to LIBRARY_CAP.
  async store(timeline) {
    if (!this.db) return;
    try {
      const key = await done(
        this.db.transaction(STORE, 'readwrite').objectStore(STORE).add({ tl: timeline, at: Date.now() })
      );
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
    for (const waiter of this.waiting.splice(0)) waiter.reject(Error('closed'));
    for (const [, job] of this.jobs) job.reject?.(Error('closed'));
    this.jobs.clear();
    this.db?.close();
  }
}
