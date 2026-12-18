// The Mod Maker's deck test (deck builder "Test against…", user 2026-12-09): the game runs CPU-against-CPU duels between
// the mod's deck and a game deck (mod-deck-test.js on the page, mod-deck-test-worker.js off it) with the mod's cards and
// cpu.json hints merged in. This checks the shared duel loop (mod-deck-test-core.js) headless, with a mod deck that holds
// a hinted card, against a real game deck, and the deck rules it reports.
//   runtime/ai/node.exe tools/tests/test_mod_deck_test.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { patchEngineData } from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
import { MobileDuel } from "../../android/web/duel.js";
import { shuffleCPUDeck } from "../../android/web/cpu-deck-model.js";
import {
  playDeckTest,
  deckProblems,
  summarize,
} from "../../android/web/mod-deck-test-core.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(WEB, f), "utf8"));
const content = readJson("content.json"),
  campaign = readJson("campaign-files.json");
const cards = [...content.cards, ...(content.tokenCards || [])],
  byId = new Map(cards.map((c) => [c.id, c]));
const ydk = (text) => {
  const d = { main: [], extra: [] };
  let part = "main";
  for (const l of text.split(/\r?\n/).map((s) => s.trim())) {
    if (l === "#main") part = "main";
    else if (l === "#extra") part = "extra";
    else if (l === "!side") part = null;
    else if (part && /^\d+$/.test(l))
      d[byId.get(Number(l))?.data?.type & 0x40 ? "extra" : part].push(
        Number(l),
      );
  }
  return d;
};
const index = JSON.parse(campaign["data/decks/index.json"]),
  gameDeck = ydk(campaign[`data/decks/${index["opponent-22-tier-1"]}.ydk`]);

// Deck rules the builder and the test report.
assert.deepEqual(
  deckProblems({ main: Array(40).fill(1), extra: [] }).filter(
    (p) => !/copies/.test(p),
  ),
  [],
);
assert.match(
  deckProblems({ main: Array(39).fill(1) }, "Mine")[0],
  /Mine has 39 Main Deck cards \(40 to 60\)/,
);
assert.ok(
  deckProblems({ main: Array(40).fill(1), extra: Array(16).fill(2) }).some(
    (p) => /16 Extra Deck cards/.test(p),
  ),
);
assert.ok(
  deckProblems({ main: [5, 5, 5, 5, ...Array(36).fill(6)] }).some((p) =>
    /4 copies of card 5/.test(p),
  ),
);
assert.deepEqual(
  summarize([
    { result: "win", turns: 6 },
    { result: "loss", turns: 8 },
    { result: "draw", turns: 80, capped: true },
    { result: "failed", error: "x", turns: 0 },
  ]),
  {
    games: 4,
    wins: 1,
    losses: 1,
    draws: 1,
    failed: 1,
    capped: 1,
    winRate: 0.5,
    averageTurns: 94 / 3,
    errors: ["x"],
  },
);

// A mod deck: the game deck with Pot of Greed hinted "never" (a changed game card's hint), against the game deck.
const enc = new TextEncoder(),
  files = new Map([
    [
      "mod.json",
      enc.encode(
        JSON.stringify({
          format: 1,
          id: "deck-test",
          name: "Deck test",
          version: "1.0.0",
          author: "t",
        }),
      ),
    ],
    [
      "cpu.json",
      enc.encode(
        JSON.stringify({ cards: { 55144522: { activate: "never" } } }),
      ),
    ],
  ]);
const info = await inspectMod(files),
  mod = { id: "deck-test", manifest: info.manifest, trusted: false, files };
const data = patchEngineData(readJson("engine-data.json"), [mod]),
  scripts = readJson("scripts.json");
assert.equal(data[55144522].cpu.activate, "never");
const engine = await new MobileDuel(cards).init([data, scripts]);
const deck = {
  main: [...gameDeck.main.slice(0, 37), 55144522, 55144522, 55144522],
  extra: gameDeck.extra,
};
let seen = 0;
const summary = playDeckTest(
  engine,
  shuffleCPUDeck,
  { deck, opponent: gameDeck, games: 4, seed: 99, maxTurns: 40 },
  () => seen++,
);
assert.equal(seen, 4);
assert.equal(summary.games, 4);
assert.equal(summary.failed, 0, `no duel failed: ${summary.errors.join("; ")}`);
assert.equal(summary.wins + summary.losses + summary.draws, 4);
assert.ok(
  summary.averageTurns > 1 && summary.averageTurns <= 41,
  `average turns ${summary.averageTurns}`,
);
assert.ok(summary.winRate >= 0 && summary.winRate <= 1);
console.log(
  `mod deck test OK (${summary.wins}-${summary.losses}-${summary.draws}, ${summary.averageTurns.toFixed(1)} turns)`,
);
