// Shadow Betting feedback (Discord #betting-feedback, 2026-12-01): the character page's close X on the left for some characters,
// a Coin sounds switch, the board's "win" showing the real payout (character and tier bonuses), and two Automation switches
// against upgraded opponents: Fair Fight (the duelist you did not back plays without upgrades) and Champion's Stage (in a
// bracket, only your champion pick keeps theirs).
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
globalThis.matchMedia = () => ({ matches: true }); // reduced motion: fx() plays its sounds and stops
const M = await import("./web/idle-bets-model.js");
const { DuelBets, Replay, Board } = await import("./web/idle-bets.js");
const { DuelSupply } = await import("./web/idle-bets-library.js");

// ---- 1. the close X stays at the top right ----
// The game's phone rule `header{flex-wrap:wrap}` wrapped it under long titles (World Champion - Masatoshi Togawa), at the left.
{
  const css = fs
    .readFileSync(new URL("./web/idle-bets.css", import.meta.url), "utf8")
    .replace(/\r/g, "");
  assert.match(
    css,
    /\.db-modal header\{display:flex;flex-wrap:nowrap;/,
    "modal headers never wrap",
  );
  assert.match(
    css,
    /\.db-modal header h2\{min-width:0;overflow-wrap:anywhere\}/,
    "a long title wraps inside its own line",
  );
  assert.match(
    css,
    /\.db-modal header button\{flex:none;margin-left:auto;/,
    "the X keeps its size at the right",
  );
}

// ---- 2. Coin sounds: on by default, saved, and off silences money coming in (not jackpots) ----
{
  const s = M.newState();
  assert.equal(s.settings.noCoins, undefined, "on by default");
  s.settings.noCoins = true;
  assert.equal(
    M.sanitize(JSON.parse(JSON.stringify(s))).settings.noCoins,
    true,
    "the choice is saved",
  );
  assert.equal(M.sanitize({ settings: {} }).settings.noCoins, undefined);
  const kept = M.startRun({ ...s, pendingRun: false });
  assert.equal(kept.settings.noCoins, true, "kept after Regress");
  const played = [];
  const g = Object.create(DuelBets.prototype);
  Object.assign(g, {
    state: M.newState(),
    el: null,
    sound: (p) => played.push(p),
  });
  const all = () => {
    played.length = 0;
    g.lastTick = -1e9;
    /* the 180 ms pickup throttle: performance.now() can still be under 180 here */ for (const size of [
      "small",
      "medium",
      "big",
      "jackpot",
    ])
      g.fx(10, null, size, "");
    return played.slice();
  };
  const on = all();
  assert.ok(
    on.some((p) => /coin-pickup/.test(p)) &&
      on.includes("assets/sfx/count-coins.wav") &&
      on.includes("assets/sfx/perfect-chime.wav"),
    "on: coin sounds play",
  );
  g.state.settings.noCoins = true;
  const off = all();
  assert.ok(
    !off.some((p) => /coin-pickup|count-coins|perfect-chime/.test(p)),
    "off: no coin sounds",
  );
  assert.ok(
    off.includes("assets/sfx/pack-rare.mp3"),
    "jackpot fanfares still play",
  );
  // The switch sits in Settings › Sound, next to the volumes.
  const audio = {
    v: { music: 60, sound: 40, mute: false },
    get(k) {
      return this.v[k];
    },
    set(k, v) {
      this.v[k] = v;
    },
  };
  const game = (extra) => {
    const x = Object.create(DuelBets.prototype);
    Object.assign(
      x,
      {
        state: M.newState(),
        links: [],
        languages: null,
        cloud: null,
        audio: null,
        saveInfo: null,
        renderShop() {},
      },
      extra,
    );
    return x;
  };
  const html = game({ audio }).settingsBody(),
    sound = html.slice(
      html.indexOf("<h3>Sound</h3>"),
      html.indexOf("<h3>Display</h3>"),
    );
  assert.match(
    sound,
    /<input type="checkbox" data-coinsfx checked> Coin sounds/,
    "Coin sounds, ticked by default, in the Sound section",
  );
  const g2 = game({ audio });
  g2.state.settings.noCoins = true;
  assert.match(
    g2.settingsBody(),
    /<input type="checkbox" data-coinsfx > Coin sounds/,
    "unticked when off",
  );
  const js = fs.readFileSync(
    new URL("./web/idle-bets.js", import.meta.url),
    "utf8",
  );
  assert.match(
    js,
    /const coin=e\.target\.closest\('\[data-coinsfx\]'\);if\(coin\)\{if\(coin\.checked\)delete s\.noCoins;else s\.noCoins=true;this\.dirty=true\}/,
    "the box saves the choice",
  );
}

// ---- 3. the board's "win" is exactly what backing the winner pays ----
const mods = {
  chars: {
    5: { card: 100, cardName: "X", relics: ["a@5"], curses: ["tax"] },
    6: { card: 200, relics: ["b@6"], curses: [] },
    7: { relics: [], curses: [] },
  },
  relics: {
    "a@5": { name: "A", text: "", s: ["RELIC5_0", "RELIC5_1"] },
    "b@6": { name: "B", text: "", s: ["RELIC6_0", "RELIC6_1"] },
  },
  curses: { tax: { s: ["TAX0", "TAX1"] } },
};
M.registerMods(mods);
M.registerCharacters([
  { id: 5, name: "Five", rank: 1, sprite: "f.png", labels: ["Tier 1"] },
  { id: 6, name: "Six", rank: 2, sprite: "s.png", labels: ["Tier 2"] },
  { id: 7, name: "Seven", rank: 2, sprite: "v.png", labels: ["Tier 3"] },
]);
{
  const s = M.newState();
  s.coins = 1e15;
  s.boards = 4;
  s.items.calls3 = 4;
  s.items.highroller = 1;
  s.items.tier1 = 2;
  s.items.tier2 = 3;
  s.tree = { interest: 2, stakes: 1, t1: 1, t2: 2 };
  s.roster = { "Tier 1": [5], "Tier 2": [6] };
  s.items.char_5 = 6;
  s.items.char_6 = 3;
  const seat = (id, label) => ({ id, label });
  for (const [id, label] of [
    [5, "Tier 1"],
    [6, "Tier 2"],
    [7, "Tier 3"],
    [6, "Tier 3"],
  ]) {
    const r = {
      winner: 0,
      winnerId: id,
      winnerTier: label,
      reason: 1,
      turns: 7,
      winnerLp: 4300,
    }; // no finish bonus: turns 6-10, LP under 8,000
    const real = M.withTierBonus(s, r, M.duelPayout(s, r, 3, 3, 0), 0).total,
      shown = M.winValue(s, seat(id, label), 3, 3);
    assert.ok(
      Math.abs(real - shown) < 1e-9 * real,
      `win shown for ${id} (${label}) = ${shown}, paid ${real}`,
    );
  }
  assert.ok(
    M.winValue(s, seat(5, "Tier 1"), 3, 3) > M.correctPayout(s, 3, 3),
    "more than the bare call once there are bonuses",
  );
  assert.equal(
    M.winValue(s, seat(6, "Tier 3"), 3, 3),
    M.winValue(s, seat(7, "Tier 3"), 3, 3),
    "Payout counts only in the roster tier it was bought for",
  );
  const [lo, hi] = M.winRange(s, [seat(6, "Tier 2"), seat(5, "Tier 1")], 3, 3);
  assert.ok(
    lo < hi &&
      lo ===
        Math.min(
          M.winValue(s, seat(5, "Tier 1"), 3, 3),
          M.winValue(s, seat(6, "Tier 2"), 3, 3),
        ),
    "before a pick: both amounts, lowest first",
  );
  assert.deepEqual(
    M.winRange(s, null, 3, 3),
    [M.correctPayout(s, 3, 3), M.correctPayout(s, 3, 3)],
    "no duel yet: the call",
  );
  // The header: "Bet 1K · win X" for your pick, "win A–B" before it.
  const g = {
    state: s,
    seatOf: (x) => ({ ...x, label: x.id === 5 ? "Tier 1" : "Tier 2" }),
  };
  const b = Object.create(Board.prototype);
  Object.assign(b, {
    game: g,
    slot: 3,
    level: 3,
    next: {
      seats: [
        { id: 5, tier: 0 },
        { id: 6, tier: 1 },
      ],
    },
    replay: null,
  });
  assert.equal(
    b.stakeText(),
    `Bet ${M.fmt(M.boardStake(3))} · win ${M.fmt(lo)}–${M.fmt(hi)}`,
  );
  b.replay = { tl: b.next, pick: 1 };
  b.next = null;
  assert.equal(
    b.stakeText(),
    `Bet ${M.fmt(M.boardStake(3))} · win ${M.fmt(M.winValue(s, seat(6, "Tier 2"), 3, 3))}`,
    "backing Six: exactly what Six winning pays",
  );
  const plain = M.newState(),
    pb = Object.create(Board.prototype);
  Object.assign(pb, {
    game: { state: plain, seatOf: (x) => ({ ...x, label: "Tier 3" }) },
    slot: 1,
    level: 1,
    next: {
      seats: [
        { id: 7, tier: 2 },
        { id: 7, tier: 2 },
      ],
    },
    replay: null,
  });
  assert.equal(
    pb.stakeText(),
    "Bet 1 · win 5",
    "no bonuses: the same text as before",
  );
  const js = fs.readFileSync(
    new URL("./web/idle-bets.js", import.meta.url),
    "utf8",
  );
  assert.match(
    js,
    /this\.bought\(id\);this\.paintStakes\(\);/,
    "buying an item updates the headers at once",
  );
  assert.ok(
    !/win \$\{M\.fmt\(M\.correctPayout/.test(js),
    "no header shows the bare call any more",
  );
}

// ---- 4. Fair Fight and Champion's Stage: one-time Automation switches ----
{
  for (const id of ["fairfight", "champstage"]) {
    const it = M.ITEM[id];
    assert.ok(it, id);
    assert.equal(M.categoryOf(id), "Automation");
    assert.equal(it.keep, true, "ON/OFF like the others");
    assert.equal(it.max, 1);
  }
  const price = (id) => M.itemCost(id, 0);
  assert.ok(
    price("betfav") < price("fairfight") &&
      price("fairfight") < price("autochamp"),
    "Fair Fight sits between Loyal Backer and Auto Champion Bet: " +
      M.fmt(price("fairfight")),
  );
  assert.equal(
    price("champstage"),
    2 * price("autochamp"),
    "Champion's Stage costs twice Auto Champion Bet: " +
      M.fmt(price("champstage")),
  );
  const s = M.newState();
  s.boards = 7;
  assert.ok(
    M.ITEM.fairfight.show(s) && !M.ITEM.champstage.show(s),
    "Fair Fight from board 7, Champion's Stage with brackets",
  );
  s.brackets = 1;
  assert.ok(M.ITEM.champstage.show(s));
  s.items.fairfight = 1;
  s.items.champstage = 1;
  s.settings.off.fairfight = true;
  const back = M.sanitize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.settings.off.fairfight, true, "switched off: saved");
  assert.equal(back.items.champstage, 1);
  for (const id of ["fairfight", "champstage"])
    assert.ok(M.tooltip(s, id)[0].length > 20, "a tooltip for " + id);
}

// Which characters keep their upgrades.
{
  const s = M.newState();
  const ids = [5, 6];
  assert.deepEqual(
    M.upgradeIds(s, ids, { pick: 0, champion: 6 }),
    [5, 6],
    "not bought: everyone keeps theirs",
  );
  s.items.fairfight = 1;
  assert.deepEqual(
    M.upgradeIds(s, ids, { pick: 0 }),
    [5, null],
    "Fair Fight: the one you did not back loses theirs",
  );
  assert.deepEqual(M.upgradeIds(s, ids, { pick: 1 }), [null, 6]);
  assert.deepEqual(M.upgradeIds(s, ids, {}), [5, 6], "no bet: nothing changes");
  assert.deepEqual(M.upgradeIds(s, [null, 6], { pick: 0 }), [null, null]);
  s.settings.off.fairfight = true;
  assert.deepEqual(M.upgradeIds(s, ids, { pick: 0 }), [5, 6], "switched off");
  delete s.settings.off.fairfight;
  s.items.champstage = 1;
  assert.deepEqual(
    M.upgradeIds(s, ids, { champion: 6 }),
    [null, 6],
    "Champion's Stage: only your champion keeps theirs",
  );
  assert.deepEqual(
    M.upgradeIds(s, ids, { champion: 9 }),
    [null, null],
    "neither is your champion",
  );
  assert.deepEqual(
    M.upgradeIds(s, ids, { pick: 0, champion: 6 }),
    [null, null],
    "both on: Five is not your champion, Six is not your pick",
  );
  assert.deepEqual(M.upgradeIds(s, ids, { pick: 1, champion: 6 }), [null, 6]);
  // The duel itself: Six's relic and Five's curse/LP go when Six is not backed.
  s.coins = 1e15;
  s.roster = { "Tier 1": [5], "Tier 2": [6] };
  M.buyCharUp(s, 5, "lp");
  M.buyCharUp(s, 5, "curse", "tax");
  M.buyCharUp(s, 6, "relic", "b@6");
  M.buyCharUp(s, 6, "foe");
  const full = M.duelMods(s, [5, 6]),
    fair = M.duelMods(s, M.upgradeIds(s, [5, 6], { pick: 0 }));
  assert.ok(
    full.passives.includes("RELIC6_1") && !fair.passives.includes("RELIC6_1"),
    "Six's relic is off",
  );
  assert.ok(fair.passives.includes("TAX1"), "Five's curse still lands on Six");
  assert.deepEqual(full.lp, [8000, 8000]);
  assert.deepEqual(
    fair.lp,
    [8100, 8000],
    "Six's Intimidation is off, Five's Iron Will stays",
  );
  assert.notEqual(full.sig, fair.sig);
}

// ---- the duel supply records the same duel again without them ----
{
  const s = M.newState();
  s.coins = 1e15;
  s.roster = { "Tier 1": [5], "Tier 2": [6] };
  s.items.fairfight = 1;
  M.buyCharUp(s, 6, "relic", "b@6");
  const pool = [
    { id: 5, tier: 0, label: "Tier 1", key: "5:0" },
    { id: 6, tier: 1, label: "Tier 2", key: "6:1" },
  ];
  const sup = new DuelSupply({
    pool,
    deckList: {},
    cards: [],
    modsFor: (seats, ctx) =>
      M.duelMods(
        s,
        M.upgradeIds(
          s,
          seats.map((x) => {
            const d = pool.find((p) => p.id === x.id && p.tier === x.tier);
            return d && M.upgraded(s, d.id, d.label) ? d.id : null;
          }),
          ctx || {},
        ),
      ),
  });
  const sent = [];
  sup.worker = { postMessage: (m) => sent.push(m) };
  sup.workerReady = true; // requests go only to a ready worker (Dec 13)
  const stored = [];
  sup.store = (tl) => stored.push(tl);
  sup.learn = () => {};
  const tl = {
    seed: 42,
    seats: [
      { id: 5, tier: 0 },
      { id: 6, tier: 1 },
    ],
    frames: [],
    mods: M.duelMods(s, [null, 6]).sig,
  };
  assert.ok(sup.fits(tl), "the plain duel fits");
  assert.ok(
    !sup.fitsCtx(tl, { pick: 0 }),
    "but not with Fair Fight backing Five",
  );
  assert.ok(sup.fitsCtx(tl, { pick: 1 }), "backing Six: nothing to remove");
  const p = sup.rerecord(tl, { pick: 0 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].seed, 42, "same seed: the same duel");
  assert.equal(sent[0].sig, "", "without Six's relic");
  assert.ok(!sent[0].passives.includes("RELIC6"));
  sup.message({
    type: "done",
    id: sent[0].id,
    tl: { seed: 42, seats: tl.seats, frames: [] },
    ms: 500,
  });
  const got = await p;
  assert.deepEqual(got.ctx, { pick: 0 }, "it remembers whose upgrades applied");
  assert.ok(
    sup.fits(got) && sup.canCheat(got),
    "so it still fits and can be cheated on",
  );
  assert.equal(stored.length, 0, "a duel played again is not stored twice");
  sent.length = 0;
  sup.busy = 0;
  sup.recordCheat(got, "CHEAT");
  assert.equal(sent[0].sig, "", "a cheat keeps Fair Fight");
}

// ---- the board holds while it is recorded again, then carries on from the same moment ----
{
  const frames = (n) =>
    Array.from({ length: n }, (_, i) => [[["l", 0, -100]], null]);
  let resolve;
  const supply = {
    fitsCtx: (tl, ctx) => tl.mods === "plain" && ctx.pick === 1,
    rerecord: (tl, ctx) =>
      new Promise((r) => {
        resolve = r;
      }),
  };
  const game = {
    clock: 5000,
    state: M.newState(),
    supply,
    seatOf: (x) => ({ ...x, name: "X", label: "Tier 1" }),
    gain() {},
  };
  const old = {
    seed: 7,
    seats: [
      { id: 5, tier: 0 },
      { id: 6, tier: 1 },
    ],
    frames: frames(6),
    mods: "full",
  };
  const r = new Replay(game, old, { level: 1, slot: 1, pick: 0 });
  let painted = 0;
  assert.equal(
    r.fairPlay({ pick: 0 }, () => painted++),
    true,
    "re-recorded",
  );
  assert.ok(r.hold > 0, "the board holds");
  const t0 = r.t;
  r.tick(1000, null);
  assert.equal(r.t, t0, "nothing plays meanwhile");
  const fresh = { seed: 7, seats: old.seats, frames: frames(9), mods: "plain" };
  resolve(fresh);
  await new Promise((x) => setTimeout(x, 0));
  assert.equal(r.hold, 0);
  assert.equal(r.tl, fresh, "the new recording plays");
  assert.equal(painted, 1);
  assert.equal(r.i, 0, "from the start");
  const r2 = new Replay(
    game,
    { ...old, frames: frames(6) },
    { level: 1, slot: 1, pick: 1 },
  );
  r2.tl.mods = "plain";
  assert.equal(r2.fairPlay({ pick: 1 }), false, "nothing to remove: no wait");
  // Part-way (a bracket bet in the first quarter): what already played is skipped, not paid again.
  const r3 = new Replay(
    game,
    { ...old, frames: frames(6) },
    { level: 1, slot: 1, pick: 0 },
  );
  r3.t = 700;
  r3.i = 2;
  r3.swap({ seed: 7, seats: old.seats, frames: frames(9), mods: "plain" });
  assert.equal(
    r3.i,
    r3.sched.at.filter((a) => a < 700).length,
    "joins at the same moment",
  );
}
{
  const js = fs.readFileSync(
    new URL("./web/idle-bets.js", import.meta.url),
    "utf8",
  );
  assert.match(
    js,
    /if\(seat!=null&&M\.isOn\(this\.game\.state,'fairfight'\)\)this\.replay\.fairPlay\(\{pick:seat\}/,
    "boards: Fair Fight when you bet",
  );
  assert.match(
    js,
    /d\.pick=seat;d\.stake=stake;if\(d\.replay\)\{d\.replay\.pick=seat;this\.fairPlay\(d\)\}/,
    "brackets: when you bet on a duel",
  );
  assert.match(
    js,
    /\{ctx:this\.fairCtx\(d\)\}/,
    "bracket duels are recorded with your picks",
  );
  assert.match(
    js,
    /cs=M\.isOn\(s,'champstage'\)&&!!this\.bet/,
    "Champion's Stage needs a champion bet",
  );
}

console.log(
  "PASS Shadow Betting Dec 1 feedback: close X at the right, Coin sounds switch, board win = real payout, Fair Fight and Champion's Stage (items, who keeps upgrades, same duel recorded again)",
);
