// Sergei Ivanoff deck rules (Kyky's deck suggestion, Discord 2026-11-28; /cpu-deck-review). Win condition: Giant Orc
// (2200/0, Defense Position and locked for two turns after attacking) wearing Second Goblin.
// 1. Panther Warrior: attack with Giant Orc first, then Tribute the spent Orc (or Sinister Serpent) for Panther Warrior.
// 2. Boar Soldier is Normal Summoned on purpose to turn on Last Will, which takes Second Goblin for a face-up Giant Orc.
// 3. Second Goblin turns its Giant Orc back to Attack Position.
// 4. Zero Gravity, Labyrinth of Nightmare and Earthquake are used; Coach Goblin trades Tiger Axe for a draw.
// Real core staged with Debug.AddCard (seat 1 is the CPU, as test_cpu_flags_nov24.mjs), then policy checks for both seats.
import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel, M, R, I, L, B } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const read = (n) =>
  JSON.parse(
    fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url), "utf8"),
  );
const meta = read("content"),
  data = read("engine-data"),
  scripts = read("scripts"),
  all = [...meta.cards, ...meta.tokenCards];
const id = (n) => {
  const c = all.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
const e = await new MobileDuel(all).init([data, scripts]);
let checks = 0;
const POS = {
  a: "POS_FACEUP_ATTACK",
  d: "POS_FACEUP_DEFENSE",
  s: "POS_FACEDOWN_DEFENSE",
  b: "POS_FACEDOWN",
};
const add = (n, o, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${o},${o},${loc},${seq},${pos})\n`;
const item = (x) =>
  Array.isArray(x) ? { n: x[0], pos: x[1] } : { n: x, pos: "a" };
const fill = Array(12).fill("Battle Ox");
// turns: the last turn played (the CPU plays turns 2 and 4). attack: seat 0 attacks once with its first monster in turn 3.
function play({
  cpu = {},
  opp = {},
  lp = [8000, 8000],
  attack = false,
  turns = 0,
}) {
  let t = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n`;
  for (const [s, c] of [
    [0, opp],
    [1, cpu],
  ]) {
    (c.field || []).forEach((x, i) => {
      const { n, pos } = item(x);
      t += add(n, s, "LOCATION_MZONE", POS[pos], i);
    });
    (c.back || []).forEach((x, i) => {
      const { n, pos } = item(x);
      t += add(n, s, "LOCATION_SZONE", POS[pos === "a" ? "b" : pos], i);
    });
    (c.hand || []).forEach((n) => (t += add(n, s, "LOCATION_HAND", POS.b)));
    [...fill, ...(c.deck || [])].forEach(
      (n) => (t += add(n, s, "LOCATION_DECK", POS.b)),
    );
  }
  e.start(
    [],
    [],
    lp[0],
    lp[1],
    0,
    271828,
    [],
    [],
    t + "Debug.ReloadFieldEnd()\n",
    0,
  );
  e.core.startDuel(e.h);
  e.advance();
  const steps = [],
    last = turns || (attack ? 3 : 2);
  for (let i = 0; i < 800 && e.pending && !e.finished && e.turn <= last; i++) {
    const m = e.pending;
    if (m.player === 0) {
      let r;
      if (m.type === M.SELECT_IDLECMD)
        r = {
          type: R.SELECT_IDLECMD,
          action: m.to_bp && attack ? I.TO_BP : I.TO_EP,
          index: null,
        };
      else if (m.type === M.SELECT_BATTLECMD)
        r =
          attack &&
          m.attacks.length &&
          !steps.some((x) => x.startsWith("they attack"))
            ? { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 }
            : {
                type: R.SELECT_BATTLECMD,
                action: m.to_ep ? B.TO_EP : B.TO_M2,
                index: null,
              };
      else if (m.type === M.SELECT_CHAIN)
        r = { type: R.SELECT_CHAIN, index: m.forced ? 0 : null };
      else
        r =
          e
            .choices(m)
            .at(
              m.type === M.SELECT_EFFECTYN || m.type === M.SELECT_YESNO
                ? -1
                : 0,
            )?.response ?? e.auto(m);
      if (m.type === M.SELECT_BATTLECMD && r.action === B.SELECT_BATTLE)
        steps.push(`they attack ${e.name(m.attacks[r.index].code)}`);
      e.respond(r);
      continue;
    }
    const r = e.auto(m);
    if (m.type === M.SELECT_BATTLECMD && r.action === B.SELECT_BATTLE)
      steps.push(`attack ${e.name(m.attacks[r.index].code)}`);
    if (m.type === M.SELECT_CHAIN && r.index != null && m.selects?.[r.index])
      steps.push(`chain ${e.name(m.selects[r.index].code)}`);
    if (m.type === M.SELECT_UNSELECT_CARD && r.index != null)
      steps.push(`tribute ${e.name(m.select_cards[r.index].code)}`);
    if (m.type === M.SELECT_IDLECMD) {
      const l = {
        [I.SELECT_SUMMON]: ["summon", m.summons],
        [I.SELECT_MONSTER_SET]: ["set", m.monster_sets],
        [I.SELECT_ACTIVATE]: ["activate", m.activates],
        [I.SELECT_POS_CHANGE]: ["flip", m.pos_changes],
      }[r.action];
      if (l) steps.push(`${l[0]} ${e.name(l[1][r.index].code)}`);
    }
    e.respond(r);
  }
  const names = (s, l) =>
    e
      .query(s, l)
      .filter(Boolean)
      .map(
        (c) =>
          e.name(c.code) +
          (c.position & 1 ? "" : c.position & 4 ? "(def)" : "(set)"),
      );
  assert.deepEqual(
    e.errors.filter((x) => x.trim()),
    [],
    "no script errors",
  );
  return {
    steps,
    field: names(1, L.MZONE),
    back: names(1, L.SZONE),
    grave: names(1, L.GRAVE),
    theirs: names(0, L.MZONE),
    lp: [...e.lp],
  };
}
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const has = (r, w) => {
  assert.ok(r.steps.includes(w), `${w} expected: ${r.steps.join(" > ")}`);
  checks++;
};
const never = (r, w) => {
  assert.ok(
    !r.steps.includes(w),
    `${w} must not happen: ${r.steps.join(" > ")}`,
  );
  checks++;
};
const order = (r, a, b) => {
  const i = r.steps.indexOf(a),
    j = r.steps.indexOf(b);
  assert.ok(i >= 0 && j > i, `${a} before ${b}: ${r.steps.join(" > ")}`);
  checks++;
};

// 1. Panther Warrior. Giant Orc attacks first, then pays for Panther Warrior (Kyky: it Tributed the Orc instead).
let r = play({
  cpu: { field: ["Giant Orc", "Panther Warrior"] },
  opp: { field: ["Battle Ox"] },
});
order(r, "attack Giant Orc", "attack Panther Warrior");
has(r, "tribute Giant Orc");
ok(r.lp[0] === 5500, "500 + 2000 damage: " + r.lp);
r = play({ cpu: { field: ["Panther Warrior"], hand: ["Giant Orc"] }, opp: {} });
order(r, "attack Giant Orc", "attack Panther Warrior");
ok(r.lp[0] === 3800, "2200 + 2000 direct: " + r.lp);
// Sinister Serpent is the cost before the Orc: it comes back next Standby Phase.
r = play({
  cpu: { field: ["Giant Orc", "Panther Warrior", "Sinister Serpent"] },
  opp: { field: ["Battle Ox"] },
});
has(r, "tribute Sinister Serpent");
never(r, "tribute Giant Orc");
// An Orc that has not attacked is never the cost: against Blue-Eyes neither attacks.
r = play({
  cpu: { field: ["Giant Orc", "Panther Warrior"] },
  opp: { field: ["Blue-Eyes White Dragon"] },
});
never(r, "attack Panther Warrior");
ok(
  r.field.some((x) => x.startsWith("Giant Orc")),
  "the Orc stays: " + r.field,
);

// 2. Boar Soldier + Last Will: Second Goblin from the Deck onto the face-up Giant Orc.
r = play({
  cpu: {
    field: ["Giant Orc"],
    hand: ["Boar Soldier", "Last Will"],
    deck: ["Second Goblin", "Mystic Tomato"],
  },
  opp: { field: ["Battle Ox"] },
});
order(r, "summon Boar Soldier", "activate Last Will");
ok(
  r.back.includes("Second Goblin(def)") ||
    r.back.some((x) => x.startsWith("Second Goblin")),
  "Second Goblin equipped: " + r.back,
);
// Without a Giant Orc, Boar Soldier is still only Set.
r = play({
  cpu: {
    field: ["Tiger Axe"],
    hand: ["Boar Soldier", "Last Will"],
    deck: ["Second Goblin", "Mystic Tomato"],
  },
  opp: { field: ["Battle Ox"] },
});
never(r, "summon Boar Soldier");

// 3. Second Goblin turns the locked Orc back to Attack: two direct attacks in two turns, Attack Position at the end.
r = play({ cpu: { field: ["Giant Orc", "Second Goblin"] }, opp: {}, turns: 4 });
ok(r.lp[0] === 3600, "2200 twice: " + r.lp);
ok(r.field.includes("Giant Orc"), "Orc back in Attack: " + r.field);
// Without Second Goblin the Orc attacks once and stays locked.
r = play({ cpu: { field: ["Giant Orc"] }, opp: {}, turns: 4 });
ok(r.lp[0] === 5800, "one attack only: " + r.lp);

// 4. Zero Gravity at their End Phase unlocks the Orc for our turn; against an attack it stops the attacker.
r = play({
  cpu: { field: ["Giant Orc"], back: ["Zero Gravity"] },
  opp: { field: [["Celtic Guardian", "d"]] },
  turns: 4,
});
has(r, "chain Zero Gravity");
ok(r.lp[0] === 5800, "the Orc attacks in turn 4 too: " + r.lp);
r = play({
  cpu: { field: [["Celtic Guardian", "d"]], back: ["Zero Gravity"] },
  opp: { field: ["Battle Ox"] },
  attack: true,
});
has(r, "chain Zero Gravity");
ok(
  r.field.some((x) => x.startsWith("Celtic Guardian")),
  "Celtic Guardian survives: " + r.field,
);
// Labyrinth of Nightmare: the Orc that attacked is back in Attack at our End Phase.
r = play({
  cpu: { field: ["Giant Orc"], back: ["Labyrinth of Nightmare"] },
  opp: { field: [["Celtic Guardian", "d"]] },
});
has(r, "chain Labyrinth of Nightmare");
ok(
  r.field.includes("Giant Orc"),
  "Orc in Attack after our End Phase: " + r.field,
);
// Earthquake opens a 2200/100 Jirai Gumo, not a 3000/2500 Blue-Eyes.
r = play({
  cpu: { field: ["Giant Orc"], hand: ["Earthquake"] },
  opp: { field: ["Jirai Gumo"] },
});
order(r, "activate Earthquake", "attack Giant Orc");
ok(!r.theirs.length, "Jirai Gumo destroyed: " + r.theirs);
r = play({
  cpu: { field: ["Giant Orc"], hand: ["Earthquake"] },
  opp: { field: ["Blue-Eyes White Dragon"] },
});
never(r, "activate Earthquake");

// Policy checks for both seats (staged, no core).
function staged(p, state) {
  const m = new MobileDuel(meta.cards);
  Object.assign(
    m,
    {
      data,
      lp: [8000, 8000],
      turn: 6,
      player: p,
      phase: 4,
      activeChain: [],
      battleProtected: [false, false],
      lastSummoned: [],
      attackCard: null,
      attackTarget: null,
      aiModifiers: {},
    },
    state,
  );
  const zones = {};
  m.query = (side, loc) => zones[side + ":" + loc] || [];
  m.core = {
    duelQueryCount: (_, side, loc) =>
      (zones[side + ":" + loc] || []).filter(Boolean).length,
  };
  const card = (n, side, loc, seq = 0, extra = {}) => ({
    code: id(n),
    controller: side,
    owner: side,
    location: loc,
    sequence: seq,
    position: loc === L.MZONE ? 1 : loc === L.SZONE ? 8 : 10,
    attack: data[id(n)].attack,
    defense: data[id(n)].defense,
    race: data[id(n)].race,
    level: data[id(n)].level,
    type: data[id(n)].type,
    ...extra,
  });
  const put = (side, loc, list) =>
    (zones[side + ":" + loc] = list.map((x, i) =>
      Array.isArray(x) ? card(x[0], side, loc, i, x[1]) : card(x, side, loc, i),
    ));
  return { m, put, card };
}
const GOBLIN_POS = id("Second Goblin") * 1048576 + 2;
for (const p of [0, 1]) {
  const o = 1 - p;
  // Panther Warrior's cost.
  {
    const { m, put } = staged(p, { phase: 8 });
    put(p, L.MZONE, [
      "Panther Warrior",
      ["Giant Orc", { attack_count: 1 }],
      "Giant Orc",
      "Sinister Serpent",
      "Tiger Axe",
    ]);
    put(o, L.MZONE, []);
    const [panther, spent, fresh, serpent, axe] = m.query(p, L.MZONE),
      s = smartContext(m, p, L);
    ok(
      s.pantherTributeAllowed(panther, spent, false),
      "a spent Giant Orc pays for Panther Warrior",
    );
    ok(!s.pantherTributeAllowed(panther, fresh, false), "a fresh one does not");
    ok(
      s.pantherTributeCost(serpent) < s.pantherTributeCost(spent) &&
        s.pantherTributeCost(spent) < s.pantherTributeCost(axe),
      "Serpent, then the spent Orc, then Tiger Axe",
    );
    put(p, L.SZONE, [
      [
        "Second Goblin",
        {
          position: 5,
          equipCard: { controller: p, location: L.MZONE, sequence: 1 },
        },
      ],
    ]);
    ok(
      !smartContext(m, p, L).pantherTributeAllowed(panther, spent, false),
      "not the Orc wearing Second Goblin",
    );
  }
  // Second Goblin's position effect.
  {
    const goblin = (state) => {
      const { m, put } = staged(p, state.e);
      put(p, L.MZONE, [["Giant Orc", { position: 4 }]]);
      put(o, L.MZONE, state.enemy || []);
      put(p, L.SZONE, [
        [
          "Second Goblin",
          {
            position: 5,
            equipCard: { controller: p, location: L.MZONE, sequence: 0 },
          },
        ],
      ]);
      const c = {
        ...m.query(p, L.SZONE)[0],
        description: state.desc ?? GOBLIN_POS,
      };
      if (state.orcUp) m.query(p, L.MZONE)[0].position = 1;
      return smartContext(m, p, L, state.prompt || { to_bp: true }).activation(
        c,
        false,
      );
    };
    ok(
      goblin({ e: {} }) >= 80,
      "Main Phase 1: back to Attack to attack directly",
    );
    ok(goblin({ e: {}, orcUp: true }) < 0, "never from Attack into 0 DEF");
    ok(goblin({ e: {}, desc: 2 }) < 0, "never the unequip");
    ok(
      goblin({
        e: { phase: 256 },
        enemy: ["Battle Ox"],
        prompt: { to_bp: false },
      }) >= 0,
      "Main Phase 2: 2200 ATK beats Battle Ox as a wall",
    );
    ok(
      goblin({
        e: { phase: 256 },
        enemy: ["Blue-Eyes White Dragon"],
        prompt: { to_bp: false },
      }) < 0,
      "not into Blue-Eyes",
    );
  }
  // Zero Gravity, Labyrinth of Nightmare, Earthquake, Coach Goblin.
  {
    const zero = (mine, state) => {
      const { m, put } = staged(p, state.e);
      put(p, L.MZONE, mine);
      put(o, L.MZONE, state.enemy || []);
      put(p, L.SZONE, [state.card || "Zero Gravity"]);
      if (state.attack !== undefined) {
        m.attackCard = m.query(o, L.MZONE)[0];
        m.attackTarget =
          state.attack === null ? null : m.query(p, L.MZONE)[state.attack];
      }
      return smartContext(m, p, L, state.prompt).activation(
        m.query(p, L.SZONE)[0],
        state.chain ?? true,
      );
    };
    ok(
      zero([["Giant Orc", { position: 4 }]], {
        e: { player: o, phase: 512 },
        enemy: ["Battle Ox"],
      }) >= 0,
      "their End Phase: unlock the Orc",
    );
    ok(
      zero([["Mystic Tomato", { position: 4 }]], {
        e: { player: o, phase: 512 },
        enemy: ["Battle Ox"],
      }) < 0,
      "not for a Mystic Tomato that can switch by hand",
    );
    ok(
      zero([["Celtic Guardian", { position: 4 }]], {
        e: { player: o, phase: 8 },
        enemy: ["Battle Ox"],
        attack: 0,
      }) >= 0,
      "stops Battle Ox destroying Celtic Guardian",
    );
    ok(
      zero(["Blue-Eyes White Dragon"], {
        e: { player: o, phase: 8 },
        enemy: ["Gemini Elf"],
        attack: 0,
      }) < 0,
      "not against an attack that only loses",
    );
    ok(
      zero([["Celtic Guardian", { position: 4 }]], {
        e: {
          player: o,
          phase: 8,
          activeChain: [{ player: p, code: id("Sakuretsu Armor"), link: 1 }],
        },
        enemy: ["Battle Ox"],
        attack: 0,
      }) < 0,
      "not on top of our own Sakuretsu Armor",
    );
    ok(
      zero(["Mystic Tomato"], {
        e: { player: o, phase: 8 },
        enemy: ["Battle Ox", ["Summoned Skull", { position: 4 }]],
        attack: 0,
      }) < 0,
      "not when their Defense Summoned Skull would then attack",
    );
    ok(
      zero([["Giant Orc", { position: 1 }]], {
        card: "Labyrinth of Nightmare",
        chain: false,
        prompt: { to_bp: true },
      }) >= 0,
      "Labyrinth with a face-up Giant Orc",
    );
    ok(
      zero(["Tiger Axe"], {
        card: "Labyrinth of Nightmare",
        chain: false,
        prompt: { to_bp: true },
      }) < 0,
      "no Labyrinth without one",
    );
    const quake = (enemy) => {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, ["Giant Orc"]);
      put(o, L.MZONE, [enemy]);
      put(p, L.HAND, ["Earthquake"]);
      const orc = m.query(p, L.MZONE)[0];
      return smartContext(m, p, L, {
        to_bp: true,
        pos_changes: [orc],
        summons: [],
      }).activation(m.query(p, L.HAND)[0], false);
    };
    ok(quake("Jirai Gumo") >= 0, "Earthquake: Jirai Gumo has 100 DEF");
    ok(quake("Blue-Eyes White Dragon") < 0, "Blue-Eyes has 2500 DEF");
    const coach = (hand) => {
      const { m, put } = staged(p, { phase: 512 });
      put(p, L.MZONE, ["Coach Goblin"]);
      put(p, L.HAND, hand);
      put(p, L.DECK, Array(10).fill("Battle Ox"));
      return smartContext(m, p, L).activation(m.query(p, L.MZONE)[0], true);
    };
    ok(coach(["Tiger Axe"]) >= 0, "Coach Goblin trades Tiger Axe");
    ok(coach(["Panther Warrior"]) < 0, "no Normal Monster, no trade");
    {
      const { m, put } = staged(p, {
        phase: 512,
        effect: { code: id("Coach Goblin"), player: p },
      });
      put(p, L.HAND, ["Battle Steer", "Tiger Axe"]);
      const [steer, axe] = m.query(p, L.HAND),
        s = smartContext(m, p, L);
      ok(
        s.targetScore("Coach Goblin", axe, {}) >
          s.targetScore("Coach Goblin", steer, {}),
        "Coach Goblin returns Tiger Axe before Battle Steer",
      );
    }
  }
  // Boar Soldier + Last Will line, and Last Will's pick.
  {
    const line = (field) => {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, field);
      put(p, L.HAND, ["Boar Soldier", "Last Will"]);
      put(p, L.DECK, ["Second Goblin", "Mystic Tomato"]);
      const boar = m.query(p, L.HAND)[0];
      return smartContext(m, p, L, {
        to_bp: true,
        summons: [boar],
        monster_sets: [boar],
        activates: [],
      }).comboChoice(() => true)?.id;
    };
    ok(
      line(["Giant Orc"]) === "boar-will",
      "Boar Soldier for Last Will with a face-up Giant Orc",
    );
    ok(line(["Tiger Axe"]) !== "boar-will", "not without one");
    const pick = (field) => {
      const { m, put } = staged(p, {
        effect: { code: id("Last Will"), player: p },
      });
      put(p, L.MZONE, field);
      put(p, L.DECK, ["Second Goblin", "Mystic Tomato"]);
      const [goblin, tomato] = m.query(p, L.DECK),
        s = smartContext(m, p, L);
      return (
        s.targetScore("Last Will", goblin, {}) >
        s.targetScore("Last Will", tomato, {})
      );
    };
    ok(pick(["Giant Orc"]), "Last Will takes Second Goblin for the Orc");
    // Second Goblin goes face-up to equip a bare Orc; not without one.
    const equip = (field) => {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, field);
      put(p, L.HAND, ["Second Goblin", "Jirai Gumo"]);
      const [goblin, gumo] = m.query(p, L.HAND);
      return smartContext(m, p, L, {
        to_bp: true,
        summons: [goblin, gumo],
        monster_sets: [goblin, gumo],
        activates: [],
      }).comboChoice(() => true)?.id;
    };
    ok(
      equip(["Giant Orc"]) === "goblin-equip",
      "Second Goblin before Jirai Gumo beside a Giant Orc",
    );
    ok(equip(["Tiger Axe"]) !== "goblin-equip", "not without one");
    {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, ["Giant Orc"]);
      put(p, L.HAND, ["Second Goblin"]);
      m.attackLocks = new Map([
        [
          `${p}:0`,
          {
            code: id("Spellbinding Circle"),
            controller: o,
            location: L.SZONE,
            sequence: 0,
          },
        ],
      ]);
      const g = m.query(p, L.HAND)[0];
      ok(
        smartContext(m, p, L, {
          to_bp: true,
          summons: [g],
          monster_sets: [g],
          activates: [],
        }).comboChoice(() => true)?.id !== "goblin-equip",
        "not onto an Orc held by Spellbinding Circle",
      );
    }
    // Frontline Base keeps Second Goblin in hand until a Giant Orc is face-up.
    const base = (field) => {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, field);
      put(p, L.HAND, ["Second Goblin"]);
      put(p, L.DECK, ["Giant Orc", "Battle Ox"]);
      put(p, L.SZONE, [["Frontline Base", { position: 5 }]]);
      return smartContext(m, p, L, { to_bp: true }).activation(
        m.query(p, L.SZONE)[0],
        false,
      );
    };
    ok(base(["Giant Orc"]) >= 0, "Frontline Base with a Giant Orc");
    ok(base(["Tiger Axe"]) < 0, "held without one");
  }
  // Zero Gravity spares floaters; Earthquake needs a real attacker; Sakuretsu Armor saves a 0 DEF Orc.
  {
    const zero = (mine, enemy) => {
      const { m, put } = staged(p, { player: o, phase: 8 });
      put(p, L.MZONE, mine);
      put(o, L.MZONE, enemy);
      put(p, L.SZONE, ["Zero Gravity"]);
      m.attackCard = m.query(o, L.MZONE)[0];
      m.attackTarget = m.query(p, L.MZONE)[0];
      return smartContext(m, p, L, {}).activation(m.query(p, L.SZONE)[0], true);
    };
    ok(
      zero([["Sinister Serpent", { position: 8 }]], ["Battle Ox"]) < 0,
      "not for a Set Sinister Serpent",
    );
    ok(
      zero([["Celtic Guardian", { position: 4 }]], ["Battle Ox"]) >= 0,
      "for a Celtic Guardian",
    );
    const quake = (hand, trap) => {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, []);
      put(o, L.MZONE, ["Jirai Gumo"]);
      put(o, L.SZONE, trap ? [[trap, { position: 5 }]] : []);
      put(p, L.HAND, ["Earthquake", ...hand]);
      const cards = m.query(p, L.HAND);
      return smartContext(m, p, L, {
        to_bp: true,
        pos_changes: [],
        summons: cards.slice(1),
      }).activation(cards[0], false);
    };
    ok(quake(["Mystic Tomato"]) >= 0, "Mystic Tomato then beats Jirai Gumo");
    ok(quake(["Boar Soldier"]) < 0, "Boar Soldier is no attacker");
    ok(quake(["Panther Warrior"]) < 0, "nor a Panther Warrior with no Tribute");
    ok(quake(["Mystic Tomato"], "Gravity Bind") < 0, "nor under Gravity Bind");
    {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, ["Panther Warrior", "Tiger Axe"]);
      put(o, L.MZONE, ["Jirai Gumo"]);
      put(p, L.HAND, ["Earthquake"]);
      const [pw, axe] = m.query(p, L.MZONE);
      ok(
        smartContext(m, p, L, {
          to_bp: true,
          pos_changes: [axe],
          summons: [],
        }).activation(m.query(p, L.HAND)[0], false) < 0,
        "not after Panther Warrior was summoned this turn",
      );
    }
    const { m, put } = staged(p, { player: o, phase: 8 });
    put(p, L.MZONE, [["Giant Orc", { position: 4 }]]);
    put(o, L.MZONE, ["Axe Raider"]);
    put(p, L.SZONE, ["Sakuretsu Armor"]);
    m.attackCard = m.query(o, L.MZONE)[0];
    m.attackTarget = m.query(p, L.MZONE)[0];
    ok(
      smartContext(m, p, L, {}).activation(m.query(p, L.SZONE)[0], true) >= 0,
      "Sakuretsu Armor saves the 0 DEF Orc from Axe Raider",
    );
  }
}
console.log(`PASS ${checks} Sergei Ivanoff deck cases`);
