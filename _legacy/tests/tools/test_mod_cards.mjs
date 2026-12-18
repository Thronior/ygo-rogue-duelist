// A card mod from end to end (docs/modding/DESIGN.md step 2): the example mod docs/modding/examples/sky-sample is
// merged into the game's real files with the code the game uses (android/web/mod-merge.js), the real campaign runs on
// the result (mod_campaign_check.py), and the duel engine starts a duel with the new cards, including the ones whose
// effects are made from blocks.
//   runtime/ai/node.exe tools/tests/test_mod_cards.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  patchCampaign,
  patchContent,
  patchEngineData,
  patchScripts,
  normalizeCard,
  addToDeck,
} from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
import { MobileDuel } from "../../android/web/duel.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
function readFolder(dir) {
  const files = new Map();
  const walk = (d, prefix = "") => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name),
        rel = prefix + e.name;
      if (e.isDirectory()) walk(p, rel + "/");
      else files.set(rel, new Uint8Array(fs.readFileSync(p)));
    }
  };
  walk(dir);
  return files;
}

// Readable card fields become engine data.
const { card: spell, placement } = normalizeCard({
  id: 5,
  name: "X",
  type: "Spell Card",
  race: "Quick-Play",
  packs: ["A"],
});
assert.equal(spell.data.type, 0x10002);
assert.deepEqual(placement, { packs: ["A"] });
assert.equal(spell.packs, undefined);
assert.equal(
  normalizeCard({
    id: 6,
    name: "Y",
    type: "Fusion Monster",
    race: "Dragon",
    attribute: "DARK",
    level: 7,
    atk: 2500,
    def: 2000,
    effects: [{ acts: [] }],
  }).card.data.type,
  0x61,
);
assert.equal(
  normalizeCard({
    id: 7,
    name: "Z",
    type: "Effect Monster",
    race: "Dragon",
    attribute: "LIGHT",
    data: { type: 0x1021 },
  }).card.data.type,
  0x1021,
  "a mod may set engine data itself",
);
assert.throws(
  () =>
    normalizeCard({
      id: 8,
      name: "W",
      type: "Effect Monster",
      race: "Dragoon",
    }),
  /unknown Type/,
);
assert.equal(
  normalizeCard({
    id: 201000009,
    name: "T",
    type: "Token",
    race: "Machine",
    attribute: "LIGHT",
    level: 1,
    atk: 0,
    def: 0,
  }).card.data.type,
  0x4011,
  "a token is Monster + Normal + Token",
);
{
  // Tokens: duel data and the duel screen only, never the card pool, packs or the Collection.
  const tok = {
    id: "tok",
    manifest: { id: "tok", name: "Tok", version: "1" },
    trusted: false,
    files: new Map([
      [
        "cards/cards.json",
        new TextEncoder().encode(
          JSON.stringify({
            add: [
              {
                id: 201000009,
                name: "Mod Token",
                type: "Token",
                race: "Machine",
                attribute: "LIGHT",
                level: 1,
                packs: ["EN-LOB"],
              },
            ],
          }),
        ),
      ],
    ]),
  };
  const p = [],
    camp = patchCampaign(
      readJson(path.join(WEB, "campaign-files.json")),
      [tok],
      p,
    );
  assert.ok(
    !camp["data/custom-cards.json"].includes("201000009"),
    "a token is not in the card pool",
  );
  assert.ok(
    p.some((x) => /token 201000009/.test(x)),
    "a token in a pack is a problem",
  );
  const c = patchContent({ cards: [], tokenCards: [] }, [tok], []);
  assert.equal(c.cards.length, 0);
  assert.equal(
    c.tokenCards[0].id,
    201000009,
    "the duel screen knows the token",
  );
  assert.equal(
    patchEngineData({}, [tok])["201000009"].type,
    0x4011,
    "the duel engine knows the token",
  );
}
assert.throws(
  () =>
    normalizeCard({
      id: 200000005,
      name: "R",
      type: "Normal Monster",
      race: "Dragon",
    }),
  /randomized cards/,
  "randomized-card IDs are refused",
);
assert.equal(
  addToDeck("#created\n#main\n1\n2\n#extra\n9\n!side\n", 7, 2, "main"),
  "#created\n#main\n1\n2\n7\n7\n#extra\n9\n!side\n",
);

// The example mod, merged into the real campaign files.
const files = readFolder(path.join(ROOT, "docs/modding/examples/sky-sample"));
const info = await inspectMod(files);
assert.deepEqual(info.code, [], "the example mod has no code");
const mod = {
  id: info.manifest.id,
  manifest: info.manifest,
  trusted: false,
  files,
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-mod-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const IDS = [201100001, 201100002, 201100003];
const out = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    [
      "-B",
      path.join(ROOT, "tools/tests/mod_campaign_check.py"),
      dir,
      ...IDS.map(String),
    ],
    { encoding: "utf8", maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .pop(),
);
fs.rmSync(dir, { recursive: true, force: true });
assert.deepEqual(out.problems, []);
assert.deepEqual(
  Object.keys(out.cards).sort(),
  IDS.map(String),
  "every new card is in the campaign pool",
);
assert.equal(
  out.cards["201100001"].desc,
  "Draw 2 cards.",
  "a block card gets its text from its blocks",
);
assert.match(out.cards["201100002"].desc, /FLIP/);
assert.equal(
  out.kuriboh_atk,
  500,
  "a change to an existing card reaches the campaign",
);
assert.deepEqual(
  out.packs["EN-LOB"].rare,
  [201100001],
  "a card goes into an existing pack in its rarity",
);
assert.deepEqual(out.packs["EN-LOB"].rarities["201100001"], ["Rare"]);
assert.ok(
  out.packs["MOD-SKY"].common.includes(201100002) &&
    out.packs["MOD-SKY"].rare.includes(201100001),
);
assert.ok(
  out.starting_packs.includes("MOD-SKY"),
  "Yami Yugi starts with the new pack",
);
assert.equal(
  out.deck_copies["201100002"],
  2,
  "the card is in Tea Gardner's deck twice",
);
assert.ok(
  out.opened_ids.length >= 2,
  "opening the new pack gives the new cards",
);
assert.deepEqual(Object.keys(out.block_scripts).sort(), [
  "201100001",
  "201100002",
]);
for (const s of Object.values(out.block_scripts))
  assert.match(s, /Randomizer\.BuildReal/);

// The interface and the duel engine.
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set(IDS),
);
assert.ok(IDS.every((id) => content.cards.some((c) => c.id === id)));
assert.equal(content.cards.find((c) => c.id === 40640057).atk, 500);
assert.equal(
  content.cards.find((c) => c.id === 201100003).image,
  "assets/cards/201100003.jpg",
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
assert.equal(data["40640057"].attack, 500);
assert.equal(data["201100002"].type, 0x200021);
const generated = Object.fromEntries(
  Object.entries(out.block_scripts).map(([id, s]) => [`c${id}.lua`, s]),
);
const scripts = patchScripts(
  readJson(path.join(WEB, "scripts.json")),
  [mod],
  generated,
);
scripts["randomizer.lua"] ??= fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);
const engine = await new MobileDuel(content.cards).init([data, scripts]);
const deck = [
  ...Array(14).fill(201100001),
  ...Array(13).fill(201100002),
  ...Array(13).fill(201100003),
];
engine.start(deck, deck, 8000, 8000, 5, 4242, [], [], "", 5);
assert.deepEqual(
  engine.errors.map(String),
  [],
  "the new cards load in a duel without Lua errors",
);
console.log(
  "PASS mod cards: readable fields, block effects and text, packs, starting pack, decks, card changes, duel start",
);
