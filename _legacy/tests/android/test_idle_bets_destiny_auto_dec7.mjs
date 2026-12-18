// Shadow Betting: Auto-play Destiny Duels (itch.io request, 2026-12-07, developer agreed: "is there a way to make Destiny Duels
// automatic again? ... I'd rather have it blasted through with AI than dealing with it myself"). Settings › Gameplay gets an
// "Auto-play Destiny Duels" switch (off by default: you play them yourself, as before). On, the Destiny Duel is recorded
// CPU vs CPU by the boards' worker with your duelist first, the same seed and upgrades as the duel you would have played,
// shown like a board duel, and settled exactly like a played one. The setting lives only in Shadow Betting's own save.
import assert from "node:assert/strict";
import fs from "node:fs";
// From the branch worktree, the game's own files (translations) are the main checkout's.
const main = (p) => {
  const root = new URL("../../../../" + p, import.meta.url);
  return fs.existsSync(root) ? root : new URL("../" + p, import.meta.url);
};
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
// A tiny DOM: elements keep their classes and children; querySelector finds class selectors among the children.
const classes = (el) =>
  String(el.className || "")
    .split(/\s+/)
    .filter(Boolean);
function fake(tag = "div") {
  const el = {
    tagName: tag.toUpperCase(),
    className: "",
    innerHTML: "",
    children: [],
    attrs: {},
    hidden: false,
    dataset: {},
    style: {},
    classList: {
      add: (...c) => {
        el.className = [...new Set([...classes(el), ...c])].join(" ");
      },
      remove: (...c) => {
        el.className = classes(el)
          .filter((x) => !c.includes(x))
          .join(" ");
      },
      toggle: (c, on) => {
        on = on ?? !classes(el).includes(c);
        if (on) el.classList.add(c);
        else el.classList.remove(c);
        return on;
      },
      contains: (c) => classes(el).includes(c),
    },
    setAttribute(k, v) {
      el.attrs[k] = String(v);
    },
    getAttribute: (k) => el.attrs[k] ?? null,
    append(...c) {
      for (const x of c) {
        x.parent = el;
        el.children.push(x);
      }
    },
    prepend(x) {
      x.parent = el;
      el.children.unshift(x);
    },
    remove() {
      if (el.parent)
        el.parent.children = el.parent.children.filter((x) => x !== el);
      el.parent = null;
    },
    get isConnected() {
      return !!el.parent;
    },
    querySelector(sel) {
      return (
        find(el, sel) ||
        (sel.includes(",") || [".db-ready", ".db-tier-tip"].includes(sel)
          ? null
          : fake())
      );
    },
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    animate: () => ({ finished: Promise.resolve() }),
  };
  return el;
}
function find(el, sel) {
  for (const part of sel.split(",")) {
    const c = part.trim().match(/^\.([\w-]+)$/)?.[1];
    if (!c) continue;
    const walk = (n) => {
      for (const x of n.children) {
        if (classes(x).includes(c)) return x;
        const y = walk(x);
        if (y) return y;
      }
      return null;
    };
    const hit = walk(el);
    if (hit) return hit;
  }
  return null;
}
globalThis.document = {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: fake,
};
if (!globalThis.navigator) globalThis.navigator = {};
const M = await import("./web/idle-bets-model.js");
const { DuelBets, DestinyDuel } = await import("./web/idle-bets.js");
const src = fs
  .readFileSync(new URL("./web/idle-bets.js", import.meta.url), "utf8")
  .replace(/\r/g, "");

// ---- the setting: off by default, kept in Shadow Betting's own save only ----
{
  const s = M.newState();
  assert.equal(
    M.destinyAuto(s),
    false,
    "off by default: you play Destiny Duels yourself",
  );
  assert.equal("destinyAuto" in s.settings, false);
  assert.equal(
    M.destinyAuto(M.sanitize(JSON.parse(JSON.stringify(s)))),
    false,
    "an old save stays as it was",
  );
  s.settings.destinyAuto = true;
  const back = M.sanitize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.settings.destinyAuto, true, "saved and loaded");
  assert.equal(M.destinyAuto(back), true);
  for (const bad of ["yes", 1, {}, null])
    assert.equal(
      M.destinyAuto(M.sanitize({ settings: { destinyAuto: bad } })),
      false,
      "only true turns it on: " + JSON.stringify(bad),
    );
  assert.equal(
    M.destinyAuto(M.startRun(back)),
    true,
    "a Regress keeps it (settings stay)",
  );
  // Destiny Duels off still wins: none starts at all.
  back.settings.off.destiny = true;
  back.coins = 1e3;
  assert.equal(M.destinyDue(back), 0);
}
// Never the main game's settings: only idle-bets files read or write it.
{
  const mob = fs.readFileSync(main("android/web/mobile.js"), "utf8");
  assert.ok(!mob.includes("destinyAuto"), "mobile.js never stores it");
  assert.match(
    src,
    /const dAuto=e\.target\.closest\('\[data-destiny-auto\]'\);if\(dAuto\)\{if\(dAuto\.checked\)s\.destinyAuto=true;else delete s\.destinyAuto;this\.dirty=true;this\.save\(\);return\}/,
    "the switch writes this save's settings",
  );
}

// ---- Settings › Gameplay: the switch sits right under Destiny Duels ----
{
  const g = Object.create(DuelBets.prototype);
  Object.assign(g, {
    state: M.newState(),
    saveInfo: () => null,
    links: [],
    languages: null,
    audio: null,
    cloud: null,
    fps: () => 120,
  });
  let html = g.settingsBody();
  const gp = html.slice(html.indexOf("Gameplay"), html.indexOf("</section>"));
  assert.match(
    gp,
    /data-destiny [^>]*checked> Destiny Duels<\/label>.*<input type="checkbox" data-destiny-auto > Auto-play Destiny Duels<\/label><p class="db-set-hint">The CPU plays the duel for you\. You still choose who your coins ride on\.<\/p>/,
    "unticked by default, under Destiny Duels",
  );
  g.state.settings.destinyAuto = true;
  html = g.settingsBody();
  assert.match(
    html,
    /data-destiny-auto checked> Auto-play Destiny Duels/,
    "ticked when on",
  );
}

// ---- a game screen to drive (as test_idle_bets_destiny_ready_nov30.mjs) ----
function game() {
  const g = Object.create(DuelBets.prototype),
    host = fake("section");
  host.className = "duel-bets";
  const root = {
    querySelector: (sel) => (sel === ".duel-bets" ? host : find(host, sel)),
    querySelectorAll: () => [],
    contains: () => true,
  };
  Object.assign(g, {
    root,
    host,
    el: { sub: { textContent: "" }, stage: fake(), shop: fake(), fx: fake() },
    state: {
      ...M.newState(),
      guide: M.GUIDE_DONE,
      tips: { cheer: true, menus: true },
    },
    boards: [],
    brackets: [],
    cheerStep() {},
    save() {},
    autoBet() {},
    boardSound() {},
    hideTip() {},
    renderShop() {},
    refreshShop() {},
    paintTotal() {},
    paintDestiny() {},
    pool: [
      { id: 3, tier: 1, label: "Tier 1" },
      { id: 4, tier: 1, label: "Tier 1" },
    ],
    chars: { 3: { name: "Yugi" }, 4: { name: "Joey" } },
    supply: { release() {} },
  });
  return g;
}
// The mode is read when a Destiny Duel starts; the first ones say the CPU duels as your chosen duelist.
{
  const g = game();
  g.state.coins = 150;
  g.state.settings.destinyAuto = true;
  g.destiny = new DestinyDuel(g, M.DESTINY_FIRST);
  assert.equal(g.destiny.auto, true, "auto-play Destiny Duel");
  assert.equal(g.destiny.phase, "choose");
  assert.match(
    g.destiny.stage.innerHTML,
    /The CPU duels as them, with all 150 coins you hold riding on it\./,
  );
  g.destiny.dead = true;
  const g2 = game();
  g2.state.coins = 150;
  const d2 = new DestinyDuel(g2, M.DESTINY_FIRST);
  assert.equal(!!d2.auto, false, "default: played");
  assert.match(
    d2.stage.innerHTML,
    /You duel as them, with all 150 coins/,
    "default text unchanged",
  );
  d2.dead = true;
}

// ---- the auto path: the same duel the player would have played, recorded CPU vs CPU ----
const decks = {
  "7:1": { main: [1, 2, 3], extra: [9] },
  "12:1": { main: [4, 5, 6], extra: [] },
};
function host({ record = null } = {}) {
  const calls = [],
    recs = [];
  const g = {
    state: { ...M.newState(), coins: 500 },
    deckList: decks,
    dirty: false,
    paintTotal() {},
    refreshShop() {},
    boardSound() {},
    fx() {},
    seatOf: (x) => ({
      ...x,
      name: { 7: "Joey", 12: "Mai" }[x.id],
      label: "Tier 1",
    }),
    supply: {
      modsFor: (raw) => ({
        passives: "-- mods " + raw.map((x) => x.id).join(","),
        lp: [8500, 8000],
      }),
      release() {},
      record(pair, priority, alive, opts) {
        recs.push({ pair, priority, alive, opts });
        return record
          ? record(pair, opts)
          : Promise.resolve({
              seats: pair.map((p) => ({ id: p.id, tier: p.tier })),
              seed: opts.seed,
              winner: 0,
              frames: [],
            });
      },
    },
    onDestinyDuel: (o) => calls.push(o),
    handOff(next) {
      next();
    },
  };
  g.state.destinyOpen = { k: 2, prev: 1, stake: 0 };
  return { g, calls, recs };
}
function duel(
  g,
  { seats, seed = 5, chosen = null, pickTier = null, auto = true },
) {
  const d = Object.create(DestinyDuel.prototype);
  const shown = [];
  Object.assign(d, {
    game: g,
    k: 2,
    chosen,
    pickTier,
    auto,
    tl: { seats, seed },
    el: fake(),
    stage: fake(),
    autoShow(tl, pick) {
      shown.push({ tl, pick });
      return true;
    },
  });
  return { d, shown };
}
// Your duelist on the left: the duel recorded for this Destiny Duel already has them first.
{
  const { g, calls, recs } = host();
  const { d, shown } = duel(g, {
    seats: [
      { id: 12, tier: 1 },
      { id: 7, tier: 1 },
    ],
  });
  d.bet(0);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 0, "no hand-off to the Free Duel screen");
  assert.equal(recs.length, 0, "nothing to record again");
  assert.equal(shown.length, 1);
  assert.equal(shown[0].tl, d.tl, "the duel already recorded");
  assert.equal(shown[0].pick, 0, "your duelist is player 0");
  assert.equal(g.state.coins, 0, "all in, as a played one");
  assert.equal(
    g.state.destinyOpen.stake,
    500,
    "kept open: closed mid-duel, the stake comes back",
  );
  assert.equal(d.phase, "play");
  assert.equal(d.el.classList.contains("auto"), true);
}
// Your duelist on the right: recorded again with them first, same seed (as PlayDuel would start it), ahead of the boards.
{
  const { g, calls, recs } = host();
  const { d, shown } = duel(g, {
    seats: [
      { id: 7, tier: 1 },
      { id: 12, tier: 1 },
    ],
    seed: 6,
  });
  d.bet(1);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 0);
  assert.equal(recs.length, 1);
  assert.deepEqual(
    recs[0].pair,
    [
      { id: 12, tier: 1, key: "12:1" },
      { id: 7, tier: 1, key: "7:1" },
    ],
    "your duelist first",
  );
  assert.equal(recs[0].opts.seed, 6, "the same seed");
  assert.equal(recs[0].priority, true);
  assert.equal(
    recs[0].opts.ctx,
    undefined,
    "all upgrades, as the played duel (modsFor without a ctx)",
  );
  assert.equal(recs[0].alive(), true);
  d.dead = true;
  assert.equal(recs[0].alive(), false, "dropped once the Destiny Duel is gone");
  assert.equal(shown.length, 1);
  assert.equal(shown[0].pick, 0);
  assert.deepEqual(shown[0].tl.seats, [
    { id: 12, tier: 1 },
    { id: 7, tier: 1 },
  ]);
}
// A recording that fails: the Destiny Duel's own recording, with the bet on the seat you picked.
{
  const { g } = host({ record: () => Promise.reject(Error("No duels")) });
  const { d, shown } = duel(g, {
    seats: [
      { id: 7, tier: 1 },
      { id: 12, tier: 1 },
    ],
  });
  d.bet(1);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(shown.length, 1);
  assert.equal(shown[0].tl, d.tl);
  assert.equal(shown[0].pick, 1);
}
// The played version still hands off when auto-play is off (default unchanged).
{
  const { g, calls, recs } = host();
  const { d, shown } = duel(g, {
    seats: [
      { id: 12, tier: 1 },
      { id: 7, tier: 1 },
    ],
    auto: false,
  });
  d.bet(0);
  assert.equal(calls.length, 1, "played in the Free Duel screen");
  assert.deepEqual(calls[0].characters, [12, 7]);
  assert.equal(shown.length + recs.length, 0);
}

// ---- settling: exactly like a played Destiny Duel (DuelBets.settleDestiny, the Free Duel screen's result) ----
function played(winner, { chosen = null, pickTier = null } = {}) {
  const before = {
    ...M.newState(),
    coins: 0,
    destiny: 2,
    destinyOpen: { k: 2, prev: 1, stake: 400 },
  };
  const s = M.sanitize(JSON.parse(JSON.stringify(before)));
  const g = Object.create(DuelBets.prototype);
  Object.assign(g, {
    state: s,
    dirty: false,
    save() {},
    paintTotal() {},
    refreshShop() {},
    boardSound() {},
    modal() {},
  });
  g.settleDestiny({
    winner,
    record: { k: 2, stake: 400, chosen, pickTier, names: ["Mai", "Joey"] },
  });
  return s;
}
async function auto(winner, { chosen = null, pickTier = null } = {}) {
  const { g } = host();
  g.state.coins = 400;
  g.state.destiny = 2;
  const { d } = duel(g, {
    seats: [
      { id: 12, tier: 1 },
      { id: 7, tier: 1 },
    ],
    chosen,
    pickTier,
  });
  // The real autoShow needs the page: the board and its replay are stood in for.
  d.autoShow = function (tl, pick) {
    this.pick = pick;
    this.replay = {
      done: false,
      tick() {
        this.done = true;
      },
      result: () => ({ winner }),
      seats: [{ name: "Mai" }, { name: "Joey" }],
    };
    this.view = {
      ending() {},
      outcome(w, p, pl) {
        this.out = [w, p, pl];
      },
      show(h) {
        this.html = h;
      },
      root: null,
    };
    return true;
  };
  d.bet(0);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(d.phase, "play");
  d.tick(250);
  assert.equal(d.phase, "result", "the replay ended: settled at once");
  return { s: g.state, d };
}
const pick = (s) => ({
  coins: s.coins,
  destiny: s.destiny,
  destinyPlayed: s.destinyPlayed,
  wins: s.stats.destinyWins || 0,
  open: !!s.destinyOpen,
  roster: JSON.stringify(s.roster),
});
for (const w of [0, 1, 2]) {
  const { s, d } = await auto(w);
  assert.deepEqual(
    pick(s),
    pick(played(w)),
    "winner " + w + ": the same coins, milestone and records as a played one",
  );
  assert.match(
    d.view.html,
    w === 0 ? /Destiny! 2,000 coins/ : w === 1 ? /Joey wins/ : /No winner/,
  );
}
{
  const t = M.rosterPickTier(M.newState());
  if (t) {
    const { s } = await auto(0, { chosen: 12, pickTier: t });
    assert.ok(
      M.rosterOf(s, t).map(Number).includes(12),
      "a chosen duelist that wins joins the roster",
    );
    assert.deepEqual(pick(s), pick(played(0, { chosen: 12, pickTier: t })));
  }
}

// ---- the real autoShow: a quiet board duel (no income, no cheats), your duelist at the bottom, at 1x ----
assert.match(
  src,
  /this\.replay=new Replay\(g,tl,\{level:1,slot:1,pick,quiet:true\}\)/,
  "quiet replay: no income or cheats",
);
assert.match(
  src,
  /stakes:`CPU plays \$\{mine\.name\} · all in \$\{M\.fmt\(this\.stake\)\} · a win pays \$\{M\.fmt\(this\.stake\*M\.DESTINY_PAYOUT\)\}`,slot:9\}/,
  "the Destiny board (slot 9: its sounds)",
);
assert.match(
  src,
  /if\(this\.destiny\)\{if\(dt>0\)this\.destiny\.tick\(dt\)\}/,
  "Destiny Duels tick at 1x",
);

// ---- texts in 8 languages ----
{
  const keys = [
    "Auto-play Destiny Duels",
    "The CPU plays the duel for you. You still choose who your coins ride on.",
    "The CPU duels as them, with all {0} coins you hold riding on it.",
    "Everything stops for one duel: you bet all the coins you hold on one of the two duelists, and the CPU plays the duel for you.",
    "Tap the duelist you want to bet on. The CPU plays the duel.",
    "CPU plays {0}",
  ];
  for (const k of keys)
    for (const part of k.split("{0}"))
      assert.ok(src.includes(part), "used in idle-bets.js: " + k);
  for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
    const t = JSON.parse(
      fs.readFileSync(main(`data/i18n/ui/${lang}.json`), "utf8"),
    );
    for (const k of keys) {
      assert.ok(t[k], `${lang}: ${k}`);
      if (k.includes("{0}"))
        assert.ok(t[k].includes("{0}"), `${lang} keeps {0}: ${k}`);
    }
  }
}
console.log("idle bets destiny auto-play: ok");
