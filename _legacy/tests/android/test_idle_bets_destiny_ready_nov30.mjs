// Shadow Betting Destiny Duels wait for the player, and the upgrades fold away (user, 2026-11-30): "Add a destiny duel button
// (Capital D as icon) next to the time wizard button, remove the text that says how many boards you have. Once an amount for a
// destiny duel is hit it will show a large red bar on the center of your screen that asks if you're ready for a destiny duel
// with a yes or no option ... if you press no it closes and the game continues like normal, but it adds a little notification
// icon to the destiny duels button and it stops being greyed out. Once clicked it asks you again ... Also make the upgrade menu
// collapsible with a money icon in the bottom right of the screen. Make the tutorial explain how to open it."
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
const { DuelBets } = await import("./web/idle-bets.js");
const src = fs
  .readFileSync(new URL("./web/idle-bets.js", import.meta.url), "utf8")
  .replace(/\r/g, "");

// ---- the save: a waiting Destiny Duel survives a reload, per run ----
{
  const s = M.newState();
  s.destiny = 1;
  s.destinyWait = 4;
  let back = M.sanitize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.destinyWait, 4, "kept across a reload");
  s.destiny = 4;
  s.earned = 1e5;
  back = M.sanitize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.destinyWait, 0, "one already played is not waiting");
  s.destiny = 1;
  assert.equal(
    M.startRun(s).destinyWait || 0,
    0,
    "a Regress starts the run without one (Destiny Duels reset per run)",
  );
  assert.equal(M.sanitize({ tips: { menus: true } }).tips.menus, true);
}

// ---- a game screen to drive ----
function game() {
  const g = Object.create(DuelBets.prototype),
    host = fake("section");
  host.className = "duel-bets";
  const btn = fake("button");
  btn.className = "db-round db-dd-btn off";
  const dot = fake("i");
  dot.className = "db-dot";
  dot.hidden = true;
  btn.append(dot);
  host.append(btn);
  const toggle = fake("button");
  toggle.className = "db-shop-toggle";
  host.append(toggle);
  const root = {
    querySelector: (sel) => (sel === ".duel-bets" ? host : find(host, sel)),
    querySelectorAll: () => [],
    contains: () => true,
  };
  Object.assign(g, {
    root,
    host,
    btn,
    dot,
    toggle,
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
    pool: [],
    chars: {},
    supply: { release() {} },
  });
  return g;
}
const step = (g, ms = 250) => {
  for (let t = 0; t < ms; t += 250) DuelBets.prototype.step.call(g, 250);
};
const bar = (g) => find(g.host, ".db-ready");
const answer = (g, which) =>
  bar(g).onclick({
    target: { closest: () => ({ dataset: { ready: which } }) },
  });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const g = game();
g.paintDestiny();
assert.equal(
  g.btn.classList.contains("off"),
  true,
  "greyed out while nothing waits",
);
assert.equal(g.dot.hidden, true);
assert.equal(g.btn.hidden, false, "shown when Destiny Duels are on");
step(g, 1000);
assert.equal(bar(g), null, "no bar below the first amount");
// The first amount: the bar asks; nothing starts by itself and the boards keep going.
g.state.coins = 150;
step(g);
assert.ok(bar(g), "the red bar asks");
assert.match(bar(g).innerHTML, /Ready for a Destiny Duel\?/);
assert.match(
  bar(g).innerHTML,
  /data-ready="yes">Yes<\/button>.*data-ready="no">No<\/button>/,
);
assert.equal(g.destiny, undefined, "no Destiny Duel until Yes");
assert.equal(g.state.destinyWait, M.DESTINY_FIRST);
assert.equal(g.btn.classList.contains("off"), false, "the D button lights up");
assert.equal(g.dot.hidden, false, "with its dot");
// Taps in the first 1.1 s do nothing (mashing the cheer bar never answers it).
assert.equal(bar(g).classList.contains("wait"), true);
answer(g, "no");
assert.ok(bar(g), "too early: still there");
step(g, 1000);
assert.equal(
  g.host.children.filter((x) => classes(x).includes("db-ready")).length,
  1,
  "asked once, not every tick",
);
await wait(1150);
assert.equal(bar(g).classList.contains("wait"), false);
// No: the bar closes, the game goes on, the Destiny Duel waits on the D button.
answer(g, "no");
assert.equal(bar(g), null);
assert.equal(g.state.destinyWait, M.DESTINY_FIRST, "still waiting");
assert.equal(g.dot.hidden, false);
step(g, 2000);
assert.equal(bar(g), null, "not asked again by itself");
// Spending below the amount keeps it waiting.
g.state.coins = 20;
step(g);
assert.equal(g.state.destinyWait, M.DESTINY_FIRST);
assert.equal(g.btn.classList.contains("off"), false);
// The D button asks again.
g.action("destiny");
assert.ok(bar(g), "the D button asks the same question");
await wait(1150);
answer(g, "no");
// A higher amount reached while one waits: it takes the waiting one's place (the highest amount reached counts, as before) and asks.
g.state.coins = 2e4;
step(g);
assert.equal(g.state.destinyWait, 4);
assert.ok(bar(g), "asked for the new amount");
// Yes: the Destiny Duel starts (everything else stops while this.destiny is set) and nothing waits any more.
await wait(1150);
answer(g, "yes");
assert.ok(g.destiny, "the Destiny Duel screen opens");
assert.equal(g.state.destinyWait, 0);
assert.equal(g.state.destiny, 4);
assert.equal(g.state.destinyOpen.k, 4);
assert.equal(g.btn.classList.contains("off"), true, "greyed out again");
assert.equal(g.dot.hidden, true);
{
  let ticked = 0;
  g.boards = [
    {
      tick() {
        ticked++;
      },
    },
  ];
  step(g, 1000);
  assert.equal(ticked, 0, "the boards stop during a Destiny Duel");
  g.boards = [];
}
// A Destiny Duel that could not start (or a closed app) comes back as waiting.
g.destiny.close();
assert.equal(g.destiny, null);
assert.equal(g.state.destiny, 1);
step(g);
assert.equal(g.state.destinyWait, 4, "waiting again");
assert.ok(bar(g));
// Destiny Duels off in Settings: no bar, no button; the waiting one is kept for when they are back on.
g.state.settings.off.destiny = true;
g.paintDestiny();
assert.equal(bar(g), null, "the bar goes");
assert.equal(g.btn.hidden, true, "the button is hidden");
g.state.coins = 5e6;
step(g, 1000);
assert.equal(bar(g), null);
assert.equal(g.action("destiny"), false, "the button does nothing");
delete g.state.settings.off.destiny;
g.paintDestiny();
assert.equal(g.btn.hidden, false);
assert.equal(g.dot.hidden, false, "back on: still waiting");
// Reset clears it.
{
  g.layout = () => {};
  g.reset();
  assert.equal(g.state.destinyWait || 0, 0);
  assert.equal(g.btn.classList.contains("off"), true);
}

// ---- no board count in the status line ----
{
  const h = game();
  h.state.boards = 3;
  DuelBets.prototype.updateSub.call(h);
  assert.ok(!/board/.test(h.el.sub.textContent), h.el.sub.textContent);
  assert.match(h.el.sub.textContent, /× speed/);
}

// ---- the upgrades button: folds the upgrades away, remembered on this device ----
{
  rows.clear();
  globalThis.matchMedia = (q) => ({
    matches: /portrait/.test(q),
    addEventListener() {},
  });
  const { shopDefault } = await import("./web/idle-bets.js").then((m) => ({
    shopDefault: m.shopOpenPref,
  }));
  const h = game();
  h.placeMoney = () => {};
  assert.equal(typeof shopDefault, "function");
  assert.equal(
    shopDefault(),
    false,
    "a phone held upright starts with them closed",
  );
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  assert.equal(shopDefault(), true, "wider screens start with them open");
  h.shopClosed = false;
  h.toggleShop();
  assert.equal(h.host.classList.contains("shop-closed"), true);
  assert.equal(h.toggle.getAttribute("aria-expanded"), "false");
  assert.equal(rows.get("sb-shop-open"), "0");
  assert.equal(shopDefault(), false, "remembered");
  h.toggleShop();
  assert.equal(h.host.classList.contains("shop-closed"), false);
  assert.equal(rows.get("sb-shop-open"), "1");
  assert.equal(shopDefault(), true);
  assert.equal(DuelBets.prototype.action.call(h, "shop-toggle"), undefined);
  assert.equal(h.shopClosed, true, "the money button toggles them");
  delete globalThis.matchMedia;
}
assert.match(
  src,
  /<button class="db-shop-toggle" data-db="shop-toggle" aria-label="Upgrades" title="Upgrades">\$\{MONEY_ICON\(\)\}<\/button>/,
);
// The button shows the main game's coin icon (user, 2026-11-30).
assert.match(
  src,
  /const MONEY_ICON=\(\)=>`<img class="db-coin-icon" src="\$\{assetURL\('assets\/ui\/coins\.png'\)\}"/,
);
assert.match(
  src,
  /<b class="db-star-n"><\/b><\/button><button class="db-round db-dd-btn off" data-db="destiny"[^>]*><b class="db-dd-d" aria-hidden="true">D<\/b>/,
  "the D button sits right after the Time Wizard",
);
assert.match(
  src,
  /if\(this\.portrait\.matches\|\|this\.shopClosed\)/,
  "with the upgrades closed the money moves to the top bar",
);
assert.match(
  src,
  /if\(target&&this\.shopClosed\)\{target=this\.root\.querySelector\('\.db-shop-toggle'\);text='You can afford an upgrade\. Tap the money button to open the upgrades\.'\}/,
  "the guide points at the money button",
);

// ---- the tutorial explains both; players who finished it before get those pages once ----
assert.match(
  src,
  /A cheat lands at the next phase change[^\n]*\n\s*\.\.\.MENU_PAGES\(\)\];/,
  "the Cheering and Cheats tutorial ends with the new pages",
);
assert.match(
  src,
  /for\(const k of \['cheer','fire','heal','draw','exodia','menus'\]\)t\[k\]=true/,
);
{
  const h = game();
  h.state.tips = { cheer: true };
  assert.equal(h.menusTip(), true);
  const tip = find(h.host, ".db-tier-tip");
  assert.match(tip.innerHTML, /<b>Upgrades<\/b>/);
  assert.match(
    tip.innerHTML,
    /Tap the money button at the bottom right to open or close the upgrades\./,
  );
  assert.match(tip.innerHTML, /1 \/ 2/);
  h.state.tips = { cheer: true, menus: true };
  tip.remove();
  assert.equal(h.menusTip(), false, "only once");
}
{
  const pages = src.match(/const MENU_PAGES=[^\n]*\n[^\n]*/)[0];
  for (const t of [
    "Now and then a big red bar asks if you are ready for a Destiny Duel.",
    "Yes starts it at once and pauses everything else. No keeps it waiting, and the game goes on.",
    "A waiting Destiny Duel lights up the D button next to the Time Wizard. Tap it when you are ready.",
    "You can turn Destiny Duels off in Settings.",
  ])
    assert.ok(pages.includes(t), t);
}

// ---- all 8 languages ----
{
  const terms = [
    "Ready for a Destiny Duel?",
    "Upgrades",
    "You can afford an upgrade. Tap the money button to open the upgrades.",
    "Tap the money button at the bottom right to open or close the upgrades.",
    "All the upgrades you can buy are in there.",
    "Now and then a big red bar asks if you are ready for a Destiny Duel.",
    "Yes starts it at once and pauses everything else. No keeps it waiting, and the game goes on.",
    "A waiting Destiny Duel lights up the D button next to the Time Wizard. Tap it when you are ready.",
    "You can turn Destiny Duels off in Settings.",
    "Destiny Duels",
    "Destiny Duel",
    "Yes",
    "No",
    "Next",
    "Got it",
  ];
  for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
    const table = JSON.parse(
      fs.readFileSync(main(`data/i18n/ui/${lang}.json`), "utf8"),
    );
    for (const t of terms) assert.ok(table[t], `${lang}: ${t}`);
  }
}

// ---- styles: a big red bar in the middle, the greyed D, the money button, the folded shop ----
{
  const css = fs.readFileSync(
    new URL("./web/idle-bets.css", import.meta.url),
    "utf8",
  );
  for (const rule of [
    /\.db-ready\{position:absolute;left:0;right:0;top:50%/,
    /\.db-ready\.wait button\{opacity:\.45;pointer-events:none\}/,
    /\.db-dd-btn\.off\{opacity:\.45;filter:grayscale\(1\)/,
    /\.db-dd-btn\[hidden\]\{display:none\}/,
    /\.db-shop-toggle\{position:absolute;right:calc\(12px \+ env\(safe-area-inset-right\)\);bottom:calc\(12px \+ env\(safe-area-inset-bottom\)\)/,
    /\.duel-bets\.shop-closed \.db-shop\{display:none\}/,
  ])
    assert.match(css, rule);
}

// ---- the notes say so ----
{
  const n = JSON.parse(
    fs.readFileSync(
      new URL("./web/idle-bets-notes.json", import.meta.url),
      "utf8",
    ),
  ).entries.find((e) => e.version === "1.2");
  assert.ok(n, "the 1.2 entry");
  assert.ok(
    n.notes.en.some((l) => /D button/.test(l)) &&
      n.notes.en.some((l) => /money button/.test(l)),
  );
  for (const l of Object.keys(n.notes))
    assert.equal(n.notes[l].length, n.notes.en.length, l);
}

console.log(
  "PASS Shadow Betting Destiny Duels wait for Yes: red bar (1.1 s guard), No leaves it on the lit D button, it survives reloads and Regress resets it, a higher amount replaces it, off in Settings hides it; no board count; the money button folds the upgrades (remembered, closed on upright phones); tutorial pages; 8 languages",
);
