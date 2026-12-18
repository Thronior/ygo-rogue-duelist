import fs from "node:fs";
import assert from "node:assert/strict";
// draftOrder now calls shared helpers (search filter, frame/level/name default order, attribute order and
// relic-aware deck stats), so the extracted body runs against the real helper modules.
import {
  frameLevelName,
  deckStats,
  attributeOrder,
} from "./web/feedback-ui.js";
const src = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
// draftOrder applies the deck-status order around draftSorted, so both functions are extracted.
const extract = (name) => {
  const start = src.indexOf(`function ${name}(`);
  assert(start >= 0, `${name} missing`);
  let depth = 0,
    open = src.indexOf("{", start);
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    if (src[i] === "}") {
      depth--;
      if (!depth) return src.slice(start, i + 1);
    }
  }
};
// draftSorted caches its order (draftSortCache) and puts No marks last; draftSortedFresh sorts (2026-11-16).
const body = `let draftSortCache=null;const poolPrints=new WeakMap();
${extract("poolPrint")}
${extract("draftOrder")}
${extract("draftSorted")}
${extract("draftSortedFresh")}
return draftOrder(pool,selected)`;
const MON = [
  {
    name: "Zebra",
    data: { type: 0x11, attribute: 1, race: 0 },
    type: "Normal",
    race: "Beast",
    atk: 1500,
    defense: 1200,
    level: 4,
  },
  {
    name: "Apple",
    data: { type: 2 },
    type: "",
    race: "",
    atk: 0,
    defense: 0,
    level: 0,
  },
  {
    name: "Mango",
    data: { type: 4 },
    type: "",
    race: "",
    atk: 0,
    defense: 0,
    level: 0,
  },
  {
    name: "Zebra",
    data: { type: 0x11, attribute: 1, race: 0 },
    type: "Normal",
    race: "Beast",
    atk: 1500,
    defense: 1200,
    level: 4,
  },
  {
    name: "Beta",
    data: { type: 0x21, attribute: 32, race: 0 },
    type: "Effect",
    race: "Dragon",
    atk: 2500,
    defense: 2000,
    level: 7,
  },
].map((c, i) => ({ ...c, id: 10 + i, desc: "" }));
const card = (id) => MON[id - 10];
const pool = [10, 11, 12, 13, 14],
  selected = [0, 4];
globalThis.document ??= {};
const { cardMark, cardMarkVersion, yesMarksFirst } =
  await import("./web/card-marks.js");
const { bossStatCurses, statOrder, deckStatsKey } =
  await import("./web/feedback-ui.js");
// Mods can add deck builder tabs and sorts (16ee6c59, Dec 12); the real key test, no mod parts here.
const { isModDeckKey } = await import("./web/mod-deck-builder.js");
const helpers = {
  matchesSearch: () => true,
  frameLevelName,
  deckStats,
  attributeOrder,
  state: { run: { artifacts: [] } },
  content: { artifactInfo: {} },
  deckSearches: {},
  cardMark,
  cardMarkVersion,
  yesMarksFirst,
  bossStatCurses,
  statOrder,
  deckStatsKey,
  isModDeckKey,
  modDeckFilter: () => null,
  modDeckSort: () => null,
};
const run = (tab, sort, deck = "Any") =>
  new Function(
    "card",
    "draftTab",
    "draftSort",
    "draftDeck",
    "pool",
    "selected",
    ...Object.keys(helpers),
    body,
  )(card, tab, sort, deck, pool, selected, ...Object.values(helpers));
// Default is frame (Normal, Effect, ..., Spell, Trap), then level, then name since v0.1.85 (was first-seen grouping).
assert.deepEqual(run("All", "Default"), [0, 3, 4, 1, 2]);
assert.deepEqual(run("Monster", "Default"), [0, 3, 4]);
assert.deepEqual(run("Spell", "Default"), [1]);
assert.deepEqual(run("All", "Default", "In"), [0, 4]);
assert.deepEqual(run("All", "Default", "Out"), [3, 1, 2]);
assert.deepEqual(run("Monster", "Default", "Out"), [3]);
// Deck first keeps the chosen sort inside each group.
assert.deepEqual(run("All", "Name", "First"), [4, 0, 1, 2, 3]);
assert.deepEqual(run("All", "Name"), [1, 4, 2, 0, 3]);
assert.deepEqual(run("All", "ATK"), [4, 0, 3, 1, 2]);
// Type sorts monsters by their Type (Beast before Dragon), not by frame (Discord 2026-11-15: sort by Type didn't work).
assert.deepEqual(run("All", "Type"), [0, 3, 4, 1, 2]);
assert.deepEqual(run("All", "Newest"), [4, 0, 3, 2, 1]);
assert.deepEqual(run("All", "Attribute"), [0, 3, 4, 1, 2]);
// Marked first (user, 2026-11-17): Yes cards first, No cards last, the chosen sort otherwise.
helpers.state.run.card_marks = { 14: 1, 10: -1 };
assert.deepEqual(run("All", "Name", "Marked"), [4, 1, 2, 3, 0]);
delete helpers.state.run.card_marks;
console.log("PASS mobile draft tabs + sorts");
