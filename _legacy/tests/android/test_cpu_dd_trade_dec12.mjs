// The CPU against D.D. Assailant (Discord Dec 12, Grist: "ai is very scared of monsters like D.D. Assailant"; dev: "make it
// attack with its weakest option that still goes over it if it's not the strongest monster on its field AND that monster
// has more than 500 more ATK than the second strongest monster on its field"). In the real core: the player (side 0) has a
// face-up D.D. Assailant (1700), the CPU (side 1) has Summoned Skull and a second monster.
//   runtime/ai/node.exe android/test_cpu_dd_trade_dec12.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const fill = (...names) =>
  Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
const at = (n, p) =>
  `Duel.MoveToField(Duel.CreateToken(${p},${id(n)}),${p},${p},LOCATION_MZONE,POS_FACEUP_ATTACK,true)`;
const hooks = (setup) =>
  `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)`;
// Turn 1 is the player's, who passes; turn 2 is the CPU's. Returns the CPU's attacks (attacker ATK -> target or 'direct').
function cpuTurn(...cpu) {
  e.start(
    fill("Card Destruction"),
    fill("Card Destruction"),
    8000,
    8000,
    5,
    5,
    [],
    [],
    hooks(`${at("D.D. Assailant", 0)} ${cpu.map((n) => at(n, 1)).join(" ")}`),
  );
  const attacks = [];
  for (let i = 0; i < 4000 && e.pending && !e.finished && e.turn <= 2; i++) {
    const m = e.pending;
    if (m.player === 0) {
      if (m.type === M.SELECT_IDLECMD) {
        e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
        continue;
      }
      if (m.type === M.SELECT_BATTLECMD) {
        e.respond({
          type: R.SELECT_BATTLECMD,
          action: m.to_m2 ? B.TO_M2 : B.TO_EP,
          index: null,
        });
        continue;
      }
    }
    const r = e.auto();
    if (
      m.type === M.SELECT_BATTLECMD &&
      m.player === 1 &&
      r?.action === B.SELECT_BATTLE
    )
      attacks.push(e.query(1, L.MZONE)[m.attacks[r.index].sequence]?.attack);
    e.respond(r);
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    "no script errors",
  );
  return {
    attacks,
    lp: e.lp[0],
    assailant: e.query(0, L.MZONE).filter(Boolean).length,
    cpu: e
      .query(1, L.MZONE)
      .filter(Boolean)
      .map((c) => c.attack),
  };
}
let s;
// 1. Summoned Skull 2500 + Vorse Raider 1900 (600 apart): Vorse Raider takes D.D. Assailant with it, then Skull hits directly.
s = cpuTurn("Summoned Skull", "Vorse Raider");
assert.equal(
  s.attacks[0],
  1900,
  "the lesser monster attacks D.D. Assailant first: " + JSON.stringify(s),
);
assert.equal(s.assailant, 0, "D.D. Assailant is gone: " + JSON.stringify(s));
assert.deepEqual(
  s.cpu,
  [2500],
  "Summoned Skull stays, Vorse Raider is banished with it: " +
    JSON.stringify(s),
);
assert.equal(
  s.lp,
  8000 - 200 - 2500,
  "200 battle damage, then Summoned Skull attacks directly: " +
    JSON.stringify(s),
);
// 2. Blue-Eyes White Dragon 3000 + Summoned Skull 2500 (only 500 apart): no trade, as before.
s = cpuTurn("Blue-Eyes White Dragon", "Summoned Skull");
assert.deepEqual(
  s.attacks,
  [],
  "no attack into D.D. Assailant: " + JSON.stringify(s),
);
assert.equal(s.assailant, 1);
// 3. Summoned Skull alone: it is the strongest monster, so it never trades.
s = cpuTurn("Summoned Skull");
assert.deepEqual(
  s.attacks,
  [],
  "the strongest monster never trades: " + JSON.stringify(s),
);
// 4. Summoned Skull + Vorse Raider + Gemini Elf (1900, 1900): the weakest one that goes over it is still a 1900, never Skull.
s = cpuTurn("Summoned Skull", "Vorse Raider", "Mystical Elf");
assert.equal(
  s.attacks[0],
  1900,
  "a 1900 attacker takes the trade, not Summoned Skull and not the 800 Mystical Elf: " +
    JSON.stringify(s),
);
assert.ok(!s.cpu.includes(1900) && s.cpu.includes(2500), JSON.stringify(s));
console.log("PASS CPU vs D.D. Assailant: a lesser monster takes the trade");
