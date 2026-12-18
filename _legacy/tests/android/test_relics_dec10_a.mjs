// Three Dec 11 fused relic picks (relics_dec10_a.py) in the real core, with the Lua passives.py writes. Campaign side
// (coins, curses, Nutrient Z's scale): tests/game/test_relics_dec10_a.py. Run with runtime/ai/node.exe.
// Retribution Ward: effect damage you take -400 (min. 0), the cut is dealt to the opponent; battle damage you take halved.
// Royal Guard: the opponent's first negatable activation is negated and its name is locked for the Duel; no control change.
// Spell Ambush: Set Spells in the opponent's turn (the Set turn too), the first one each turn back to the hand instead of the
// GY; at the start of your Standby Phase you can return 1 of the opponent's Spell/Trap Cards to the hand.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const passive = (artifacts) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game')\nimport passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))`,
      JSON.stringify({
        curses: [],
        artifacts,
        round: 1,
        character: 0,
        lp: 8000,
        challenge_level: 0,
      }),
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "") => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
const count = (p, loc, n) => names(p, loc).filter((x) => x === n).length;
const pick = (m, re) => {
  const c = duel.choices(m).find((c) => re.test(c.label));
  return c && c.response;
};
// Both players end their turns at once; nobody chains. `act(m)` answers first when it returns a response.
const pass = (m) =>
  m.type === M.SELECT_IDLECMD
    ? pick(m, /^End turn/) || pick(m, /^Enter battle/)
    : m.type === M.SELECT_BATTLECMD
      ? pick(m, /^End turn/) || pick(m, /^Main phase 2/)
      : m.type === M.SELECT_CHAIN
        ? { type: 8, index: m.forced ? 0 : null }
        : duel.auto(m);
const run = (until, act = () => null, limit = 600) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (until(m)) return m;
    duel.respond(act(m) || pass(m));
  }
  assert.deepEqual(
    duel.errors.filter((x) => String(x).trim()),
    [],
    "no script errors",
  );
  return null;
};
const idleOf = (p, turn) => (m) =>
  m.player === p && m.type === M.SELECT_IDLECMD && duel.turn >= turn;
// Effect damage to you at the start of each of your End Phases (700 on turn 1, 300 on turn 3).
const burn = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_END) e:SetOperation(function() if Duel.GetTurnPlayer()==0 then Duel.Damage(0,Duel.GetTurnCount()==1 and 700 or 300,REASON_EFFECT) end end) Duel.RegisterEffect(e,0) end\n`;

// 1. Retribution Ward.
const ward = passive(["retribution_ward"]);
start("", burn + ward);
run(idleOf(1, 2));
ok(
  duel.lp[0] === 7700 && duel.lp[1] === 7600,
  `700 effect damage: 300 taken, 400 dealt back (${duel.lp})`,
);
run(idleOf(1, 4));
ok(
  duel.lp[0] === 7700 && duel.lp[1] === 7300,
  `300 effect damage: none taken, 300 dealt back (${duel.lp})`,
);
start("", burn);
run(idleOf(1, 2));
ok(duel.lp[0] === 7300 && duel.lp[1] === 8000, "without it: 700 taken");
// Battle damage you take is halved; the opponent's attack is not dealt back.
const attack = (m) =>
  m.player === 1 && m.type === M.SELECT_BATTLECMD
    ? pick(m, /^Attack/)
    : m.player === 1 && m.type === M.SELECT_IDLECMD && duel.turn === 2
      ? pick(m, /^Enter battle/)
      : null;
start(add("Blue-Eyes White Dragon", 1, "MZONE", "FACEUP_ATTACK"), ward);
run(idleOf(0, 3), attack);
ok(
  duel.lp[0] === 6500 && duel.lp[1] === 8000,
  `a 3000 direct attack takes 1500 (${duel.lp})`,
);
start(add("Blue-Eyes White Dragon", 1, "MZONE", "FACEUP_ATTACK"));
run(idleOf(0, 3), attack);
ok(duel.lp[0] === 5000, "without it: 3000");

// 2. Royal Guard.
const guard = passive(["royal_guard"]);
const opp =
  add("Pot of Greed", 1, "HAND", "FACEDOWN") +
  add("Pot of Greed", 1, "HAND", "FACEDOWN") +
  add("Change of Heart", 1, "HAND", "FACEDOWN") +
  add("Celtic Guardian", 0, "MZONE", "FACEUP_ATTACK");
start(opp, guard);
let m = run(idleOf(1, 2));
duel.respond(pick(m, /^Activate · Pot of Greed/));
m = run(idleOf(1, 2));
ok(
  count(1, L.GRAVE, "Pot of Greed") === 1 &&
    count(1, L.HAND, "Pot of Greed") === 1 &&
    names(1, L.HAND).length === 2,
  `the first activation is negated: no draw (${names(1, L.HAND)})`,
);
ok(
  !pick(m, /^Activate · Pot of Greed/) && pick(m, /^Set · Pot of Greed/),
  "a card with that name cannot be activated for the rest of the Duel",
);
const heart = pick(m, /^Activate · Change of Heart/);
if (heart) {
  duel.respond(heart);
  run(idleOf(1, 2));
}
ok(
  names(0, L.MZONE).includes("Celtic Guardian") && !names(1, L.MZONE).length,
  "the opponent cannot take control of your monster",
);
run(idleOf(1, 4));
ok(
  !pick(duel.pending, /^Activate · Pot of Greed/),
  "still locked 2 turns later",
);
start(opp);
run(idleOf(1, 2));
m = duel.pending;
duel.respond(pick(m, /^Activate · Pot of Greed/));
run(idleOf(1, 2));
ok(
  names(1, L.HAND).filter((x) => x === "Kuriboh").length === 2,
  "without it: Pot of Greed draws 2",
);

// 3. Spell Ambush.
const ambush = passive(["spell_ambush"]);
// The opponent Sets nothing; you Set a Pot of Greed from your hand during their Standby Phase (its Set turn).
const setInTheirTurn = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetOperation(function() if Duel.GetTurnPlayer()==1 and Duel.GetTurnCount()==2 then local tc=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_HAND,0,nil,${id("Pot of Greed")}) if tc then Duel.SSet(0,tc) end end end) Duel.RegisterEffect(e,0) end\n`;
let offered = 0;
const chainPot = (m) => {
  if (m.player === 0 && m.type === M.SELECT_CHAIN && duel.turn === 2) {
    const r = pick(m, /^(Activate|Chain) · Pot of Greed/);
    if (r) {
      offered++;
      return r;
    }
  }
  return null;
};
start(
  add("Pot of Greed", 0, "SZONE", "FACEDOWN") +
    add("Pot of Greed", 0, "SZONE", "FACEDOWN", 1) +
    add("Pot of Greed", 0, "HAND", "FACEDOWN"),
  setInTheirTurn + ambush,
);
run(idleOf(0, 3), chainPot);
ok(
  offered === 3,
  `all 3 Set Pots, the one Set this turn too, are activated in the opponent's turn (${offered})`,
);
ok(
  count(0, L.HAND, "Pot of Greed") === 1 &&
    count(0, L.GRAVE, "Pot of Greed") === 2,
  `the first one returns to the hand, the others go to the GY (${names(0, L.HAND)} / ${names(0, L.GRAVE)})`,
);
offered = 0;
start(add("Pot of Greed", 0, "SZONE", "FACEDOWN"));
run(idleOf(0, 3), chainPot);
ok(
  offered === 0 && count(0, L.SZONE, "Pot of Greed") === 1,
  "without it: no Normal Spell in the opponent's turn",
);
// Your own turn plays as usual: a Normal Spell from the hand still resolves and goes to the GY.
start(add("Pot of Greed", 0, "HAND", "FACEDOWN"), ambush);
m = run(idleOf(0, 1));
duel.respond(pick(m, /^Activate · Pot of Greed/));
run(idleOf(0, 1));
ok(
  count(0, L.GRAVE, "Pot of Greed") === 1 && count(0, L.HAND, "Kuriboh") === 2,
  "your turn: Pot of Greed from the hand as usual",
);
// Standby Phase: you can return 1 of the opponent's Spell/Trap Cards ("Yes" once, on turn 1 or 3); "No" keeps it.
let asked = 0;
const answer = (yes) => (m) =>
  m.player === 0 && (m.type === M.SELECT_YESNO || m.type === M.SELECT_EFFECTYN)
    ? pick(m, yes && asked++ === 0 ? /^Yes/ : (asked++, /^No/))
    : null;
const trap =
  add("Mirror Force", 1, "SZONE", "FACEDOWN") +
  add("Swords of Revealing Light", 1, "SZONE", "FACEUP", 1);
start(trap, ambush);
run(idleOf(0, 3), answer(true));
ok(
  asked >= 1 && names(1, L.SZONE).length === 1 && names(1, L.HAND).length === 1,
  `yes: 1 of their 2 Spell/Trap Cards back to the hand (${names(1, L.SZONE)} / ${names(1, L.HAND)})`,
);
asked = 0;
start(trap, ambush);
run(idleOf(0, 3), answer(false));
ok(asked >= 1 && names(1, L.SZONE).length === 2, "no: both stay");
console.log(`relics dec10 A: ${checks} checks passed`);
