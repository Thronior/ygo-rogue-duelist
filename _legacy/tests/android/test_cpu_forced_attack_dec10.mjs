// The CPU against Gaia's Bulwark and Barbarian's Rage (user, 2026-12-10: "also teach the cpu to play around the new relics"),
// in the real core with the Lua passives.py writes. Our Attack Position monsters must attack, if able; the Bulwark also lets the
// player turn one of our Defense Position monsters to Attack Position at the start of our Battle Phase. The CPU (side 1) turns
// its weak attackers to Defense, still attacks with the strong ones, and skips the Battle Phase when it would only lose.
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const KEYS = ["gaias_bulwark", "cursed_barbarians_rage"];
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
print(json.dumps({k:passives.script({'curses':[],'artifacts':[k] if k else [],'cursed_artifacts':[k] if k.startswith('cursed_') else [],'challenge_level':0,'character':0},telemetry=False) for k in ${JSON.stringify(["", ...KEYS])}}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const mine = (p, loc = L.MZONE) => e.query(p, loc).filter(Boolean),
  named = (n, p) => mine(p).filter((c) => c.code === id(n));
const fill = (...names) =>
  Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
const at = (n, p, pos = "POS_FACEUP_ATTACK") =>
  `Duel.MoveToField(Duel.CreateToken(${p},${id(n)}),${p},${p},LOCATION_MZONE,${pos},true)`;
const hooks = (setup) =>
  `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)`;
// Turn 1 is the player's (side 0), who passes; turn 2 is the CPU's. Both Decks are Spell-free filler the CPU will not summon
// over the test board (Mystical Elf is Set at most). The player says yes to the Bulwark's switch.
function cpuTurn(key, setup) {
  e.start(
    fill("Card Destruction"),
    fill("Card Destruction"),
    8000,
    8000,
    5,
    5,
    [],
    [],
    hooks(setup) + "\n" + scripts[key],
  );
  e.aiModifiers = { activeRelics: [key ? [key] : [], []] };
  const seen = { bp: false, asked: false };
  for (let i = 0; i < 4000 && e.pending && !e.finished && e.turn <= 2; i++) {
    const m = e.pending;
    if (m.type === M.SELECT_BATTLECMD && m.player === 1) seen.bp = true;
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
      if (m.type === M.SELECT_CARD && e.turn === 2) {
        seen.asked = true;
        e.respond({ type: R.SELECT_CARD, indicies: [0] });
        continue;
      }
    }
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    (key || "no relic") + ": no script errors",
  );
  return seen;
}
const pos = (c) => (c.position & 1 ? "attack" : "defense");
let s;
// 1. Gaia's Bulwark: Kuriboh in Attack Position against Summoned Skull goes to Defense, and the CPU, with nothing to win,
// skips the Battle Phase so the Bulwark cannot switch Kuriboh back and send it into the Skull.
s = cpuTurn("gaias_bulwark", at("Summoned Skull", 0) + " " + at("Kuriboh", 1));
assert.equal(named("Kuriboh", 1).length, 1, "Bulwark: Kuriboh survives");
assert.equal(
  pos(named("Kuriboh", 1)[0]),
  "defense",
  "Bulwark: Kuriboh went to Defense",
);
assert.equal(e.lp[1], 8000, "Bulwark: no forced attack damage");
assert.equal(s.bp, false, "Bulwark: Battle Phase skipped");
assert.equal(s.asked, false, "Bulwark: no switch offered");
// 2. Barbarian's Rage: Kuriboh goes to Defense, Blue-Eyes still attacks and destroys the Skull.
s = cpuTurn(
  "cursed_barbarians_rage",
  at("Summoned Skull", 0) +
    " " +
    at("Kuriboh", 1) +
    " " +
    at("Blue-Eyes White Dragon", 1),
);
assert.equal(
  named("Summoned Skull", 0).length,
  0,
  "Rage: Blue-Eyes destroyed the Skull",
);
assert.equal(named("Kuriboh", 1).length, 1, "Rage: Kuriboh survives");
assert.equal(
  pos(named("Kuriboh", 1)[0]),
  "defense",
  "Rage: Kuriboh went to Defense",
);
assert.equal(e.lp[1], 8000, "Rage: no damage to the CPU");
assert.equal(e.lp[0], 8000 - 500, "Rage: 500 damage to the player");
// 3. Gaia's Bulwark with something to win: Blue-Eyes beats the Skull (500 + a 2500 monster) and the Bulwark's worst switch,
// Kuriboh into the Skull, is gone once the Skull is destroyed first... the CPU enters the Battle Phase and attacks.
s = cpuTurn(
  "gaias_bulwark",
  at("Summoned Skull", 0) + " " + at("Blue-Eyes White Dragon", 1),
);
assert.equal(s.bp, true, "Bulwark: Battle Phase with a winning attack");
assert.equal(
  named("Summoned Skull", 0).length,
  0,
  "Bulwark: the Skull is destroyed",
);
// 4. Without either relic nothing changes: Kuriboh is left in Attack Position (the Skull would beat its DEF too).
s = cpuTurn("", at("Summoned Skull", 0) + " " + at("Kuriboh", 1));
assert.equal(
  named("Kuriboh", 1).length,
  1,
  "no relic: Kuriboh does not attack",
);
assert.equal(e.lp[1], 8000, "no relic: no damage");
console.log(
  "PASS CPU vs Gaia's Bulwark and Barbarian's Rage: weak attackers to Defense, strong ones attack, Battle Phase skipped when it only loses",
);
