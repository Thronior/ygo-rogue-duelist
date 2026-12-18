// The Lua guide's examples (user, Dec 11: "add a guide to how to write lua script for cards and how to write lua script
// blocks for the effect maker that i could integrate"): the scripts in docs/modding/MODDING.md ("Writing Lua card
// scripts", "Writing a new effect block") are read from the guide and played in duels, so the guide keeps working.
//   runtime/ai/node.exe tools/tests/test_mod_lua_guide.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { patchContent, patchEngineData } from "../../android/web/mod-merge.js";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));

// The guide's Lua code blocks, by their first line; the Mod Maker's copy of the guide is the same text.
const guide = fs
  .readFileSync(path.join(ROOT, "docs/modding/MODDING.md"), "utf8")
  .replace(/\r\n/g, "\n");
assert.equal(
  fs
    .readFileSync(path.join(ROOT, "mod-maker/data/guide.md"), "utf8")
    .replace(/\r\n/g, "\n"),
  guide,
  "mod-maker/data/guide.md is MODDING.md",
);
const blocks = [...guide.matchAll(/```lua\n([\s\S]*?)```/g)].map((m) => m[1]);
const lua = (first) => {
  const b = blocks.find((b) => b.startsWith(first));
  assert.ok(b, `the guide has the "${first}" script`);
  return b;
};
const SCOUT = 201197001,
  MILL = 201197002,
  HARPIE = 76812113;
const scout = lua("--Gale Scout"),
  mill = lua("--Storm Mill");
// The block a modder sends is the same code their test card defines.
const sent = lua("--[[block");
assert.ok(
  mill.includes(
    sent
      .slice(sent.indexOf("Randomizer.Act.mill_both"))
      .trim()
      .replace(/^Randomizer\.Act\.mill_both=/, "")
      .split("\n")[0],
  ),
  "the test card holds the block that is sent",
);

const CARDS = [
  {
    id: SCOUT,
    name: "Gale Scout",
    type: "Effect Monster",
    race: "Winged Beast",
    attribute: "WIND",
    level: 4,
    atk: 1600,
    defense: 1000,
    desc: 'If this card is Normal Summoned: You can add 1 WIND monster with 1500 or less ATK from your Deck to your hand. You can only use this effect of "Gale Scout" once per turn.',
    strings: ["Add a WIND monster"],
  },
  {
    id: MILL,
    name: "Storm Mill",
    type: "Spell Card",
    race: "Normal",
    desc: 'Pay 500 LP; each player sends the top 3 cards of their Deck to the GY. You can only activate 1 "Storm Mill" per turn.',
  },
];
const mod = {
  id: "lua-guide",
  manifest: { id: "lua-guide", name: "Lua guide", version: "1" },
  trusted: true,
  files: new Map([["cards/cards.json", enc({ add: CARDS })]]),
};
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  [],
  new Set(CARDS.map((c) => c.id)),
);
const cards = [...content.cards, ...(content.tokenCards || [])];
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
const scripts = readJson(path.join(WEB, "scripts.json"));
scripts[`c${SCOUT}.lua`] = scout;
scripts[`c${MILL}.lua`] = mill;
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);

async function duel(you, play) {
  const s = testDuelSetup({ you, opponent: {} }, cards, 7);
  const e = await new MobileDuel(cards).init([data, scripts]);
  let state = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    7,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua,
    0,
  );
  e.replayRecord = null;
  const idle = () =>
    e.pending?.type === M.SELECT_IDLECMD && e.pending.player === 0;
  const step = (move) => {
    state = e.respond(move);
    for (let i = 0; i < 200 && !state.finished && !idle(); i++) {
      const p = e.pending;
      let m = e.auto();
      if (p?.type === M.SELECT_CARD && p.player === 0) {
        const h = p.selects.findIndex((c) => c.code === HARPIE);
        if (h >= 0) m = { type: R.SELECT_CARD, indicies: [h] };
      }
      state = e.respond(m);
    }
  };
  for (let i = 0; i < 200 && !idle(); i++) state = e.respond(e.auto());
  const out = play(e, step);
  out.errors = e.errors.map(String).filter((x) => !/^\d+$/.test(x));
  e.destroy();
  return out;
}
const count = (e, p, loc, code) =>
  e.query(p, loc).filter((c) => c?.code === code).length;

// Gale Scout: Normal Summon it; its trigger adds a Harpie Lady (WIND, 1300 ATK) from the Deck.
const scouted = await duel(
  { hand: [SCOUT], deck: [HARPIE, HARPIE] },
  (e, step) => {
    const before = count(e, 0, L.HAND, HARPIE),
      at = (e.pending.summons || []).findIndex((c) => c.code === SCOUT);
    assert.ok(at >= 0, "Gale Scout can be Normal Summoned");
    step({ type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: at });
    return {
      added: count(e, 0, L.HAND, HARPIE) - before,
      summoned: count(e, 0, L.MZONE, SCOUT),
    };
  },
);
assert.deepEqual(scouted.errors, []);
assert.equal(scouted.summoned, 1);
assert.equal(scouted.added, 1, "the trigger adds 1 Harpie Lady from the Deck");

// Storm Mill: the block mill_both, defined in the card's own script, with the game's lp cost and hopt limit.
const milled = await duel({ hand: [MILL, MILL] }, (e, step) => {
  const gy = (p) => e.query(p, L.GRAVE).filter(Boolean).length,
    before = [gy(0), gy(1)];
  const at = (e.pending.activates || []).findIndex((c) => c.code === MILL);
  assert.ok(at >= 0, "Storm Mill can be activated");
  step({ type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: at });
  return {
    mine: gy(0) - before[0],
    theirs: gy(1) - before[1],
    lp: e.query?.lp?.(0) ?? null,
    again: (e.pending?.activates || []).some((c) => c.code === MILL),
  };
});
assert.deepEqual(milled.errors, []);
assert.equal(milled.mine, 4, "3 from our Deck plus the used Storm Mill");
assert.equal(milled.theirs, 3, "3 from the opponent's Deck");
assert.equal(milled.again, false, 'only 1 "Storm Mill" per turn');
console.log(
  "PASS Lua guide: the card script example (Gale Scout) and the new block example (mill_both on Storm Mill) work in duels",
);
