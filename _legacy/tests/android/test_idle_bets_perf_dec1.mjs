// Shadow Betting Performance mode (user, 2026-12-01: "add a performance mode to shadow betting that disables all animations
// except those that are necessary to understand what's going on (the attack arrows and the cards that are activated popping
// up). Your Shadow betting settings shouldn't affect your non shadowbetting settings").
// Checks: the switch is saved in Shadow Betting's own save only (the game's settings and other storage untouched), <html>
// carries db-perf only while the screen is open, the attack beam and the activation pop-up still play with it on while
// every other effect is never created, money effects keep their sounds, and the main game's Performance Mode no longer
// changes Shadow Betting. In the main checkout also: effect-options.js forces effects off for a Destiny Duel without
// touching settings.effectsOff, and mobile.js wires it (the shadow-betting branch's older mobile.js is skipped).
// Run: runtime\ai\node.exe android\test_idle_bets_perf_dec1.mjs
import assert from "node:assert/strict";
import fs from "node:fs";

const rows = new Map();
const writes = [];
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => {
    writes.push(k);
    rows.set(k, String(v));
  },
  removeItem: (k) => rows.delete(k),
};
globalThis.location = {
  hostname: "127.0.0.1",
  href: "http://127.0.0.1/",
  search: "",
};
globalThis.window = { addEventListener() {} };
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
const cls = new Set();
const classList = {
  contains: (c) => cls.has(c),
  add: (c) => {
    cls.add(c);
  },
  remove: (c) => {
    cls.delete(c);
  },
  toggle: (c, on) => {
    on = on === undefined ? !cls.has(c) : !!on;
    if (on) cls.add(c);
    else cls.delete(c);
    return on;
  },
};
// Every element the code makes, and every animation it starts (by class name).
const made = [],
  anims = [];
function element(tag = "div") {
  const e = {
    tagName: tag.toUpperCase(),
    className: "",
    textContent: "",
    style: { setProperty() {} },
    dataset: {},
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    append(...c) {
      this.children.push(...c);
    },
    prepend(...c) {
      this.children.unshift(...c);
    },
    remove() {
      this.removed = true;
    },
    replaceChildren() {
      this.children = [];
    },
    animate() {
      anims.push(this.className || this.tagName);
      return { finished: Promise.resolve() };
    },
    getBoundingClientRect: () => ({
      left: 10,
      top: 10,
      width: 80,
      height: 100,
    }),
    getClientRects: () => [1],
    querySelector: () => null,
    querySelectorAll: () => [],
    cloneNode() {
      return element(tag);
    },
    getAttribute: () => "x.jpg",
    isConnected: true,
    firstChild: null,
  };
  made.push(e);
  return e;
}
globalThis.document = {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  documentElement: { classList },
  createElement: element,
  body: element("body"),
};
if (!globalThis.navigator) globalThis.navigator = {};
globalThis.matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
}); // no reduced motion: effects would play
const M = await import("./web/idle-bets-model.js");
const { DuelBets, BoardView } = await import("./web/idle-bets.js");
const reset = () => {
  made.length = 0;
  anims.length = 0;
};

// ---- 1. a Shadow Betting setting, off by default, kept in its save (and after a Regress) ----
{
  const s = M.newState();
  assert.equal(s.settings.perf, undefined, "off by default");
  s.settings.perf = true;
  assert.equal(
    M.sanitize(JSON.parse(JSON.stringify(s))).settings.perf,
    true,
    "saved",
  );
  assert.equal(
    M.sanitize({ settings: { perf: "yes please" } }).settings.perf,
    true,
  );
  assert.equal(M.sanitize({ settings: {} }).settings.perf, undefined);
  assert.equal(
    M.finishRun({ ...s, pendingRun: true }).settings.perf,
    true,
    "kept after Regress",
  );
}

// ---- 2. the switch: Settings › Display, saved in Shadow Betting's save only, applied at once ----
{
  const game = () => {
    const g = Object.create(DuelBets.prototype);
    Object.assign(g, {
      state: M.newState(),
      links: [],
      languages: null,
      cloud: null,
      saveInfo: null,
      boards: [],
      brackets: [],
      renderShop() {},
      audio: {
        v: { music: 60, sound: 40, mute: false },
        sets: 0,
        get(k) {
          return this.v[k];
        },
        set() {
          this.sets++;
        },
      },
    });
    return g;
  };
  const g = game(),
    body = g.settingsBody(),
    display = body.slice(
      body.indexOf("<h3>Display</h3>"),
      body.indexOf("<h3>Language</h3>") > 0
        ? body.indexOf("<h3>Language</h3>")
        : undefined,
    );
  assert.match(
    display,
    /<input type="checkbox" data-perf > Performance mode<\/label><p class="db-set-hint">Only attack arrows and activated cards move\. Easier on slower phones\.<\/p>/,
    "unticked, in Display, with its hint",
  );
  // The game's own settings (stand-ins): its saved settings row and its in-memory settings object.
  const gameSettings = {
    performanceMode: false,
    effectsOff: ["flames"],
    music: 60,
    sound: 40,
  };
  const before = JSON.stringify(gameSettings);
  rows.set("ygo-game-settings", before);
  let onClick = null;
  g.modal = (title, html, fn) => {
    onClick = fn;
    return { addEventListener() {}, querySelector: () => null, close() {} };
  };
  g.el = { fx: element() };
  g.el.fx.children = [element()];
  g.settings();
  assert.ok(onClick, "settings open");
  writes.length = 0;
  const tap = (checked) =>
    onClick(
      {
        target: {
          closest: (sel) => (sel === "[data-perf]" ? { checked } : null),
        },
      },
      { close() {} },
    );
  tap(true);
  assert.equal(g.state.settings.perf, true);
  assert.ok(cls.has("db-perf"), "<html> gets db-perf at once");
  assert.equal(
    g.el.fx.children.length,
    0,
    "effects already on screen are cleared",
  );
  assert.deepEqual(
    [...new Set(writes)],
    [M.SAVE_KEY],
    "only Shadow Betting's save is written",
  );
  assert.equal(
    JSON.parse(rows.get(M.SAVE_KEY)).settings.perf,
    true,
    "and it holds the switch",
  );
  assert.equal(
    rows.get("ygo-game-settings"),
    before,
    "the game's saved settings are untouched",
  );
  assert.equal(JSON.stringify(gameSettings), before, "and its settings object");
  assert.equal(g.audio.sets, 0, "no game setting (volume bridge) is written");
  assert.ok(
    !cls.has("performance-mode"),
    "the game's Performance Mode class is not set",
  );
  assert.match(
    game().settingsBody.call(
      Object.assign(game(), { state: JSON.parse(rows.get(M.SAVE_KEY)) }),
    ),
    /data-perf checked> Performance mode/,
    "ticked when on",
  );
  tap(false);
  assert.equal(g.state.settings.perf, undefined);
  assert.ok(!cls.has("db-perf"), "off again: class removed");
  assert.equal(JSON.parse(rows.get(M.SAVE_KEY)).settings.perf, undefined);
  // Leaving the screen takes the class off, whatever the setting.
  g.state.settings.perf = true;
  g.applyPerf();
  assert.ok(cls.has("db-perf"));
  Object.assign(g, {
    supply: { close() {} },
    root: { removeEventListener() {} },
    save() {},
    voices: [],
  });
  g.destroy();
  assert.ok(!cls.has("db-perf"), "closing Shadow Betting removes db-perf");
}

// ---- 3. boards: with Performance mode only the attack beam and the activation pop-up are made ----
function board({ perf, boards = 3, fx = "full", bracket = false }) {
  const state = M.newState();
  state.settings.fx = fx;
  if (perf) state.settings.perf = true;
  const game = Object.create(DuelBets.prototype);
  Object.assign(game, {
    state,
    boards: Array(boards).fill({}),
    openBracket: bracket ? {} : null,
  });
  const v = Object.create(BoardView.prototype);
  const side = () => ({
    art: element(),
    who: element(),
    gauge: element(),
    danger: element(),
    lp: element(),
    mz: [element(), element()],
  });
  Object.assign(v, {
    game,
    field: element(),
    mat: element(),
    sides: [side(), side()],
  });
  return v;
}
const decorative = (v) => {
  v.glow(v.sides[0].mz[0], "#fff");
  v.ring(v.sides[0].mz[0], "#fff");
  v.flash(0, "#fff");
  v.shake(5);
  v.stamp("DUEL!", "duel");
  v.hurt(0, 3000);
  v.damage(0, -1500);
  v.toss(0, "d", [3]);
  v.outcome(0, 0);
  v.duelStart();
  const z = v.sides[0].mz[0];
  z.firstChild = element("img");
  v.poof(z);
};
{
  for (const n of [1, 3, 6]) {
    const v = board({ perf: true, boards: n });
    reset();
    v.attackLine(v.sides[0].mz[0], v.sides[1].mz[1], false);
    assert.deepEqual(anims, ["db-atk"], `${n} boards: the attack beam plays`);
    reset();
    v.activation(1, 12345, 2);
    assert.deepEqual(
      anims,
      ["db-act"],
      `${n} boards: the activated card pops up`,
    );
    assert.ok(
      made.some((e) => e.className === "db-act") &&
        made.some((e) => e.tagName === "IMG"),
      "with the card picture",
    );
    reset();
    decorative(v);
    assert.deepEqual(anims, [], `${n} boards: no other effect animates`);
    assert.equal(
      made.filter((e) => e.className).length,
      0,
      "and none is even created",
    );
    reset();
    v.frame(
      null,
      [
        ["a", 0, 0, 1],
        ["s", 0, 1234, 0],
        ["l", 1, -2000],
      ],
      null,
    );
    assert.deepEqual(
      anims,
      ["db-atk"],
      "a whole frame: attack, summon and damage show only the beam",
    );
  }
  // Seven or more duels on screen: beams only, as the busy-screen rule already did.
  {
    const v = board({ perf: true, boards: 9, bracket: true });
    reset();
    v.attackLine(v.sides[0].mz[0], v.sides[1].mz[0], false);
    v.activation(0, 1, 1);
    assert.deepEqual(anims, ["db-atk"], "9 duels: beams only");
  }
  // Coin effects Off still means no board effects at all (Performance mode never adds any).
  {
    const v = board({ perf: true, fx: "off" });
    reset();
    v.attackLine(v.sides[0].mz[0], v.sides[1].mz[0], false);
    v.activation(0, 1, 1);
    assert.deepEqual(anims, []);
  }
  // Light: beams only, as before.
  {
    const v = board({ perf: true, fx: "light" });
    reset();
    v.attackLine(v.sides[0].mz[0], v.sides[1].mz[0], false);
    v.activation(0, 1, 1);
    assert.deepEqual(anims, ["db-atk"]);
  }
  // Without Performance mode nothing changed: full effects up to 3 duels, a side tint instead of the pop-up at 4-6.
  {
    const v = board({ perf: false, boards: 3 });
    reset();
    decorative(v);
    assert.ok(anims.length >= 10, "off: the decorative effects still play");
    const w = board({ perf: false, boards: 5 });
    reset();
    w.activation(0, 1, 2);
    assert.deepEqual(anims, ["db-flash"]);
  }
  // The main game's Performance Mode no longer lightens Shadow Betting (separate settings); Compatibility Mode still does.
  {
    cls.add("performance-mode");
    const v = board({ perf: false, boards: 3 });
    assert.equal(
      v.lvl(),
      2,
      "game Performance Mode: Shadow Betting stays at full",
    );
    cls.delete("performance-mode");
    cls.add("compatibility-mode");
    assert.equal(v.lvl(), 1, "Compatibility Mode (a browser fix): light");
    cls.delete("compatibility-mode");
  }
}

// ---- 4. money: sounds stay, the pops, coin showers and count-up do not ----
{
  const g = Object.create(DuelBets.prototype),
    played = [];
  const total = element();
  Object.assign(g, {
    state: M.newState(),
    el: { fx: element(), total },
    sound: (p) => played.push(p),
    paintStar() {},
    shown: 0,
  });
  g.state.settings.perf = true;
  g.state.coins = 1234;
  reset();
  for (const size of ["small", "medium", "big", "jackpot"])
    g.fx(10, element(), size, "x");
  g.spendFx(5, element());
  g.jackpot("EXODIA JACKPOT", element());
  assert.deepEqual(anims, [], "no money animation");
  assert.equal(
    made.filter((e) => /db-(pop|coin|splash)/.test(e.className)).length,
    0,
    "no pops or coins created",
  );
  assert.ok(
    played.includes("assets/sfx/count-coins.wav") &&
      played.includes("assets/sfx/pack-rare.mp3"),
    "the sounds still play",
  );
  let raf = 0;
  globalThis.requestAnimationFrame = () => {
    raf++;
  };
  g.paintTotal();
  assert.equal(raf, 0, "no count-up frames");
  assert.equal(total.textContent, M.fmt(1234), "the total is shown at once");
  g.state.settings.perf = false;
  g.counting = false;
  g.paintTotal();
  assert.equal(raf, 1, "off: the count-up runs as before");
}

// ---- 4b. FPS Cap (user, 2026-12-01: "also add an fps cap setting to shadow betting like it works in the main game") ----
// Its own value in Shadow Betting's save; while the screen is open it drives the game's frame clock (frame-cap.js), and
// closing the screen puts the game's own cap back. The game's settings never change.
{
  const s = M.newState();
  assert.equal(s.settings.fps, undefined, "120 (uncapped) by default");
  for (const [raw, want] of [
    [60, 60],
    [64, 60],
    [30, 30],
    [110, 110],
    [120, undefined],
    [500, undefined],
    [10, undefined],
    ["x", undefined],
  ])
    assert.equal(
      M.sanitize({ settings: { fps: raw } }).settings.fps,
      want,
      "saved fps " + raw,
    );
  s.settings.fps = 40;
  assert.equal(
    M.finishRun({ ...s, pendingRun: true }).settings.fps,
    40,
    "kept after Regress",
  );
  const sets = [];
  globalThis.frameCap = {
    cap: 90,
    set(v) {
      this.cap = Math.max(30, Math.min(120, Math.round(Number(v)) || 120));
      sets.push(this.cap);
    },
    get state() {
      return { cap: this.cap };
    },
  };
  const g = Object.create(DuelBets.prototype);
  Object.assign(g, {
    state: M.newState(),
    links: [],
    languages: null,
    cloud: null,
    saveInfo: null,
    boards: [],
    brackets: [],
    renderShop() {},
    audio: null,
  });
  const body = g.settingsBody(),
    display = body.slice(body.indexOf("<h3>Display</h3>"));
  assert.match(
    display,
    /Performance mode[\s\S]*<label class="db-set db-vol db-fps">FPS Cap <input type="range" min="30" max="120" step="10" value="120" data-fps> <b class="db-fps-val" data-no-i18n>120 FPS<\/b><\/label><p class="db-set-hint">Lower uses less power\.<\/p>/,
    "Display: FPS Cap next to Performance mode, the game's wording and range",
  );
  assert.ok(
    !/id="fps-cap"/.test(body),
    "not the game's own slider id (its change handler writes the game's setting)",
  );
  // Opening the screen: Shadow Betting's cap (120 here) replaces the game's 90.
  g.applyFps();
  assert.equal(globalThis.frameCap.cap, 120);
  assert.equal(g.gameCap, 90, "the game's cap is remembered");
  const ls = {};
  g.modal = () => ({
    addEventListener(t, fn) {
      (ls[t] ??= []).push(fn);
    },
    querySelector: () => null,
    close() {},
  });
  g.settings();
  const out = { textContent: "" },
    slider = (v) => ({
      dataset: { fps: "" },
      value: String(v),
      parentElement: { querySelector: () => out },
    });
  const gameSettings = { fpsCap: 90, performanceMode: false };
  const before = JSON.stringify(gameSettings);
  rows.set("ygo-game-settings", before);
  writes.length = 0;
  for (const fn of ls.input) fn({ target: slider(60) });
  assert.equal(globalThis.frameCap.cap, 60, "dragging applies at once");
  assert.equal(out.textContent, "60 FPS");
  assert.equal(g.state.settings.fps, 60);
  assert.deepEqual(writes, [], "not saved while dragging");
  for (const fn of ls.change) fn({ target: slider(40) });
  assert.equal(globalThis.frameCap.cap, 40);
  assert.deepEqual(
    [...new Set(writes)],
    [M.SAVE_KEY],
    "let go: only Shadow Betting's save is written",
  );
  assert.equal(JSON.parse(rows.get(M.SAVE_KEY)).settings.fps, 40);
  assert.equal(rows.get("ygo-game-settings"), before);
  assert.equal(
    JSON.stringify(gameSettings),
    before,
    "the game's FPS Cap is untouched",
  );
  assert.match(
    Object.assign(Object.create(DuelBets.prototype), {
      state: JSON.parse(rows.get(M.SAVE_KEY)),
      links: [],
      renderShop() {},
    }).settingsBody(),
    /value="40" data-fps> <b class="db-fps-val" data-no-i18n>40 FPS/,
    "reopened: shows 40",
  );
  // Closing the screen: the game's 90 comes back.
  Object.assign(g, {
    supply: { close() {} },
    root: { removeEventListener() {} },
    save() {},
    voices: [],
  });
  g.destroy();
  assert.equal(
    globalThis.frameCap.cap,
    90,
    "left Shadow Betting: the game's own cap again",
  );
  assert.equal(g.gameCap, null);
  // 120 means no cap and is not stored.
  const h = Object.create(DuelBets.prototype);
  Object.assign(h, { state: M.newState() });
  h.state.settings.fps = 50;
  h.setFps(120);
  assert.equal(h.state.settings.fps, undefined);
  delete globalThis.frameCap;
}

// ---- 5. source checks: CSS scope, the Destiny Duel hand-over ----
{
  const js = fs.readFileSync(
      new URL("./web/idle-bets.js", import.meta.url),
      "utf8",
    ),
    css = fs
      .readFileSync(new URL("./web/idle-bets.css", import.meta.url), "utf8")
      .replace(/\r/g, "");
  assert.match(
    js,
    /record,perf:!!g\.perf\?\.\(\),fps:g\.fps\?\.\(\)\|\|120\}\)\);return\}/,
    "a Destiny Duel in the Free Duel screen is told about Performance mode and the FPS Cap",
  );
  assert.match(
    css,
    /html\.db-perf \.duel-bets,html\.db-perf \.duel-bets \*,[^{]*\{animation:none!important;transition:none!important\}/,
    "CSS: no animation or transition while db-perf is on",
  );
  assert.ok(
    !/:root\.performance-mode/.test(css),
    "no rule follows the game's Performance Mode any more",
  );
  assert.ok(
    !/classList\.contains\('performance-mode'\)/.test(js),
    "idle-bets.js no longer reads the game's Performance Mode",
  );
}

// ---- 6. main checkout: a Destiny Duel in the Free Duel screen (effect-options.js, mobile.js) ----
const fxSrc = fs.readFileSync(
  new URL("./web/effect-options.js", import.meta.url),
  "utf8",
);
if (!/setForcedEffectsOff/.test(fxSrc))
  console.log(
    "skipped: effect-options.js / mobile.js hooks (main checkout only)",
  );
else {
  const E = await import("./web/effect-options.js");
  const mine = ["flames"];
  E.applyEffectOptions(mine);
  E.setForcedEffectsOff(E.PERFORMANCE_OFF);
  for (const key of E.PERFORMANCE_OFF)
    assert.equal(E.effectOn(key), false, key + " off during the duel");
  for (const key of ["summonMusic", "bossMusic", "vibration"])
    assert.equal(E.effectOn(key), true, key + " is not an animation: kept");
  assert.ok(cls.has("no-fx-impact") && cls.has("no-fx-flames"));
  assert.equal(
    E.effectChosen("impact"),
    true,
    "Settings › Effects still shows the player's choice",
  );
  assert.deepEqual(mine, ["flames"], "the player's list is not changed");
  E.setForcedEffectsOff(null);
  assert.equal(E.effectOn("impact"), true, "after the duel: back");
  assert.equal(E.effectOn("flames"), false, "the player's own choice stays");
  assert.ok(!cls.has("no-fx-impact") && cls.has("no-fx-flames"));
  const mob = fs.readFileSync(
    new URL("./web/mobile.js", import.meta.url),
    "utf8",
  );
  assert.match(
    mob,
    /function startDestinyDuel\(\{[^}]*perf=false,fps=0\}\)\{[^\n]*destiny:\{passives,lp,record,perf:!!perf,fps:Number\(fps\)\|\|0\}/,
    "the Destiny Duel setup carries perf and the FPS Cap",
  );
  assert.match(
    mob,
    /globalThis\.frameCap\?\.set\?\.\(fps\|\|state\?\.settings\?\.fpsCap\|\|120\)/,
    "Destiny Duel: Shadow Betting's cap; any other time: the game's own",
  );
  assert.equal(
    (mob.match(/state\.settings\.fpsCap=/g) || []).length,
    1,
    "only the game's own slider writes fpsCap",
  );
  assert.match(
    mob,
    /sandbox=\{saved,run,setup[,}][^\n]*?state=\{\.\.\.saved,run\};syncDestinyPerf\(\);/,
    "applied when the duel starts",
  );
  assert.match(
    mob,
    /sandbox=null;syncDestinyPerf\(\);/,
    "removed when the duel is left",
  );
  assert.match(
    mob,
    /function syncDestinyPerf\(\)\{setForcedEffectsOff\(destinyPerfOn\(\)\?PERFORMANCE_OFF:null\)/,
  );
  assert.match(
    mob,
    /installVectorBackgrounds\(app,modal,\(\)=>\(\{\.\.\.state\?\.settings,\.\.\.\(destinyPerfOn\(\)\?\{performanceMode:true\}:\{\}\)/,
    "lite motion and a simple background through a copy of the settings",
  );
  assert.match(
    mob,
    /data-visual-effect="\$\{key\}"`,effectChosen\(key\)\)/,
    "Settings › Effects shows the player's choices",
  );
  assert.equal(
    (mob.match(/state\.settings\.performanceMode=/g) || []).length,
    1,
    "only the game's own switch writes performanceMode",
  );
  assert.equal(
    (mob.match(/state\.settings\.effectsOff=/g) || []).length,
    1,
    "only the game's own switches write effectsOff",
  );
}

console.log("idle-bets Performance mode tests passed");
