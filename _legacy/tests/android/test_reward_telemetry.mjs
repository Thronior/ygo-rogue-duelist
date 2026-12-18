import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel } from "./web/duel.js";
const read = (n) =>
    JSON.parse(
      fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)),
    ),
  meta = read("content"),
  f = read("test-fixture"),
  e = await new MobileDuel(meta.cards).init([
    read("engine-data"),
    read("scripts"),
  ]);
const script = JSON.parse(
  fs.readFileSync(new URL("../temp/reward-telemetry.json", import.meta.url)),
).script;
const original = e.onMessage.bind(e);
e.onMessage = (m) => {
  if (m.type === 2 && Number(m.hint) >= 1400000000) console.log("HINT", m);
  original(m);
};
try {
  let s = e.start(
    Array(30).fill(meta.cards.find((c) => c.name === "Battle Ox").id),
    Array(30).fill(32452818),
    8000,
    8000,
    5,
    13,
    [],
    [],
    script,
  );
  for (let i = 0; i < 5000 && !s.finished; i++) s = e.respond(e.auto());
  assert(s.finished);
  assert.deepEqual(e.errors, []);
  assert(e.summary().some((x) => x.kind === "battle_destroy"));
  console.log(
    "PASS real duel reports battle destruction milestones through core telemetry",
  );
} finally {
  e.destroy();
}
