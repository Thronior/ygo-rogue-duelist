// Discord, Dec 16 (v0.2.63, Android): "last turn bug, the game freeze after 1st condition". Last Turn activated in answer to
// the opponent's attack sent the attacker to the GY with everything else, the opponent Special Summoned a monster from its
// Deck, and Duel.ForceAttack started the core's forced battle inside the attack still running: ocgcore never returned
// (the page froze). card-scripts/official/c28566710.lua: in that case the Summoned monster battles the selected one by a
// damage calculation and cannot attack again this turn. Activated with no attack running, Duel.ForceAttack stays.
// Each case runs in a worker, so a freeze fails the test instead of hanging it.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";

const LAST_TURN = 28566710;
if (isMainThread) {
  const run = (scenario) =>
    new Promise((resolve, reject) => {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: scenario,
      });
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(
          Error(`${scenario.name}: the duel did not return in 60 s (frozen)`),
        );
      }, 60000);
      worker.once("message", (result) => {
        clearTimeout(timer);
        void worker.terminate();
        resolve(result);
      });
      worker.once("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
  let checks = 0;
  const eq = (a, b, msg) => {
    assert.deepEqual(a, b, msg);
    checks++;
  };
  // In answer to the attack of Goblin Attack Force on Kuriboh (the freeze).
  const attack = await run({ name: "attack", window: "attack" });
  eq(
    attack.activated,
    true,
    "Last Turn was activated at the attack declaration",
  );
  eq(
    attack.summoned,
    true,
    "the opponent Special Summoned a monster from its Deck",
  );
  eq(attack.mine, [], "the Summoned monster destroyed Kuriboh in battle");
  eq(
    attack.lp,
    [800, 7900],
    "Last Turn avoids the battle damage, and the Summoned monster did not attack again for game",
  );
  eq(
    attack.finished,
    { player: 1, reason: 22 },
    "the End Phase ends the duel by Last Turn (WIN_REASON_LAST_TURN), the opponent controls the only monster",
  );
  eq(attack.errors, [], "no script errors");
  // At the start of the Battle Phase, no attack running: the forced attack as before.
  const start = await run({ name: "battle start", window: "start" });
  eq(
    start.activated,
    true,
    "Last Turn was activated at the start of the Battle Phase",
  );
  eq(
    start.summoned,
    true,
    "the opponent Special Summoned a monster from its Deck",
  );
  eq(
    start.finished,
    { player: 1, reason: 22 },
    "the End Phase ends the duel by Last Turn",
  );
  eq(start.errors, [], "no script errors");
  console.log(
    `PASS Last Turn in answer to an attack no longer freezes the duel engine, ${checks} checks`,
  );
  process.exit(0);
}

const { MobileDuel, M, R, I, L } = await import("./web/duel.js");
const { OcgHintTiming: Timing } =
  await import("./web/vendor/package/dist/index.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const cards = json("android/web/content.json").cards,
  engineFiles = [
    json("android/web/engine-data.json"),
    json("android/web/scripts.json"),
  ];
const id = (n) => cards.find((c) => c.name === n).id;
const KURIBOH = id("Kuriboh"),
  GOBLIN = id("Goblin Attack Force");
const duel = await new MobileDuel(cards).init(engineFiles);
const core = duel.core,
  startDuel = core.startDuel;
core.startDuel = function (h) {
  core.startDuel = startDuel;
  core.duelNewCard(h, {
    code: KURIBOH,
    team: 0,
    duelist: 0,
    controller: 0,
    location: L.MZONE,
    sequence: 2,
    position: 1,
  });
  core.duelNewCard(h, {
    code: LAST_TURN,
    team: 0,
    duelist: 0,
    controller: 0,
    location: L.SZONE,
    sequence: 2,
    position: 8,
  });
  return startDuel.call(this, h);
};
let state = duel.start(
    Array(40).fill(KURIBOH),
    Array(40).fill(GOBLIN),
    800,
    7900,
    5,
    9,
    [],
    [],
    "",
    0,
  ),
  activated = false,
  summoned = false;
for (let guard = 0; guard < 600 && !state.finished && duel.turn <= 3; guard++) {
  const m = duel.pending;
  let r = duel.auto();
  if (m.player === 0 && duel.turn === 1 && m.type === M.SELECT_IDLECMD)
    r = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
  if (m.player === 0 && m.type === M.SELECT_CHAIN) {
    r = { type: R.SELECT_CHAIN, index: null };
    const timing =
        Number(m.hint_timing || 0) | Number(m.hint_timing_other || 0),
      i = m.selects.findIndex((c) => c.code === LAST_TURN);
    const now =
      workerData.window === "attack"
        ? !!(timing & Timing.ATTACK)
        : duel.phase === 8;
    if (duel.turn === 2 && !activated && i >= 0 && now) {
      r = { type: R.SELECT_CHAIN, index: i };
      activated = true;
    }
  }
  if (
    m.player === 0 &&
    m.type === M.SELECT_CARD &&
    activated &&
    m.selects.some((c) => c.code === KURIBOH)
  )
    r = {
      type: R.SELECT_CARD,
      indicies: [m.selects.findIndex((c) => c.code === KURIBOH)],
    };
  state = duel.respond(r);
  if (
    activated &&
    duel.logs.some((l) => l === "Opponent Special Summons Goblin Attack Force.")
  )
    summoned = true;
}
parentPort.postMessage({
  activated,
  summoned,
  mine: duel
    .query(0, L.MZONE)
    .filter(Boolean)
    .map((c) => c.code),
  lp: [...duel.lp],
  finished: state.finished
    ? { player: state.finished.player, reason: state.finished.reason }
    : null,
  errors: duel.errors || [],
});
