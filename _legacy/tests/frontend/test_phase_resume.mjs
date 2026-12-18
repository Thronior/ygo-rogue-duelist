import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel } from "../../android/web/duel.js";
import { phaseCheckpoint } from "../../android/web/state-update.js";
import { stringify, parse } from "../../android/web/replays.js";
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8")),
  meta = read("android/web/content.json"),
  data = read("android/web/engine-data.json"),
  scripts = read("android/web/scripts.json"),
  row = read("tools/fixtures/wct2004-regressions.json")[0];
const live = await new MobileDuel(meta.cards).init([data, scripts]),
  resumed = await new MobileDuel(meta.cards).init([data, scripts]),
  args = [
    row.main,
    row.enemyMain,
    8000,
    8000,
    5,
    row.seed,
    row.extra,
    row.enemyExtra,
  ];
let s = live.start(...args),
  responses = [],
  checks = 0;
try {
  for (let steps = 0; !live.finished && steps < 5000; steps++) {
    const before = { turn: s.turn, phase: s.phase },
      r = live.auto();
    responses.push(parse(stringify(r)));
    s = live.respond(r);
    if (phaseCheckpoint(before, s)) {
      resumed.destroy();
      let restored = resumed.start(...args);
      for (const response of responses) restored = resumed.respond(response);
      assert.equal(stringify(restored), stringify(s));
      checks++;
    }
  }
  assert.ok(live.finished);
  assert.ok(checks > 3);
  console.log(
    "PASS deterministic restore at all " + checks + " phase/turn checkpoints",
  );
} finally {
  live.destroy();
  resumed.destroy();
}
