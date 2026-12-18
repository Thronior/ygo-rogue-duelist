// The CPU against the player's Straw Doll (Discord Dec 12, Liliana: "The enemies dont seem to play around scarecrow damage
// nullification effect"; user: "make the cpu understand that if the relic is in effect it should attack with it's weaker
// monster first and then the strong one"). Straw Doll: "Once per turn, during your opponent's turn, the first time you would
// take battle damage, you take no damage instead." In the real core with the Lua passives.py writes: the player (side 0) has
// an empty field, the CPU (side 1) has Summoned Skull and a weaker attacker. The weak attack goes first and uses the Doll up,
// so Summoned Skull's 2500 gets through. Without the relic, or with the rule turned off, the order is the plan's own.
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
const out = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
run=lambda k:{'curses':[],'artifacts':[k] if k else [],'cursed_artifacts':[],'challenge_level':0,'character':0}
print(json.dumps({'feedback':list(passives.ART_INFO),'doll':passives.script(run('straw_doll'),telemetry=False),'none':passives.script(run(''),telemetry=False)}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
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
// Turn 1 is the player's, who passes; turn 2 is the CPU's. Returns the CPU's attackers in order and the player's LP after.
function cpuTurn(doll, weak, { off = false } = {}) {
  e.start(
    fill("Card Destruction"),
    fill("Card Destruction"),
    8000,
    8000,
    5,
    5,
    [],
    [],
    hooks(`${at("Summoned Skull", 1)} ${at(weak, 1)}`) +
      "\n" +
      (doll ? out.doll : out.none),
  );
  e.aiModifiers = {
    activeRelics: [doll ? ["straw_doll"] : [], []],
    relicFeedback: out.feedback,
  };
  const saved = e.strawDollProbeFirst;
  if (off) e.strawDollProbeFirst = (m, r) => r;
  const order = [];
  try {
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
        order.push(e.query(1, L.MZONE)[m.attacks[r.index].sequence]?.attack);
      e.respond(r);
    }
  } finally {
    e.strawDollProbeFirst = saved;
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    "no script errors",
  );
  return { order, lp: e.lp[0] };
}
let s;
// 1. Straw Doll: Celtic Guardian (1400) attacks first and the Doll takes it; Summoned Skull's 2500 goes through.
s = cpuTurn(true, "Celtic Guardian");
assert.deepEqual(
  s.order,
  [1400, 2500],
  "weaker attacker first: " + JSON.stringify(s),
);
assert.equal(s.lp, 8000 - 2500, "only the strong attack deals damage");
// 2. The same with the rule turned off: the plan's own order (strong first) loses the 2500 to the Doll.
const old = cpuTurn(true, "Celtic Guardian", { off: true });
assert.ok(
  old.lp > s.lp,
  "the rule gets more damage through than the plan alone: " +
    JSON.stringify(old),
);
// 3. A different weak attacker (Mystical Elf, 800): still first.
s = cpuTurn(true, "Mystical Elf");
assert.deepEqual(s.order, [800, 2500], JSON.stringify(s));
assert.equal(s.lp, 8000 - 2500);
// 4. No relic: the order is left to the plan, and every attack deals its damage.
s = cpuTurn(false, "Celtic Guardian");
assert.equal(s.lp, 8000 - 2500 - 1400, JSON.stringify(s));
console.log(
  `PASS CPU vs Straw Doll: weaker attack first (without the rule the player kept ${old.lp} LP instead of ${8000 - 2500})`,
);
