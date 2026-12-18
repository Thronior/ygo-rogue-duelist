// Shadow Betting card sleeves for roster characters (user, 2026-12-01: "make them selectable in the character roster and make
// them cost money to unlock with the more difficult achievements in the main game costing more money to unlock than the easier
// ones. The cheapest sleeves should be 1M, the most expensive 1Qu"). Shadow Betting has no "Qu": its 1e15 is "Qa", the top price.
import assert from "node:assert/strict";
import fs from "node:fs";
// From the branch worktree, the game's own data files are the main checkout's.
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
globalThis.document = {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({}),
  baseURI: "http://127.0.0.1/",
};
if (!globalThis.navigator) globalThis.navigator = {};
const M = await import("./web/idle-bets-model.js");
const { DuelBets } = await import("./web/idle-bets.js");
const SLEEVES = JSON.parse(
  fs.readFileSync(main("data/card-sleeves.json"), "utf8"),
).sleeves;

// ---- prices: every main-game sleeve has one, 1M to 1Qa (1e15), log-even, and harder unlocks never cost less ----
{
  assert.equal(M.fmt(M.SLEEVE_MIN), "1M");
  assert.equal(M.SLEEVE_MAX, 1e15);
  assert.equal(
    M.fmt(M.SLEEVE_MAX),
    "1Qa",
    '"1Qu" is 1e15, which Shadow Betting writes as 1Qa',
  );
  for (const s of SLEEVES.filter((s) => s.id !== "solid-gold")) {
    const p = M.sleevePrice(s.id);
    assert.ok(p != null, `${s.id} has a price`);
    if (s.rule.kind === "default")
      assert.equal(p, 0, `${s.id}: everyone's from the start, free`);
    else
      assert.ok(p >= M.SLEEVE_MIN && p <= M.SLEEVE_MAX, `${s.id} in 1M..1Qa`);
  }
  for (let t = 0; t < M.SLEEVE_TIER_COUNT; t++)
    assert.equal(M.sleeveTierPrice(t), 1e6 * 10 ** t);
  assert.equal(
    M.sleeveTierPrice(M.SLEEVE_TIER_COUNT - 1),
    M.SLEEVE_MAX,
    "the top tier is the most expensive price",
  );
  const sold = SLEEVES.filter(
    (s) => s.rule.kind !== "default" && s.id !== "solid-gold",
  ).map((s) => M.sleevePrice(s.id));
  assert.equal(Math.min(...sold), 1e6);
  assert.equal(Math.max(...sold), 1e15);
  // The same achievement with a higher target never costs less (lifetime counts, duelists, turns, ...).
  const groups = new Map();
  for (const s of SLEEVES) {
    const r = s.rule;
    if (!("min" in r)) continue;
    const k = r.kind + ":" + (r.key || "") + ":" + (r.level || "");
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push([r.min, M.sleevePrice(s.id), s.id]);
  }
  for (const [k, list] of groups) {
    list.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < list.length; i++)
      if (list[i][0] > list[i - 1][0])
        assert.ok(
          list[i][1] >= list[i - 1][1],
          `${k}: ${list[i][2]} (${list[i][0]}) costs at least ${list[i - 1][2]} (${list[i - 1][0]})`,
        );
  }
  // A few hand checks of the ranking.
  const lt = (a, b) =>
    assert.ok(M.sleevePrice(a) < M.sleevePrice(b), `${a} < ${b}`);
  lt("kuriboh", "twin-headed-thunder-dragon");
  lt("twin-headed-thunder-dragon", "valkyrion-the-magna-warrior");
  lt("valkyrion-the-magna-warrior", "cosmo-queen");
  lt("cosmo-queen", "dark-paladin");
  lt("dark-magician-knight", "blue-eyes-shining-dragon");
  lt("blue-eyes-shining-dragon", "dragon-master-knight");
  lt("dragon-master-knight", "rainbow");
  lt("xyz-dragon-cannon", "xyz-dragon-cannon-2");
  lt("xyz-dragon-cannon-3", "vwxyz-dragon-catapult-cannon");
  lt("gemini-elf", "gemini-elf-2");
  lt("spirit-reaper", "baby-dragon");
  lt("petit-moth", "perfectly-ultimate-great-moth");
  lt("harpie-lady-1", "harpie-lady-3");
  lt("happy-lover", "guardian-angel-joan");
  assert.equal(M.sleevePrice("rainbow"), 1e15);
  assert.equal(M.sleevePrice("solid-gold"), null, "Solid Gold: never sold");
  assert.equal(M.sleeveEarnedOnly("solid-gold"), true);
  assert.equal(M.sleeveEarnedOnly("constructor"), false);
  // Duelist sleeves (a Challenge Level 6 run with that duelist): one price for all, under every-duelist sleeves.
  assert.equal(M.sleevePrice("0"), M.sleeveTierPrice(M.SLEEVE_DUELIST_TIER));
  assert.equal(M.sleevePrice("35"), M.sleevePrice("0"));
  lt("dark-paladin", "0");
  lt("0", "dragon-master-knight");
  assert.equal(
    M.sleevePrice("no-such-sleeve"),
    null,
    "an unranked sleeve is not sold",
  );
  assert.equal(M.sleevePrice("../x"), null);
  assert.equal(M.buySleeve(M.newState(), "no-such-sleeve"), false);
}

// ---- buying: costs coins, once; free ones are owned; can't afford: nothing changes ----
{
  const s = M.newState();
  s.coins = 2.5e6;
  assert.equal(M.sleeveOwned(s, "rogue-duelist"), true, "free from the start");
  assert.equal(M.sleeveOwned(s, "kuriboh"), false);
  assert.equal(M.buySleeve(s, "kuriboh"), true);
  assert.equal(s.coins, 1.5e6, "1M taken");
  assert.equal(s.spent, 1e6);
  assert.equal(M.sleeveOwned(s, "kuriboh"), true);
  assert.equal(M.buySleeve(s, "kuriboh"), false, "bought only once");
  assert.equal(s.coins, 1.5e6);
  assert.equal(M.buySleeve(s, "jar-of-greed"), false, "10M: too dear");
  assert.equal(s.coins, 1.5e6);
  assert.equal(M.sleeveOwned(s, "jar-of-greed"), false);
  assert.equal(
    M.buySleeve(s, "rogue-duelist"),
    false,
    "free ones are never bought",
  );
  // Debug Infinite money: nothing is paid.
  s.settings.infinite = true;
  assert.equal(M.buySleeve(s, "rainbow"), true);
  assert.equal(s.coins, 1.5e6);
  s.settings.infinite = false;
}

// ---- choosing: per character, owned sleeves only, in Shadow Betting's save only; survives reload and Regress ----
{
  const s = M.newState();
  s.coins = 1e7;
  M.buySleeve(s, "kuriboh");
  assert.equal(M.setCharSleeve(s, 12, "kuriboh"), true);
  assert.equal(M.charSleeve(s, 12), "kuriboh");
  assert.equal(M.charSleeve(s, 13), null, "per character");
  assert.equal(M.setCharSleeve(s, 13, "rainbow"), false, "not owned");
  assert.equal(M.charSleeve(s, 13), null);
  assert.equal(
    M.setCharSleeve(s, 13, "millennium-trials"),
    true,
    "free ones need no buying",
  );
  const back = M.sanitize(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back.sleeves, ["kuriboh"]);
  assert.equal(M.charSleeve(back, 12), "kuriboh", "survives a reload");
  assert.equal(M.charSleeve(back, 13), "millennium-trials");
  // A tampered save: unknown keys and unowned choices are dropped.
  const bad = M.sanitize({
    sleeves: ["kuriboh", "<b>", 7, "x".repeat(80)],
    charSleeve: { 12: "kuriboh", 13: "rainbow", zz: "kuriboh", 14: "<i>" },
  });
  assert.deepEqual(bad.sleeves, ["kuriboh", "7"]);
  assert.deepEqual(bad.charSleeve, { 12: "kuriboh" });
  assert.equal(M.setCharSleeve(s, 12, ""), true);
  assert.equal(M.charSleeve(s, 12), null, "back to the normal card back");
  // Regress keeps them (a permanent unlock, like the roster); Reset (a new state) does not.
  M.setCharSleeve(s, 12, "kuriboh");
  s.earned = 5e6;
  const r = M.regress(s);
  assert.ok(r);
  assert.deepEqual(r.state.sleeves, ["kuriboh"]);
  assert.equal(M.charSleeve(r.state, 12), "kuriboh");
  assert.deepEqual(M.newState().sleeves, []);
  assert.deepEqual(M.newState().charSleeve, {});
}

// ---- Solid Gold (developer, 2026-12-01: "100T like the main game"): earned, never sold; 100T lifetime, never with debug money ----
{
  const s = M.newState();
  s.coins = 1e20;
  assert.equal(M.buySleeve(s, "solid-gold"), false, "not for sale");
  assert.equal(s.coins, 1e20);
  assert.equal(M.sleeveOwned(s, "solid-gold"), false);
  s.lifetime = 1e14 - 1;
  assert.equal(M.sleeveOwned(s, "solid-gold"), false, "just under 100T");
  assert.deepEqual(M.earnSleeves(s), []);
  s.lifetime = 1e14;
  assert.equal(M.sleeveOwned(s, "solid-gold"), true, "exactly 100T lifetime");
  assert.equal(M.sleeveLifetime(s), M.SLEEVE_LIFETIME);
  assert.equal(M.setCharSleeve(s, 12, "solid-gold"), true);
  assert.deepEqual(M.earnSleeves(s), ["solid-gold"], "written into the save");
  assert.deepEqual(M.earnSleeves(s), []);
  // Once earned it stays: Regress (lifetime kept anyway) and later debug money.
  s.earned = 5e6;
  const r = M.regress(s).state;
  assert.equal(M.charSleeve(r, 12), "solid-gold");
  r.debugUsed = true;
  assert.equal(M.sleeveOwned(r, "solid-gold"), true, "kept once earned");
  // A save that used debug money never earns it, however much it made.
  const d = M.newState();
  d.lifetime = 1e20;
  d.debugUsed = true;
  assert.equal(
    M.sleeveOwned(d, "solid-gold"),
    false,
    "debug money never earns it",
  );
  assert.deepEqual(M.earnSleeves(d), []);
  const inf = M.newState();
  inf.lifetime = 1e20;
  inf.settings.infinite = true;
  assert.equal(M.sleeveOwned(inf, "solid-gold"), false);
  // Loading a save at 100T earns it (sanitize), and a choice of it survives the reload.
  const raw = { lifetime: 2e14, charSleeve: { 12: "solid-gold" } },
    back = M.sanitize(raw);
  assert.deepEqual(back.sleeves, ["solid-gold"]);
  assert.equal(M.charSleeve(back, 12), "solid-gold");
  assert.equal(
    M.sanitize({
      lifetime: 2e14,
      debugUsed: true,
      charSleeve: { 12: "solid-gold" },
    }).charSleeve[12],
    undefined,
  );
}
// ---- the game: board backs, the picker, and the main game's settings left alone ----
const content = {
  playable: [0, 1],
  characters: {
    0: { name: "Yami Yugi", sprite: "yami.png" },
    1: { name: "Seto Kaiba", sprite: "kaiba.png" },
    12: { name: "Rex Raptor", sprite: "rex.png" },
  },
  cardSleeves: SLEEVES.map((s) => ({ id: s.id, art: s.art, text: s.text })),
};
M.registerCharacters([
  {
    id: 12,
    rank: 0,
    labels: ["Tier 1"],
    name: "Rex Raptor",
    sprite: "rex.png",
  },
]);
const game = () => {
  const g = Object.create(DuelBets.prototype);
  Object.assign(g, {
    content,
    state: M.newState(),
    root: { querySelectorAll: () => [], querySelector: () => null },
    pool: [{ id: 12, tier: 0, label: "Tier 1" }],
    chars: content.characters,
    boardSound() {
      g.sounds = (g.sounds || 0) + 1;
    },
    perf: () => false,
    paintTotal() {},
    refreshShop() {},
    charSheetHTML: () => "sheet",
  });
  return g;
};
{
  const g = game(),
    list = g.sleeveList();
  assert.equal(
    list.length,
    SLEEVES.length + 2,
    "every card sleeve and each playable duelist sleeve",
  );
  {
    const priced = list.filter((x) => x.price != null);
    for (let i = 1; i < priced.length; i++)
      assert.ok(priced[i].price >= priced[i - 1].price, "cheapest first");
  }
  assert.deepEqual(
    list.filter((x) => x.price == null).map((x) => x.key),
    ["solid-gold"],
    "only Solid Gold has no price",
  );
  assert.equal(list.find((x) => x.key === "0").name, "Yami Yugi");
  assert.match(
    list.find((x) => x.key === "kuriboh").src,
    /assets\/sleeves\/cards\/kuriboh\.jpg$/,
  );
  assert.match(
    g.seatBack({ id: 12 }),
    /assets\/card-back\.jpg$/,
    "no choice: the normal back",
  );
  g.state.coins = 5e6;
  M.buySleeve(g.state, "kuriboh");
  M.setCharSleeve(g.state, 12, "kuriboh");
  assert.match(
    g.seatBack({ id: 12 }),
    /^http:\/\/127\.0\.0\.1\/.*assets\/sleeves\/cards\/kuriboh\.jpg$/,
    "an absolute URL for the CSS variable",
  );
  assert.match(
    g.seatBack({ id: 13 }),
    /card-back\.jpg$/,
    "other characters keep the normal back",
  );
}
{
  const g = game();
  g.state.coins = 3e6;
  let handler, body;
  const dlg = {
    querySelector: () => ({
      set innerHTML(v) {
        body = v;
      },
      scrollTop: 0,
    }),
  };
  g.modal = (title, html, onClick) => {
    assert.equal(title, "Card sleeves");
    body = html;
    handler = onClick;
    return { classList: { add() {} } };
  };
  g.sleevePicker(12, null);
  assert.match(
    body,
    /data-sleeve="" title="Normal card back">.*<small class="db-sl-tag">In use<\/small>/,
    "the normal back first, in use",
  );
  assert.ok(
    body.indexOf('data-sleeve="rogue-duelist"') <
      body.indexOf('data-sleeve="kuriboh"'),
    "owned before locked",
  );
  assert.match(
    body,
    /data-sleeve="kuriboh"[^>]*>.*?<small class="db-sl-price ">1M<\/small>/,
    "a locked sleeve shows its price (gold)",
  );
  assert.match(
    body,
    /data-sleeve="rainbow"[^>]*>.*?<small class="db-sl-price poor">1Qa<\/small>/,
    "too dear: dimmed price",
  );
  assert.match(
    body,
    /data-sleeve="solid-gold"[^>]*>.*?<small class="db-sl-cond">Earn 100T in Shadow Betting\.<\/small>/,
    "Solid Gold: its condition, no price",
  );
  assert.ok(
    !/data-sleeve="solid-gold"[^>]*>(?:(?!<\/button>).)*db-sl-price/.test(body),
  );
  const tap = (key) => {
    const b = {
      dataset: { sleeve: key },
      animate() {
        b.shook = true;
      },
    };
    handler({ target: { closest: () => b } }, dlg);
    return b;
  };
  tap("kuriboh");
  assert.equal(g.state.coins, 2e6, "tapping a locked sleeve buys it");
  assert.equal(M.charSleeve(g.state, 12), "kuriboh", "and puts it on");
  assert.equal(g.dirty, true);
  assert.match(body, /data-sleeve="kuriboh"[^>]*>.*?In use/, "redrawn");
  const poor = tap("rainbow");
  assert.equal(poor.shook, true, "can't afford: the usual shake");
  assert.equal(g.state.coins, 2e6, "can't afford: nothing taken");
  assert.equal(M.charSleeve(g.state, 12), "kuriboh");
  tap("");
  assert.equal(M.charSleeve(g.state, 12), null, "the normal back again");
  tap("kuriboh");
  assert.equal(g.state.coins, 2e6, "owned: chosen for free");
  assert.equal(M.charSleeve(g.state, 12), "kuriboh");
}
// Saving writes Shadow Betting's own key only: the game's sleeve setting (its settings/profile) is never touched.
{
  rows.clear();
  const g = game();
  g.brackets = [];
  g.state.coins = 2e6;
  M.buySleeve(g.state, "kuriboh");
  M.setCharSleeve(g.state, 12, "kuriboh");
  g.save();
  assert.deepEqual([...rows.keys()], [M.SAVE_KEY]);
  const saved = JSON.parse(rows.get(M.SAVE_KEY));
  assert.equal(saved.charSleeve[12], "kuriboh");
  const again = M.sanitize(saved);
  assert.equal(M.charSleeve(again, 12), "kuriboh", "survives a reload");
  rows.clear();
}
// Sleeves on the boards are set when a duel's seats are set, never per frame; the hand's backs use a CSS variable.
{
  const src = fs.readFileSync(
      new URL("./web/idle-bets.js", import.meta.url),
      "utf8",
    ),
    css = fs.readFileSync(
      new URL("./web/idle-bets.css", import.meta.url),
      "utf8",
    );
  assert.match(
    src,
    /seats\(seats,pick=null\)\{seats\.forEach\(\(s,p\)=>\{[^\n]*\n\s*v\.seat=s;this\.sleeve\(p\);/,
  );
  assert.ok(
    !/frame\([^)]*\)\{[^\n]*seatBack/.test(src),
    "frame() never looks a sleeve up",
  );
  assert.match(
    css,
    /\.db-hand i\{[^}]*background:var\(--db-sleeve,url\(assets\/card-back\.jpg\)\)/,
  );
}
console.log("idle-bets sleeves ok");
