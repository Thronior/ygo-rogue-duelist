// Discord, Dec 16 (v0.2.63): "Opponent played CotH targeting Jinzo in their GY, Jinzo hits the board ... but does not negate
// CotH as it should." Official ruling: once Jinzo is face-up on the field, Call of the Haunted's effects are negated, so if
// Call of the Haunted then leaves the field, Jinzo is not destroyed. The engine already does this; this test keeps it so.
// In an engine duel: Call of the Haunted revives Jinzo, Call of the Haunted is negated (STATUS_DISABLED) from then on, and
// destroying it with Mystical Space Typhoon leaves Jinzo on the field.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";

const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const cards = json("android/web/content.json").cards,
  engineFiles = [
    json("android/web/engine-data.json"),
    json("android/web/scripts.json"),
  ];
const id = (n) => {
  const c = cards.find((c) => c.name === n);
  assert.ok(c, n);
  return c.id;
};
const JINZO = id("Jinzo"),
  COTH = id("Call of the Haunted"),
  MST = id("Mystical Space Typhoon"),
  KURIBOH = id("Kuriboh");
const STATUS_DISABLED = 0x1;
let checks = 0;
const ok = (v, msg) => {
  assert.ok(v, msg);
  checks++;
};
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};

const duel = await new MobileDuel(cards).init(engineFiles);
const core = duel.core,
  startDuel = core.startDuel;
core.startDuel = function (h) {
  core.startDuel = startDuel;
  core.duelNewCard(h, {
    code: JINZO,
    team: 0,
    duelist: 0,
    controller: 0,
    location: L.GRAVE,
    sequence: 0,
    position: 1,
  });
  core.duelNewCard(h, {
    code: COTH,
    team: 0,
    duelist: 0,
    controller: 0,
    location: L.SZONE,
    sequence: 1,
    position: 8,
  });
  core.duelNewCard(h, {
    code: MST,
    team: 0,
    duelist: 0,
    controller: 0,
    location: L.HAND,
    sequence: 0,
    position: 8,
  });
  return startDuel.call(this, h);
};
const loc = (p, l) =>
  duel
    .query(p, l)
    .filter(Boolean)
    .map((c) => c.code);
let state = duel.start(
    Array(40).fill(KURIBOH),
    Array(40).fill(KURIBOH),
    8000,
    8000,
    5,
    7,
    [],
    [],
    "",
    0,
  ),
  step = 0,
  disabledAfterRevive = null;
for (let guard = 0; guard < 300 && !state.finished && duel.turn <= 1; guard++) {
  const m = duel.pending;
  let r = duel.auto();
  if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
    const coth = m.activates.findIndex((c) => c.code === COTH),
      mst = m.activates.findIndex((c) => c.code === MST);
    if (step === 0 && coth >= 0) {
      r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: coth };
      step = 1;
    } else if (step === 1 && mst >= 0) {
      disabledAfterRevive = !!(
        Number(
          duel.query(0, L.SZONE).find((c) => c?.code === COTH)?.status || 0,
        ) & STATUS_DISABLED
      );
      r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: mst };
      step = 2;
    } else r = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
  }
  if (m.player === 0 && m.type === M.SELECT_CARD && step === 1) {
    const i = m.selects.findIndex((c) => c.code === JINZO);
    if (i >= 0) r = { type: R.SELECT_CARD, indicies: [i] };
  }
  if (m.player === 0 && m.type === M.SELECT_CARD && step === 2) {
    const i = m.selects.findIndex((c) => c.code === COTH);
    if (i >= 0) r = { type: R.SELECT_CARD, indicies: [i] };
  }
  if (m.player === 0 && m.type === M.SELECT_CHAIN)
    r = { type: R.SELECT_CHAIN, index: null };
  state = duel.respond(r);
}
eq(
  step,
  2,
  "Call of the Haunted and then Mystical Space Typhoon were activated",
);
eq(
  disabledAfterRevive,
  true,
  "with Jinzo on the field, Call of the Haunted is negated",
);
ok(
  loc(0, L.MZONE).includes(JINZO),
  "Jinzo stays on the field after the negated Call of the Haunted is destroyed",
);
ok(
  loc(0, L.GRAVE).includes(COTH) && loc(0, L.GRAVE).includes(MST),
  "Call of the Haunted and Mystical Space Typhoon are in the GY",
);
ok(!loc(0, L.GRAVE).includes(JINZO), "Jinzo is not in the GY");
eq(duel.errors || [], [], "no script errors");
duel.destroy();
console.log(
  `PASS Jinzo negates Call of the Haunted: it stays when Call of the Haunted is destroyed, ${checks} checks`,
);
process.exit(0);
