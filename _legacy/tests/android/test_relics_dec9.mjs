// The user's relic picks of 2026-12-09 (relics_dec9.py), run in the real core with the Lua passives.py writes: 8 relics
// (Infernal Tithe, Infernal Recruiter, Vanguard Call, Inherited Blade, Funeral Pyre, Riptide, Tailwind, Bedrock) and 10
// fused relics. Prices, recipes, art and translations: tests/game/test_relics_dec9.py.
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
  : fs.existsSync(root + "../../../python/python.exe")
    ? root + "../../../python/python.exe"
    : "python";
const KEYS = [
  "infernal_tithe",
  "infernal_recruiter",
  "vanguard_call",
  "inherited_blade",
  "funeral_pyre",
  "riptide",
  "tailwind",
  "bedrock",
  "dark_rulers_court",
  "banner_of_the_vanguard",
  "legacy_of_the_sword",
  "heavenly_court",
  "dimensional_sovereign",
  "inferno_crown",
  "maelstrom",
  "cyclone_crown",
  "gaias_bulwark",
  "wildfire",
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
  named = (n, p = 0, loc = L.MZONE) =>
    mine(p, loc).filter((c) => c.code === id(n));
const fill = (...names) =>
  Array.from({ length: 40 }, (_, i) => id(names[i % names.length]));
const at = (code, p = 0, pos = "POS_FACEUP_ATTACK") =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_MZONE,${pos},true)`;
const toHand = (code, p = 0) =>
  `Duel.SendtoHand(Duel.CreateToken(${p},${code}),${p},REASON_RULE)`;
const equip = (spell, monster) =>
  `Duel.Equip(0,Duel.CreateToken(0,${id(spell)}),Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id(monster)}):GetFirst())`;
const hooks = (
  setup,
  main,
) => `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)
local m=Effect.GlobalEffect() m:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) m:SetCode(EVENT_PHASE_START|PHASE_MAIN1) m:SetOperation(function(e) if Duel.GetTurnPlayer()~=0 then return end local t=Duel.GetTurnCount() ${main} end) Duel.RegisterEffect(m,0)`;
let prompts = [];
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
  prompts = [];
  for (
    let i = 0;
    i < 4000 && e.pending && !e.finished && e.turn <= turns;
    i++
  ) {
    const m = e.pending;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && !looked.has(e.turn)) {
      looked.add(e.turn);
      look(e.turn, m);
    }
    if (
      m.player === 0 &&
      [M.SELECT_CARD, M.SELECT_YESNO, M.SELECT_EFFECTYN].includes(m.type)
    )
      prompts.push({ turn: e.turn, type: m.type });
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
const pick1 = (m, t) =>
  m.type === M.SELECT_CARD &&
  m.player === 1 &&
  (t === undefined || e.turn === t)
    ? { type: R.SELECT_CARD, indicies: [0] }
    : null;
const pick0 = (m, t) =>
  m.type === M.SELECT_CARD &&
  m.player === 0 &&
  (t === undefined || e.turn === t)
    ? { type: R.SELECT_CARD, indicies: [0] }
    : null;
const yes = (m) =>
  (m.type === M.SELECT_YESNO || m.type === M.SELECT_EFFECTYN) && m.player === 0
    ? {
        type: m.type === M.SELECT_YESNO ? R.SELECT_YESNO : R.SELECT_EFFECTYN,
        yes: true,
      }
    : null;
// Turn `t`: player `p` goes to the Battle Phase once and attacks with the first attacker the core lists.
function attackOn(t, p = 0) {
  let bp = false,
    hit = false;
  return (m) => {
    if (
      m.type === M.SELECT_IDLECMD &&
      m.player === p &&
      e.turn === t &&
      m.to_bp &&
      !bp
    ) {
      bp = true;
      return { type: R.SELECT_IDLECMD, action: I.TO_BP, index: null };
    }
    if (
      m.type === M.SELECT_BATTLECMD &&
      m.player === p &&
      e.turn === t &&
      !hit &&
      m.attacks.length
    ) {
      hit = true;
      return { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 };
    }
    return null;
  };
}
// Normal Summon the first listed copy of `name` at your turn `t`.
function summonOn(t, name) {
  let done = false;
  return (m) => {
    if (done || m.type !== M.SELECT_IDLECMD || m.player !== 0 || e.turn !== t)
      return null;
    const k = m.summons.findIndex((c) => c.code === id(name));
    if (k < 0) return null;
    done = true;
    return { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: k };
  };
}
const atkOf = (n, p = 0) => named(n, p).map((c) => c.attack);
try {
  // Infernal Tithe: an LP payment and an effect damage this turn: Summoned Skull 2500 + 400 + 400; gone next turn.
  let seen = {};
  play("infernal_tithe", {
    setup: at(id("Summoned Skull")),
    main: "if t==1 then Duel.PayLPCost(0,500) Duel.Damage(0,300,REASON_EFFECT) end",
    look: (t) => {
      seen[t] = atkOf("Summoned Skull");
    },
  });
  assert.deepEqual(
    seen[1],
    [3300],
    "Infernal Tithe: +400 per payment and per effect damage",
  );
  assert.deepEqual(
    seen[3],
    [2500],
    "Infernal Tithe: until the end of the turn",
  );

  // Infernal Recruiter: a destroyed Fiend searches a Fiend with 1500 or less ATK, once per Duel.
  const deckCount = {};
  for (const key of ["", "infernal_recruiter"])
    play(key, {
      deck: fill("Vilepawn Archfiend"),
      setup: at(id("Summoned Skull")) + " " + at(id("Summoned Skull")),
      plan: (m) => pick0(m),
      main: `if t==1 or t==3 then Duel.Destroy(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Summoned Skull")}):GetFirst(),REASON_EFFECT) end`,
      look: (t) => {
        if (t === 3) deckCount[key] = mine(0, L.DECK).length;
      },
    });
  assert.equal(
    deckCount[""] - deckCount.infernal_recruiter,
    1,
    "Infernal Recruiter: one search for two destroyed Fiends (once per Duel)",
  );

  // Vanguard Call: Normal Summon Celtic Guardian, then a Level 4 Warrior from the hand in Defense Position; not Buster Blader (Level 7).
  play("vanguard_call", {
    deck: fill("Celtic Guardian"),
    setup: toHand(id("Buster Blader")),
    turns: 1,
    plan: (m) => summonOn(1, "Celtic Guardian")(m) || pick0(m),
  });
  assert.deepEqual(
    named("Celtic Guardian")
      .map((c) => c.position)
      .sort(),
    [1, 4],
    "Vanguard Call: a second Celtic Guardian in face-up Defense Position",
  );
  assert.equal(
    named("Buster Blader").length,
    0,
    "Vanguard Call: Level 4 or lower only",
  );

  seen = {};
  // Banner of the Vanguard: Warriors +500; the Special Summon takes any Level (Buster Blader, Level 7).
  play("banner_of_the_vanguard", {
    deck: fill("Celtic Guardian"),
    setup: toHand(id("Buster Blader")),
    turns: 1,
    plan: (m) =>
      summonOn(1, "Celtic Guardian")(m) ||
      (m.type === M.SELECT_CARD && m.player === 0
        ? ((seen.offer = m.selects.map((c) => c.code)),
          {
            type: R.SELECT_CARD,
            indicies: [
              Math.max(
                0,
                m.selects.findIndex((c) => c.code === id("Buster Blader")),
              ),
            ],
          })
        : null),
  });
  assert.ok(
    seen.offer?.includes(id("Buster Blader")),
    "Banner: Buster Blader offered " + seen.offer,
  );
  assert.deepEqual(
    atkOf("Buster Blader"),
    [3100],
    "Banner of the Vanguard: any Level, +500",
  );
  assert.deepEqual(
    atkOf("Celtic Guardian"),
    [1900],
    "Banner of the Vanguard: +500 ATK to Warriors",
  );

  // Inherited Blade: Battle Ox (equipped with Axe of Despair) is destroyed: the Axe goes on to Celtic Guardian. A second
  // destroyed equipped monster the same turn keeps its Equip in the GY; one that only returns to the hand gives nothing.
  seen = {};
  play("inherited_blade", {
    setup: [
      at(id("Battle Ox")),
      at(id("Celtic Guardian")),
      equip("Axe of Despair", "Battle Ox"),
    ].join(" "),
    turns: 1,
    plan: (m) => pick0(m),
    main: `if t==1 then Duel.Destroy(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Battle Ox")}),REASON_EFFECT) end`,
    look: () => {
      seen.atk = atkOf("Celtic Guardian");
      seen.grave = named("Axe of Despair", 0, L.GRAVE).length;
    },
  });
  assert.deepEqual(
    [seen.atk, seen.grave],
    [[2400], 0],
    "Inherited Blade: the Axe is equipped to Celtic Guardian",
  );
  play("inherited_blade", {
    setup: [
      at(id("Battle Ox")),
      at(id("Celtic Guardian")),
      equip("Axe of Despair", "Battle Ox"),
    ].join(" "),
    turns: 1,
    plan: (m) => pick0(m),
    main: `if t==1 then Duel.SendtoHand(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Battle Ox")}),nil,REASON_EFFECT) end`,
    look: () => {
      seen.atk = atkOf("Celtic Guardian");
    },
  });
  assert.deepEqual(
    seen.atk,
    [1400],
    "Inherited Blade: not when the monster only leaves the field",
  );

  // Legacy of the Sword: Buster Blader returns to the hand: its two Equips can move. Mother Grizzly (a Beast-Warrior) can
  // take only the Axe (Legendary Sword is Warrior-only); Celtic Guardian takes both, and with 2 Equips it survives Duel.Destroy.
  seen = {};
  const holder = [
    at(id("Buster Blader")),
    equip("Axe of Despair", "Buster Blader"),
    equip("Legendary Sword", "Buster Blader"),
  ].join(" ");
  const bounce = `Duel.SendtoHand(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Buster Blader")}),nil,REASON_EFFECT)`;
  play("legacy_of_the_sword", {
    deck: fill("Celtic Guardian"),
    setup: holder + " " + at(id("Mother Grizzly")),
    turns: 1,
    plan: (m) => pick0(m),
    main: `if t==1 then ${bounce} end`,
    look: () => {
      seen.grizzly = atkOf("Mother Grizzly");
    },
  });
  assert.deepEqual(
    seen.grizzly,
    [2400],
    "Legacy of the Sword: each Equip that can goes on, here only the Axe",
  );
  play("legacy_of_the_sword", {
    deck: fill("Blue-Eyes White Dragon"),
    setup: holder + " " + at(id("Celtic Guardian")),
    plan: (m) => pick0(m),
    main: `if t==1 then ${bounce} end if t==3 then Duel.Destroy(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Celtic Guardian")}),REASON_EFFECT) end`,
    look: (t) => {
      seen[t] = atkOf("Celtic Guardian");
    },
  });
  assert.deepEqual(seen[1], [2700], "Legacy of the Sword: both Equips move");
  assert.deepEqual(
    seen[3],
    [2700],
    "Legacy of the Sword: 2 Equips keep it from destruction by card effects",
  );

  // Funeral Pyre / Inferno Crown: a destroyed FIRE monster burns 600 / 1000; Inferno Crown's battle win adds half the
  // destroyed monster's original ATK (Battle Ox 1700: 850), and FIRE gets +400 ATK/DEF.
  play("funeral_pyre", {
    setup: at(id("Flame Swordsman")),
    turns: 1,
    main: `if t==1 then Duel.Destroy(Duel.GetFieldGroup(0,LOCATION_MZONE,0),REASON_EFFECT) end`,
  });
  assert.equal(e.lp[1], 7400, "Funeral Pyre: 600");
  play("inferno_crown", {
    setup: [
      at(id("Flame Swordsman")),
      at(id("Flame Swordsman")),
      at(id("Battle Ox"), 1),
    ].join(" "),
    turns: 3,
    plan: attackOn(3),
    main: `if t==1 then Duel.Destroy(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Flame Swordsman")}):GetFirst(),REASON_EFFECT) end`,
    look: (t) => {
      if (t === 1) seen.flame = atkOf("Flame Swordsman");
    },
  });
  assert.deepEqual(seen.flame, [2200], "Inferno Crown: FIRE +400 ATK");
  assert.equal(
    e.lp[1],
    8000 - 1000 - 500 - 850,
    "Inferno Crown: 1000 for the destroyed FIRE, 500 battle damage, 850 for half of Battle Ox",
  );

  // Riptide: Mother Grizzly attacks Summoned Skull and is destroyed: the Skull returns to the hand. Maelstrom does it too,
  // and with 3 face-up WATER monsters its Ignition Effect returns a card the opponent controls.
  const attack3 = attackOn(3);
  play("riptide", {
    setup: at(id("Mother Grizzly")) + " " + at(id("Summoned Skull"), 1),
    plan: (m) => attack3(m) || pick0(m, 3),
  });
  assert.deepEqual(
    [mine(1).length, named("Summoned Skull", 1, L.HAND).length],
    [0, 1],
    "Riptide: the Skull went back to the hand",
  );
  seen = {};
  play("maelstrom", {
    setup: [
      at(id("Penguin Soldier")),
      at(id("Penguin Soldier")),
      at(id("Penguin Soldier")),
      at(id("Summoned Skull"), 1),
    ].join(" "),
    turns: 1,
    plan: (m) => {
      if (m.type === M.SELECT_IDLECMD && m.player === 0 && !seen.used) {
        const k = m.activates.findIndex((c) => Number(c.description) === 1150);
        seen.offered = k >= 0;
        if (k >= 0) {
          seen.used = true;
          return {
            type: R.SELECT_IDLECMD,
            action: I.SELECT_ACTIVATE,
            index: k,
          };
        }
      }
      return pick0(m);
    },
    look: () => {
      seen.def = named("Penguin Soldier").map((c) => c.defense);
    },
  });
  assert.deepEqual(seen.def, [900, 900, 900], "Maelstrom: WATER +400 DEF");
  assert.ok(seen.offered, "Maelstrom: offered with 3 face-up WATER monsters");
  assert.equal(
    named("Summoned Skull", 1, L.HAND).length,
    1,
    "Maelstrom: the Skull went back to the hand",
  );

  // Tailwind: Normal Summon Harpie Lady: their Set Mirror Force goes back to the hand. Cyclone Crown takes any card.
  play("tailwind", {
    deck: fill("Harpie Lady"),
    setup: `Duel.SSet(1,Duel.CreateToken(1,${id("Mirror Force")}))`,
    turns: 1,
    plan: (m) => summonOn(1, "Harpie Lady")(m) || pick0(m),
  });
  assert.equal(
    named("Mirror Force", 1, L.HAND).length,
    1,
    "Tailwind: Mirror Force returned",
  );
  play("cyclone_crown", {
    deck: fill("Harpie Lady"),
    setup: at(id("Summoned Skull"), 1),
    turns: 1,
    plan: (m) => summonOn(1, "Harpie Lady")(m) || pick0(m),
    look: () => {},
  });
  assert.deepEqual(
    [named("Summoned Skull", 1, L.HAND).length, atkOf("Harpie Lady")],
    [1, [1700]],
    "Cyclone Crown: any card returned, WIND +400 ATK",
  );
  // Cyclone Crown: their Battle Ox attacks your only monster, Harpie Lady: you make it a direct attack (1700 to you).
  play("cyclone_crown", {
    setup: at(id("Harpie Lady")) + " " + at(id("Battle Ox"), 1),
    turns: 2,
    plan: (m) => attackOn(2, 1)(m) || yes(m),
  });
  assert.deepEqual(
    [e.lp[0], named("Harpie Lady").length],
    [6300, 1],
    "Cyclone Crown: direct attack instead",
  );

  // Bedrock: their Kuriboh attacks your Defense Position Giant Soldier of Stone (2000 DEF): 1700 x2 to them.
  play("bedrock", {
    setup:
      at(id("Giant Soldier of Stone"), 0, "POS_FACEUP_DEFENSE") +
      " " +
      at(id("Kuriboh"), 1),
    turns: 2,
    plan: (
      (a) => (m) =>
        a(m) || pick1(m, 2)
    )(attackOn(2, 1)),
  });
  assert.equal(e.lp[1], 8000 - 3400, "Bedrock: double the reflected damage");

  // Gaia's Bulwark (Dec 10: Barbarian's Rage joined the recipe). At the start of their Battle Phase you may change 1 of their
  // Defense Position monsters to face-up Attack Position; Attack Position monsters they control must then attack:
  // Kuriboh into Giant Soldier of Stone's 2400 DEF: 2100 reflected, doubled. They may still skip the Battle Phase
  // (no forced Battle Phase any more), and if you decline, the Kuriboh stays in Defense Position.
  const bulwark = (accept, skip) => {
    seen = {};
    play("gaias_bulwark", {
      setup:
        at(id("Giant Soldier of Stone"), 0, "POS_FACEUP_DEFENSE") +
        " " +
        at(id("Kuriboh"), 1, "POS_FACEUP_DEFENSE"),
      turns: 2,
      plan: (m) => {
        if (m.type === M.SELECT_CARD && m.player === 0 && e.turn === 2) {
          seen.asked = true;
          return { type: R.SELECT_CARD, indicies: accept ? [0] : null };
        }
        if (m.player !== 1 || e.turn !== 2) return null;
        if (m.type === M.SELECT_IDLECMD) {
          seen.ep = seen.ep ?? m.to_ep;
          return {
            type: R.SELECT_IDLECMD,
            action: skip && m.to_ep ? I.TO_EP : m.to_bp ? I.TO_BP : I.TO_EP,
            index: null,
          };
        }
        if (m.type === M.SELECT_BATTLECMD) {
          seen.leave = seen.leave ?? (m.to_m2 || m.to_ep);
          if (m.attacks.length)
            return {
              type: R.SELECT_BATTLECMD,
              action: B.SELECT_BATTLE,
              index: 0,
            };
          return {
            type: R.SELECT_BATTLECMD,
            action: m.to_m2 ? B.TO_M2 : B.TO_EP,
            index: null,
          };
        }
        return pick1(m, 2);
      },
    });
  };
  bulwark(true, false);
  assert.equal(
    seen.ep,
    true,
    "Gaia's Bulwark: they may skip their Battle Phase (no forced Battle Phase)",
  );
  assert.equal(
    seen.asked,
    true,
    "Gaia's Bulwark: you are asked which Defense Position monster to change",
  );
  assert.equal(
    seen.leave,
    false,
    "Gaia's Bulwark: no leaving the Battle Phase while the changed Kuriboh can attack",
  );
  assert.equal(
    e.lp[1],
    8000 - 4200,
    "Gaia's Bulwark: Kuriboh changed to Attack Position and attacked: 2100 x2",
  );
  bulwark(false, false);
  assert.equal(
    e.lp[1],
    8000,
    "Gaia's Bulwark: declined, Kuriboh stays in Defense Position and does not attack",
  );
  bulwark(true, true);
  assert.equal(
    seen.asked,
    undefined,
    "Gaia's Bulwark: no Battle Phase, no change",
  );
  assert.equal(
    e.lp[1],
    8000,
    "Gaia's Bulwark: skipping the Battle Phase is allowed",
  );
  // Your own Attack Position monsters are free (Barbarian's Rage's drawback is not part of the fused relic).
  seen = {};
  play("gaias_bulwark", {
    setup: at(id("Giant Soldier of Stone")),
    turns: 3,
    plan: (m) => {
      if (m.type === M.SELECT_BATTLECMD && m.player === 0 && e.turn === 3) {
        seen.free = seen.free ?? (m.to_m2 || m.to_ep);
      }
      if (
        m.type === M.SELECT_IDLECMD &&
        m.player === 0 &&
        e.turn === 3 &&
        m.to_bp &&
        !seen.bp
      ) {
        seen.bp = true;
        return { type: R.SELECT_IDLECMD, action: I.TO_BP, index: null };
      }
      return null;
    },
  });
  assert.equal(
    seen.free,
    true,
    "Gaia's Bulwark: your own monsters need not attack",
  );

  // Wildfire: Spirit of Flames 1700 + 600 (Pyro) + 200 (FIRE) destroys Kuriboh (its own +300 in your Battle
  // Phase: 2500 battle damage) + 1000 (no Kuriboh in
  // their hand to stop the battle damage).
  play("wildfire", {
    enemy: fill("Blue-Eyes White Dragon"),
    setup: at(id("Spirit of Flames")) + " " + at(id("Kuriboh"), 1),
    plan: attackOn(3),
    look: (t) => {
      if (t === 1) seen.spirit = atkOf("Spirit of Flames");
    },
  });
  assert.deepEqual(seen.spirit, [2500], "Wildfire: Pyro +600, FIRE +200");
  assert.equal(
    e.lp[1],
    8000 - 2500 - 1000,
    "Wildfire: 1000 for the battle win",
  );

  // Dark Ruler's Court: Summoned Skull 2500+600; an LP payment adds 300 for good; a Fiend sent from the hand to the GY
  // Special Summons Vilepawn Archfiend from the Deck, once per turn.
  seen = {};
  play("dark_rulers_court", {
    deck: fill("Vilepawn Archfiend"),
    setup:
      at(id("Summoned Skull")) +
      " " +
      toHand(id("Kuriboh")) +
      " " +
      toHand(id("Kuriboh")),
    plan: (m) => pick0(m),
    main: `if t==1 then Duel.PayLPCost(0,500) Duel.SendtoGrave(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_HAND,0,nil,${id("Kuriboh")}),REASON_EFFECT) end`,
    look: (t) => {
      seen[t] = {
        skull: atkOf("Summoned Skull"),
        vile: named("Vilepawn Archfiend").length,
      };
    },
  });
  assert.deepEqual(
    seen[1],
    { skull: [3400], vile: 1 },
    "Dark Ruler's Court: +600, +300 per payment, one Fiend from the Deck for two sent from the hand",
  );
  // Turn 3: the +300 stays, and Vilepawn Archfiend's Standby Phase upkeep (500 LP) is one more payment.
  assert.deepEqual(
    seen[3].skull,
    [3700],
    "Dark Ruler's Court: the +300 stays, +300 more for the upkeep",
  );

  // Heavenly Court: The Sanctuary in the Sky is placed; a 500 LP gain burns 500 and gives Fairies +500 until the End Phase.
  seen = {};
  play("heavenly_court", {
    deck: fill("Hysteric Fairy", "The Sanctuary in the Sky"),
    setup: at(id("Hysteric Fairy")),
    main: "if t==1 then Duel.Recover(0,500,REASON_EFFECT) end",
    look: (t) => {
      seen[t] = {
        atk: atkOf("Hysteric Fairy"),
        field: named("The Sanctuary in the Sky", 0, L.SZONE).length,
      };
    },
  });
  assert.deepEqual(
    seen[1],
    { atk: [2300], field: 1 },
    "Heavenly Court: Sanctuary placed, +ATK equal to the LP gained",
  );
  assert.deepEqual(
    seen[3].atk,
    [1800],
    "Heavenly Court: until the end of the turn",
  );
  assert.equal(e.lp[1], 7500, "Heavenly Court: damage equal to the LP gained");

  // Dimensional Sovereign: 100 ATK per banished card; a monster you banished comes back in your End Phase.
  seen = {};
  play("dimensional_sovereign", {
    setup: at(id("Battle Ox")) + " " + at(id("Celtic Guardian")),
    plan: (m) => pick0(m),
    main: `if t==1 then Duel.Remove(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Celtic Guardian")}),POS_FACEUP,REASON_EFFECT) end`,
    look: (t) => {
      seen[t] = {
        ox: atkOf("Battle Ox"),
        celtic: named("Celtic Guardian").length,
        banished: mine(0, L.REMOVED).length + mine(1, L.REMOVED).length,
      };
    },
  });
  // Turn 1: Celtic Guardian and the Standby Phase banish from the Deck: 2 banished cards, +200.
  assert.deepEqual(
    [seen[1].ox, seen[1].celtic, seen[1].banished],
    [[1900], 0, 2],
    "Dimensional Sovereign: +100 for each banished card",
  );
  assert.equal(
    seen[3].celtic,
    1,
    "Dimensional Sovereign: Special Summoned back in the End Phase",
  );
  assert.ok(
    seen[3].banished >= 1 && seen[3].ox[0] === 1700 + 100 * seen[3].banished,
    "Dimensional Sovereign: the Standby Phase banish counts too",
  );

  console.log(
    "PASS Dec 9 relics: 8 relics and 10 fused relics in the real core",
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
