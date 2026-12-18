// Behaviour flag c707fc59 (v0.2.63, Dec 16, Odion against Ethan Shark): "trap card Tragedy didn't trigger when opp monster
// (Pyramid Turtle?) was face up and swapped to DEF ... he had 3 other set monsters". The core did list Tragedy right after
// the change (its window carries the POS_CHANGE timing), but on Chain sometimes no rule in chainWindowAllowed matched
// "is changed to face-up Defense Position", so the window passed by itself. Tragedy now asks there; the engine then
// destroys every Defense Position monster the opponent controls (the official card text).
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
import { chainWindowAllowed } from "./web/duel-presentation.js";
import { OcgHintTiming as Timing } from "./web/vendor/package/dist/index.js";

const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const cards = json("android/web/content.json").cards,
  engineFiles = [
    json("android/web/engine-data.json"),
    json("android/web/scripts.json"),
  ];
const byId = new Map(cards.map((c) => [c.id, c])),
  id = (n) => {
    const c = cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const TRAGEDY = id("Tragedy"),
  TURTLE = id("Pyramid Turtle"),
  ZOMBIE = id("Dragon Zombie"),
  GUSTAPH = id("Chaosrider Gustaph"),
  KURIBOH = id("Kuriboh"),
  RAIGEKI_BREAK = id("Raigeki Break");
let checks = 0;
const ok = (v, msg) => {
  assert.ok(v, msg);
  checks++;
};
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};
const ctx = {
  turnPlayer: 1,
  phase: 4,
  attackers: 1,
  card: (code) => byId.get(code),
  script: () => "",
};

// The window of the flag, as the core sent it (step 183): Tragedy Set, hint_timing_other POS_CHANGE.
const window = {
  type: M.SELECT_CHAIN,
  player: 0,
  spe_count: 1,
  forced: false,
  hint_timing: 0,
  hint_timing_other: Timing.POS_CHANGE,
  selects: [
    {
      code: TRAGEDY,
      controller: 0,
      location: L.SZONE,
      sequence: 4,
      position: 10,
      description: "0",
      client_mode: 0,
    },
  ],
};
eq(
  chainWindowAllowed(window, "sometimes", [], ctx),
  true,
  "Chain sometimes asks for Tragedy right after a position change",
);
eq(chainWindowAllowed(window, "never", [], ctx), false, "Never still skips it");
eq(
  chainWindowAllowed(window, "always", [], ctx),
  true,
  "Always still offers it",
);
eq(
  chainWindowAllowed({ ...window, hint_timing_other: 0 }, "sometimes", [], ctx),
  false,
  "without the position-change timing the rule stays out (a plain window)",
);
eq(
  chainWindowAllowed(
    { ...window, selects: [{ ...window.selects[0], code: RAIGEKI_BREAK }] },
    "sometimes",
    [],
    ctx,
  ),
  false,
  "other cards are not asked by this rule in a position-change window",
);

// In the engine: the opponent changes its face-up Pyramid Turtle to Defense Position next to 3 Set monsters; Tragedy is
// listed in that window, its window is asked on Chain sometimes, and it destroys all 4.
const duel = await new MobileDuel(cards).init(engineFiles);
const core = duel.core,
  startDuel = core.startDuel;
core.startDuel = function (h) {
  core.startDuel = startDuel;
  core.duelNewCard(h, {
    code: TRAGEDY,
    team: 0,
    duelist: 0,
    controller: 0,
    location: L.SZONE,
    sequence: 4,
    position: 10,
  });
  core.duelNewCard(h, {
    code: TURTLE,
    team: 1,
    duelist: 0,
    controller: 1,
    location: L.MZONE,
    sequence: 3,
    position: 1,
  });
  for (const [code, sequence] of [
    [GUSTAPH, 0],
    [ZOMBIE, 2],
    [GUSTAPH, 4],
  ])
    core.duelNewCard(h, {
      code,
      team: 1,
      duelist: 0,
      controller: 1,
      location: L.MZONE,
      sequence,
      position: 8,
    });
  return startDuel.call(this, h);
};
let state = duel.start(
    Array(40).fill(KURIBOH),
    Array(40).fill(KURIBOH),
    8000,
    8000,
    0,
    5,
    [],
    [],
    "",
    0,
  ),
  asked = null,
  changed = false;
for (let guard = 0; guard < 300 && !state.finished && duel.turn <= 2; guard++) {
  const m = duel.pending;
  let r = duel.auto();
  if (m.player === 0 && m.type === M.SELECT_IDLECMD && duel.turn === 1)
    r = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
  if (m.player === 0 && m.type === M.SELECT_CHAIN)
    r = { type: R.SELECT_CHAIN, index: null };
  if (m.player === 1 && m.type === M.SELECT_IDLECMD && duel.turn === 2) {
    const turtle = m.pos_changes.findIndex((c) => c.code === TURTLE);
    if (!changed && turtle >= 0) {
      r = {
        type: R.SELECT_IDLECMD,
        action: I.SELECT_POS_CHANGE,
        index: turtle,
      };
      changed = true;
    } else r = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
  }
  if (m.player === 0 && m.type === M.SELECT_CHAIN && changed && !asked) {
    const i = m.selects.findIndex((c) => c.code === TRAGEDY);
    if (i >= 0) {
      asked = chainWindowAllowed(m, "sometimes", duel.activeChain || [], {
        ...ctx,
        turnPlayer: duel.player,
        phase: duel.phase,
      });
      r = { type: R.SELECT_CHAIN, index: i };
    }
  }
  state = duel.respond(r);
}
ok(changed, "the opponent changed Pyramid Turtle to Defense Position");
eq(
  asked,
  true,
  "Tragedy was listed right after the change and Chain sometimes asks for it",
);
eq(
  duel
    .query(1, L.MZONE)
    .filter(Boolean)
    .map((c) => c.code),
  [],
  "Tragedy destroyed all 4 Defense Position monsters",
);
ok(
  duel.query(0, L.GRAVE).some((c) => c?.code === TRAGEDY),
  "Tragedy is in the GY",
);
eq(duel.errors || [], [], "no script errors");
duel.destroy();
console.log(
  `PASS Tragedy asks on Chain sometimes after a position change and destroys the Defense Position monsters, ${checks} checks`,
);
process.exit(0);
