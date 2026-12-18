// The Ojamagic curse's Ojama Tokens count toward the hidden feat for 3 face-up monsters with the same name (Discord
// Dec 12: a player earned it from the curse's Tokens; the user: "yes", they count). Nothing changed in the game: this
// pins it. The engine puts the curse's Tokens on seat 0's field, sleeve-metrics.js records the largest same-name group
// (sameName), and duel_rewards.secret_metrics pays the feat for 3 or more.
//   node android/test_ojamagic_tokens_feat_dec12.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
import { sleeveMetricsEvent } from "./web/sleeve-metrics.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
    ],
    { cwd: root, maxBuffer: 1 << 26, env: { ...process.env, PYTHONUTF8: "1" } },
  ).toString();
const runOf = (curses, level = 0) => ({
  curses,
  artifacts: [],
  challenge_level: level,
  started_at: 1765000000,
  round: 2,
  loop: 0,
});
const script = (curses, level) =>
  py(
    `import json,passives;print(passives.script(json.loads(${JSON.stringify(JSON.stringify(runOf(curses, level)))})))`,
  );
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  scripts,
]);
const W = meta.cards.find((c) => c.name === "Waboku").id,
  OJAMA = 29843092;
const start = (s) =>
  e.start(Array(40).fill(W), Array(40).fill(W), 8000, 8000, 5, 3, [], [], s);
// Play on to seat 0's idle prompt in `turn`, passing its turns (the CPU answers everything else).
const until = (turn) => {
  for (let i = 0; i < 800 && e.pending && !e.finished; i++) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && e.turn === turn)
      return m;
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    e.respond(e.auto());
  }
  return null;
};
const tokens = () =>
  e.query(0, L.MZONE).filter((c) => c?.code === OJAMA && c.position & 5).length;
// The feat as duel_rewards pays it, from the duel's own summary event.
const paid = (event) =>
  py(
    `import json,duel_rewards;from collections import Counter\nm=Counter();duel_rewards.secret_metrics(m,json.loads(${JSON.stringify(JSON.stringify(event))}),{},{'lp':8000});print(m['triple_threat'])`,
  ).trim() === "1";

// Base curse: 1 Token in each of your Standby Phases, so the third arrives in turn 5.
start(script(["ojamagic"]));
until(3);
ok(
  tokens() === 2 &&
    sleeveMetricsEvent(e).sameName === 2 &&
    !paid(sleeveMetricsEvent(e)),
  "turn 3: 2 Ojama Tokens, no feat yet",
);
until(5);
ok(tokens() === 3, "turn 5: 3 face-up Ojama Tokens");
ok(
  sleeveMetricsEvent(e).sameName >= 3 && paid(sleeveMetricsEvent(e)),
  "the 3 Tokens earn the same-name feat",
);
// Amplified, stacked twice: 4 Tokens at the start of the Duel.
start(script(["ojamagic", "ojamagic"], 2));
until(1);
ok(
  tokens() === 4 &&
    sleeveMetricsEvent(e).sameName === 4 &&
    paid(sleeveMetricsEvent(e)),
  "amplified x2: 4 Tokens at once earn it",
);
assert.deepEqual(e.errors || [], []);
console.log(
  `PASS ${checks} checks: Ojamagic's Ojama Tokens count toward the same-name feat`,
);
