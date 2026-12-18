// Rex Raptor's rework (user, 2026-12-08): the Stampede, Mimicry and Cold Blood relics (variant_relics.py) and the fused
// Pack of Tyrants and Perfect Adaptation (relic_fusions.dec8), run in the real core with the Lua passives.py writes.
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
const KEYS = [
  "stampede",
  "mimicry",
  "cold_blood",
  "pack_of_tyrants",
  "perfect_adaptation",
];
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
print(json.dumps({k:passives.script({'curses':[],'artifacts':[k] if k else [],'challenge_level':0,'character':0},telemetry=False) for k in ${JSON.stringify(["", ...KEYS])}}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
const mine = (p = 0, loc = L.MZONE) => e.query(p, loc).filter(Boolean),
  named = (n, p = 0) => mine(p).filter((c) => c.code === id(n));
const fill = (...names) =>
  Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
const at = (code, p = 0, pos = "POS_FACEUP_ATTACK") =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_MZONE,${pos},true)`;
const fieldSpell = (code) =>
  `Duel.MoveToField(Duel.CreateToken(0,${code}),0,0,LOCATION_FZONE,POS_FACEUP,true)`;
const toGrave = (code, p = 1) =>
  `Duel.SendtoGrave(Duel.CreateToken(${p},${code}),REASON_RULE)`;
const toHand = (code) =>
  `Duel.SendtoHand(Duel.CreateToken(0,${code}),0,REASON_RULE)`;
// Probe: at each of your End Phases, gain 1 LP per monster you control whose name is Blue-Eyes White Dragon (the core's
// query shows the printed code, Lua's IsCode the current name).
const named_probe = (code) =>
  `local p=Effect.GlobalEffect() p:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) p:SetCode(EVENT_PHASE_START|PHASE_END) p:SetOperation(function() if Duel.GetTurnPlayer()==0 then local n=Duel.GetMatchingGroupCount(function(c) return c:IsFaceup() and c:IsCode(${code}) end,0,LOCATION_MZONE,0,nil) if n>0 then Duel.Recover(0,n,REASON_EFFECT) end end end) Duel.RegisterEffect(p,0)`;
const hooks = (
  setup,
  main,
) => `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)
local m=Effect.GlobalEffect() m:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) m:SetCode(EVENT_PHASE_START|PHASE_MAIN1) m:SetOperation(function(e) if Duel.GetTurnPlayer()~=0 then return end local t=Duel.GetTurnCount() ${main} end) Duel.RegisterEffect(m,0)
${named_probe(BEWD)}`;
// `look(t)` at your first idle prompt of each turn, `after(t)` at every later one (after an activation).
function play(
  key,
  {
    deck = fill("Blue-Eyes White Dragon"),
    enemy = fill("Kuriboh"),
    setup = "",
    main = "",
    turns = 3,
    plan = () => null,
    look = () => {},
    after = () => {},
  },
) {
  e.start(
    deck,
    enemy,
    8000,
    8000,
    5,
    5,
    [],
    [],
    hooks(setup, main) + "\n" + scripts[key],
  );
  const looked = new Set();
  for (
    let i = 0;
    i < 4000 && e.pending && !e.finished && e.turn <= turns;
    i++
  ) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      if (!looked.has(e.turn)) {
        looked.add(e.turn);
        look(e.turn, m);
      } else after(e.turn, m);
    }
    const own = plan(m);
    if (own) {
      e.respond(own);
      continue;
    }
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
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    (key || "no relic") + ": no script errors",
  );
}
// Your turn `t`: go to the Battle Phase once and attack with the first attacker listed, as long as the core lists one
// (a second attack in a row is listed again).
function attackOn(t) {
  let bp = false;
  return (m) => {
    if (
      m.type === M.SELECT_IDLECMD &&
      m.player === 0 &&
      e.turn === t &&
      m.to_bp &&
      !bp
    ) {
      bp = true;
      return { type: R.SELECT_IDLECMD, action: I.TO_BP, index: null };
    }
    if (
      m.type === M.SELECT_BATTLECMD &&
      m.player === 0 &&
      e.turn === t &&
      m.attacks.length
    )
      return { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 };
    return null;
  };
}
// Your turn `t`: activate the first effect of `code` once.
function activateOn(t, code) {
  let done = false;
  return (m) => {
    if (m.type !== M.SELECT_IDLECMD || m.player !== 0 || e.turn !== t || done)
      return null;
    const index = m.activates.findIndex((a) => a.code === code);
    if (index < 0) return null;
    done = true;
    return { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index };
  };
}
const stats = (c) => [c.code, c.attack, c.defense];
const RACE = {
  ZOMBIE: 0x10,
  ROCK: 0x100,
  DRAGON: 0x2000,
  DINOSAUR: 0x10000,
  REPTILE: 0x80000,
};
const GAGAGIGO = id("Gagagigo"),
  MECHALEON = id("Mechaleon"),
  OX = id("Battle Ox"),
  BEWD = id("Blue-Eyes White Dragon"),
  TYRANNO = id("Black Tyranno"),
  URABY = id("Uraby");
const WASTELAND = id("Wasteland"),
  OCEAN = id("A Legendary Ocean");
try {
  // Cold Blood: Gagagigo 1850/1000 under Wasteland becomes a Dinosaur, Zombie and Rock too (so Wasteland's own +200 lands on
  // it): 1850+300+200. Battle Ox gets nothing. Turn 3 the Field Spell is gone: back to a plain Reptile.
  let seen = {};
  play("cold_blood", {
    setup: at(GAGAGIGO) + " " + at(OX) + " " + fieldSpell(WASTELAND),
    main: "if t==3 then Duel.Destroy(Duel.GetMatchingGroup(aux.TRUE,0,LOCATION_FZONE,0,nil),REASON_EFFECT) end",
    look: (t) => {
      seen[t] = {
        gigo: named("Gagagigo").map((c) => [
          c.attack,
          c.defense,
          Number(c.race),
        ]),
        ox: named("Battle Ox").map((c) => [c.attack, c.defense]),
      };
    },
  });
  assert.deepEqual(
    seen[1].gigo,
    [[2350, 1500, RACE.REPTILE | RACE.DINOSAUR | RACE.ZOMBIE | RACE.ROCK]],
    "Cold Blood under Wasteland: +300 and the Types it boosts",
  );
  assert.deepEqual(
    seen[1].ox,
    [[1700, 1000]],
    "Cold Blood: a Beast gets nothing",
  );
  assert.deepEqual(
    seen[3].gigo,
    [[1850, 1000, RACE.REPTILE]],
    "Cold Blood: no Field Spell, no bonus",
  );
  // A Legendary Ocean boosts WATER, not a Type: +300 (and the Ocean's own +200 for a WATER monster), no new Type.
  play("cold_blood", {
    setup: at(GAGAGIGO) + " " + fieldSpell(OCEAN),
    turns: 1,
    look: (t) => {
      seen[t] = named("Gagagigo").map((c) => [c.attack, Number(c.race)]);
    },
  });
  assert.deepEqual(
    seen[1],
    [[2350, RACE.REPTILE]],
    "Cold Blood under A Legendary Ocean: +300, still only a Reptile",
  );

  // Stampede: Black Tyranno destroys a Battle Ox and attacks again (once per turn): 2 of 3 Oxen gone, 1 without the relic.
  for (const [key, left] of [
    ["", 2],
    ["stampede", 1],
  ]) {
    play(key, {
      setup: at(TYRANNO) + " " + [1, 1, 1].map(() => at(OX, 1)).join(" "),
      plan: attackOn(3),
    });
    assert.equal(
      named("Battle Ox", 1).length,
      left,
      (key || "no relic") + ": Battle Oxen left after turn 3",
    );
  }

  // Mimicry: turn 1 Mechaleon copies the Blue-Eyes in the opponent's GY until the End Phase (3000/2500, its name);
  // turn 3 it is Mechaleon again and can copy again.
  seen = {};
  const after = {};
  const mim1 = activateOn(1, MECHALEON),
    mim3 = activateOn(3, MECHALEON);
  play("mimicry", {
    setup: at(MECHALEON) + " " + toGrave(BEWD),
    plan: (m) => mim1(m) || mim3(m),
    look: (t) => {
      seen[t] = [...mine().map(stats), e.lp[0]];
    },
    after: (t) => {
      after[t] = mine().map(stats);
    },
  });
  assert.deepEqual(seen[1], [[MECHALEON, 800, 600], 8000], "Mimicry: before");
  assert.deepEqual(
    after[1],
    [[MECHALEON, 3000, 2500]],
    "Mimicry: Mechaleon takes the original ATK/DEF",
  );
  assert.deepEqual(
    seen[3],
    [[MECHALEON, 800, 600], 8001],
    "Mimicry: named Blue-Eyes at the End Phase, Mechaleon again next turn",
  );
  assert.equal(e.lp[0], 8002, "Mimicry: used again on turn 3");
  // Not on a non-Reptile.
  let offered = null;
  play("mimicry", {
    setup: at(OX) + " " + toGrave(BEWD),
    turns: 1,
    look: (t, m) => {
      offered = m.activates.some((a) => a.code === OX);
    },
  });
  assert.equal(offered, false, "Mimicry: a Beast cannot use it");

  // Perfect Adaptation: Reptiles +600 and every Type/Attribute; the copy lands on every Reptile and stays (turn 3).
  seen = {};
  const act = activateOn(1, GAGAGIGO);
  play("perfect_adaptation", {
    setup:
      at(GAGAGIGO) + " " + at(MECHALEON) + " " + at(OX) + " " + toGrave(BEWD),
    plan: act,
    look: (t) => {
      seen[t] = mine().map((c) => [
        ...stats(c),
        c.level,
        Number(c.race),
        Number(c.attribute),
      ]);
      seen["lp" + t] = e.lp[0];
    },
  });
  const by = (t) => Object.fromEntries(seen[t].map((c) => [c[0], c])),
    [gigo, leon, ox] = [GAGAGIGO, MECHALEON, OX].map((c) => by(1)[c]);
  assert.deepEqual(
    [gigo.slice(0, 3), leon.slice(0, 3), ox.slice(0, 3)],
    [
      [GAGAGIGO, 2450, 1000],
      [MECHALEON, 1400, 600],
      [OX, 1700, 1000],
    ],
    "Perfect Adaptation: Reptiles +600",
  );
  assert.ok(
    gigo[4] & RACE.DRAGON && gigo[4] & RACE.REPTILE && gigo[5] === 0x7f,
    "Perfect Adaptation: every Type and Attribute",
  );
  assert.equal(
    ox[4] & RACE.DRAGON,
    0,
    "Perfect Adaptation: a Beast stays a Beast",
  );
  assert.deepEqual(
    [GAGAGIGO, MECHALEON, OX].map((c) => by(3)[c].slice(0, 4)),
    [
      [GAGAGIGO, 3600, 2500, 8],
      [MECHALEON, 3600, 2500, 8],
      [OX, 1700, 1000, 4],
    ],
    "Perfect Adaptation: both Reptiles copy the Level and ATK/DEF of Blue-Eyes and keep them",
  );
  assert.deepEqual(
    [seen.lp3, e.lp[0]],
    [8002, 8004],
    "Perfect Adaptation: both are named Blue-Eyes, on turn 3 too",
  );

  // Pack of Tyrants: Black Tyranno 3200 destroys a Battle Ox, Uraby comes from the hand, and the Tyranno attacks again.
  play("pack_of_tyrants", {
    setup:
      at(TYRANNO) +
      " " +
      [1, 1, 1].map(() => at(OX, 1)).join(" ") +
      " " +
      toHand(URABY),
    plan: attackOn(3),
    look: (t) => {
      if (t === 1) seen.tyranno = named("Black Tyranno").map((c) => c.attack);
    },
  });
  assert.deepEqual(seen.tyranno, [3200], "Pack of Tyrants: Dinosaurs +600");
  assert.deepEqual(
    named("Uraby").map((c) => c.attack),
    [2100],
    "Pack of Tyrants: a Level 4 Dinosaur from the hand",
  );
  assert.ok(
    named("Battle Ox", 1).length <= 1,
    "Pack of Tyrants: the Tyranno attacked again",
  );
  console.log("Rex Raptor relics: ok");
} finally {
  e.destroy?.();
}
