// Negated cards reach the CPU (2026-11-30). The core reports negation as STATUS_DISABLED (status bit 1); MobileDuel.query
// now fills is_disabled from it on the field, which ~80 CPU checks read and which was never set before. Battle floaters
// (Mystic Tomato...) still count as floating when negated: their effects trigger in the GY.
// Real core staged with Debug.AddCard (seat 1 is the CPU, as test_sergei_deck_nov28.mjs).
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

// 1. The query reports negation: with a face-up Skill Drain on either side, face-up Effect Monsters on both fields are
// is_disabled, Normal Monsters and Set monsters are not. A face-up Trap under Jinzo is too. Without Skill Drain nothing is.
function board(state) {
  let t = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n`;
  for (const [s, c] of [
    [0, state.opp || {}],
    [1, state.cpu || {}],
  ]) {
    (c.field || []).forEach((x, i) => {
      const { n, pos } = item(x);
      t += add(n, s, "LOCATION_MZONE", POS[pos], i);
    });
    (c.back || []).forEach((x, i) => {
      const { n, pos } = item(x);
      t += add(n, s, "LOCATION_SZONE", POS[pos === "a" ? "b" : pos], i);
    });
    fill.forEach((n) => (t += add(n, s, "LOCATION_DECK", POS.b)));
  }
  e.start(
    [],
    [],
    8000,
    8000,
    0,
    271828,
    [],
    [],
    t + "Debug.ReloadFieldEnd()\n",
    0,
  );
  e.core.startDuel(e.h);
  e.advance();
  const zone = (s, l) =>
    e
      .query(s, l)
      .filter(Boolean)
      .map((c) => ({ n: e.name(c.code), dis: c.is_disabled }));
  return {
    mine: zone(1, L.MZONE),
    theirs: zone(0, L.MZONE),
    back: [...zone(0, L.SZONE), ...zone(1, L.SZONE)],
  };
}
for (const drainSide of ["cpu", "opp"]) {
  const other = drainSide === "cpu" ? "opp" : "cpu";
  const b = board({
    [drainSide]: {
      field: ["Zombyra the Dark", "Battle Ox", ["Mystic Tomato", "s"]],
      back: [["Skill Drain", "u"]],
    },
    [other]: { field: ["Giant Orc"] },
  });
  const all = [...b.mine, ...b.theirs],
    get = (n) => all.find((x) => x.n === n);
  ok(
    get("Zombyra the Dark").dis === true,
    `${drainSide}'s Skill Drain negates its own Zombyra`,
  );
  ok(
    get("Giant Orc").dis === true,
    `${drainSide}'s Skill Drain negates the other side's Giant Orc`,
  );
  ok(get("Battle Ox").dis === false, "a Normal Monster is not negated");
  ok(get("Mystic Tomato").dis === false, "a Set monster is not negated");
  ok(
    b.back.find((x) => x.n === "Skill Drain").dis === false,
    "Skill Drain itself is live",
  );
}
{
  const b = board({
    cpu: { field: ["Zombyra the Dark"] },
    opp: { field: ["Giant Orc"] },
  });
  ok(
    [...b.mine, ...b.theirs].every((x) => x.dis === false),
    "control: nothing negated without Skill Drain",
  );
}
{
  const b = board({
    cpu: { field: ["Jinzo"] },
    opp: { back: [["Call of the Haunted", "u"]] },
  });
  ok(
    b.back.find((x) => x.n === "Call of the Haunted").dis === true,
    "a face-up Trap under Jinzo is negated",
  );
}

// 2. A negated "cannot be destroyed by battle" monster is no wall: under Skill Drain the CPU's Battle Ox attacks
// Marshmallon and destroys it. Without Skill Drain it never wastes the attack on it.
let r = play({
  cpu: { field: ["Battle Ox"] },
  opp: { field: [["Marshmallon", "d"]], back: [["Skill Drain", "u"]] },
});
has(r, "attack Battle Ox");
ok(!r.theirs.length, "Marshmallon destroyed under Skill Drain: " + r.theirs);
r = play({
  cpu: { field: ["Battle Ox"] },
  opp: { field: [["Marshmallon", "d"]] },
});
ok(
  r.theirs.length === 1,
  "control: Marshmallon survives without Skill Drain: " + r.theirs,
);

// 3. A negated battle floater still floats (its effect triggers in the GY): Waboku is not spent to save a Mystic Tomato
// under Skill Drain, but is for a Celtic Guardian.
r = play({
  cpu: {
    field: [["Mystic Tomato", "d"]],
    back: ["Waboku", ["Skill Drain", "u"]],
    deck: ["Witch of the Black Forest"],
  },
  opp: { field: ["Battle Ox"] },
  attack: true,
});
never(r, "chain Waboku");
ok(
  r.field.some((x) => x.startsWith("Witch of the Black Forest")),
  "Tomato floated under Skill Drain: " + r.field,
);
r = play({
  cpu: {
    field: [["Celtic Guardian", "d"]],
    back: ["Waboku", ["Skill Drain", "u"]],
  },
  opp: { field: ["Battle Ox"] },
  attack: true,
});
has(r, "chain Waboku");

console.log(`PASS ${checks} negated-card (STATUS_DISABLED) cases`);
