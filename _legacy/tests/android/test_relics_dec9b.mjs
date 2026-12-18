// The user's second batch of relic picks of 2026-12-09 (relics_dec9b.py), run in the real core with the Lua passives.py
// writes: 12 relics (10 with duel rules), 3 shadow relics with duel rules and Set It Up's search, 5 fused relics with duel
// rules. Prices, recipes, art, shop rules and translations: tests/game/test_relics_dec9b.py.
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
  "substitution_jutsu",
  "feral_instinct",
  "territory",
  "court_audience",
  "crump_card",
  "tainted_goddess_blessing",
  "silent_rite",
  "ritual_archive",
  "divine_knowledge",
  "blessing_of_mars",
  "cursed_sands_of_time",
  "cursed_barbarians_rage",
  "cursed_heartstrings",
  "apex_predator",
  "oblivion_fusion_destruction",
  "unbound_rite",
  "overwhelming_power",
  "agents_of_heaven",
];
const BEWD = id("Blue-Eyes White Dragon");
const scripts = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
base={'curses':[],'challenge_level':0,'character':0}
out={k:passives.script(dict(base,artifacts=[k] if k else []),telemetry=False) for k in ${JSON.stringify(["", ...KEYS])}}
out['cursed_set_it_up']=passives.script(dict(base,artifacts=['cursed_set_it_up'],set_it_up_cards=[${BEWD}]),telemetry=False)
print(json.dumps(out))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
assert.ok(
  scripts.cursed_set_it_up.includes(`ipairs({${BEWD}})`),
  "Set It Up: the chosen card is in the script",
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
const toExtra = (code, p = 0) =>
  `Duel.SendtoDeck(Duel.CreateToken(${p},${code}),${p},SEQ_DECKTOP,REASON_RULE)`;
const field = (code, p = 0) =>
  `Duel.MoveToField(Duel.CreateToken(${p},${code}),${p},${p},LOCATION_FZONE,POS_FACEUP,true)`;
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
    setup = "",
    main = "",
    turns = 3,
    plan = () => null,
    look = () => {},
  },
) {
  try {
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
  } catch (error) {
    throw new Error(`${key || "no relic"}: start ${error.message}`);
  }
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
      try {
        e.respond(own);
      } catch (error) {
        throw new Error(
          `${key || "no relic"}: ${error.message} (turn ${e.turn}, ${JSON.stringify(own)}, prompt ${m.type})`,
        );
      }
      continue;
    }
    try {
      if (m.type === M.SELECT_IDLECMD) {
        e.respond({
          type: R.SELECT_IDLECMD,
          action: m.to_ep ? I.TO_EP : I.TO_BP,
          index: null,
        });
        continue;
      }
    } catch (error) {
      throw new Error(
        `${key || "no relic"}: End Phase ${error.message} (turn ${e.turn}, player ${m.player}, to_ep ${m.to_ep})`,
      );
    }
    try {
      if (m.type === M.SELECT_BATTLECMD) {
        e.respond(
          m.to_m2 || m.to_ep
            ? {
                type: R.SELECT_BATTLECMD,
                action: m.to_m2 ? B.TO_M2 : B.TO_EP,
                index: null,
              }
            : { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 },
        );
        continue;
      }
    } catch (error) {
      throw new Error(
        `${key || "no relic"}: battle ${error.message} (turn ${e.turn})`,
      );
    }
    try {
      e.respond(e.auto());
    } catch (error) {
      throw new Error(
        `${key || "no relic"}: auto ${error.message} (turn ${e.turn}, prompt ${m.type} player ${m.player})`,
      );
    }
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
const yes = (m) =>
  (m.type === M.SELECT_YESNO || m.type === M.SELECT_EFFECTYN) && m.player === 0
    ? {
        type: m.type === M.SELECT_YESNO ? R.SELECT_YESNO : R.SELECT_EFFECTYN,
        yes: true,
      }
    : null;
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
function specialOn(t, name, p = 0) {
  let done = false;
  return (m) => {
    if (done || m.type !== M.SELECT_IDLECMD || m.player !== p || e.turn !== t)
      return null;
    const k = (m.special_summons || []).findIndex((c) => c.code === id(name));
    if (k < 0) return null;
    done = true;
    return {
      type: R.SELECT_IDLECMD,
      action: I.SELECT_SPECIAL_SUMMON,
      index: k,
    };
  };
}
function activateOn(t, test, p = 0) {
  let done = false;
  return (m) => {
    if (done || m.type !== M.SELECT_IDLECMD || m.player !== p || e.turn !== t)
      return null;
    const k = (m.activates || []).findIndex(test);
    if (k < 0) return null;
    done = true;
    return { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k };
  };
}
const atkOf = (n, p = 0) => named(n, p).map((c) => c.attack),
  either =
    (...fs) =>
    (m) => {
      for (const f of fs) {
        const r = f(m);
        if (r) return r;
      }
      return null;
    };
try {
  let seen = {};
  // Substitution Jutsu: their Book of Moon targets your Armed Ninja: it goes back to the hand and Strike Ninja comes from
  // the Deck face-down (a different name).
  play("substitution_jutsu", {
    deck: fill("Strike Ninja"),
    enemy: fill("Kuriboh"),
    setup: at(id("Armed Ninja")) + " " + toHand(id("Book of Moon"), 1),
    turns: 2,
    plan: either(
      activateOn(2, (c) => c.code === id("Book of Moon"), 1),
      yes,
      (m) => pick0(m, 2),
    ),
  });
  assert.deepEqual(
    [
      named("Armed Ninja", 0, L.HAND).length,
      named("Strike Ninja").map((c) => c.position),
    ],
    [1, [8]],
    "Substitution Jutsu: back to the hand, Strike Ninja face-down",
  );

  // Feral Instinct: Mother Grizzly 1400 + 300 attacks face-up Defense Position Kuriboh (200 DEF): 1500 piercing damage.
  // The opponent's deck has no hand effects: the CPU now discards Kuriboh from its hand to take no battle damage.
  play("feral_instinct", {
    enemy: fill("Blue-Eyes White Dragon"),
    setup:
      at(id("Mother Grizzly")) +
      " " +
      at(id("Kuriboh"), 1, "POS_FACEUP_DEFENSE"),
    plan: attackOn(3),
  });
  assert.equal(
    e.lp[1],
    8000 - 1500,
    "Feral Instinct: +300 in your Battle Phase and piercing",
  );

  // Territory: 2 Beasts: a Battle Ox they Special Summon loses 500 ATK/DEF; with 1 Beast nothing happens.
  const oxIn = `Duel.SpecialSummon(Duel.CreateToken(1,${id("Battle Ox")}),0,1,1,false,false,POS_FACEUP_ATTACK)`;
  for (const [beasts, want] of [
    [2, [1200]],
    [1, [1700]],
  ]) {
    play("territory", {
      setup: Array.from({ length: beasts }, () => at(id("Wolf"))).join(" "),
      turns: 1,
      main: `if t==1 then ${oxIn} end`,
      look: () => {
        seen.ox = atkOf("Battle Ox", 1);
      },
    });
    assert.deepEqual(seen.ox, want, `Territory with ${beasts} Beast(s)`);
  }

  // Apex Predator: 1 Beast is enough, -800; Wolf 1200 + 500 destroys that Battle Ox (900): gain 1700 (its original ATK).
  play("apex_predator", {
    setup: at(id("Wolf")),
    main: `if t==1 then ${oxIn} end`,
    plan: attackOn(3),
    look: (t) => {
      if (t === 1) seen.apex = [atkOf("Wolf"), atkOf("Battle Ox", 1)];
    },
  });
  assert.deepEqual(
    seen.apex,
    [[1700], [900]],
    "Apex Predator: Beast +500, their Summon -800",
  );
  assert.deepEqual(
    [e.lp[0], e.lp[1]],
    [8000 + 1700, 8000 - 800],
    "Apex Predator: LP equal to Battle Ox's original ATK",
  );

  // Court Audience: Celtic Guardian is the Normal Summon, then Jack's Knight (Level 5) without Tributing.
  play("court_audience", {
    deck: fill("Celtic Guardian"),
    setup: toHand(id("Jack's Knight")),
    turns: 1,
    plan: either(
      summonOn(1, "Celtic Guardian"),
      summonOn(1, "Jack's Knight"),
      (m) =>
        m.type === M.SELECT_OPTION && m.player === 0
          ? ((seen.noTribute = m.options.map(Number).includes(90)),
            {
              type: R.SELECT_OPTION,
              index: Math.max(0, m.options.map(Number).indexOf(90)),
            })
          : null,
    ),
  });
  assert.ok(
    seen.noTribute,
    "Court Audience: the no-Tribute Summon is offered by name",
  );
  assert.deepEqual(
    [named("Jack's Knight").length, named("Celtic Guardian").length],
    [1, 1],
    "Court Audience: Jack's Knight as the extra Summon, no Tribute",
  );

  // Crump Card: their Battle Ox goes back to the hand: Celtic Guardian +500 ATK/DEF.
  play("crump_card", {
    setup: at(id("Celtic Guardian")) + " " + at(id("Battle Ox"), 1),
    turns: 1,
    main: `if t==1 then Duel.SendtoHand(Duel.GetFieldGroup(1,LOCATION_MZONE,0),nil,REASON_EFFECT) end`,
    look: () => {
      seen.crump = named("Celtic Guardian").map((c) => [c.attack, c.defense]);
    },
  });
  assert.deepEqual(seen.crump, [[1900, 1700]], "Crump Card: +500 ATK/DEF");

  // Tainted Goddess Blessing: Celtic Guardian and Battle Ox are treated as Flame Swordsman's materials; Polymerization
  // then Fusion Summons it from them.
  seen = {};
  play("tainted_goddess_blessing", {
    deck: fill("Kuriboh"),
    setup: [
      at(id("Celtic Guardian")),
      at(id("Battle Ox")),
      toExtra(id("Flame Swordsman")),
      toHand(id("Polymerization")),
    ].join(" "),
    turns: 1,
    plan: either(
      (m) => {
        if (m.type === M.SELECT_IDLECMD && m.player === 0 && !seen.blessed) {
          const k = m.activates.findIndex(
            (c) => Number(c.description) === 1150,
          );
          seen.offered = k >= 0;
          if (k >= 0) {
            seen.blessed = true;
            return {
              type: R.SELECT_IDLECMD,
              action: I.SELECT_ACTIVATE,
              index: k,
            };
          }
        }
        return null;
      },
      (m) =>
        seen.blessed
          ? activateOn(1, (c) => c.code === id("Polymerization"))(m)
          : null,
    ),
  });
  assert.ok(seen.offered, "Tainted Goddess Blessing: offered as an action");
  assert.equal(
    named("Flame Swordsman").length,
    1,
    "Tainted Goddess Blessing: Polymerization accepts them",
  );
  // Flag 2e2289b1 (Dec 14): XYZ-Dragon Cannon names 3 materials, so 2 targets can never make it: not offered for it.
  seen = {};
  play("tainted_goddess_blessing", {
    deck: fill("Kuriboh"),
    setup: [
      at(id("Celtic Guardian")),
      at(id("Battle Ox")),
      toExtra(id("XYZ-Dragon Cannon")),
    ].join(" "),
    turns: 1,
    look: (t, m) => {
      seen.offered3 = m.activates.some((c) => Number(c.description) === 1150);
    },
  });
  assert.equal(
    seen.offered3,
    false,
    "Tainted Goddess Blessing: a 3-material Fusion is not offered",
  );

  // Silent Rite: Paladin of White Dragon (Level 4) from the hand by Tributing Celtic Guardian, no Ritual Spell.
  play("silent_rite", {
    deck: fill("Mystical Space Typhoon"),
    setup:
      at(id("Celtic Guardian")) + " " + toHand(id("Paladin of White Dragon")),
    turns: 1,
    plan: specialOn(1, "Paladin of White Dragon"),
  });
  assert.deepEqual(
    [named("Paladin of White Dragon").length, named("Celtic Guardian").length],
    [1, 0],
    "Silent Rite: Ritual Summoned with a Tribute",
  );

  const noBls = `Duel.SendtoDeck(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_HAND,0,nil,${id("Black Luster Soldier")}),nil,SEQ_DECKSHUFFLE,REASON_RULE)`;
  // Ritual Archive: Black Luster Ritual Summons Black Luster Soldier from the Deck (two Level 4 Tributes). Unbound Rite too.
  for (const key of ["ritual_archive", "unbound_rite"]) {
    play(key, {
      deck: fill("Black Luster Soldier", "Mystical Space Typhoon"),
      setup: [
        at(id("Celtic Guardian")),
        at(id("Battle Ox")),
        toHand(id("Black Luster Ritual")),
        noBls,
      ].join(" "),
      turns: 1,
      plan: activateOn(1, (c) => c.code === id("Black Luster Ritual")),
    });
    assert.equal(
      named("Black Luster Soldier").length,
      1,
      key + ": Black Luster Soldier from the Deck",
    );
  }
  // Without it, the Deck's copy cannot be used.
  play("", {
    deck: fill("Black Luster Soldier", "Mystical Space Typhoon"),
    setup: [
      at(id("Celtic Guardian")),
      at(id("Battle Ox")),
      toHand(id("Black Luster Ritual")),
      noBls,
    ].join(" "),
    turns: 1,
    plan: (m) => {
      if (m.type === M.SELECT_IDLECMD && m.player === 0)
        seen.blr = m.activates.some(
          (c) => c.code === id("Black Luster Ritual"),
        );
      return null;
    },
  });
  assert.equal(
    seen.blr,
    false,
    "no relic: Black Luster Ritual has no Ritual Monster to Summon from the hand",
  );

  // Unbound Rite (user, 2026-12-15): a Ritual Summon from the hand with Tributes, no once-per-turn, the Normal Summon kept.
  seen = { n: 0 };
  play("unbound_rite", {
    deck: fill("Mystical Space Typhoon"),
    setup: [
      at(id("Celtic Guardian")),
      at(id("Battle Ox")),
      at(id("Gemini Elf")),
      toHand(id("Paladin of White Dragon")),
      toHand(id("Paladin of White Dragon")),
      toHand(id("Paladin of White Dragon")),
      toHand(id("Kuriboh")),
    ].join(" "),
    turns: 1,
    plan: (m) => {
      if (m.type !== M.SELECT_IDLECMD || m.player !== 0 || e.turn !== 1)
        return null;
      const k = m.special_summons.findIndex(
        (c) =>
          c.code === id("Paladin of White Dragon") && c.location === L.HAND,
      );
      if (k >= 0 && seen.n < 2) {
        seen.n++;
        return {
          type: R.SELECT_IDLECMD,
          action: I.SELECT_SPECIAL_SUMMON,
          index: k,
        };
      }
      seen.summons = m.summons.length;
      return null;
    },
  });
  assert.deepEqual(
    [named("Paladin of White Dragon").length >= 2, seen.summons > 0],
    [true, true],
    "Unbound Rite: two Ritual Summons from the hand in one turn, and the Normal Summon is still there",
  );
  seen = {};
  play("unbound_rite", {
    deck: fill("Mystical Space Typhoon"),
    setup: toHand(id("Paladin of White Dragon")),
    turns: 1,
    plan: (m) => {
      if (
        m.type === M.SELECT_IDLECMD &&
        m.player === 0 &&
        e.turn === 1 &&
        seen.offered === undefined
      )
        seen.offered = m.special_summons.some(
          (c) => c.code === id("Paladin of White Dragon"),
        );
      return null;
    },
  });
  assert.equal(
    seen.offered,
    false,
    "Unbound Rite: no Tributes, no Ritual Summon without a Ritual Spell",
  );
  // Its Ritual Spells need no Tributes and summon any Ritual Monster: Black Luster Ritual, an empty field, Paladin in the Deck.
  const noPal = `Duel.SendtoDeck(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_HAND,0,nil,${id("Paladin of White Dragon")}),nil,SEQ_DECKSHUFFLE,REASON_RULE)`;
  play("unbound_rite", {
    deck: fill("Paladin of White Dragon", "Mystical Space Typhoon"),
    setup: [
      toHand(id("Black Luster Ritual")),
      toHand(id("Kuriboh")),
      noPal,
    ].join(" "),
    turns: 1,
    plan: activateOn(1, (c) => c.code === id("Black Luster Ritual")),
  });
  assert.deepEqual(
    [
      named("Paladin of White Dragon").length,
      mine(0, L.HAND).filter((c) => c.code === id("Kuriboh")).length,
    ],
    [1, 1],
    "Unbound Rite: Black Luster Ritual Ritual Summons Paladin of White Dragon from the Deck with no Tribute",
  );

  // The Divine Knowledge from Agents: Normal Summon Mars: The Sanctuary in the Sky from the Deck (only Mars and it there).
  const deckCount = {};
  for (const key of ["", "divine_knowledge"])
    (play(key, {
      deck: fill(
        "The Agent of Force - Mars",
        "Kuriboh",
        "Kuriboh",
        "The Sanctuary in the Sky",
      ),
      turns: 1,
      plan: either(summonOn(1, "The Agent of Force - Mars"), pick0),
      look: () => {},
      main: "",
    }),
      (deckCount[key] = mine(0, L.DECK).length));
  assert.equal(
    deckCount[""] - deckCount.divine_knowledge,
    1,
    "Divine Knowledge: one card added",
  );

  // Blessing of Mars: no script errors with the Sanctuary out.
  play("blessing_of_mars", {
    setup: field(56433456) + " " + at(id("The Agent of Force - Mars")),
    turns: 2,
  });

  // Agents of Heaven: activating The Sanctuary in the Sky Special Summons Agents from the Deck.
  play("agents_of_heaven", {
    deck: fill("The Agent of Force - Mars", "Kuriboh"),
    setup: toHand(56433456),
    turns: 1,
    plan: either(
      activateOn(1, (c) => c.code === 56433456),
      pick0,
    ),
  });
  assert.ok(
    named("The Agent of Force - Mars").length >= 1,
    "Agents of Heaven: Agents from the Deck",
  );

  // Overwhelming Power: Blue-Eyes from the Deck in the first Standby Phase; it destroys Battle Ox: 1300 battle + 1700 burn,
  // and Level 7+ monsters gain 500.
  play("overwhelming_power", {
    deck: fill("Kuriboh", "Blue-Eyes White Dragon"),
    setup: at(id("Battle Ox"), 1),
    plan: either(attackOn(3), pick0),
  });
  assert.deepEqual(
    [atkOf("Blue-Eyes White Dragon").slice(0, 1), e.lp[1]],
    [[3500], 8000 - 1300 - 1700],
    "Overwhelming Power: Standby Summon, burn, +500",
  );

  // Oblivion Fusion Destruction: Flame Swordsman from the Extra Deck by banishing its materials from the Deck; destroyed,
  // they come back.
  seen = {};
  play("oblivion_fusion_destruction", {
    deck: fill(
      "Flame Manipulator",
      "Masaki the Legendary Swordsman",
      "Kuriboh",
    ),
    setup: toExtra(id("Flame Swordsman")),
    plan: specialOn(1, "Flame Swordsman"),
    main: `if t==3 then Duel.Destroy(Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_MZONE,0,nil,${id("Flame Swordsman")}),REASON_EFFECT) end`,
    look: (t) => {
      seen[t] = {
        fs: named("Flame Swordsman").length,
        banished: mine(0, L.REMOVED).length,
        mats:
          named("Flame Manipulator").length +
          named("Masaki the Legendary Swordsman").length,
      };
    },
  });
  assert.deepEqual(
    seen[3],
    { fs: 0, banished: 0, mats: 2 },
    "Oblivion Fusion Destruction: Fusion Summoned turn 1, materials back when it left",
  );

  // Sands of Time: 2 cards from each Deck at the start of each End Phase.
  const decks = {};
  for (const key of ["", "cursed_sands_of_time"]) {
    play(key, {
      look: (t) => {
        if (t === 3)
          decks[key] = [mine(0, L.DECK).length, mine(1, L.DECK).length];
      },
    });
  }
  assert.deepEqual(
    [
      decks[""][0] - decks.cursed_sands_of_time[0],
      decks[""][1] - decks.cursed_sands_of_time[1],
    ],
    [2, 2],
    "Sands of Time: 2 each",
  );

  // Barbarian's Rage: no script errors.
  seen = {};
  play("cursed_barbarians_rage", {
    setup: at(id("Battle Ox")) + " " + at(id("Kuriboh"), 1),
    turns: 2,
    plan: (m) => {
      if (m.type === M.SELECT_IDLECMD && e.turn === 2 && m.player === 1)
        seen.ep = seen.ep ?? m.to_ep;
      return null;
    },
  });
  assert.deepEqual(
    [seen.ep, named("Kuriboh", 1).length],
    [false, 0],
    "Barbarian's Rage: their Kuriboh had to attack Battle Ox",
  );

  // Heartstrings: +1000 LP gives +500, a 400 LP payment -200, the End Phase's 500 damage -250.
  seen = {};
  play("cursed_heartstrings", {
    setup: at(id("Celtic Guardian")),
    main: "if t==1 then Duel.Recover(0,1000,REASON_EFFECT) Duel.PayLPCost(0,400) end",
    look: (t) => {
      seen[t] = atkOf("Celtic Guardian");
    },
  });
  assert.deepEqual(
    [seen[1], seen[3]],
    [[1700], [1450]],
    "Heartstrings: half the LP gained or lost",
  );

  // Set It Up: the chosen Blue-Eyes (1 copy, at the bottom of a shuffled Deck) is in hand at the start.
  const one = [...Array(39).fill(id("Kuriboh")), BEWD];
  play("cursed_set_it_up", {
    deck: one,
    turns: 1,
    look: () => {
      seen.setup =
        named("Blue-Eyes White Dragon", 0, L.HAND).length +
        named("Blue-Eyes White Dragon").length;
    },
  });
  assert.equal(seen.setup, 1, "Set It Up: the card is in hand");

  console.log(
    "PASS Dec 9 second batch: relics, shadow relics and fused relics in the real core",
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
