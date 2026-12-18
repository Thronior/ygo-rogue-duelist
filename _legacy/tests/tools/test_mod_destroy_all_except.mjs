// The "destroy all cards on the field, except {filter}" block (randomizer.lua destroy_all_except_sel) on a mod's card.
// Puddin' on Discord (Dec 11): a Demise, King of Armageddon made in the Mod Maker never activated. The Maker's block has
// no "except" setting, and an empty one kept every card, so there was never anything to destroy. Now an empty filter
// destroys all other cards on the field (the monster itself stays), and a filter still keeps what it names.
//   runtime/ai/node.exe tools/tests/test_mod_destroy_all_except.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  patchContent,
  patchEngineData,
  patchScripts,
} from "../../android/web/mod-merge.js";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const CELTIC = 91152256; // Celtic Guardian, a Level 4 Normal Monster
const DEMISE = 201199001,
  KEEPER = 201199002;
const monster = (id, name, acts) => ({
  id,
  name,
  type: "Effect Monster",
  race: "Fiend",
  attribute: "DARK",
  level: 4,
  atk: 2400,
  defense: 2000,
  frame: "effect",
  effects: [{ kind: "activated", acts }],
});
const CARDS = [
  monster(DEMISE, "Test Armageddon", [{ k: "destroy_all_except_sel" }]),
  monster(KEEPER, "Test Spell Keeper", [
    { k: "destroy_all_except_sel", kind: "spell", filter: "Spell Cards" },
  ]),
];
const mod = {
  id: "test-demise",
  manifest: { id: "test-demise", name: "Test", version: "1" },
  trusted: false,
  files: new Map([
    [
      "cards/cards.json",
      new TextEncoder().encode(JSON.stringify({ add: CARDS })),
    ],
  ]),
};
// The scripts the game writes for block cards (randomizer.py card_script, as mod_hooks does).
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
const generated = Object.fromEntries(
  CARDS.map((c) => [`c${c.id}.lua`, scriptOf(c)]),
);
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  [],
  new Set(CARDS.map((c) => c.id)),
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
const scripts = patchScripts(
  readJson(path.join(WEB, "scripts.json")),
  [mod],
  generated,
);
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);

// Plays until our idle with the card on our field, its effect offered and the opponent holding cards on the field; then
// activates it. Returns what is on the field after it resolves (null: never offered).
async function play(id, seed) {
  const e = await new MobileDuel(content.cards).init([data, scripts]);
  // The deck is not shuffled: the test card and Celtic Guardian take turns, so both are drawn.
  let state = e.start(
    Array.from({ length: 40 }, (_, i) => (i % 2 ? id : CELTIC)),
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
  let offered = false;
  for (let i = 0; i < 3000 && !state.finished; i++) {
    const p = e.pending;
    if (p?.type === M.SELECT_IDLECMD && p.player === 0 && field(1).length) {
      const at = (p.activates || []).findIndex((c) => c.code === id);
      if (at >= 0) {
        offered = true;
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
          mine: field(0),
          theirs: field(1),
          errors: e.errors.map(String),
        };
      }
    }
    // Our own turn plays by the CPU, but never activates the test card (we do, once the opponent has a card out).
    let move = e.auto();
    if (
      p?.type === M.SELECT_IDLECMD &&
      p.player === 0 &&
      move?.action === I.SELECT_ACTIVATE &&
      p.activates?.[move.index]?.code === id
    )
      move = { type: R.SELECT_IDLECMD, action: I.TO_EP };
    state = e.respond(move);
  }
  return offered ? {} : null;
}

let demise = null;
for (const seed of [11, 12, 13, 14, 15]) {
  demise = await play(DEMISE, seed);
  if (demise) break;
}
assert.ok(demise, 'the effect with no "except" filter can be activated');
assert.deepEqual(demise.errors, []);
assert.deepEqual(demise.theirs, [], "every card of the opponent is destroyed");
assert.deepEqual(
  demise.mine,
  [DEMISE],
  "our other cards are destroyed, the monster itself stays",
);

let keeper = null;
for (const seed of [11, 12, 13, 14, 15]) {
  keeper = await play(KEEPER, seed);
  if (keeper) break;
}
assert.ok(keeper, "the effect with a filter can be activated");
assert.deepEqual(keeper.errors, []);
// With a filter the block reads as before: "all cards ... except Spell Cards", the monster itself included.
assert.deepEqual(
  [keeper.theirs, keeper.mine],
  [[], []],
  '"except Spell Cards" destroys every monster, as before',
);
console.log(
  "PASS destroy all cards except: an empty filter destroys all other cards (Demise), a filter works as before",
);
