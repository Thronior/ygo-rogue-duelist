// ATK, DEF and damage cap (user, 2026-12-01): no monster's ATK or DEF goes past 1,000,000 and no single instance of
// battle or effect damage deals more; the screen shows ∞ at the cap. Real-engine duels through MobileDuel, which loads
// stat-cap.js's rules after the run's passives in every duel.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I } from "./web/duel.js";
import { B, L } from "./web/engine.js";
import { STAT_CAP, statText, signedStatText } from "./web/stat-cap.js";
import { LP_CAP } from "./web/lp-cap.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};
const id = (n) => {
  const c = meta.cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const OX = id("Battle Ox"),
  OOKAZI = id("Ookazi"),
  BEWD = id("Blue-Eyes White Dragon"),
  POT = id("Pot of Greed");

// Relic-style boosts, written like passives.stat(): field effects on a side's Monster Zones.
const boost = (code, value, enemy = false) =>
  `do local b=Effect.GlobalEffect() b:SetType(EFFECT_TYPE_FIELD) b:SetCode(${code}) b:SetTargetRange(${enemy ? "0,LOCATION_MZONE" : "LOCATION_MZONE,0"}) b:SetValue(${value}) Duel.RegisterEffect(b,0) end`;
const both = (value, enemy = false) =>
  boost("EFFECT_UPDATE_ATTACK", value, enemy) +
  "\n" +
  boost("EFFECT_UPDATE_DEFENSE", value, enemy);
// Cards put on the field at the start of turn 1's Draw Phase.
const setup = (parts) =>
  `do local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(se) se:Reset() ${parts.join(" ")} end) Duel.RegisterEffect(s,0) end`;
const field = (code, p, extra = "") =>
  `do local c=Duel.CreateToken(${p},${code}) Duel.MoveToField(c,${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true) ${extra} end`;
// A Limiter Removal-style doubling, registered on the card after the relics.
const doubled =
  "local d=Effect.CreateEffect(c) d:SetType(EFFECT_TYPE_SINGLE) d:SetCode(EFFECT_SET_ATTACK_FINAL) d:SetValue(function(ef,tc) return tc:GetAttack()*2 end) d:SetReset(RESET_EVENT|RESETS_STANDARD) c:RegisterEffect(d)";
const plus = (n) =>
  `local u=Effect.CreateEffect(c) u:SetType(EFFECT_TYPE_SINGLE) u:SetCode(EFFECT_UPDATE_ATTACK) u:SetValue(${n}) u:SetReset(RESET_EVENT|RESETS_STANDARD) c:RegisterEffect(u)`;
const firstIdle = () => {
  for (
    let i = 0;
    i < 80 &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    i++
  )
    e.respond(e.auto());
  return e.pending;
};
const stats = (p) =>
  e
    .query(p, L.MZONE)
    .filter(Boolean)
    .map((c) => [c.attack, c.defense]);
// Plays until the turn limit; `pick` may answer a prompt itself.
const run = (turns, pick = () => null) => {
  for (let i = 0; i < 500 && e.turn <= turns && e.pending && !e.finished; i++)
    e.respond(pick(e.pending) ?? e.auto());
};
const damageLogs = (who) =>
  e.logs.filter((t) =>
    t.startsWith(who === 0 ? "You take " : "Opponent takes "),
  );

// 1. Display helper: ∞ at and above the cap, the number below it.
same(statText(STAT_CAP), "∞", "1,000,000 shows as ∞");
same(statText(STAT_CAP * 5), "∞", "above the cap shows as ∞ too");
same(statText(STAT_CAP - 1), "999999", "just below the cap shows the number");
same(statText(2500), "2500", "ordinary values unchanged");
same(statText(0), "0", "zero unchanged");
same(statText("?"), "?", "a printed ? stays");
same(statText(-STAT_CAP), "∞", "a 1,000,000 loss reads ∞ (floating numbers)");
same(
  statText(1234567, (n) => n.toLocaleString("en-US")),
  "∞",
  "custom format: cap",
);
same(
  statText(12345, (n) => n.toLocaleString("en-US")),
  "12,345",
  "custom format below the cap",
);
same(signedStatText(500), "+500", "signed change");
same(signedStatText(-300), "-300", "signed loss");
same(signedStatText(2 * STAT_CAP), "+∞", "signed change at the cap");

// 2. Relic-style boosts push both sides' monsters past 1,000,000: ATK and DEF read exactly the cap.
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  8000,
  5,
  7,
  [],
  [],
  [
    both(5000000),
    both(7000000, true),
    setup([field(OX, 0), field(OX, 1)]),
  ].join("\n"),
);
firstIdle();
same(
  stats(0),
  [[STAT_CAP, STAT_CAP]],
  "+5,000,000 ATK/DEF on your Battle Ox reads exactly 1,000,000 / 1,000,000",
);
same(
  stats(1),
  [[STAT_CAP, STAT_CAP]],
  "the opponent's boosted monster is capped too",
);
// Doubling and a later boost on top of the cap stay at the cap; the core reads 1,000,000 everywhere (Lua too).
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  8000,
  5,
  7,
  [],
  [],
  [both(900000), setup([field(OX, 0, plus(50000) + " " + doubled)])].join("\n"),
);
firstIdle();
same(
  stats(0)[0][0],
  STAT_CAP,
  "(1700+900,000+50,000)x2 ATK stops at 1,000,000",
);
same(stats(0)[0][1], 901000, "DEF below the cap keeps its value");
// 3. Normal values are untouched.
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  8000,
  5,
  7,
  [],
  [],
  [both(500), setup([field(OX, 0)])].join("\n"),
);
firstIdle();
same(stats(0), [[2200, 1500]], "Battle Ox +500/+500 reads 2200 / 1500");
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  8000,
  5,
  7,
  [],
  [],
  setup([field(OX, 0)]),
);
firstIdle();
same(stats(0), [[1700, 1000]], "no boost: printed 1700 / 1000");

// 4. Battle damage above 1,000,000 deals exactly 1,000,000: the opponent's 5,000,000 ATK Battle Ox attacks directly.
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  3000000,
  8000,
  5,
  7,
  [],
  [],
  [both(5000000, true), setup([field(OX, 1)])].join("\n"),
);
run(2);
same(e.lp[0], 2000000, "one direct attack takes exactly 1,000,000 LP");
same(damageLogs(0), ["You take ∞ LP."], "the duel log shows ∞");
// Control: a normal direct attack deals its ATK.
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  8000,
  5,
  7,
  [],
  [],
  setup([field(OX, 1)]),
);
run(2);
same(e.lp[0], 6300, "a 1700 ATK direct attack still deals 1700");
same(
  damageLogs(0),
  ["You take 1700 LP."],
  "below the cap the log keeps the number",
);

// 5. Effect damage above 1,000,000 deals exactly 1,000,000. A relic-style x10,000 change on Ookazi (registered in the
// passives, before the cap) turns 800 into 8,000,000.
const times = `do local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD) x:SetCode(EFFECT_CHANGE_DAMAGE) x:SetProperty(EFFECT_FLAG_PLAYER_TARGET) x:SetTargetRange(1,0) x:SetValue(function(ef,re,val,r) if r&REASON_EFFECT~=0 then return val*10000 end return val end) Duel.RegisterEffect(x,0) end`;
const ookazi = (lp, passives) => {
  e.start(
    Array(40).fill(POT),
    Array(40).fill(OOKAZI),
    lp,
    8000,
    5,
    3,
    [],
    [],
    passives,
  );
  for (let i = 0; i < 260 && e.turn < 3 && e.pending && !e.finished; i++) {
    const m = e.pending,
      k =
        m.type === M.SELECT_IDLECMD && m.player === 1
          ? m.activates.findIndex((x) => x.code === OOKAZI)
          : -1;
    e.respond(
      k >= 0
        ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k }
        : e.auto(),
    );
  }
};
ookazi(5000000, times);
const hits = damageLogs(0).length;
ok(hits >= 1, "the opponent activated Ookazi");
same(
  e.lp[0],
  5000000 - hits * STAT_CAP,
  "each 8,000,000 Ookazi takes exactly 1,000,000",
);
same(new Set(damageLogs(0)), new Set(["You take ∞ LP."]), "logged as ∞");
ookazi(8000, "");
ok(damageLogs(0).length >= 1, "control: Ookazi activated");
same(
  e.lp[0],
  8000 - 800 * damageLogs(0).length,
  "without the change Ookazi deals 800 each",
);
// A script's own Duel.Damage(5,000,000) at the Standby Phase.
const burn = `do local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) x:SetCode(EVENT_PHASE|PHASE_STANDBY) x:SetCountLimit(1) x:SetOperation(function() Duel.Damage(1,5000000,REASON_EFFECT) end) Duel.RegisterEffect(x,0) end`;
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  3000000,
  5,
  7,
  [],
  [],
  burn,
);
firstIdle();
same(e.lp[1], 2000000, "Duel.Damage(5,000,000) takes exactly 1,000,000");
same(damageLogs(1), ["Opponent takes ∞ LP."], "and logs ∞");

// 6. Two monsters at the cap battle: equal ATK, both destroyed, no damage (normal Yu-Gi-Oh! rules for equal ATK).
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  8000,
  5,
  7,
  [],
  [],
  [
    both(5000000),
    both(5000000, true),
    setup([field(OX, 0), field(OX, 1)]),
  ].join("\n"),
);
let attacked = false;
run(3, (m) => {
  if (
    e.turn === 3 &&
    !attacked &&
    m.type === M.SELECT_BATTLECMD &&
    m.player === 0 &&
    m.attacks?.length
  ) {
    attacked = true;
    return { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 };
  }
  if (e.turn === 3 && m.player === 0 && m.type === M.SELECT_BATTLECMD)
    return { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null };
  if (e.turn === 2 && m.player === 1 && m.type === M.SELECT_BATTLECMD)
    return { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null };
  return null;
});
ok(attacked, "your 1,000,000 ATK Battle Ox attacked");
same(
  [stats(0).length, stats(1).length],
  [0, 0],
  "both 1,000,000 ATK monsters are destroyed",
);
same([e.lp[0], e.lp[1]], [8000, 8000], "no battle damage either way");

// 7. LP gain cannot overflow: a 3,000,000,000 LP gain stops at the 10,000,000 LP cap instead of wrapping negative.
const heal = `do local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) x:SetCode(EVENT_PHASE|PHASE_STANDBY) x:SetCountLimit(1) x:SetOperation(function() Duel.Recover(0,3000000000,REASON_EFFECT) end) Duel.RegisterEffect(x,0) end`;
e.start(
  Array(40).fill(BEWD),
  Array(40).fill(BEWD),
  8000,
  8000,
  5,
  7,
  [],
  [],
  heal,
);
firstIdle();
same(e.lp[0], LP_CAP, "a 3,000,000,000 LP gain lands on the 10,000,000 LP cap");
ok(!e.finished, "and the duel goes on");
console.log(
  `PASS 1,000,000 ATK/DEF/damage cap in the core, ∞ on screen (${checks} checks)`,
);
