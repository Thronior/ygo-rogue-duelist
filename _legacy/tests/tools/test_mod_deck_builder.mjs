// Maker smoke test for the deck builder (YGO Mod Maker/deck-rules.js): .ydk in and out, card lists, the game's deck
// rules, and that a Maker deck passes the game's own deck check (android/web/mod-deck-test-core.js) the same way.
import assert from "node:assert/strict";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const maker =
  process.env.MOD_MAKER_DIR || path.resolve(root, "..", "YGO Mod Maker");
if (!fs.existsSync(path.join(maker, "deck-rules.js"))) {
  console.log("mod deck builder: skipped (no Mod Maker at " + maker + ")");
  process.exit(0);
}
const R = await import(pathToFileURL(path.join(maker, "deck-rules.js")).href);
const core = await import(
  pathToFileURL(path.join(root, "android/web/mod-deck-test-core.js")).href
);

// .ydk round trip, BOM and CRLF.
const d = { main: [1, 2, 2, 3], extra: [9], side: [4] };
assert.deepEqual(R.parseYdk(R.writeYdk(d)), d);
assert.deepEqual(R.parseYdk("﻿#main\r\n46986414\r\n#extra\r\n!side\r\n"), {
  main: [46986414],
  extra: [],
  side: [],
});

// Card lists (the game's deck editor export) and plain .ydk text both read.
const byName = new Map([
  ["dark magician", 46986414],
  ["pot of greed", 55144522],
]);
const list = R.readDeckText(
  "MAIN DECK (4)\n3x Dark Magician [46986414]\n1x Pot of Greed\n2x Nothing Here\nEXTRA DECK (0)\nCHANGES\n3x Pot of Greed",
  byName,
);
assert.deepEqual(list.deck.main, [46986414, 46986414, 46986414, 55144522]);
assert.deepEqual(list.missing, ["Nothing Here"]);
assert.deepEqual(
  R.readDeckText("#main\n55144522\n", byName).deck.main,
  [55144522],
);
assert.deepEqual(
  R.readDeckText("55144522\n46986414", byName).deck.main,
  [55144522, 46986414],
);

// Rules: 40-60 Main, 15 Extra, 3 copies, Fusion Monsters in the Extra Deck only.
const isExtra = (id) => id >= 900,
  name = (id) => `#${id}`;
const fill = (n) =>
  Array.from({ length: n }, (_, i) => 100 + Math.floor(i / 3));
assert.deepEqual(
  R.deckIssues({ main: fill(40), extra: [900] }, { isExtra, name }),
  [],
);
const bad = R.deckIssues(
  { main: [...fill(38), 5, 5, 5, 5, 901], extra: [7, ...Array(15).fill(902)] },
  { isExtra, name },
);
for (const t of [
  "at most",
  "#5: 4 copies",
  "#901 is a Fusion Monster",
  "#7 is not a Fusion Monster",
  "The Extra Deck has 16",
])
  assert.ok(
    bad.some((x) => x.includes(t)),
    t + " in " + bad.join(" | "),
  );
assert.ok(
  R.deckIssues({ main: fill(39), extra: [] }).some((x) =>
    x.includes("at least 40"),
  ),
);
assert.ok(
  R.deckIssues({ main: fill(61), extra: [] }).some((x) =>
    x.includes("60 at most"),
  ),
);

// placeCard: Fusions go to the Extra Deck, 3 copies, full sections.
const deck = { main: [5, 5, 5], extra: [] };
assert.equal(R.placeCard(deck, 5, "main").error.includes("3 copies"), true);
assert.equal(R.placeCard(deck, 900, "main", { isExtra }).section, "extra");
assert.ok(R.placeCard(deck, 6, "extra", { isExtra }).error);
assert.ok(
  R.placeCard({ main: fill(60), extra: [] }, 1, "main").error.includes("full"),
);
assert.equal(R.cleanDeckName(" my/deck:*? 1 "), "mydeck 1");

// The game's check agrees on the counts (it does not know card types).
assert.deepEqual(core.deckProblems({ main: fill(40), extra: [] }, "X"), []);
assert.equal(
  core.deckProblems({ main: fill(39), extra: Array(16).fill(1) }, "X").length >=
    2,
  true,
);
console.log("mod deck builder OK");
