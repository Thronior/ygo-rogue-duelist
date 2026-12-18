// The user's Dec 10 fused relic pick (relics_dec10.py), run in the real core with the Lua passives.py writes.
// Doomsday Clock: 300 at the start of the opponent's Standby Phase, +100 for each strike that deals damage; the first effect
// damage you would take each turn is stopped and added to the next strike. Recipe, price, art and translations:
// tests/game/test_relics_dec10.py.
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
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
base={'curses':[],'challenge_level':0,'character':0}
print(json.dumps({k:passives.script(dict(base,artifacts=[k] if k else []),telemetry=False) for k in ['','doomsday_clock']}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
assert.notEqual(
  scripts.doomsday_clock,
  scripts[""],
  "Doomsday Clock has a duel script",
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const fill = (...names) =>
  Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
const hooks = (main) =>
  `local m=Effect.GlobalEffect() m:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) m:SetCode(EVENT_PHASE_START|PHASE_MAIN1) m:SetOperation(function(e) if Duel.GetTurnPlayer()~=0 then return end local t=Duel.GetTurnCount() ${main} end) Duel.RegisterEffect(m,0)`;
// Each of your turns, at your first chance to act: both players' LP.
function play(key, { main = "", turns = 5 }) {
  e.start(
    fill("Blue-Eyes White Dragon"),
    fill("Kuriboh"),
    8000,
    8000,
    5,
    5,
    [],
    [],
    hooks(main) + "\n" + scripts[key],
  );
  const lp = {};
  for (
    let i = 0;
    i < 4000 && e.pending && !e.finished && e.turn <= turns;
    i++
  ) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && !(e.turn in lp))
      lp[e.turn] = [e.lp[0], e.lp[1]];
    if (m.type === M.SELECT_IDLECMD) {
      e.respond({
        type: R.SELECT_IDLECMD,
        action: m.to_ep ? I.TO_EP : I.TO_BP,
        index: null,
      });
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
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    key + ": no script errors",
  );
  return lp;
}
// 1. The clock grows: 300, 400, 500 on the opponent's turns 2, 4 and 6.
let lp = play("doomsday_clock", { turns: 7 });
assert.deepEqual(
  [lp[1][1], lp[3][1], lp[5][1], lp[7][1]],
  [8000, 7700, 7300, 6800],
  "Doomsday Clock: 300, then +100 each strike",
);
// 2. The first effect damage of the turn (700) is stopped and stored, the second (200) is taken; the next strike is 300+700.
lp = play("doomsday_clock", {
  main: "if t==1 then Duel.Damage(0,700,REASON_EFFECT) Duel.Damage(0,200,REASON_EFFECT) end",
});
assert.equal(
  lp[1][0],
  7800,
  "Doomsday Clock: the first 700 is stopped, the 200 after it is taken",
);
assert.deepEqual(
  [lp[3][1], lp[5][1]],
  [7000, 6600],
  "Doomsday Clock: the stopped 700 joins the next strike (1000), then 400",
);
// 3. Without the relic nothing happens to either player.
lp = play("", { main: "if t==1 then Duel.Damage(0,700,REASON_EFFECT) end" });
assert.deepEqual(
  [lp[1][0], lp[3][1]],
  [7300, 8000],
  "no relic: damage is taken and the opponent loses nothing",
);
console.log(
  "PASS Doomsday Clock in the real core: 300/400/500 strikes, first effect damage stopped and added to the next strike",
);
