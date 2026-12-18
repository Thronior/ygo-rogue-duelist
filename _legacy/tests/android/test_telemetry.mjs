import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel, M } from "./web/duel.js";
const read = (n) =>
    JSON.parse(
      fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)),
    ),
  meta = read("content"),
  id = (n) => meta.cards.find((c) => c.name === n).id,
  fx = JSON.parse(
    fs.readFileSync(
      new URL("../temp/telemetry-fixtures.json", import.meta.url),
    ),
  );
const e = await new MobileDuel(meta.cards).init([
  read("engine-data"),
  read("scripts"),
]);
function run(lua) {
  try {
    let s = e.start(
        Array.from({ length: 12 }, () => [
          id("Battle Ox"),
          id("Ookazi"),
          id("Pot of Greed"),
        ]).flat(),
        Array.from({ length: 12 }, () => [
          id("Battle Ox"),
          id("Raigeki"),
          id("Red Medicine"),
        ]).flat(),
        4000,
        4000,
        5,
        95,
        [],
        [],
        lua,
      ),
      steps = [];
    for (let i = 0; i < 250 && !s.finished; i++) {
      const r = e.auto();
      steps.push({
        pending: e.pending,
        response: r,
        lp: s.lp,
        players: s.players,
        turn: s.turn,
        phase: s.phase,
      });
      s = e.respond(r);
    }
    assert.deepEqual(e.errors, []);
    return JSON.stringify({ steps, finish: s.finished, lp: s.lp }, (_, v) =>
      typeof v === "bigint" ? v.toString() : v,
    );
  } finally {
    e.destroy();
  }
}
assert.equal(
  run(fx.True),
  run(fx.False),
  "Tracking must produce identical legal prompts, choices, positions, draws, LP, and result",
);
console.log(
  "PASS passive tracking on/off: identical complete engine interaction sequence, no extra prompts",
);
