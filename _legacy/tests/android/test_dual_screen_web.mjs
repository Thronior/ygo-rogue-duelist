// Dual screens, Dec 15 2026 (SoulSuma's companion, GitHub issue #12, made general): the desktop web bridge
// (dual-screen-web.js), the panel's postMessage side and translations (dual-screen-panel.js), the host's
// listeners only while active (dual-screen-host.js), and the panel text list (dual-screen-model.js PANEL_TEXT).
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {
  webScreensSupported,
  panelMessage,
  pickOtherScreen,
  placement,
  createWebBridge,
  PANEL_URL,
  WINDOW_NAME,
} from "./web/dual-screen-web.js";
import { PANEL_TEXT, localizeSnapshot } from "./web/dual-screen-model.js";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const ORIGIN = "https://game.test";

// 1. The switch is offered only with an extended desktop and the Window Management API, top-level, not in the Windows app.
const win = (extra = {}) => ({
  screen: { isExtended: true },
  getScreenDetails: async () => ({}),
  open: () => null,
  ...extra,
  get top() {
    return extra.top ?? this;
  },
});
assert.equal(webScreensSupported(win()), true, "two monitors in Chrome/Edge");
assert.equal(
  webScreensSupported(win({ screen: { isExtended: false } })),
  false,
  "one monitor",
);
assert.equal(
  webScreensSupported(win({ screen: {} })),
  false,
  "no isExtended (Firefox, Safari, WebKitGTK)",
);
assert.equal(
  webScreensSupported(win({ getScreenDetails: undefined })),
  false,
  "no getScreenDetails",
);
assert.equal(
  webScreensSupported(win({ top: {} })),
  false,
  "embedded page (itch.io)",
);
assert.equal(
  webScreensSupported(win({ ShadowDesktop: { quit() {} } })),
  false,
  "Windows app: the launcher blocks popups",
);
assert.equal(
  webScreensSupported(win({ ShadowDesktop: { secondScreen: true } })),
  true,
  "a launcher that allows it",
);
assert.equal(
  webScreensSupported(win({ RogueDualNative: {} })),
  false,
  "Android uses its own bridge",
);
assert.equal(webScreensSupported(undefined), false);

// 2. Messages from the panel window: shape and values checked.
for (const bad of [
  null,
  "loaded",
  1,
  {},
  { rogueDual: 2, op: "loaded" },
  { rogueDual: 1, op: "render" },
  { rogueDual: 1, op: "eval" },
  { rogueDual: 1, op: "setMode", mode: "battle" },
  { rogueDual: 1, op: "setMode" },
  { rogueDual: "1", op: "loaded" },
])
  assert.equal(panelMessage(bad), null, JSON.stringify(bad));
assert.deepEqual(panelMessage({ rogueDual: 1, op: "loaded", extra: "x" }), {
  op: "loaded",
});
assert.deepEqual(panelMessage({ rogueDual: 1, op: "setMode", mode: "card" }), {
  op: "setMode",
  mode: "card",
});
assert.deepEqual(panelMessage({ rogueDual: 1, op: "exportSnapshot" }), {
  op: "exportSnapshot",
});
assert.deepEqual(panelMessage({ rogueDual: 1, op: "closed" }), {
  op: "closed",
});

// 3. The other monitor, full size.
const left = {
  left: 0,
  top: 0,
  width: 1920,
  height: 1080,
  availLeft: 0,
  availTop: 0,
  availWidth: 1920,
  availHeight: 1040,
  isPrimary: true,
};
const right = {
  left: 1920,
  top: 0,
  width: 2560,
  height: 1440,
  availLeft: 1920,
  availTop: 0,
  availWidth: 2560,
  availHeight: 1400,
  isPrimary: false,
};
assert.equal(
  pickOtherScreen({ screens: [left, right], currentScreen: left }),
  right,
);
assert.equal(
  pickOtherScreen({ screens: [left, right], currentScreen: right }),
  left,
);
assert.equal(pickOtherScreen({ screens: [left], currentScreen: left }), null);
assert.equal(
  pickOtherScreen({
    screens: [left, { ...right }],
    currentScreen: { ...right },
  }),
  left,
  "a copy of the current screen is still the current one",
);
assert.equal(pickOtherScreen(null), null);
assert.deepEqual(placement(right), {
  left: 1920,
  top: 0,
  width: 2560,
  height: 1400,
});

// 4. The bridge end to end, with fake windows.
const tick = () => new Promise((r) => setTimeout(r, 0));
function fakeGame({
  details = Promise.resolve({ screens: [left, right], currentScreen: left }),
  popupBlocked = false,
} = {}) {
  const listeners = {},
    opened = [],
    notices = [],
    hookCalls = [];
  let stored = false;
  const game = {
    location: { origin: ORIGIN },
    screen: { isExtended: true, addEventListener() {} },
    getScreenDetails: () => details,
    addEventListener: (t, f) => {
      (listeners[t] ??= []).push(f);
    },
    open(url, name, features) {
      if (popupBlocked) return null;
      const p = fakePopup(game);
      opened.push({ url, name, features, p });
      return p;
    },
    RogueDualScreen: {
      setActive: (v) => hookCalls.push(["active", v]),
      setMode: (m) => hookCalls.push(["mode", m]),
      openExport: () => hookCalls.push(["export"]),
      displaysChanged: () => hookCalls.push(["displays"]),
    },
  };
  game.top = game;
  const emit = (data, source, origin = ORIGIN) => {
    for (const f of listeners.message || []) f({ data, source, origin });
  };
  const bridge = createWebBridge({
    win: game,
    load: () => stored,
    save: (v) => {
      stored = v;
    },
    notify: (k) => notices.push(k),
    changed: () => {},
  });
  return {
    game,
    bridge,
    opened,
    notices,
    hookCalls,
    emit,
    listeners,
    setStored: (v) => {
      stored = v;
    },
  };
}
function fakePopup(opener) {
  const p = {
    closed: false,
    opener,
    sent: [],
    moved: null,
    sized: null,
    location: { origin: ORIGIN, pathname: "/" + PANEL_URL },
    postMessage(data, target) {
      p.sent.push([data, target]);
    },
    moveTo(x, y) {
      p.moved = [x, y];
    },
    resizeTo(w, h) {
      p.sized = [w, h];
    },
    focus() {},
    close() {
      p.closed = true;
    },
  };
  return p;
}
{
  const t = fakeGame();
  assert.equal(t.bridge.supported(), true);
  assert.equal(t.bridge.enabled(), false);
  assert.equal(t.bridge.available(), false);
  t.bridge.setEnabled(true);
  assert.equal(t.opened.length, 1);
  assert.equal(t.opened[0].url, PANEL_URL);
  assert.equal(t.opened[0].name, WINDOW_NAME);
  assert.match(t.opened[0].features, /^popup/);
  assert.equal(t.bridge.enabled(), true);
  const p = t.opened[0].p;
  await tick();
  await tick();
  assert.deepEqual(p.moved, [1920, 0], "moved to the other monitor");
  assert.deepEqual(p.sized, [2560, 1400], "full size");
  t.bridge.publish('{"screen":"draft"}');
  assert.equal(
    p.sent.length,
    0,
    "nothing is sent before the panel says it loaded",
  );
  t.emit({ rogueDual: 1, op: "loaded" }, p, "https://evil.test");
  assert.equal(t.bridge.available(), false, "other origin ignored");
  t.emit({ rogueDual: 1, op: "loaded" }, {}, ORIGIN);
  assert.equal(t.bridge.available(), false, "other window ignored");
  t.emit({ rogueDual: 1, op: "loaded" }, p);
  assert.equal(t.bridge.available(), true);
  assert.deepEqual(t.hookCalls.at(-1), ["active", true]);
  t.bridge.publish('{"screen":"draft"}');
  assert.deepEqual(
    p.sent.at(-1),
    [{ rogueDual: 1, op: "render", json: '{"screen":"draft"}' }, ORIGIN],
    "sent to this origin only",
  );
  const before = p.sent.length;
  t.bridge.publish("x".repeat(350001));
  t.bridge.publish({ screen: "draft" });
  assert.equal(
    p.sent.length,
    before,
    "oversized or non-string updates are dropped",
  );
  t.emit({ rogueDual: 1, op: "setMode", mode: "card" }, p);
  t.emit({ rogueDual: 1, op: "setMode", mode: "<script>" }, p);
  t.emit({ rogueDual: 1, op: "exportSnapshot" }, p);
  assert.deepEqual(t.hookCalls.slice(-2), [["mode", "card"], ["export"]]);
  t.emit({ rogueDual: 1, op: "closed" }, p);
  assert.equal(t.bridge.available(), false);
  assert.deepEqual(t.hookCalls.at(-1), ["active", false]);
  assert.equal(
    t.notices.length,
    0,
    "no notice yet: the page may only be reloading",
  );
  // The panel reloads (same window): it says loaded again and is taken back.
  t.emit({ rogueDual: 1, op: "loaded" }, p);
  assert.equal(t.bridge.available(), true);
  // The player closes the window: noticed by the 2 s check or by the next update; the switch stays on.
  p.closed = true;
  t.bridge.publish('{"screen":"shop"}');
  assert.equal(t.bridge.available(), false);
  assert.deepEqual(t.notices, ["closed"]);
  assert.equal(t.bridge.enabled(), true);
  assert.deepEqual(t.hookCalls.at(-1), ["active", false]);
  // Reopen (Settings button): a new window.
  assert.equal(t.bridge.reopen(), true);
  assert.equal(t.opened.length, 2);
  assert.match(
    t.opened[1].features,
    /left=1920,top=0,width=2560,height=1400/,
    "the known placement is used straight away",
  );
  t.bridge.setEnabled(false);
  assert.equal(t.opened[1].p.closed, true, "switching off closes the window");
  assert.equal(t.bridge.enabled(), false);
}
{
  // In Chrome the panel's pagehide says 'closed' first, then the window is gone: the 2 s check gives the notice.
  const t = fakeGame();
  t.bridge.setEnabled(true);
  const p = t.opened[0].p;
  t.emit({ rogueDual: 1, op: "loaded" }, p);
  t.emit({ rogueDual: 1, op: "closed" }, p);
  p.closed = true;
  assert.deepEqual(t.notices, []);
  await new Promise((r) => setTimeout(r, 2100));
  assert.deepEqual(
    t.notices,
    ["closed"],
    "the player closing the window gets the notice",
  );
  assert.equal(t.bridge.enabled(), true, "the switch stays on");
  assert.equal(t.bridge.open(), false);
  t.bridge.setEnabled(false);
}
{
  const t = fakeGame({ popupBlocked: true });
  t.bridge.setEnabled(true);
  assert.deepEqual(t.notices, ["blocked"], "a blocked popup says so");
  assert.equal(t.bridge.enabled(), true, "the switch stays on");
  assert.equal(t.bridge.reopen({ quiet: true }), false);
  assert.deepEqual(t.notices, ["blocked"], "quiet retry");
}
{
  const t = fakeGame({ details: Promise.reject(new Error("NotAllowedError")) });
  t.bridge.setEnabled(true);
  await tick();
  await tick();
  assert.deepEqual(t.notices, ["denied"], "permission refused: drag it over");
  assert.equal(t.opened[0].p.moved, null);
  t.bridge.setEnabled(false);
}
{
  // The game reloaded while its panel stayed open: the panel's hello is taken back only with the switch on.
  const t = fakeGame();
  const orphan = fakePopup(t.game);
  t.emit({ rogueDual: 1, op: "loaded" }, orphan);
  assert.equal(
    t.bridge.available(),
    false,
    "not listening with the switch off",
  );
  const u = fakeGame();
  u.setStored(true);
  const again = createWebBridge({
    win: u.game,
    load: () => true,
    save: () => {},
    notify: () => {},
  });
  const panel = fakePopup(u.game);
  u.emit({ rogueDual: 1, op: "loaded" }, panel);
  assert.equal(
    again.available(),
    true,
    "the open panel is adopted after a reload",
  );
  again.setEnabled(false);
  assert.equal(panel.closed, true);
  const v = fakeGame();
  const fresh = createWebBridge({
    win: v.game,
    load: () => true,
    save: () => {},
    notify: () => {},
  });
  v.emit({ rogueDual: 1, op: "loaded" }, fakePopup({}));
  assert.equal(fresh.available(), false, "a window this game did not open");
  const notPanel = fakePopup(v.game);
  notPanel.location = { origin: ORIGIN, pathname: "/index.html" };
  v.emit({ rogueDual: 1, op: "loaded" }, notPanel);
  assert.equal(fresh.available(), false, "another page of the game");
  v.emit({ rogueDual: 1, op: "setMode", mode: "card" }, fakePopup(v.game));
  assert.equal(fresh.available(), false, "only a hello adopts a window");
}

// 5. Every text the panel shows is in PANEL_TEXT, so the game sends its translation.
const panelJs = read("./web/dual-screen-panel.js"),
  panelHtml = read("./web/dual-screen-panel.html");
const used = new Set(
  [...panelJs.matchAll(/\b[LF]\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]),
);
for (const m of panelHtml.matchAll(/data-label(?:-aria)?="([^"]+)"/g))
  used.add(m[1]);
for (const m of panelJs
  .match(/SCREEN_NAMES = \{([^}]*)\}/)[1]
  .matchAll(/:'([^']+)'/g))
  used.add(m[1]);
for (const key of [
  "Deck",
  "Archetypes",
  "Relics",
  "Shop",
  "Overview",
  "Graveyards",
  "Effects",
  "History",
])
  used.add(key);
assert.deepEqual(
  [...used].filter((k) => !PANEL_TEXT.includes(k)),
  [],
  "panel texts missing from PANEL_TEXT",
);
assert.deepEqual(
  PANEL_TEXT.filter((k) => !used.has(k)),
  [],
  "PANEL_TEXT entries the panel no longer uses",
);
assert.match(
  panelHtml,
  /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">/,
  "web CSP equals the Android header",
);
const java = read("./src/com/shadowrun/game/DualScreenCompanion.java");
assert.ok(
  java.includes(
    `"Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"`,
  ),
);

// 6. The panel page in a browser popup: postMessage to and from its opener only, and the game's language.
class El {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = { ...attrs };
    this.dataset = {};
    this._text = "";
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.scrollTop = 0;
    this.classList = {
      add: (c) => {
        this.className += " " + c;
      },
    };
    for (const [k, v] of Object.entries(attrs))
      if (k.startsWith("data-"))
        this.dataset[k.slice(5).replace(/-(\w)/g, (x, c) => c.toUpperCase())] =
          v;
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join(" ");
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  append(...n) {
    this.children.push(...n);
  }
  replaceChildren(...n) {
    this.children = [...n];
    this._text = "";
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  getAttribute(k) {
    return this.attrs[k] ?? null;
  }
  remove() {}
  all() {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}
function panelPage({ native = null, openerOrigin = ORIGIN } = {}) {
  const content = new El("main"),
    status = new El("span"),
    copy = new El("button");
  const tabs = [
    new El("button", { "data-mode": "card", "data-label": "Cards" }),
    new El("button", { "data-mode": "run", "data-label": "Run" }),
    new El("button", { "data-mode": "battle", "data-label": "Battle" }),
  ];
  const small = new El("small", { "data-label": "Second screen" }),
    nav = new El("nav", { "data-label-aria": "Companion views" });
  copy.attrs["data-label"] = "Copy snapshot";
  copy.dataset.label = "Copy snapshot";
  const labelled = [small, ...tabs, copy];
  const document = {
    documentElement: { lang: "en" },
    getElementById: (id) => ({ content, status, copy })[id],
    createElement: (t) => new El(t),
    querySelectorAll: (s) =>
      s === "nav [data-mode]"
        ? tabs
        : s === "[data-label]"
          ? labelled
          : s === "[data-label-aria]"
            ? [nav]
            : [],
  };
  const listeners = {},
    timers = [],
    posted = [];
  const opener = {
    closed: false,
    location: { origin: openerOrigin },
    postMessage: (d, o) => posted.push([JSON.parse(JSON.stringify(d)), o]),
  };
  const ctx = {
    document,
    location: { origin: ORIGIN },
    console,
    JSON,
    Date,
    String,
    Array,
    Object,
    Number,
    Map,
    Set,
    setInterval: (f) => {
      timers.push(f);
      return timers.length;
    },
    addEventListener: (t, f) => {
      (listeners[t] ??= []).push(f);
    },
    close() {
      ctx.closedSelf = true;
    },
  };
  ctx.window = ctx;
  ctx.opener = opener;
  if (native) ctx.RogueDualPanelNative = native;
  vm.runInNewContext(panelJs, ctx);
  const emit = (data, source = opener, origin = ORIGIN) => {
    for (const f of listeners.message || []) f({ data, source, origin });
  };
  return {
    ctx,
    content,
    status,
    tabs,
    small,
    nav,
    copy,
    posted,
    emit,
    timers,
    listeners,
    opener,
    click: (text) => {
      const b = [content, ...tabs]
        .flatMap((e) => e.all())
        .find((e) => e.tagName === "BUTTON" && e.textContent === text);
      assert.ok(b, "button " + text);
      b.onclick();
    },
  };
}
{
  const p = panelPage();
  assert.deepEqual(
    p.posted.at(-1),
    [{ rogueDual: 1, op: "loaded" }, ORIGIN],
    "says loaded to its opener, this origin only",
  );
  assert.ok(p.posted.every(([, o]) => o === ORIGIN));
  const draft = JSON.stringify({
    screen: "draft",
    character: "Kaiba",
    gold: 12,
    deck: [
      {
        id: 1,
        name: "Blue-Eyes White Dragon",
        count: 2,
        art: "assets/cards/1.jpg",
        archetypes: ["Blue-Eyes"],
      },
    ],
    minimum: 20,
    maximum: 60,
    extraLimit: 15,
    inventory: [],
  });
  p.emit(
    { rogueDual: 1, op: "render", json: draft },
    p.opener,
    "https://evil.test",
  );
  assert.doesNotMatch(
    p.content.textContent,
    /Blue-Eyes/,
    "other origin ignored",
  );
  p.emit({ rogueDual: 1, op: "render", json: draft }, {}, ORIGIN);
  assert.doesNotMatch(
    p.content.textContent,
    /Blue-Eyes/,
    "other window ignored",
  );
  p.emit({ op: "render", json: draft });
  p.emit({ rogueDual: 1, op: "render", json: { screen: "draft" } });
  p.emit({ rogueDual: 1, op: "render", json: " ".repeat(350001) });
  assert.doesNotMatch(p.content.textContent, /Blue-Eyes/, "bad shapes ignored");
  p.emit({ rogueDual: 1, op: "render", json: draft });
  assert.match(p.content.textContent, /Current deck.*Blue-Eyes White Dragon/s);
  assert.match(p.status.textContent, /Kaiba · Deck · 12 coins/);
  const img = p.content.all().find((e) => e.tagName === "IMG");
  assert.equal(img.src, "assets/cards/1.jpg", "pictures relative to the page");
  // The game's language: labels for the page's own texts, patterns with values.
  p.emit({
    rogueDual: 1,
    op: "render",
    json: JSON.stringify({
      ...JSON.parse(draft),
      lang: "de",
      labels: {
        "Current deck": "Aktuelles Deck",
        Cards: "Karten",
        "Second screen": "Zweiter Bildschirm",
        "{0} coins": "{0} Münzen",
        "Companion views": "Ansichten",
        "Main {0} / {1}–{2} · Extra {3} / {4}":
          "Main {0} / {1}–{2} · Extra {3} / {4} (de)",
      },
    }),
  });
  assert.equal(p.ctx.document.documentElement.lang, "de");
  assert.equal(p.tabs[0].textContent, "Karten");
  assert.equal(p.small.textContent, "Zweiter Bildschirm");
  assert.equal(p.nav.getAttribute("aria-label"), "Ansichten");
  assert.match(p.content.textContent, /Aktuelles Deck/);
  assert.match(p.status.textContent, /12 Münzen/);
  assert.equal(
    p.tabs[1].textContent,
    "Run",
    "a label without a translation stays English",
  );
  p.click("Run");
  assert.match(p.content.textContent, /Main 2 \/ 20–60 · Extra 0 \/ 15 \(de\)/);
  p.emit({
    rogueDual: 1,
    op: "render",
    json: JSON.stringify({ screen: "draft", lang: '"><img>', labels: {} }),
  });
  assert.equal(
    p.ctx.document.documentElement.lang,
    "en",
    "a bad language code is ignored",
  );
  // Copy snapshot and the card tab go to the game window.
  p.copy.disabled = false;
  p.copy.onclick();
  assert.deepEqual(p.posted.at(-1), [
    { rogueDual: 1, op: "exportSnapshot" },
    ORIGIN,
  ]);
  // Silence: the game reloaded; hello again. Game window gone: the panel closes itself.
  p.ctx.Date = { now: () => Date.now() + 6000 };
  p.timers[0]();
  assert.deepEqual(p.posted.at(-1), [{ rogueDual: 1, op: "loaded" }, ORIGIN]);
  assert.match(p.status.textContent, /Waiting for the game/);
  p.opener.closed = true;
  p.timers[0]();
  assert.equal(p.ctx.closedSelf, true);
  for (const f of p.listeners.pagehide) f();
  assert.deepEqual(p.posted.at(-1), [{ rogueDual: 1, op: "closed" }, ORIGIN]);
}
{
  const p = panelPage({ openerOrigin: "https://evil.test" });
  assert.equal(p.posted.length, 0, "an opener of another origin gets nothing");
  assert.equal(p.listeners.message, undefined);
  const calls = [];
  const q = panelPage({
    native: {
      loaded: () => calls.push("loaded"),
      setMode: (m) => calls.push(m),
      exportSnapshot: () => calls.push("export"),
    },
  });
  assert.equal(
    q.posted.length,
    0,
    "Android: the native bridge, no postMessage",
  );
  assert.ok(calls.includes("loaded"));
  assert.equal(q.listeners.message, undefined);
}

// 7. The panel's card names and texts as the game shows them; the input is not changed (the copy stays English).
{
  const dict = {
    "Blue-Eyes White Dragon": "Weißer Drache mit eiskaltem Blick",
    Dragon: "Drache",
    You: "Du",
  };
  const tr = (x) => dict[x] ?? x;
  const rec = {
    id: 1,
    name: "Blue-Eyes White Dragon",
    text: "This legendary dragon",
    race: "Dragon",
    archetypes: ["Blue-Eyes"],
    count: 1,
  };
  const snap = {
    screen: "duel",
    hand: [rec],
    selected: rec,
    activeEffects: [
      { name: "Blue-Eyes White Dragon", owner: "You", text: "x" },
    ],
    duelLog: [{ text: "Turn 2" }],
  };
  const cache = new WeakMap(),
    out = localizeSnapshot(snap, tr, cache, "de");
  assert.equal(out.hand[0].name, "Weißer Drache mit eiskaltem Blick");
  assert.equal(out.hand[0].race, "Drache");
  assert.equal(out.activeEffects[0].owner, "Du");
  assert.equal(rec.name, "Blue-Eyes White Dragon", "not changed in place");
  assert.equal(
    localizeSnapshot(snap, tr, cache, "de").hand[0],
    out.hand[0],
    "cached per language",
  );
  assert.notEqual(
    localizeSnapshot(snap, (x) => x, cache, "fr").hand[0],
    out.hand[0],
    "a new language translates again",
  );
}

// 8. The host: nothing listens or samples until the companion is active; labels go with each update.
{
  const added = [],
    removed = [],
    intervals = new Set();
  let nextId = 1;
  const published = [];
  globalThis.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  const realSet = globalThis.setInterval,
    realClear = globalThis.clearInterval;
  globalThis.setInterval = () => {
    const id = nextId++;
    intervals.add(id);
    return id;
  };
  globalThis.clearInterval = (id) => intervals.delete(id);
  globalThis.window = globalThis.window || {};
  const doc = {
    documentElement: { classList: { toggle() {} } },
    hidden: false,
    querySelector: (s) => (s === "#app" || s === "#modal" ? {} : null),
    addEventListener: (t, f, c) => added.push(t),
    removeEventListener: (t, f, c) => removed.push(t),
    getElementById: () => null,
  };
  const bridge = {
    available: () => false,
    publish: (j) => published.push(JSON.parse(j)),
  };
  const { installDualScreen } = await import("./web/dual-screen-host.js");
  let active = null;
  const api = installDualScreen({
    read: () => ({
      screen: "draft",
      deck: [{ name: "Blue-Eyes White Dragon", count: 1 }],
    }),
    copyText: async () => true,
    doc,
    bridge,
    translate: (x) =>
      ({ Cards: "Karten", "Blue-Eyes White Dragon": "Weißer Drache" })[x] ?? x,
    language: () => "de",
    onActive: (v) => {
      active = v;
    },
  });
  assert.deepEqual(added, [], "no listeners while inactive");
  assert.equal(intervals.size, 0, "no sampler while inactive");
  assert.equal(active, false);
  assert.equal(
    installDualScreen({ read() {}, copyText() {}, doc, bridge: null }),
    null,
    "no bridge: nothing at all",
  );
  api.setActive(true);
  assert.deepEqual(added.sort(), [
    "click",
    "focusin",
    "pointerdown",
    "pointerover",
  ]);
  assert.equal(intervals.size, 1);
  assert.equal(active, true);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(published.length, 1);
  assert.equal(published[0].lang, "de");
  assert.equal(published[0].labels.Cards, "Karten");
  assert.equal(published[0].deck[0].name, "Weißer Drache");
  assert.equal(
    published[0].labels["Run"],
    undefined,
    "untranslated labels are left out",
  );
  api.setActive(false);
  assert.deepEqual(removed.sort(), [
    "click",
    "focusin",
    "pointerdown",
    "pointerover",
  ]);
  assert.equal(intervals.size, 0);
  assert.equal(active, false);
  globalThis.setInterval = realSet;
  globalThis.clearInterval = realClear;
}
console.log(
  "PASS: dual screens web bridge (support check, message validation, placement, open/close/reopen, blocked, denied, reload), panel postMessage and translations, panel text list, CSP, host idle while inactive.",
);
