import assert from "node:assert/strict";
import {
  cardRecord,
  groupCards,
  localArt,
  archetypeNames,
  duelProjection,
  formatSnapshot,
} from "./web/dual-screen-model.js";
import {
  deckMinimum,
  deckMaximum,
  extraMaximum,
  cardLimit,
} from "./web/deck-minimum.js";

const card = (id, name, type = 1, code = 0) => ({
  id,
  name,
  type: "Effect Monster",
  desc: "Printed effect",
  level: 4,
  atk: 1700,
  defense: 1000,
  race: "Dragon",
  attribute: "LIGHT",
  data: { type, setcodes: [code] },
});
const a = card(1, "Fixture Dragon", 1, 221),
  fusion = card(2, "Fixture Fusion", 0x41, 221);
const hidden = card(99, "HIDDEN-Opponent-Secret"),
  printed = card(3, "Visible opponent");
const catalog = [
  [221, "Fixture archetype"],
  [0x10dd, "Sub-archetype"],
];
assert.deepEqual(archetypeNames(a, catalog), ["Fixture archetype"]);
assert.deepEqual(archetypeNames(card(8, "Fixture sub", 1, 0x10dd), catalog), [
  "Fixture archetype",
  "Sub-archetype",
]);
assert.equal(localArt("assets/cards/1.jpg"), "/assets/cards/1.jpg");
for (const bad of [
  "https://other.example/assets/cards/1.jpg",
  "//other.example/assets/cards/1.jpg",
  "assets/../../private.jpg",
  "assets/a.svg",
  "assets/a%2f..jpg",
  "blob:foo",
])
  assert.equal(localArt(bad), "");
const modified = cardRecord(a, {
  stats: [3400, 2900],
  art: "assets/cards/1.jpg",
  names: ["Fixture archetype"],
  limit: 3,
});
const other = cardRecord(a, { stats: [3600, 2900], limit: 3 });
const extra = cardRecord(fusion);
assert.equal(modified.atk, 3400);
assert.equal(extra.extra, true);
for (const type of [0x2041, 0x800001, 0x4000001])
  assert.equal(cardRecord(card(7, "Extra", type)).extra, true);
assert.deepEqual(
  groupCards([modified, modified, other, extra, null]).map((x) => x.count),
  [2, 1, 1],
);
const run = {
  round: 3,
  loop: 0,
  artifacts: [],
  deck_rules: { min: 30, max: 60, extra: 15, copies: 2, cards: { 2: 1 } },
};
assert.equal(deckMinimum(run, {}), 30);
assert.equal(deckMaximum(run, {}), 60);
assert.equal(extraMaximum(run), 15);
assert.equal(cardLimit(run, a), 2);
assert.equal(cardLimit(run, fusion), 1);
const frame = (code, position = 1) => ({
  code,
  position,
  attack: 1700,
  defense: 1000,
  level: 4,
});
const snapshot = {
  players: [
    {
      hand: [frame(1, 8)],
      monsters: [frame(1)],
      spells: [],
      grave: [frame(2, 8)],
      deck: [frame(99)],
    },
    {
      hand: [frame(99)],
      monsters: [frame(3), frame(99, 8)],
      spells: [frame(99, 8)],
      grave: [frame(3, 8)],
      deck: [frame(99)],
      extra: [frame(99)],
    },
  ],
  lp: [7800, 4000],
  turn: 2,
  player: 0,
  phase: 4,
};
const lookup = new Map([a, fusion, hidden, printed].map((x) => [x.id, x]));
const describe = (id, live) => cardRecord(lookup.get(id), { live });
const duel = duelProjection(snapshot, {
  describe,
  selected: null,
  logs: ["Opponent attacked", "Turn 2 · You"],
  phase: "MAIN PHASE",
  identity: "fixture",
});
assert.equal(duel.enemyField.length, 1);
assert.equal(duel.enemyFacedown, 2);
assert.equal(duel.enemyGrave.length, 1);
assert.equal(duel.hand.length, 1);
assert.equal(duel.duelLog[0].text, "Turn 2 · You");
assert.ok(!JSON.stringify(duel).includes("HIDDEN-Opponent-Secret"));
assert.equal(
  duelProjection({ ...snapshot, tag: { pvp: true } }, { describe }),
  null,
);
const text = formatSnapshot({
  screen: "draft",
  character: "Fixture",
  minimum: 30,
  maximum: 60,
  extraLimit: 15,
  copyRules: "Maximum two copies.",
  deck: [modified, extra],
  inventory: groupCards([modified, modified, other, extra]),
  offers: [{ ...modified, price: 14, currency: "coins", affordable: true }],
  relics: [{ name: "Relic", text: "Real effect" }],
});
assert.match(text, /Main Deck: 30–60/);
assert.match(text, /Extra Deck/);
assert.match(text, /×2/);
assert.match(text, /Copy limit 3/);
assert.match(text, /Owned card inventory \(totals, not additions\)/);
assert.match(text, /Cost 14 coins/);
assert.ok(
  !formatSnapshot({
    ...duel,
    screen: "duel",
    privateToken: "do-not-export",
  }).includes("do-not-export"),
);
const large = Array.from({ length: 500 }, (_, i) =>
  cardRecord(card(i + 10, "Card " + i)),
);
const exported = formatSnapshot({ screen: "draft", inventory: large });
assert.equal((exported.match(/Card \d+ \|/g) || []).length, 500);
console.log(
  "PASS: copy counts, modified copies, archetype/sub-archetype membership, campaign limits, hidden opponent filtering, local art allowlist, large snapshot export.",
);
