// Sergei Ivanoff Tier 3 list, Skill Drain version (Kyky, Discord 2026-11-29; /cpu-deck-review 2026-11-30). Giant Orc,
// Goblin Attack Force, Zombyra the Dark, Dark Elf, Panther Warrior and Fusilier Dragon lose their drawbacks under Skill Drain.
// 1. Skill Drain is flipped in our Main Phase 1 for our own drawback monsters (only ones that will attack), before battle.
// 2. Under Skill Drain: Zombyra attacks directly, Panther Warrior needs no Tribute, Goblin Attack Force has no 0-damage
//    penalty, Dark Elf pays nothing; Second Goblin is not summoned to equip an Orc (its equip is negated).
// 3. Dark Elf does not pay 1000 LP to attack when that leaves 1000 or less, short of lethal.
// 4. Final Attack Orders opens face-up Defense walls and unlocks Orcs; not when it exposes a weak defender.
// Real core staged with Debug.AddCard (seat 1 is the CPU, as test_sergei_deck_nov28.mjs), then policy checks for both seats.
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
  u: "POS_FACEUP",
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
const stat = (n) =>
  e
    .query(1, L.MZONE)
    .filter(Boolean)
    .find((c) => e.name(c.code) === n);

// 1. Skill Drain before the Battle Phase: the Orc attacks and stays in Attack Position. Without it the Orc locks itself.
let r = play({
  cpu: { field: ["Giant Orc"], back: ["Skill Drain"] },
  opp: { field: ["Battle Ox"] },
});
order(r, "activate Skill Drain", "attack Giant Orc");
ok(r.field.includes("Giant Orc"), "Orc still in Attack: " + r.field);
r = play({ cpu: { field: ["Giant Orc"] }, opp: { field: ["Battle Ox"] } });
ok(
  r.field.includes("Giant Orc(def)"),
  "control: the Orc locks itself without Skill Drain: " + r.field,
);
// Not for an Orc that beats nothing: Blue-Eyes faces it (the T4 rule decides, and Blue-Eyes has no effect).
r = play({
  cpu: { field: ["Giant Orc"], back: ["Skill Drain"] },
  opp: { field: ["Blue-Eyes White Dragon"] },
});
never(r, "activate Skill Drain");
// Under Skill Drain, Mystic Tomato still searches when destroyed by battle (it triggers in the GY).
r = play({
  cpu: {
    field: ["Mystic Tomato"],
    back: [["Skill Drain", "u"]],
    deck: ["Witch of the Black Forest"],
  },
  opp: { field: ["Battle Ox"] },
  attack: true,
});
ok(
  r.grave.includes("Mystic Tomato") &&
    r.field.some((x) => x.startsWith("Witch of the Black Forest")),
  "Tomato brought Witch under Skill Drain: " + r.field + " / " + r.grave,
);

// 2. Zombyra attacks directly under a face-up Skill Drain; without it, it never does.
r = play({
  cpu: { field: ["Zombyra the Dark"], back: [["Skill Drain", "u"]] },
  opp: {},
});
has(r, "attack Zombyra the Dark");
ok(r.lp[0] === 5900, "2100 direct: " + r.lp);
r = play({ cpu: { field: ["Zombyra the Dark"] }, opp: {} });
never(r, "attack Zombyra the Dark");
// Panther Warrior attacks with no Tribute under Skill Drain.
r = play({
  cpu: {
    field: ["Panther Warrior", "Mystic Tomato"],
    back: [["Skill Drain", "u"]],
  },
  opp: {},
});
has(r, "attack Panther Warrior");
never(r, "tribute Mystic Tomato");
ok(r.lp[0] <= 6000, "Panther hit: " + r.lp);
// Fusilier Dragon summoned without Tributes under Skill Drain keeps 2800 ATK.
r = play({
  cpu: {
    hand: ["Fusilier Dragon, the Dual-Mode Beast"],
    back: [["Skill Drain", "u"]],
  },
  opp: { field: [["Celtic Guardian", "d"]] },
});
ok(
  stat("Fusilier Dragon, the Dual-Mode Beast")?.attack === 2800,
  "Fusilier at 2800: " + stat("Fusilier Dragon, the Dual-Mode Beast")?.attack,
);

// 3. Dark Elf: at 1800 LP it does not pay 1000 for 2000 damage; at 8000 it does; under Skill Drain it attacks for free.
r = play({ cpu: { field: ["Dark Elf"] }, opp: {}, lp: [8000, 1800] });
never(r, "attack Dark Elf");
r = play({ cpu: { field: ["Dark Elf"] }, opp: {} });
has(r, "attack Dark Elf");
ok(r.lp[1] === 7000 && r.lp[0] === 6000, "paid 1000, dealt 2000: " + r.lp);
r = play({
  cpu: { field: ["Dark Elf"], back: [["Skill Drain", "u"]] },
  opp: {},
  lp: [8000, 1800],
});
has(r, "attack Dark Elf");
ok(r.lp[1] === 1800, "no LP paid: " + r.lp);
// Lethal is still taken at low LP.
r = play({ cpu: { field: ["Dark Elf"] }, opp: {}, lp: [2000, 1800] });
has(r, "attack Dark Elf");

// 4. Final Attack Orders: Spirit of the Harp's 2000 DEF wall becomes 800 ATK for Giant Orc. Not with a weak
// face-up defender of ours in front of Blue-Eyes, and not with nothing to open.
r = play({
  cpu: { field: ["Giant Orc"], back: ["Final Attack Orders"] },
  opp: { field: [["Spirit of the Harp", "d"]] },
});
order(r, "activate Final Attack Orders", "attack Giant Orc");
ok(!r.theirs.length, "Harp destroyed: " + r.theirs);
r = play({
  cpu: {
    field: ["Giant Orc", ["Mystic Tomato", "d"]],
    back: ["Final Attack Orders"],
  },
  opp: { field: ["Blue-Eyes White Dragon"] },
});
never(r, "activate Final Attack Orders");
r = play({
  cpu: { field: ["Giant Orc"], back: ["Final Attack Orders"] },
  opp: { field: ["Battle Ox"] },
});
never(r, "activate Final Attack Orders");

// Policy checks for both seats (staged, no core).
for (const p of [0, 1]) {
  const o = 1 - p,
    lpFor = (mine, theirs) => (p === 0 ? [mine, theirs] : [theirs, mine]);
  const drain = (mine, enemy, state = {}) => {
    const { m, put } = staged(p, state.e || {});
    put(p, L.MZONE, mine);
    put(o, L.MZONE, enemy);
    put(p, L.SZONE, [["Skill Drain", { position: 8 }]]);
    put(p, L.HAND, state.hand || []);
    const hand = m.query(p, L.HAND);
    return smartContext(m, p, L, {
      to_bp: true,
      summons: hand,
      monster_sets: hand,
      activates: [],
    }).activation(m.query(p, L.SZONE)[0], state.chain ?? false);
  };
  ok(
    drain(["Giant Orc"], ["Battle Ox"]) >= 80,
    "Skill Drain for an Orc that will attack",
  );
  ok(
    drain(["Giant Orc"], ["Blue-Eyes White Dragon"]) < 0,
    "not when it beats nothing",
  );
  ok(
    drain([], ["Battle Ox"], { hand: ["Dark Elf"] }) >= 80,
    "for a Dark Elf about to be summoned",
  );
  ok(
    drain([], ["Roc from the Valley of Haze"], { hand: ["Dark Elf"] }) < 0,
    "not for a Dark Elf facing Roc (it would be Set)",
  );
  ok(
    drain([], [], { hand: ["Fusilier Dragon, the Dual-Mode Beast"] }) >= 80,
    "for a Fusilier Dragon summoned without Tributes",
  );
  ok(
    drain(["Giant Orc"], ["Battle Ox"], { e: { player: o } }) < 0,
    "not on their turn from the idle rule",
  );
  ok(
    drain(["Giant Orc"], ["Battle Ox"], { e: { lp: [2000, 2000] } }) < 0,
    "not at 2000 LP",
  );
  ok(
    drain(["Giant Orc", "Exiled Force", "Second Goblin"], ["Battle Ox"]) < 0,
    "not when our own useful effects outweigh one Orc",
  );
  ok(
    drain(
      ["Giant Orc", "Mystic Tomato", "Witch of the Black Forest"],
      ["Battle Ox"],
    ) >= 80,
    "Mystic Tomato and Witch lose nothing (GY triggers)",
  );
  ok(
    !(drain(["Tiger Axe"], ["Battle Ox"]) >= 80),
    "control: no drawback monster, no Skill Drain",
  );
  // drawbackOff in the attack rules.
  {
    const { m, put } = staged(p, {});
    put(p, L.MZONE, [
      "Zombyra the Dark",
      ["Zombyra the Dark", { is_disabled: true }],
      ["Panther Warrior", { is_disabled: true }],
    ]);
    put(o, L.MZONE, []);
    const [z, zd, pwd] = m.query(p, L.MZONE),
      s = smartContext(m, p, L, { to_bp: true });
    ok(!s.attackAllowed(z, true), "Zombyra never attacks directly");
    ok(s.attackAllowed(zd, true), "a negated Zombyra does");
    ok(s.attackAllowed(pwd, true), "a negated Panther needs no Tribute");
  }
  {
    const { m, put } = staged(p, {});
    put(p, L.MZONE, ["Panther Warrior"]);
    put(o, L.MZONE, []);
    const s = smartContext(m, p, L, { to_bp: true });
    ok(
      !s.attackAllowed(m.query(p, L.MZONE)[0], true),
      "control: a lone Panther with no Tribute cannot attack",
    );
  }
  {
    const elf = (lp, state = {}) => {
      const { m, put } = staged(p, { lp });
      put(p, L.MZONE, [["Dark Elf", state]]);
      put(o, L.MZONE, []);
      return smartContext(m, p, L, { to_bp: true }).attackAllowed(
        m.query(p, L.MZONE)[0],
        true,
      );
    };
    ok(!elf(lpFor(1800, 8000)), "Dark Elf keeps 1800 LP");
    ok(elf(lpFor(8000, 8000)), "and attacks at 8000");
    ok(elf(lpFor(1800, 2000)), "lethal at 1800 LP");
    ok(elf(lpFor(1800, 8000), { is_disabled: true }), "free under Skill Drain");
    // The real core reports negation as STATUS_DISABLED (status bit 1), not is_disabled.
    ok(
      elf(lpFor(1800, 8000), { status: 1 }),
      "free when the core reports STATUS_DISABLED",
    );
  }
  {
    const { m, put } = staged(p, {});
    put(p, L.MZONE, [["Zombyra the Dark", { status: 1 }]]);
    put(o, L.MZONE, []);
    ok(
      smartContext(m, p, L, { to_bp: true }).attackAllowed(
        m.query(p, L.MZONE)[0],
        true,
      ),
      "a Zombyra with STATUS_DISABLED attacks directly",
    );
  }
  {
    const { m, put } = staged(p, {});
    put(p, L.HAND, ["Zombyra the Dark"]);
    put(p, L.SZONE, [["Skill Drain", { position: 5 }]]);
    put(o, L.MZONE, []);
    ok(
      smartContext(m, p, L, { to_bp: true }).attackAllowed(
        m.query(p, L.HAND)[0],
        true,
      ),
      "a Zombyra summoned into a face-up Skill Drain counts as negated",
    );
  }
  // Second Goblin is not summoned to equip an Orc under a face-up Skill Drain.
  {
    const equip = (drained) => {
      const { m, put } = staged(p, {});
      put(p, L.MZONE, ["Giant Orc"]);
      put(p, L.HAND, ["Second Goblin", "Jirai Gumo"]);
      put(p, L.SZONE, drained ? [["Skill Drain", { position: 5 }]] : []);
      const [goblin, gumo] = m.query(p, L.HAND);
      return smartContext(m, p, L, {
        to_bp: true,
        summons: [goblin, gumo],
        monster_sets: [goblin, gumo],
        activates: [],
      }).comboChoice(() => true)?.id;
    };
    ok(
      equip(false) === "goblin-equip",
      "control: Second Goblin equips a bare Orc",
    );
    ok(equip(true) !== "goblin-equip", "not under Skill Drain");
  }
  // Final Attack Orders.
  {
    const fao = (mine, enemy, state = {}) => {
      const { m, put } = staged(p, state.e || {});
      put(p, L.MZONE, mine);
      put(o, L.MZONE, enemy);
      put(p, L.SZONE, [["Final Attack Orders", { position: 8 }]]);
      return smartContext(m, p, L, {
        to_bp: true,
        summons: [],
        pos_changes: state.movable ? m.query(p, L.MZONE) : [],
        activates: [],
      }).activation(m.query(p, L.SZONE)[0], state.chain ?? false);
    };
    ok(
      fao(["Giant Orc"], [["Spirit of the Harp", { position: 4 }]]) >= 0,
      "opens Spirit of the Harp",
    );
    ok(
      fao([["Giant Orc", { position: 4 }]], []) >= 0,
      "unlocks a locked Orc into an empty field",
    );
    ok(
      fao([["Giant Orc", { position: 4 }]], [], { movable: true }) < 0,
      "not for an Orc that can switch by hand",
    );
    ok(fao(["Giant Orc"], ["Battle Ox"]) < 0, "nothing to open");
    ok(
      fao(
        ["Giant Orc", ["Mystic Tomato", { position: 4 }]],
        ["Blue-Eyes White Dragon", ["Spirit of the Harp", { position: 4 }]],
      ) < 0,
      "not when it exposes Mystic Tomato to Blue-Eyes",
    );
    ok(
      fao(["Giant Orc"], [["Spirit of the Harp", { position: 4 }]], {
        chain: true,
      }) < 0,
      "not in a chain window",
    );
    ok(
      fao(["Giant Orc"], [["Spirit of the Harp", { position: 4 }]], {
        e: { player: o },
      }) < 0,
      "not on their turn",
    );
  }
}
console.log(`PASS ${checks} Sergei T3 (Skill Drain) deck cases`);
