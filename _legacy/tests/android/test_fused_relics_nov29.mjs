// The 11 fused relics the user picked on 2026-11-29 (relic_fusions.nov29), run in the real core with the Lua passives.py
// writes: Grimoire of Greed, Machine King's Coating, Living Monolith, Storm Conduit, Eye of the Typhoon, Rallying Banner,
// Duelist Kingdom Rules, Ocean Dominion, Labyrinth Bastion and Vampire's Feast. XxOverkillstreak420xX (coins) and Ocean
// Dominion's hidden Umi shop weight are Python rules: tests/game/test_fused_relics_nov29.py.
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
  "grimoire_of_greed",
  "machine_kings_coating",
  "living_monolith",
  "storm_conduit",
  "eye_of_the_typhoon",
  "rallying_banner",
  "duelist_kingdom_rules",
  "ocean_dominion",
  "labyrinth_bastion",
  "vampires_feast",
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
const CLONE = 190000059; // the relics' Machine Clone Token (data/custom-tokens.json, user Dec 12)
// `setup` Lua runs at the start of turn 1's Draw Phase (after any startup relic effect); `main` at the start of each of
// your Main Phase 1s with the turn number in `t`. `look(t)` is called at your first idle prompt of each turn.
const at = (code, p = 0, pos = "POS_FACEUP_ATTACK") =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_MZONE,${pos},true)`;
const hooks = (
  setup,
  main,
) => `local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_DRAW) s:SetOperation(function(e) e:Reset() ${setup} end) Duel.RegisterEffect(s,0)
local m=Effect.GlobalEffect() m:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) m:SetCode(EVENT_PHASE_START|PHASE_MAIN1) m:SetOperation(function(e) if Duel.GetTurnPlayer()~=0 then return end local t=Duel.GetTurnCount() ${main} end) Duel.RegisterEffect(m,0)`;
function play(
  key,
  {
    deck = fill("Blue-Eyes White Dragon"),
    enemy = fill("Kuriboh"),
    lp = 8000,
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
    lp,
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
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && !looked.has(e.turn)) {
      looked.add(e.turn);
      look(e.turn, m);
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
const pick0 = (m, t) =>
  m.type === M.SELECT_CARD &&
  m.player === 0 &&
  (t === undefined || e.turn === t)
    ? { type: R.SELECT_CARD, indicies: [0] }
    : null;
// Your turn `t`: go to the Battle Phase once and attack with the first attacker the core lists.
function attackOn(t) {
  let bp = false,
    hit = false;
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
      !hit &&
      m.attacks.length
    ) {
      hit = true;
      return { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 };
    }
    return null;
  };
}
const stats = (c) => [c.attack, c.defense];
try {
  // Grimoire of Greed: draw 6, discard 5, at the start of the Duel: one more card in hand than without it, 5 in the GY.
  const hands = {};
  for (const key of ["", "grimoire_of_greed"])
    play(key, {
      turns: 1,
      look: () => {
        hands[key] = [mine(0, L.HAND).length, mine(0, L.GRAVE).length];
      },
    });
  assert.deepEqual(
    hands.grimoire_of_greed,
    [hands[""][0] + 1, hands[""][1] + 5],
    "Grimoire of Greed: +1 card in hand, 5 discarded",
  );

  // Machine King's Coating: Mechanicalchaser 1850 -> 2450; its Clone Token at your End Phase shows the same 2450.
  // Turn 3 it destroys Kuriboh by battle: Metalzoa comes from the Deck, ignoring its Summoning conditions.
  let seen = {};
  const attack3 = attackOn(3);
  play("machine_kings_coating", {
    deck: [...fill("Blue-Eyes White Dragon").slice(0, 39), id("Metalzoa")],
    setup: at(id("Mechanicalchaser")) + " " + at(id("Kuriboh"), 1),
    plan: (m) => pick0(m) || attack3(m),
    look: (t) => {
      seen[t] = {
        chaser: named("Mechanicalchaser").map(stats),
        clone: mine()
          .filter((c) => c.code === CLONE)
          .map(stats),
        zoa: named("Metalzoa").length,
      };
    },
  });
  assert.deepEqual(seen[1].chaser, [[2450, 800]], "Machine +600 ATK");
  assert.deepEqual(
    seen[3].clone,
    [[2450, 800]],
    "a Clone Token with the same ATK/DEF at your End Phase",
  );
  assert.equal(
    named("Metalzoa").length,
    1,
    "Metalzoa Special Summoned after the battle win",
  );
  assert.equal(mine(1).length, 0, "Kuriboh was destroyed");

  // Living Monolith: Giant Soldier of Stone 1300/2000 -> 1900/2600. Twice per turn one of your face-up monsters can turn
  // face-down: after two, Battle Ox has no action left. A Rock Normal Summoned this turn can change position.
  let acts = {},
    flipped = 0;
  play("living_monolith", {
    deck: fill("Giant Soldier of Stone"),
    setup: [
      at(id("Giant Soldier of Stone")),
      at(id("Giant Soldier of Stone")),
      at(id("Battle Ox")),
    ].join(" "),
    turns: 1,
    look: () => {
      acts.rock = named("Giant Soldier of Stone").map(stats);
    },
    plan: (m) => {
      if (m.type !== M.SELECT_IDLECMD || m.player !== 0 || e.turn !== 1)
        return null;
      const ox = m.activates.findIndex((c) => c.code === id("Battle Ox"));
      if (flipped < 2) {
        const k = m.activates.findIndex(
          (c) => c.code === id("Giant Soldier of Stone"),
        );
        assert.ok(k >= 0, "a face-up Rock can turn itself face-down");
        flipped++;
        acts["ox" + flipped] = ox >= 0;
        return { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k };
      }
      if (!("after" in acts)) {
        acts.after = ox >= 0;
        acts.down = mine().filter((c) => c.position & 8).length;
        const s = m.summons.findIndex(
          (c) => c.code === id("Giant Soldier of Stone"),
        );
        acts.summoned = s >= 0;
        if (s >= 0)
          return { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: s };
      }
      if (!("repos" in acts)) {
        acts.repos = m.pos_changes.some(
          (c) =>
            c.code === id("Giant Soldier of Stone") &&
            c.location === L.MZONE &&
            mine().find((x) => x.sequence === c.sequence)?.position & 1,
        );
      }
      return null;
    },
  });
  assert.deepEqual(
    acts.rock,
    [
      [1900, 2600],
      [1900, 2600],
    ],
    "Rock +600 ATK/DEF",
  );
  assert.ok(
    acts.ox1 && acts.ox2,
    "Battle Ox could use it before the second use",
  );
  assert.equal(acts.after, false, "not a third time in the turn");
  assert.equal(acts.down, 2, "two monsters turned face-down");
  assert.ok(
    acts.summoned && acts.repos,
    "the Rock Normal Summoned this turn can change its battle position",
  );

  // Storm Conduit: two Thunder Kid (700) -> 700+600+300 each. Destroying one Special Summons Bolt Penguin from the Deck;
  // destroying another the same turn does not.
  seen = {};
  play("storm_conduit", {
    deck: fill("Bolt Penguin"),
    setup:
      at(id("Thunder Kid")) +
      " " +
      at(id("Thunder Kid")) +
      " " +
      at(id("Mega Thunderball"), 1),
    turns: 1,
    plan: (m) => pick0(m),
    main: `if t==1 then Duel.Destroy(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Thunder Kid")}):GetFirst(),REASON_EFFECT) end`,
    look: () => {
      seen.kid = named("Thunder Kid").map((c) => c.attack);
      seen.kami = named("Bolt Penguin").map((c) => c.attack);
    },
  });
  // At the first idle prompt one Kid is gone and Bolt Penguin (1100) is out: Kid 700+600+300x2 (Bolt Penguin and the
  // opponent's Mega Thunderball), Bolt Penguin 1100+600+300x2.
  assert.deepEqual(
    seen.kid,
    [1900],
    "the other Thunder Kid: +600, +300 for each other face-up Thunder on the field",
  );
  assert.deepEqual(
    seen.kami,
    [2300],
    "Bolt Penguin came from the Deck when a Thunder left the field",
  );
  seen = {};
  play("storm_conduit", {
    deck: fill("Bolt Penguin"),
    setup: at(id("Thunder Kid")) + " " + at(id("Thunder Kid")),
    turns: 1,
    plan: (m) => pick0(m),
    main: `if t==1 then for c in Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Thunder Kid")}):Iter() do Duel.Destroy(c,REASON_EFFECT) end end`,
    look: () => {
      seen.kami = named("Bolt Penguin").length;
    },
  });
  assert.equal(seen.kami, 1, "once per turn");

  // Eye of the Typhoon: in the opponent's End Phase (turn 2) their Set Mirror Force is destroyed; their Set monster stays Set.
  seen = {};
  play("eye_of_the_typhoon", {
    setup: `Duel.SSet(1,Duel.CreateToken(1,${id("Mirror Force")})) ${at(id("Kuriboh"), 1, "POS_FACEDOWN_DEFENSE")}`,
    turns: 3,
    plan: (m) => pick0(m, 2),
    look: (t) => {
      seen[t] = {
        st: mine(1, L.SZONE).length,
        down: mine(1).filter((c) => c.position & 8).length,
      };
    },
  });
  assert.deepEqual(
    [seen[1].st, seen[3].st],
    [1, 0],
    "the opponent's Spell/Trap was destroyed in their End Phase",
  );
  assert.equal(seen[3].down, 1, "their face-down monster stays face-down");

  // Rallying Banner at 4000 LP against 8000: Battle Ox (Level 4) 1700/1000 -> 2900/1500; Kuriboh (Level 1) 300 -> 1000.
  seen = {};
  play("rallying_banner", {
    lp: 4000,
    setup: at(id("Battle Ox")) + " " + at(id("Kuriboh")),
    turns: 1,
    look: () => {
      seen.ox = named("Battle Ox").map(stats);
      seen.kuri = named("Kuriboh").map(stats);
    },
  });
  assert.deepEqual(
    [seen.ox, seen.kuri],
    [[[2900, 1500]], [[1000, 200]]],
    "Level 4 +500 ATK/DEF, +700 ATK while behind",
  );

  // Duelist Kingdom Rules: Wasteland starts in hand. Battle Ox 1700/1000 gets 30% (2210/1300) once a Field Spell is face-up;
  // Blue-Eyes can be Normal Summoned with no Tribute.
  seen = {};
  play("duelist_kingdom_rules", {
    deck: [...fill("Blue-Eyes White Dragon").slice(0, 39), id("Wasteland")],
    setup: at(id("Battle Ox")),
    turns: 3,
    main: `if t==3 then Duel.MoveToField(Duel.CreateToken(0,${id("Mountain")}),0,0,LOCATION_FZONE,POS_FACEUP,true) end`,
    look: (t, m) => {
      seen[t] = {
        ox: named("Battle Ox").map(stats),
        wasteland:
          mine(0, L.HAND).some((c) => c.code === id("Wasteland")) ||
          mine(0, L.SZONE).some((c) => c.code === id("Wasteland")),
        blue: m.summons.some((c) => c.code === id("Blue-Eyes White Dragon")),
      };
    },
  });
  assert.ok(
    seen[1].wasteland,
    "the Field Spell was added to the starting hand",
  );
  assert.deepEqual(seen[1].ox, [[1700, 1000]], "no Field Spell, no bonus");
  assert.deepEqual(
    seen[3].ox,
    [[2210, 1300]],
    "30% of the original ATK/DEF with a face-up Field Spell",
  );
  assert.ok(seen[1].blue, "Level 8 Normal Summon without Tributes");

  // Ocean Dominion: Umi from the Deck starts face-up in the Field Zone and survives a destroying effect. Great White
  // 1600 -> 1600 + 200 (Umi) + 600.
  seen = {};
  play("ocean_dominion", {
    deck: [...fill("Blue-Eyes White Dragon").slice(0, 39), id("Umi")],
    setup: at(id("Great White")),
    turns: 1,
    main: `if t==1 then Duel.Destroy(Duel.GetFieldCard(0,LOCATION_FZONE,0),REASON_EFFECT) end`,
    look: () => {
      seen.umi = mine(0, L.SZONE).filter((c) => c.code === id("Umi")).length;
      seen.fish = named("Great White").map((c) => c.attack);
    },
  });
  assert.equal(
    seen.umi,
    1,
    "Umi placed at the start of the Duel and not destroyed by the effect",
  );
  assert.deepEqual(seen.fish, [2400], "Fish +600 ATK");

  // Labyrinth Bastion: a face-up Defense Position Giant Soldier of Stone (2000+600 DEF) attacks Kuriboh (300) on turn 3:
  // 2300 battle damage, and half of it (1150) back as LP in your End Phase.
  seen = {};
  var attackB = attackOn(3);
  play("labyrinth_bastion", {
    setup:
      at(id("Giant Soldier of Stone"), 0, "POS_FACEUP_DEFENSE") +
      " " +
      at(id("Kuriboh"), 1),
    turns: 4,
    plan: (m) => pick0(m, 3) || attackB(m),
    look: (t) => {
      seen[t] = { rock: named("Giant Soldier of Stone").map(stats) };
    },
  });
  assert.deepEqual(seen[1].rock, [[1300, 2600]], "+600 DEF");
  assert.equal(
    e.lp[1],
    8000 - 2300,
    "the Defense Position monster attacked with its DEF",
  );
  assert.equal(
    e.lp[0],
    8000 + 1150,
    "half the battle damage came back in the End Phase",
  );

  // Vampire's Feast: Battle Ox destroys Kuriboh (300): +150 LP, no +200 on top. Another effect's 1000 LP gives 1200.
  var attackV = attackOn(3);
  play("vampires_feast", {
    setup: at(id("Battle Ox")) + " " + at(id("Kuriboh"), 1),
    turns: 4,
    plan: (m) => pick0(m, 3) || attackV(m),
    main: `if t==1 then Duel.Recover(0,1000,REASON_EFFECT) end`,
  });
  assert.equal(
    e.lp[0],
    8000 + 1200 + 150,
    "half the destroyed monster's original ATK, and +200 only on the other healing",
  );
  console.log(
    "PASS Nov 29 fused relics: Grimoire of Greed, Machine King's Coating, Living Monolith, Storm Conduit, Eye of the Typhoon, Rallying Banner, Duelist Kingdom Rules, Ocean Dominion, Labyrinth Bastion, Vampire's Feast",
  );
} finally {
  try {
    e.destroy();
  } catch {}
}
