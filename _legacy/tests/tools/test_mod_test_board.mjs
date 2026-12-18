// Mod Maker test duels, Dec 10 (user: "allow players to create a board state for testing custom cards and relics";
// "also allow players to decide what the deck should be"): monsters in Defense Position or Set, face-up Spells/Traps,
// the GY and banished cards (mod-test-duel.js), and each Deck random (default), only the placed cards, or a whole deck.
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
  ELF = 15025844,
  MIRROR = 44095762,
  REBORN = 83764718,
  DM = 46986414;
const FUSION = Number(cards.find((c) => Number(c.data?.type) & 0x40).id),
  TOKEN = Number(cards.find((c) => Number(c.data?.type) & 0x4000)?.id);
const count = (list, id) => list.filter((x) => x === id).length;

const s = testDuelSetup(
  {
    you: {
      monsters_def: [ELF],
      monsters_set: [KURIBOH],
      spells_up: [MIRROR],
      gy: [BLUE, FUSION],
      banished: [DM],
    },
    opponent: { monsters_set: [TOKEN] },
  },
  cards,
  5,
);
for (const id of [ELF, KURIBOH, MIRROR, BLUE, DM])
  assert.ok(
    count(s.you.deck.main, id) >= 1,
    `placed card ${id} is in the Deck for the set-up Lua to move`,
  );
assert.ok(
  s.you.deck.extra.includes(FUSION),
  "an Extra Deck monster for the GY starts in the Extra Deck",
);
assert.match(
  s.lua,
  new RegExp(`monster\\(0,${ELF},POS_FACEUP_DEFENSE\\)`),
  "face-up Defense Position",
);
assert.match(
  s.lua,
  new RegExp(`monster\\(0,${KURIBOH},POS_FACEDOWN_DEFENSE\\)`),
  "Set monster",
);
assert.match(
  s.lua,
  new RegExp(`backrow\\(0,${MIRROR},POS_FACEUP\\)`),
  "face-up Trap",
);
assert.match(s.lua, new RegExp(`grave\\(0,${BLUE}\\)`), "to the GY");
assert.match(
  s.lua,
  new RegExp(`grave\\(0,${FUSION}\\)`),
  "a Fusion Monster to the GY",
);
assert.match(s.lua, new RegExp(`banish\\(0,${DM}\\)`), "banished");
if (TOKEN)
  assert.ok(
    !s.lua.includes(`(1,${TOKEN},POS_FACEDOWN_DEFENSE)`),
    "a token is never Set",
  );
assert.equal(
  s.you.deck.main.length,
  5 + 40,
  "placed cards + 40 random monsters by default",
);

const only = testDuelSetup(
  { you: { hand: [DM], deck: [REBORN], deck_mode: "only" } },
  cards,
  5,
);
assert.deepEqual(
  [...only.you.deck.main].sort(),
  [DM, REBORN].sort(),
  '"only": no random monsters',
);

const full = testDuelSetup(
  {
    you: {
      hand: [DM],
      deck_full: { main: [BLUE, BLUE, KURIBOH, FUSION], extra: [] },
    },
  },
  cards,
  5,
);
assert.equal(count(full.you.deck.main, BLUE), 2, "a whole deck: its cards");
assert.ok(
  full.you.deck.extra.includes(FUSION) && !full.you.deck.main.includes(FUSION),
  "its Extra Deck monsters go to the Extra Deck",
);
assert.equal(
  full.you.deck.main.length,
  1 + 3,
  "placed card + the deck, no random monsters",
);
assert.match(
  full.lua,
  new RegExp(`hand\\(0,${DM}\\)`),
  "placed cards still move",
);

const old = testDuelSetup(
  { you: { hand: [KURIBOH], monsters: [BLUE], spells: [REBORN] } },
  cards,
  3,
);
assert.match(
  old.lua,
  new RegExp(`monster\\(0,${BLUE},POS_FACEUP_ATTACK\\)`),
  "old setups: monsters still face-up Attack Position",
);
assert.match(
  old.lua,
  new RegExp(`backrow\\(0,${REBORN},POS_FACEDOWN\\)`),
  "old setups: Spells still Set",
);
console.log(
  'PASS mod test board: Defense/Set monsters, face-up Spells/Traps, GY, banished, Deck "only" and whole decks',
);
