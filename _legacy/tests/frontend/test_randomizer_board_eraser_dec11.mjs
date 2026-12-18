// The randomized Trap of Board Eraser block (randomizer.lua R.Act.trap_of_board_eraser) makes the damage of the effect it
// answers 0, like the real card (official c3055837.lua: refcon returns 0 for that Chain Link and leaves any other damage).
// Until Dec 11 the check was reversed: the answered burn still hit and only other links' damage became 0.
//   runtime/ai/node.exe tests/frontend/test_randomizer_board_eraser_dec11.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, L, I } from "../../android/web/engine.js";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  WEB = path.join(ROOT, "android", "web");
const readJson = (f) =>
  JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
const file = path.join(
  os.tmpdir(),
  `randomizer-board-eraser-${process.pid}.json`,
);
execFileSync(
  path.join(ROOT, "python", "python.exe"),
  [
    "-B",
    path.join(ROOT, "tools", "randomizer_board_eraser_card_dec11.py"),
    file,
  ],
  { stdio: "inherit" },
);
const { card, script } = readJson(file);
fs.rmSync(file, { force: true });
const meta = readJson(path.join(WEB, "content.json")),
  data = readJson(path.join(WEB, "engine-data.json")),
  scripts = readJson(path.join(WEB, "scripts.json"));
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data", "randomizer", "randomizer.lua"),
  "utf8",
);
data[card.id] = card.data;
scripts[`c${card.id}.lua`] = script;
const id = (n) => meta.cards.find((c) => c.name === n).id,
  OOKAZI = id("Ookazi");
// Player 1 (going second) starts with the randomized trap Set; player 0 burns with Ookazi (800 to the opponent).
const setup = `\nlocal e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetCountLimit(1) e:SetOperation(function(e) e:Reset() Duel.MoveToField(Duel.CreateToken(1,${card.id}),1,1,LOCATION_SZONE,POS_FACEDOWN,true) end) Duel.RegisterEffect(e,0)`;
const engine = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
  card,
]).init([data, scripts]);
let state = engine.start(
  Array(40).fill(OOKAZI),
  Array(40).fill(id("Kuriboh")),
  8000,
  8000,
  5,
  7,
  [],
  [],
  setup,
);
let burned = false,
  chained = false;
for (let n = 0; n < 120 && !state.finished; n++) {
  const m = engine.pending;
  if (m?.type === M.SELECT_IDLECMD && m.player === 0) {
    if (burned) break;
    const i = m.activates.findIndex((c) => c.code === OOKAZI);
    assert(i >= 0, "Ookazi can be activated");
    burned = true;
    state = engine.respond({
      type: R.SELECT_IDLECMD,
      action: I.SELECT_ACTIVATE,
      index: i,
    });
    continue;
  }
  if (m?.type === M.SELECT_CHAIN && m.player === 1 && burned && !chained) {
    const i = m.selects.findIndex((c) => c.code === card.id);
    if (i >= 0) {
      chained = true;
      state = engine.respond({ type: R.SELECT_CHAIN, index: i });
      continue;
    }
  }
  state = engine.respond(engine.auto());
}
assert(chained, "the randomized Board Eraser could answer Ookazi");
assert.equal(engine.lp[1], 8000, "Ookazi's 800 damage became 0");
assert.equal(engine.lp[0], 8000);
assert.equal(
  engine.query(0, L.GRAVE).filter((c) => c.code === OOKAZI).length,
  2,
  "the burner discarded 1 card (Ookazi used + 1 discarded)",
);
assert.equal((engine.errors || []).length, 0, JSON.stringify(engine.errors));
console.log(
  "PASS randomized Trap of Board Eraser: the answered burn deals 0, the burner discards 1",
);
