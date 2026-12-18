// Summon procedures from relic blocks (DwayneHardt on Discord, Dec 10: "a relic much like the blue eyes radiance relic
// with the blocks"): Blue-Eyes Radiance rebuilt from blocks (mod_relic_blocks.py summon_procedure_ignoring, cost_send,
// it_unaffected) in real duels, set up like the Mod Maker's "Test in a duel" (turn 3, our Main Phase 1).
//   runtime/ai/node.exe tools/tests/test_mod_relic_procedure.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const content = readJson(path.join(WEB, "content.json")),
  cards = [...content.cards, ...(content.tokenCards || [])];
const resources = [
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
];
const BEWD = 89631139,
  SHINING = 53347303,
  HOLE = 53129443;

const RADIANCE = {
  when: {
    k: "summon_procedure_ignoring",
    card: "Blue-Eyes Shining Dragon",
    from: "hand_deck",
  },
  if: [
    { k: "once_per_turn" },
    {
      k: "cost_send",
      n: 3,
      card: "Blue-Eyes White Dragon",
      from_field: "hand_field",
    },
  ],
  do: [{ k: "it_unaffected" }],
};
const py = (effects) =>
  JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      [
        "-B",
        "-c",
        'import json,sys;sys.path.insert(0,".");sys.path.insert(0,"game");import mod_relic_blocks as m;e=json.loads(sys.argv[1]);m.check(e);print(json.dumps(dict(lua=m.lua(e),text=m.text(e))))',
        JSON.stringify(effects),
      ],
      { cwd: ROOT, encoding: "utf8" },
    )
      .trim()
      .split("\n")
      .pop(),
  );

const radiance = py([RADIANCE]);
assert.equal(
  radiance.text,
  'Once per turn: You can send 3 "Blue-Eyes White Dragon" from your hand and/or field to the GY; Special Summon 1 "Blue-Eyes Shining Dragon" from your hand or Deck, ignoring its Summoning conditions. It is unaffected by other card effects until the end of your opponent\'s next turn.',
);

// Plays turn 3 for us: Special Summon Shining Dragon by the relic (if offered), then activate Dark Hole (if in hand).
async function duel(effects, you) {
  const s = testDuelSetup({ you, opponent: {} }, cards, 5);
  const e = await new MobileDuel(cards).init(resources);
  let state = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    5,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua + "\n" + (effects ? py(effects).lua : ""),
    0,
  );
  e.replayRecord = null;
  const idle = () =>
    e.pending?.type === M.SELECT_IDLECMD && e.pending.player === 0;
  const until = (ok) => {
    for (let i = 0; i < 400 && !state.finished && !ok(); i++)
      state = e.respond(e.auto());
  };
  until(idle);
  const offered = (e.pending.special_summons || []).findIndex(
    (c) => c.code === SHINING,
  );
  const out = { offered: offered >= 0 };
  if (offered >= 0) {
    state = e.respond({
      type: R.SELECT_IDLECMD,
      action: I.SELECT_SPECIAL_SUMMON,
      index: offered,
    });
    until(idle);
    out.again = (e.pending.special_summons || []).some(
      (c) => c.code === SHINING,
    );
  }
  out.summoned = e.query(0, L.MZONE).some((c) => c?.code === SHINING);
  out.grave = e.query(0, L.GRAVE).filter((c) => c?.code === BEWD).length;
  const hole = (e.pending.activates || []).findIndex((c) => c.code === HOLE);
  if (hole >= 0) {
    state = e.respond({
      type: R.SELECT_IDLECMD,
      action: I.SELECT_ACTIVATE,
      index: hole,
    });
    until(idle);
    out.afterHole = e.query(0, L.MZONE).some((c) => c?.code === SHINING);
  }
  out.errors = e.errors.map(String).filter((x) => !/^\d+$/.test(x));
  e.destroy();
  return out;
}

// No relic: Shining Dragon cannot be Special Summoned from the Deck.
const none = await duel(null, { hand: [BEWD, BEWD, BEWD], deck: [SHINING] });
assert.equal(
  none.offered,
  false,
  "without the relic Shining Dragon is not offered",
);
// The relic: 3 Blue-Eyes White Dragon from the hand go to the GY, Shining Dragon comes from the Deck; once per turn; Dark
// Hole (another card's effect) does not destroy it.
const used = await duel([RADIANCE], {
  hand: [BEWD, BEWD, BEWD, HOLE],
  deck: [SHINING, SHINING],
});
assert.deepEqual(used.errors, []);
assert.ok(used.offered, "the relic offers Shining Dragon from the Deck");
assert.ok(used.summoned, "Shining Dragon is Special Summoned");
assert.equal(
  used.grave,
  3,
  "the 3 Blue-Eyes White Dragon are sent to the GY as the cost",
);
assert.equal(
  used.again,
  false,
  "once per turn (and no Blue-Eyes left to pay with)",
);
assert.equal(used.afterHole, true, "it is unaffected by Dark Hole");
// Without "it is unaffected", Dark Hole destroys it.
const plain = await duel([{ ...RADIANCE, do: [] }], {
  hand: [BEWD, BEWD, BEWD, HOLE],
  deck: [SHINING],
});
assert.ok(
  plain.summoned && plain.afterHole === false,
  "without it_unaffected Dark Hole destroys it",
);
// Two Blue-Eyes are not enough.
const short = await duel([RADIANCE], { hand: [BEWD, BEWD], deck: [SHINING] });
assert.equal(short.offered, false, "the cost must be payable");

// Other costs and "it" blocks: pay LP and Tribute, then the summoned monster gains ATK (summon procedure from the hand).
const tribute = py([
  {
    when: {
      k: "summon_procedure",
      card: "Blue-Eyes White Dragon",
      from: "hand",
    },
    if: [
      { k: "once_per_duel" },
      { k: "cost_lp", n: 1000 },
      { k: "cost_tribute", n: 1, monster: "any" },
    ],
    do: [
      { k: "it_gain_atk", n: 500 },
      { k: "draw", n: 1 },
    ],
  },
]);
assert.match(
  tribute.text,
  /^Once per duel: You can pay 1,000 LP and Tribute 1 monster; Special Summon 1 "Blue-Eyes White Dragon" from your hand\. It gains 500 ATK\. Then, draw 1 card\.$/,
);
{
  const s = testDuelSetup(
    { you: { hand: [BEWD], monsters: [44519536] }, opponent: {} },
    cards,
    5,
  );
  const e = await new MobileDuel(cards).init(resources);
  let state = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    5,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua + "\n" + tribute.lua,
    0,
  );
  e.replayRecord = null;
  const idle = () =>
    e.pending?.type === M.SELECT_IDLECMD && e.pending.player === 0;
  for (let i = 0; i < 400 && !state.finished && !idle(); i++)
    state = e.respond(e.auto());
  const hand = e.query(0, L.HAND).length,
    at = (e.pending.special_summons || []).findIndex((c) => c.code === BEWD);
  assert.ok(at >= 0, "Blue-Eyes White Dragon offered by the procedure");
  state = e.respond({
    type: R.SELECT_IDLECMD,
    action: I.SELECT_SPECIAL_SUMMON,
    index: at,
  });
  for (let i = 0; i < 400 && !state.finished && !idle(); i++)
    state = e.respond(e.auto());
  const bewd = e.query(0, L.MZONE).find((c) => c?.code === BEWD);
  assert.deepEqual(
    e.errors.map(String).filter((x) => !/^\d+$/.test(x)),
    [],
  );
  assert.ok(
    bewd && bewd.attack === 3500,
    `summoned with 500 more ATK (${bewd?.attack})`,
  );
  assert.equal(e.lp[0], 7000, "paid 1000 LP");
  assert.equal(
    e.query(0, L.MZONE).filter(Boolean).length,
    1,
    "the Tribute left the field",
  );
  assert.equal(
    e.query(0, L.HAND).length,
    hand,
    "drew 1 card for the 1 summoned from the hand",
  );
  e.destroy();
}
console.log(
  'PASS mod relic procedure: Blue-Eyes Radiance from blocks (cost, once per turn, unaffected), LP and Tribute costs, "it" blocks',
);
