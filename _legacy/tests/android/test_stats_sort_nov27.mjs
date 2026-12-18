// Nov 27 (Discord): (1) CITYDRIVER: the Stats win rates show their wins and losses on hover and tap. (2) Onre64: the
// Collection sorted by ATK showed 4000 … 1400 and then 3700, 3400 …: the cached order kept old relic stats while the tiles
// showed new ones, and the shared editor's DEF sort read the printed DEF. Run: node android/test_stats_sort_nov27.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
const rows = new Map();
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: (k) => rows.delete(k),
};
globalThis.location = {
  hostname: "example.test",
  href: "https://example.test/",
};
globalThis.document = { addEventListener() {}, hidden: false };
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
let checks = 0;
const ok = (...a) => {
    assert.ok(...a);
    checks++;
  },
  eq = (...a) => {
    assert.deepEqual(...a);
    checks++;
  };

// ---- 1. Wins and losses behind a win rate ----
const { winLossText, winLossAttrs } = await import("./web/global-stats.js");
eq(winLossText(12, 5), "Wins: 12 · Losses: 5");
eq(
  winLossText(3, 9, true),
  "CPU wins: 3 · CPU losses: 9",
  "CPU figures count from the CPU side",
);
eq(winLossText(undefined, -2), "Wins: 0 · Losses: 0");
const attrs = winLossAttrs(12, 5);
ok(
  attrs.includes('data-do="stats-wl"') &&
    attrs.includes('data-wl="Wins: 12 · Losses: 5"') &&
    attrs.includes('title="Wins: 12 · Losses: 5"'),
  "hover title + tap action",
);
const mobile = read("./web/mobile.js");
ok(
  /if\(a==='stats-wl'\)\{toast\(el\.dataset\.wl,\{replace:true\}\);return\}/.test(
    mobile,
  ),
  "a tap shows the record",
);
ok(
  /class="char-level"\$\{n\?' '\+winLossAttrs\(v\.w,v\.x\):''\}/.test(mobile),
  "Character Stats: each Challenge Level bar",
);
eq(
  (
    mobile.match(
      /class="cpu-vs-row"[^>]*winLossAttrs\([a-z]\.l,[a-z]\.w,true\)/g,
    ) || []
  ).length,
  2,
  "Toughest CPUs and Against each duelist rows",
);
ok(
  mobile.includes(
    'title="${esc(winLossText(r.w,r.x))}">${Math.round(100*r.rate)}%</span>',
  ),
  "character list pill",
);
ok(
  mobile.includes("cpuPill(r.l/(r.w+r.l),winLossText(r.l,r.w,true))"),
  "CPU list pill",
);
// Pills sit inside the list buttons: a data-do on them would take the tap from the button.
ok(!/cpu-pill[^`]*stats-wl/.test(mobile), "pills keep the button tap");
for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const table = JSON.parse(read(`./web/i18n/${lang}.json`).replace(/^﻿/, ""));
  const has = (k) => JSON.stringify(table).includes(JSON.stringify(k));
  ok(
    has("Wins: {0} · Losses: {1}") && has("CPU wins: {0} · CPU losses: {1}"),
    lang + " translates the record",
  );
}

// ---- 2. ATK/DEF sorts use the value the tile shows ----
const { statOrder, deckStatsKey, deckStats } =
  await import("./web/feedback-ui.js");
const { deckOrder } = await import("./web/deck-editor-view.js");
const cards = {
  1: {
    id: 1,
    name: "Blue-Eyes White Dragon",
    race: "Dragon",
    atk: 3000,
    defense: 2500,
    level: 8,
    data: { type: 17 },
  },
  2: {
    id: 2,
    name: "Gemini Elf",
    race: "Spellcaster",
    atk: 1900,
    defense: 900,
    level: 4,
    data: { type: 17 },
  },
  3: {
    id: 3,
    name: "Koumori Dragon",
    race: "Dragon",
    atk: 1500,
    defense: 1200,
    level: 4,
    data: { type: 17 },
  },
  4: {
    id: 4,
    name: "Summoned Skull",
    race: "Fiend",
    atk: 2500,
    defense: 1200,
    level: 6,
    data: { type: 17 },
  },
  5: {
    id: 5,
    name: "Pot of Greed",
    race: "Normal",
    atk: 0,
    defense: 0,
    data: { type: 2 },
  },
  6: {
    id: 6,
    name: "Trap Hole",
    race: "Normal",
    atk: 0,
    defense: 0,
    data: { type: 4 },
  },
};
const info = {
  dragon_up: { effect: "atk", amount: 2000, filter: "Dragon" },
  fiend_up: { effect: "atk", amount: 1000, filter: "Fiend" },
  wall: { effect: "def", amount: 1500 },
};
const pool = [1, 2, 3, 4, 5, 6],
  lookup = (id) => cards[id],
  names = (o) => o.map((i) => cards[pool[i]].name);
const shown = (run, stat) =>
  pool.map((id, i) =>
    cards[id].data.type & 1 ? deckStats(cards[id], run, i, info)[stat] : null,
  );
// Whatever the run, the ATK order is the tiles' ATK, highest first, then Spells before Traps.
for (const run of [
  { artifacts: [] },
  { artifacts: ["dragon_up"] },
  { artifacts: ["fiend_up", "wall"], card_mods: { 1: [1500, 0, 0, 0] } },
]) {
  const order = statOrder(
      pool.map((_, i) => i),
      pool,
      lookup,
      run,
      info,
      0,
    ),
    atk = shown(run, 0),
    vals = order.filter((i) => atk[i] !== null).map((i) => atk[i]);
  eq(
    vals,
    [...vals].sort((a, b) => b - a),
    "ATK order follows the tiles: " + JSON.stringify(run),
  );
  eq(names(order).slice(-2), ["Pot of Greed", "Trap Hole"]);
}
eq(
  names(
    statOrder(
      [0, 1, 2, 3],
      pool,
      lookup,
      { artifacts: ["dragon_up"] },
      info,
      0,
    ),
  ),
  ["Blue-Eyes White Dragon", "Koumori Dragon", "Summoned Skull", "Gemini Elf"],
  "+2000 to Dragons: 5000, 3500, 2500, 1900",
);
eq(
  names(
    statOrder([0, 1, 2, 3], pool, lookup, { artifacts: ["wall"] }, info, 1),
  ),
  ["Blue-Eyes White Dragon", "Koumori Dragon", "Summoned Skull", "Gemini Elf"],
  "DEF with +1500: 4000, 2700, 2700 (by name), 2400",
);

// The cache key changes with everything the shown stats read, even at the same relic and misprint counts.
const base = {
  challenge_level: 0,
  artifacts: ["dragon_up"],
  curses: [],
  loop: 0,
  round: 2,
  started_at: 5,
  card_mods: { 0: [100, 0, 0, 0] },
};
const k = deckStatsKey(base);
for (const [what, change] of [
  ["a swapped relic", { artifacts: ["fiend_up"] }],
  ["Magic Mirror copy", { mirror_copy: "fiend_up" }],
  ["DNA Rewrite Type", { monster_type: "Dragon" }],
  ["Name Changer archetype", { name_changes: [0x64] }],
  ["the next Duel (Relic Seal pick)", { round: 3 }],
  ["a misprint value", { card_mods: { 0: [300, 0, 0, 0] } }],
  ["Ritual Scar count", { ritual_scar_count: 2 }],
  ["a permanent curse", { persistent_curses: ["frailty"] }],
  ["the Challenge Level", { challenge_level: 6 }],
])
  ok(deckStatsKey({ ...base, ...change }) !== k, "key changes with " + what);
eq(
  deckStatsKey({ ...base, card_mods: { 0: [100, 0, 0, 0] } }),
  k,
  "equal runs give equal keys",
);

// Shared editor (Tag, Draft Duels, Collector): a relic swap at the same count re-sorts, and DEF reads relic DEF.
const ed = { deckFilter: "All", deckSort: "ATK", deckStatus: "Any" },
  run = { artifacts: ["dragon_up"], curses: [] };
const sorted = () =>
  names(
    deckOrder(ed, {
      pool,
      selected: [],
      lookup,
      run,
      info,
      searchKey: "nov27",
    }),
  );
eq(sorted().slice(0, 4), [
  "Blue-Eyes White Dragon",
  "Koumori Dragon",
  "Summoned Skull",
  "Gemini Elf",
]);
run.artifacts = ["fiend_up"];
eq(
  sorted().slice(0, 4),
  ["Summoned Skull", "Blue-Eyes White Dragon", "Gemini Elf", "Koumori Dragon"],
  "re-sorted after the relic swap (3500, 3000, 1900, 1500)",
);
run.card_mods = { 1: [2000, 3000, 0, 0] };
eq(
  sorted().slice(0, 4),
  ["Gemini Elf", "Summoned Skull", "Blue-Eyes White Dragon", "Koumori Dragon"],
  "re-sorted after a misprint (3900 ATK)",
);
ed.deckSort = "DEF";
run.artifacts = ["wall"];
eq(
  sorted().slice(0, 4),
  ["Gemini Elf", "Blue-Eyes White Dragon", "Koumori Dragon", "Summoned Skull"],
  "DEF uses relic-adjusted DEF (5400, 4000, 2700, 2700)",
);
// Solo uses the same helpers.
ok(
  /if\(draftSort==='ATK'\|\|draftSort==='DEF'\)return statOrder\(base,pool,card,state\.run,content\.artifactInfo,draftSort==='DEF'\?1:0\);/.test(
    mobile,
  ),
  "solo ATK/DEF use statOrder",
);
ok(
  mobile.includes(",deckStatsKey(r),cardMarkVersion(r)]);"),
  "solo cache keys deckStatsKey",
);
ok(
  read("./web/deck-editor-view.js").includes(
    "const contents=h+'|'+deckStatsKey(run);",
  ),
  "shared cache keys deckStatsKey",
);
console.log(
  `PASS stats + sort Nov 27: win rates show wins and losses (hover, tap, 8 languages); ATK/DEF sorts follow the shown stats in solo and the shared editor (${checks} checks)`,
);
