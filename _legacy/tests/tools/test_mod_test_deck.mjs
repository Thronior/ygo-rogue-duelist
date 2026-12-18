// The Maker's "Test in a duel" can put chosen cards in a Deck, to test cards that search (Dragunfire on Discord, Dec 10).
// mod-test-duel.js keeps them in the Deck (Extra Deck monsters in the Extra Deck) and makes up the rest with random
// Level 4 Normal Monsters; the hand and field setup still works as before.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const content = JSON.parse(
  fs.readFileSync(path.join(ROOT, "android/web/content.json"), "utf8"),
);
const cards = [...content.cards, ...(content.tokenCards || [])];
const BLUE = 89631139,
  KURIBOH = 40640057,
  UMBRAL = 2,
  FUSION = Number(cards.find((c) => Number(c.data?.type) & 0x40).id);

const s = testDuelSetup(
  {
    you: { hand: [KURIBOH], deck: [BLUE, BLUE, FUSION, UMBRAL] },
    opponent: { deck: [KURIBOH] },
  },
  cards,
  3,
);
const count = (list, id) => list.filter((x) => x === id).length;
assert.equal(
  count(s.you.deck.main, BLUE),
  2,
  "both chosen Blue-Eyes are in the Deck",
);
assert.equal(
  count(s.you.deck.main, KURIBOH),
  1,
  "the hand card is in the Deck too (the Lua moves it to the hand)",
);
assert.ok(
  s.you.deck.extra.includes(FUSION) && !s.you.deck.main.includes(FUSION),
  "a Fusion Monster goes to the Extra Deck",
);
assert.ok(!s.you.deck.main.includes(UMBRAL), "an unknown card is left out");
assert.equal(
  s.you.deck.main.length,
  1 + 2 + 38,
  "hand card + chosen cards + random monsters up to 40",
);
assert.equal(s.you.hand.length, 1, "the Deck cards are not put in the hand");
assert.ok(
  !/\b89631139\b/.test(
    s.lua
      .split("\n")
      .filter((l) => /hand\(|field|set\(/.test(l))
      .join("\n"),
  ),
  "the Deck cards are not moved by the setup Lua",
);
assert.equal(
  count(s.opponent.deck.main, KURIBOH),
  1,
  "the opponent Deck gets its chosen card",
);

const many = testDuelSetup({ you: { deck: Array(70).fill(BLUE) } }, cards, 3);
assert.equal(
  count(many.you.deck.main, BLUE),
  60,
  "at most 60 chosen Deck cards (30 before Dec 10's Deck choices)",
);
assert.equal(
  many.you.deck.main.length,
  60 + 10,
  "at least 10 random monsters stay",
);

const old = testDuelSetup({ you: { hand: [KURIBOH] } }, cards, 3);
assert.equal(
  old.you.deck.main.length,
  1 + 40,
  "a setup without Deck cards is unchanged: 40 random monsters",
);
console.log(
  "PASS mod test deck: chosen cards stay in the Deck (main and Extra), the rest is filled, old setups unchanged",
);
