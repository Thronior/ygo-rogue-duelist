// Sergei Ivanoff "Endless (Nerfed for T3)" list (Xaddgx, Discord 2026-12-07; /cpu-deck-review 2026-12-08). Summoner Monk,
// Soul Rope and Terraforming on top of the Giant Orc / Goblin Attack Force / Skill Drain / Final Attack Orders core.
// 1. Summoner Monk's effect: any Spell but the ones Monk keeps (monkSpellLoss) is worth a Level 4 from the Deck; it was
//    refused every time (it asked for a Spell worth under 1200, every Spell counts 1600). Refused under Skill Drain.
// 2. cpu-combos monkLine: Monk is Normal Summoned (or flipped) for that effect instead of Set, never under a face-up Skill
//    Drain, and not when another Normal Summon attacks profitably this turn.
// 3. handLoss: a spare copy of our face-up Field Spell, or Terraforming then, is discarded first (400, not 1600).
// 4. Mystic Plasma Zone counts our strongest Normal Summon when it is DARK (it waited for a DARK monster already face-up).
// Real core staged with Debug.AddCard (seat 1 is the CPU, as test_sergei_t3_deck_nov30.mjs), then policy checks for both seats.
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

// The core offers Monk's effect in the chain window after its summon too: either way counts.
const used = (r) =>
  ok(
    r.steps.includes("activate Summoner Monk") ||
      r.steps.includes("chain Summoner Monk"),
    "Monk used: " + r.steps.join(" > "),
  );
const unused = (r) =>
  ok(
    !r.steps.includes("activate Summoner Monk") &&
      !r.steps.includes("chain Summoner Monk"),
    "Monk not used: " + r.steps.join(" > "),
  );
// 1-2. Real core. Monk summoned, Terraforming (no Field Spell in the Deck: a dead card) discarded, Giant Orc from the Deck.
let r = play({
  cpu: { hand: ["Summoner Monk", "Terraforming"], deck: ["Giant Orc"] },
  opp: { field: [["Battle Ox", "s"]] },
});
has(r, "summon Summoner Monk");
used(r);
ok(
  r.field.some((x) => x.startsWith("Giant Orc")),
  "Giant Orc came from the Deck: " + r.field,
);
ok(r.grave.includes("Terraforming"), "Terraforming discarded: " + r.grave);
// Under our face-up Skill Drain: neither summoned for the effect nor activated.
r = play({
  cpu: {
    hand: ["Summoner Monk", "Terraforming"],
    back: [["Skill Drain", "u"]],
    deck: ["Giant Orc"],
  },
  opp: { field: [["Battle Ox", "s"]] },
});
unused(r);
never(r, "summon Summoner Monk");
ok(
  !r.field.some((x) => x.startsWith("Giant Orc")),
  "no Orc under Skill Drain: " + r.field,
);
// Monk keeps a Monster Reborn (no target yet): Monk stays a wall.
r = play({
  cpu: { hand: ["Summoner Monk", "Monster Reborn"], deck: ["Giant Orc"] },
  opp: { field: [["Battle Ox", "s"]] },
});
unused(r);
// A Goblin Attack Force in hand attacks their empty field now: it is summoned, not Monk.
r = play({
  cpu: {
    hand: ["Summoner Monk", "Terraforming", "Goblin Attack Force"],
    deck: ["Giant Orc"],
  },
  opp: {},
});
has(r, "summon Goblin Attack Force");
never(r, "summon Summoner Monk");
// A face-up Monk already out uses its effect with a spare Spell.
r = play({
  cpu: {
    field: [["Summoner Monk", "d"]],
    hand: ["Terraforming"],
    deck: ["Giant Orc"],
  },
  opp: { field: [["Battle Ox", "s"]] },
});
used(r);
ok(
  r.field.some((x) => x.startsWith("Giant Orc")),
  "Orc from a face-up Monk: " + r.field,
);

// Policy checks for both seats (staged, no core).
for (const p of [0, 1]) {
  const o = 1 - p,
    deck = ["Giant Orc", "Goblin Attack Force", "Mystic Plasma Zone"];
  const ctx = (
    set,
    prompt = { to_bp: true, summons: [], monster_sets: [], activates: [] },
  ) => {
    const { m, put } = staged(p, {});
    put(o, L.MZONE, []);
    put(p, L.DECK, deck);
    set(put, m);
    return { m, s: smartContext(m, p, L, prompt) };
  };
  // 3. Spare Field Spell / Terraforming.
  {
    const { m, s } = ctx((put) => {
      put(p, L.SZONE, [["Mystic Plasma Zone", { position: 5 }]]);
      put(p, L.HAND, [
        "Mystic Plasma Zone",
        "Terraforming",
        "Heavy Storm",
        "Upstart Goblin",
      ]);
    });
    const [mpz, terra, storm, upstart] = m.query(p, L.HAND);
    ok(
      s.handLoss(mpz) === 400 && s.handLoss(terra) === 400,
      "spare Plasma Zone and Terraforming are cheap discards",
    );
    ok(
      s.handLoss(storm) >= 1600 && s.handLoss(upstart) >= 1600,
      "control: other Spells stay at 1600",
    );
  }
  {
    const { m, s } = ctx((put) =>
      put(p, L.HAND, ["Mystic Plasma Zone", "Terraforming"]),
    );
    const [mpz, terra] = m.query(p, L.HAND);
    ok(
      s.handLoss(mpz) >= 1600 && s.handLoss(terra) >= 1600,
      "no Field Spell face-up: neither is spare",
    );
  }
  // 1. Monk's activation.
  const monk = (hand, extra = {}, prompt) => {
    const { m, s } = ctx((put) => {
      put(p, L.MZONE, [["Summoner Monk", { position: 4, ...extra }]]);
      put(p, L.HAND, hand);
    }, prompt);
    return s.activation(m.query(p, L.MZONE)[0], false);
  };
  ok(
    monk(["Terraforming"]) === 75,
    "Monk discards Terraforming for a Deck monster",
  );
  ok(
    monk(["Upstart Goblin", "Heavy Storm"]) === 75,
    "Monk with a plain Spell beside a kept one",
  );
  ok(
    monk(["Heavy Storm"]) < 0 && monk(["Pot of Greed"]) < 0,
    "Monk keeps Heavy Storm and Pot of Greed",
  );
  ok(
    monk(["Terraforming"], { status: 1, is_disabled: true }) < 0,
    "negated Monk (Skill Drain) refuses",
  );
  ok(monk([]) < 0, "no Spell, no effect");
  // Its cost while Monk resolves: the kept Spell weighs more than the plain one.
  {
    const { m, s } = ctx((put) =>
      put(p, L.HAND, ["Heavy Storm", "Upstart Goblin"]),
    );
    m.effect = { code: id("Summoner Monk"), player: p };
    const [storm, upstart] = m.query(p, L.HAND);
    ok(
      s.handLoss(storm) > s.handLoss(upstart),
      "Monk discards Upstart Goblin before Heavy Storm",
    );
  }
  // 2. monkLine through the combo planner.
  const line = (hand, back = [], enemy = []) => {
    const { m, put } = staged(p, {});
    put(o, L.MZONE, enemy);
    put(p, L.DECK, deck);
    put(p, L.HAND, hand);
    put(p, L.SZONE, back);
    const h = m.query(p, L.HAND),
      mons = h.filter((c) => data[c.code].type & 1);
    return smartContext(m, p, L, {
      to_bp: true,
      summons: mons,
      monster_sets: mons,
      activates: [],
      special_summons: [],
      pos_changes: [],
      spell_sets: [],
    }).comboChoice(() => true)?.id;
  };
  ok(
    line(
      ["Summoner Monk", "Terraforming"],
      [],
      [["Battle Ox", { position: 8 }]],
    ) === "summoner-monk",
    "monkLine with a dead Spell",
  );
  ok(
    line(
      ["Summoner Monk", "Terraforming"],
      [["Skill Drain", { position: 5 }]],
      [["Battle Ox", { position: 8 }]],
    ) !== "summoner-monk",
    "no monkLine under face-up Skill Drain",
  );
  ok(
    line(
      ["Summoner Monk", "Terraforming"],
      [["Skill Drain", { position: 10 }]],
      [["Battle Ox", { position: 8 }]],
    ) === "summoner-monk",
    "control: a Set Skill Drain does not stop it",
  );
  ok(
    line(
      ["Summoner Monk", "Heavy Storm"],
      [],
      [["Battle Ox", { position: 8 }]],
    ) !== "summoner-monk",
    "no monkLine when only a kept Spell can pay",
  );
  ok(
    line(["Summoner Monk", "Terraforming", "Goblin Attack Force"], [], []) !==
      "summoner-monk",
    "no monkLine when Goblin Attack Force attacks an empty field",
  );
  // 4. Mystic Plasma Zone.
  const mpz = (hand, mine = []) => {
    const { m, put } = staged(p, {});
    put(o, L.MZONE, []);
    put(p, L.MZONE, mine);
    put(p, L.HAND, ["Mystic Plasma Zone", ...hand]);
    const h = m.query(p, L.HAND),
      mons = h.filter((c) => data[c.code].type & 1);
    return smartContext(m, p, L, {
      to_bp: true,
      summons: mons,
      monster_sets: mons,
      activates: [h[0]],
    }).activation(h[0], false);
  };
  ok(mpz(["Giant Orc"]) === 60, "Plasma Zone before summoning Giant Orc");
  ok(
    mpz(["Giant Orc", "Goblin Attack Force"]) < 0,
    "not when the EARTH Goblin Attack Force is the stronger summon",
  );
  ok(
    mpz([], ["Zombyra the Dark"]) === 60,
    "control: a face-up DARK monster already counts",
  );
  ok(mpz(["Goblin Attack Force"]) < 0, "control: no DARK monster at all");
}
console.log(`PASS ${checks} Sergei (Xaddgx) deck cases`);
