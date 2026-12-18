// Berserker's Pact's must-attack clauses (user, 2026-12-08), in real engine duels:
// "Monsters you control must attack, if able. You must conduct your Battle Phase, if able."
// - From Main Phase 1 the turn cannot skip to the End Phase while a Battle Phase is possible; the first turn (no Battle
//   Phase) can still end.
// - In the Battle Phase neither Main Phase 2 nor the End Phase is offered while a monster can still attack, the relic's
//   second attack included; once every attack is used both come back.
// - Without the relic, nothing is forced.
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, B } from "./web/duel.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const json = (path) =>
  JSON.parse(fs.readFileSync(root + path, "utf8").replace(/^﻿/, ""));
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      'import sys;sys.path.insert(0,".");sys.path.insert(0,"game")\n' + code,
    ],
    { cwd: root },
  ).toString();
const script = (artifacts) =>
  py(
    `import passives\nprint(passives.script(dict(curses=[],artifacts=${JSON.stringify(artifacts)})))`,
  );
const cards = json("data/cards.json"),
  engine = [
    json("android/web/engine-data.json"),
    json("android/web/scripts.json"),
  ];
const id = (name) => {
  const c = cards.find((c) => c.name === name);
  assert(c, name);
  return c.id;
};
const VORSE = id("Vorse Raider"),
  KURIBOH = id("Kuriboh");
let checks = 0;
const ok = (v, msg) => {
  assert.ok(v, msg);
  checks++;
};

// Player 0 summons a Vorse Raider each turn and records what the core offers; it attacks whenever it may.
async function record(artifacts) {
  const seen = { main1: [], battle: [] };
  const duel = await new MobileDuel(cards).init(engine);
  let state = duel.start(
      Array(40).fill(VORSE),
      Array(40).fill(KURIBOH),
      8000,
      8000,
      5,
      7,
      [],
      [],
      script(artifacts),
      0,
    ),
    turn = -1,
    summoned = 0;
  for (
    let guard = 0;
    guard < 4000 && !state.finished && duel.turn <= 5;
    guard++
  ) {
    const m = duel.pending;
    let response = duel.auto();
    if (duel.turn !== turn) {
      turn = duel.turn;
      summoned = 0;
    }
    if (m.player === 0 && m.type === M.SELECT_IDLECMD && duel.phase === 4) {
      if (!summoned && m.summons.length) {
        response = {
          type: R.SELECT_IDLECMD,
          action: I.SELECT_SUMMON,
          index: 0,
        };
        summoned++;
      } else {
        seen.main1.push({
          turn: duel.turn,
          to_bp: !!m.to_bp,
          to_ep: !!m.to_ep,
        });
        response = m.to_bp
          ? { type: R.SELECT_IDLECMD, action: I.TO_BP, index: null }
          : { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
      }
    }
    if (m.player === 0 && m.type === M.SELECT_BATTLECMD) {
      seen.battle.push({
        turn: duel.turn,
        attacks: m.attacks.length,
        to_m2: !!m.to_m2,
        to_ep: !!m.to_ep,
      });
      response = m.attacks.length
        ? { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 }
        : {
            type: R.SELECT_BATTLECMD,
            action: m.to_m2 ? B.TO_M2 : B.TO_EP,
            index: null,
          };
    }
    state = duel.respond(response);
  }
  assert.deepEqual(duel.errors || [], []);
  duel.destroy();
  return seen;
}

const pact = await record(["cursed_berserkers_pact"]);
const first = pact.main1.find((x) => !x.to_bp),
  later = pact.main1.filter((x) => x.to_bp);
ok(
  first && first.to_ep,
  "Berserker's Pact: the first turn (no Battle Phase) can still end",
);
ok(
  later.length && later.every((x) => !x.to_ep),
  "Berserker's Pact: Main Phase 1 never skips to the End Phase when a Battle Phase is possible",
);
ok(
  pact.battle.some((x) => x.attacks) &&
    pact.battle.filter((x) => x.attacks).every((x) => !x.to_m2 && !x.to_ep),
  "Berserker's Pact: no Main Phase 2 or End Phase while a monster can still attack",
);
ok(
  pact.battle.some((x) => !x.attacks && (x.to_m2 || x.to_ep)),
  "Berserker's Pact: once every attack is used the turn can go on",
);
const attacksPerTurn = new Map();
for (const x of pact.battle)
  if (x.attacks)
    attacksPerTurn.set(x.turn, (attacksPerTurn.get(x.turn) || 0) + 1);
ok(
  [...attacksPerTurn.values()].some((n) => n >= 2),
  "Berserker's Pact: the second attack is forced too",
);

const plain = await record([]);
ok(
  plain.main1.filter((x) => x.to_bp).every((x) => x.to_ep),
  "control: without the relic Main Phase 1 can end the turn",
);
ok(
  plain.battle.filter((x) => x.attacks).every((x) => x.to_m2 && x.to_ep),
  "control: without the relic the Battle Phase can end early",
);
console.log(`PASS Berserker's Pact must attack Dec 8: ${checks} checks`);
