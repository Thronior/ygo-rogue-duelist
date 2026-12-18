// Easy mode run cards (user, 2026-12-12): a won Easy run gets its own bright pink frame with free flower icons (Microsoft
// Fluent Emoji, MIT) instead of Level 0's
// green, and the word "Easy" in its title is drawn bold, one rainbow colour per letter, with a dark outline. A lost Easy run keeps the stone of every lost run.
import assert from "node:assert/strict";
import fs from "node:fs";
import { runCardData } from "./web/run-card.js";
import {
  hasEasyClear,
  hasReliclessClear,
} from "./web/difficulty-preference.js";

const content = JSON.parse(
  fs.readFileSync(new URL("./web/content.json", import.meta.url), "utf8"),
);
const cards = new Map(content.cards.map((c) => [c.id, c]));
const deps = {
  content,
  card: (id) => cards.get(Number(id)),
  cardImage: (id) => `assets/cards/${id}.jpg`,
  relicImage: (art) => `assets/relics/${art}`,
  finalChallengeName: () => "",
};
const character = content.characters[1];

const won = runCardData(
  {
    stage: "complete",
    easy: true,
    character: 1,
    challenge_level: 0,
    round: 9,
    stats: { damage_taken: 100 },
  },
  { ...deps, character },
);
assert.equal(won.easy, true);
assert.equal(won.variant, null);
assert.equal(won.title, "EASY RUN CLEARED");
const flawless = runCardData(
  {
    stage: "complete",
    easy: true,
    character: 1,
    challenge_level: 0,
    round: 9,
    stats: { damage_taken: 0 },
  },
  { ...deps, character },
);
assert.equal(
  flawless.variant,
  "flawless",
  "a flawless Easy run keeps the flawless frame",
);
const normal = runCardData(
  {
    stage: "complete",
    character: 1,
    challenge_level: 0,
    round: 9,
    stats: { damage_taken: 100 },
  },
  { ...deps, character },
);
assert.equal(normal.easy, false);

const src = fs.readFileSync(
  new URL("./web/run-card.js", import.meta.url),
  "utf8",
);
assert.match(
  src,
  /\n easy:\{frame:[^\n]*flair:'flowers'/,
  "SPECIAL has a flowered easy frame",
);
assert.match(
  src,
  /if\(t\.flair==='flowers'\)\{blossoms\(ctx,f,rand,tex\.flowers/,
  "the frame band gets the flower icons",
);
assert.deepEqual(
  won.textures.flowers,
  ["assets/ui/flower-cherry-blossom.svg", "assets/ui/flower-blossom.svg"],
  "a won Easy card loads the icons",
);
assert.deepEqual(flawless.textures.flowers, [], "other cards never load them");
assert.deepEqual(normal.textures.flowers, []);
for (const f of [
  "flower-cherry-blossom.svg",
  "flower-blossom.svg",
  "FLUENT-EMOJI-LICENSE.txt",
])
  assert.ok(fs.existsSync(new URL(`../assets/ui/${f}`, import.meta.url)), f);
assert.match(
  fs.readFileSync(new URL("../assets/CREDITS.md", import.meta.url), "utf8"),
  /Microsoft Fluent Emoji/,
  "the icons are credited",
);
assert.match(
  src,
  /winStyle\(d\.challengeLevel,d\.variant\|\|\(d\.easy\?'easy':null\)\)/,
  "won Easy runs use the easy frame",
);
assert.match(
  src,
  /if\(d\.won&&d\.easy&&!d\.variant\)rainbowWord\(/,
  'won Easy titles draw "Easy" in rainbow',
);
assert.match(src, /p\[1\]\?'bold':'normal'/, "the rainbow word is bold");
// The flower badge on the character select portrait: a won Easy run of that character, any loop; never a lost one.
const profile = {
  run_history: [
    {
      character: 1,
      easy: true,
      result: "complete",
      round: 9,
      challenge_level: 0,
    },
    { character: 2, easy: true, result: "gameover", round: 5 },
    { character: 3, result: "complete", round: 9, challenge_level: 2 },
    { character: 4, challenge_level: -1, result: "complete", round: 9 },
  ],
};
assert.equal(hasEasyClear(profile, 1), true);
assert.equal(hasEasyClear(profile, "1"), true);
assert.equal(hasEasyClear(profile, 2), false, "a lost Easy run has no flower");
assert.equal(hasEasyClear(profile, 3), false, "a normal clear has no flower");
assert.equal(hasEasyClear(profile, 4), false);
assert.equal(hasReliclessClear(profile, 4), true);
assert.equal(hasEasyClear({}, 1), false);
const ui = fs.readFileSync(new URL("./web/mobile.js", import.meta.url), "utf8"),
  css = fs.readFileSync(new URL("./web/mobile.css", import.meta.url), "utf8");
assert.match(
  ui,
  /hasEasyClear\(state\.profile,i\)\?'<i class="easy-clear-flower"/,
  "portraits show the flower",
);
assert.match(
  css,
  /\.easy-clear-flower\{[^}]*flower-cherry-blossom\.svg/,
  "the flower is the Fluent cherry blossom",
);
assert.match(
  css,
  /\.easy-clear-flower\{left:3%;/,
  "the flower sits top left, the Level -1 star top right",
);
assert.match(
  css,
  /\.relicless-clear-star,\.character-select-page \.portrait \.easy-clear-flower\{[^}]*width:14%;min-width:8px;max-width:16px;[^}]*aspect-ratio:1/,
  "both badges scale with the portrait",
);
assert.match(
  css,
  /\.relicless-clear-star\{right:3%;background:[^}]*url\("data:image\/svg\+xml/,
  "the star is an image so it can scale",
);
console.log("easy run card: ok");
