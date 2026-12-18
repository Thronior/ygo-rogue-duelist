// Archetypes by name (user, Dec 11: "archetypes should work with names only", "it should also work with new archetypes").
// A mod card is in every archetype its name says, as real cards are ("Red-Eyes ..." is a "Red-Eyes" card); a name EDOPro
// does not have ("Shadow Knight") is the mod's own archetype, with a set code of its own, and card effects can keep to it.
//   runtime/ai/node.exe tools/tests/test_mod_archetype_names.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  patchContent,
  patchEngineData,
  patchScripts,
  normalizeCard,
  cardSetcodes,
  nameHas,
  archetypeCode,
  modArchetypes,
  withModArchetypes,
} from "../../android/web/mod-merge.js";
import { ARCHETYPES } from "../../android/web/archetype-names.js";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));

// The game's list and the Python one are the same rows (tools/archetype_names.py writes both).
assert.deepEqual(
  readJson(path.join(ROOT, "data/archetype-names.json")).archetypes,
  ARCHETYPES,
);

// Names as whole words.
assert.ok(nameHas("Red-Eyes Inferno Dragon", "Red-Eyes"));
assert.ok(nameHas("Harpie's Pet Phoenix", "Harpie"));
assert.ok(nameHas("Gem-Knight Zircon", "Gem-"));
assert.ok(!nameHas("Catapult Turtle", "Cat"));
assert.ok(!nameHas("Red-Eyes", "Red-Eyes Black"));

// EDOPro archetypes by name; a base archetype goes when its sub-archetype is there; names that say little do not count.
const RED_EYES = 0x3b,
  HERO = 0x8,
  ELEMENTAL_HERO = 0x3008;
assert.deepEqual(cardSetcodes({ name: "Red-Eyes Inferno Dragon" }), [RED_EYES]);
assert.deepEqual(cardSetcodes({ name: "Elemental HERO Storm Knight" }), [
  ELEMENTAL_HERO,
]);
assert.deepEqual(
  cardSetcodes({ name: "King of the Knight Angels" }),
  [],
  '"King", "Knight" and "Angel" are no archetypes by name alone',
);
assert.deepEqual(
  cardSetcodes({
    name: "Red-Eyes Pup",
    archetypes_by_name: false,
    archetypes: ["Harpie"],
  }),
  [archetypeCode("Harpie")],
  '"archetypes_by_name": false keeps the listed ones',
);
assert.deepEqual(
  cardSetcodes({ name: "Plain", archetypes: [HERO, "0x3b"] }),
  [HERO, RED_EYES],
  "set codes as numbers or hex text",
);
assert.equal(
  cardSetcodes({
    name: "Red-Eyes Elemental HERO Harpie Ninja Shark Gem-Lady",
    archetypes: [],
  }).length,
  4,
  "4 at most",
);

// New archetypes: the same code everywhere, never an EDOPro one.
const SK = archetypeCode("Shadow Knight");
assert.equal(archetypeCode(" shadow knight"), SK);
assert.ok(
  SK >= 0xa00 &&
    SK <= 0xfff &&
    !ARCHETYPES.some(([code]) => (code & 0xfff) === SK),
);
assert.equal(archetypeCode("Red-Eyes"), RED_EYES);

const CAPTAIN = 201198001,
  SQUIRE = 201198002,
  OTHER = 201198003,
  CELTIC = 91152256;
const CARDS = [
  // Keeps "Shadow Knight" cards: the setting names the mod's own archetype by its set code, as the Mod Maker saves it.
  {
    id: CAPTAIN,
    name: "Shadow Knight Captain",
    type: "Effect Monster",
    race: "Warrior",
    attribute: "DARK",
    level: 4,
    atk: 1800,
    defense: 1000,
    frame: "effect",
    archetypes: ["Shadow Knight"],
    effects: [
      {
        kind: "activated",
        acts: [
          {
            k: "destroy_all_except_sel",
            setcode: SK,
            filter: '"Shadow Knight" cards',
          },
        ],
      },
    ],
  },
  // In it by its name alone.
  {
    id: SQUIRE,
    name: "Shadow Knight Squire",
    type: "Normal Monster",
    race: "Warrior",
    attribute: "DARK",
    level: 4,
    atk: 2000,
    defense: 1200,
    frame: "normal",
  },
  {
    id: OTHER,
    name: "Red-Eyes Test Whelp",
    type: "Normal Monster",
    race: "Dragon",
    attribute: "DARK",
    level: 4,
    atk: 1900,
    defense: 1000,
    frame: "normal",
  },
];
const mod = {
  id: "test-archetypes",
  manifest: { id: "test-archetypes", name: "Test", version: "1" },
  trusted: false,
  files: new Map([["cards/cards.json", enc({ add: CARDS })]]),
};
assert.deepEqual(modArchetypes([mod]), [[SK, "Shadow Knight"]]);
assert.deepEqual(
  normalizeCard(CARDS[1], modArchetypes([mod])).card.data.setcodes,
  [SK],
);
// A list at the top of cards/cards.json makes one without any card picking it.
const listed = {
  ...mod,
  files: new Map([
    [
      "cards/cards.json",
      enc({
        archetypes: ["Moon Pirate"],
        add: [
          {
            id: 201198009,
            name: "Moon Pirate Deckhand",
            type: "Normal Monster",
            race: "Warrior",
            attribute: "DARK",
            level: 3,
          },
        ],
      }),
    ],
  ]),
};
assert.deepEqual(
  normalizeCard(
    { id: 1, name: "Moon Pirate Deckhand", type: "Normal Monster" },
    modArchetypes([listed]),
  ).card.data.setcodes,
  [archetypeCode("Moon Pirate")],
);

// The game's archetype list gains them, so relic blocks ("set:Shadow Knight") and texts know them by name.
const list = withModArchetypes(
  readJson(path.join(ROOT, "data/archetypes.json")).archetypes,
  [mod],
);
const sk = list.find((a) => a.name === "Shadow Knight");
assert.deepEqual(
  sk && {
    setcode: sk.setcode,
    monsters: sk.monsters,
    name_changer: sk.name_changer,
  },
  { setcode: SK, monsters: 2, name_changer: false },
);
assert.equal(
  list.filter((a) => a.setcode === RED_EYES).length,
  1,
  '"Red-Eyes" was there already',
);

// In a duel: the Captain destroys every card except "Shadow Knight" cards; the Squire is one by its name.
const scriptOf = (card) =>
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    [
      "-B",
      "-c",
      'import json,sys;sys.path.insert(0,".");sys.path.insert(0,"game");import randomizer as r;c=json.loads(sys.argv[1]);print(r.card_script(dict(name=c["name"],slot="m_main",frame="effect",effects=c["effects"])))',
      JSON.stringify(card),
    ],
    { cwd: ROOT, encoding: "utf8" },
  );
const generated = { [`c${CAPTAIN}.lua`]: scriptOf(CARDS[0]) };
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  [],
  new Set(CARDS.map((c) => c.id)),
);
assert.ok(
  content.archetypes.some((a) => a.name === "Shadow Knight"),
  "content.archetypes names it too",
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
assert.deepEqual(
  [data[CAPTAIN].setcodes, data[SQUIRE].setcodes, data[OTHER].setcodes],
  [[SK], [SK], [RED_EYES]],
);
const scripts = patchScripts(
  readJson(path.join(WEB, "scripts.json")),
  [mod],
  generated,
);
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);

async function play(seed) {
  const e = await new MobileDuel(content.cards).init([data, scripts]);
  const deck = Array.from(
    { length: 40 },
    (_, i) => [CAPTAIN, SQUIRE, OTHER, CELTIC][i % 4],
  );
  let state = e.start(
    deck,
    Array(40).fill(CELTIC),
    8000,
    8000,
    5,
    seed,
    [],
    [],
    "",
    5,
  );
  e.replayRecord = null;
  assert.deepEqual(
    e.errors.map(String),
    [],
    "the cards load without Lua errors",
  );
  const field = (p) =>
    [...e.query(p, L.MZONE), ...e.query(p, L.SZONE)]
      .filter((c) => c && c.code)
      .map((c) => c.code);
  // Our turns: summon the Squire, the Whelp, then the Captain, never attack; once all three are out and the opponent has
  // a card, activate the Captain.
  for (let i = 0; i < 4000 && !state.finished; i++) {
    const p = e.pending,
      mine = field(0);
    let move = e.auto();
    if (p?.type === M.SELECT_IDLECMD && p.player === 0) {
      const at = (p.activates || []).findIndex((c) => c.code === CAPTAIN);
      if (
        at >= 0 &&
        field(1).length &&
        mine.includes(SQUIRE) &&
        mine.includes(OTHER)
      ) {
        state = e.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_ACTIVATE,
          index: at,
        });
        for (
          let j = 0;
          j < 200 &&
          !state.finished &&
          !(e.pending?.type === M.SELECT_IDLECMD && e.pending.player === 0);
          j++
        )
          state = e.respond(e.auto());
        return {
          before: mine,
          mine: field(0),
          theirs: field(1),
          errors: e.errors.map(String),
        };
      }
      const want = [SQUIRE, OTHER, CAPTAIN].find((c) => !mine.includes(c)),
        s = (p.summons || []).findIndex((c) => c.code === want);
      move =
        s >= 0
          ? { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: s }
          : { type: R.SELECT_IDLECMD, action: I.TO_EP };
    }
    state = e.respond(move);
  }
  return null;
}
let out = null;
for (const seed of [21, 22, 23, 24, 25, 26, 27, 28]) {
  out = await play(seed);
  if (out) break;
}
assert.ok(
  out,
  "the Captain's effect is offered with the Squire and the Whelp beside it",
);
assert.deepEqual(out.errors, []);
assert.deepEqual(out.theirs, [], "the opponent's cards are destroyed");
assert.deepEqual(
  out.mine.sort(),
  out.before.filter((c) => c === CAPTAIN || c === SQUIRE).sort(),
  'only "Shadow Knight" cards stay, the Squire by its name',
);
console.log(
  'PASS archetypes by name: EDOPro names and a mod\'s own "Shadow Knight", in engine data, the archetype list and a duel',
);
