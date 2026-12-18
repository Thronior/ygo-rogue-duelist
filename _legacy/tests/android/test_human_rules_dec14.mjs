// CPU rules learned from player replays on 2026-12-14 (android/web/human-rules.js). Every rule tested neutral in deck
// sims, so all of them ship OFF and wait for the user's call. Duels on staged boards check that the defaults keep
// today's CPU, and that each switch (e.cpuReviewRules[name]=[seat0,seat1]) changes the timing it names.
//   runtime/ai/node.exe android/test_human_rules_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, B } from "./web/duel.js";
import { HUMAN_RULES, humanRule } from "./web/human-rules.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const all = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = all.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};

// Defaults: every rule OFF; the switch reads [seat0,seat1] or one value for both seats.
for (const [name, on] of Object.entries(HUMAN_RULES))
  ok(on === false, `${name} ships OFF`);
ok(humanRule({}, 1, "lockTrapHold") === false, "no switch: default");
ok(
  humanRule(
    { cpuReviewRules: { lockTrapHold: [false, true] } },
    1,
    "lockTrapHold",
  ) === true,
  "seat switch on",
);
ok(
  humanRule(
    { cpuReviewRules: { lockTrapHold: [false, true] } },
    0,
    "lockTrapHold",
  ) === false,
  "other seat stays off",
);
ok(
  humanRule({ cpuReviewRules: { lockTrapHold: true } }, 0, "lockTrapHold") ===
    true,
  "one value for both seats",
);

const e = await new MobileDuel(all).init([data, scripts]);
const POS = {
  a: "POS_FACEUP_ATTACK",
  s: "POS_FACEDOWN_DEFENSE",
  b: "POS_FACEDOWN",
  u: "POS_FACEUP",
};
const add = (n, o, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${o},${o},${loc},${seq},${pos})\n`;
const item = (x) =>
  Array.isArray(x) ? { n: x[0], pos: x[1] } : { n: x, pos: "a" };
// Seat 0 (the "player") moves first and attacks when told to; seat 1 is the CPU. Returns the CPU's actions.
function play({
  cpu = {},
  opp = {},
  rules = {},
  maxTurn = 3,
  oppAttack = false,
}) {
  e.cpuReviewRules = rules;
  let t =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const [s, c] of [
    [0, opp],
    [1, cpu],
  ]) {
    (c.field || []).forEach((x, i) => {
      const { n, pos } = item(x);
      t += add(n, s, "LOCATION_MZONE", POS[pos], i);
    });
    (c.back || []).forEach(
      (x, i) => (t += add(item(x).n, s, "LOCATION_SZONE", POS.b, i)),
    );
    (c.hand || []).forEach((n) => (t += add(n, s, "LOCATION_HAND", POS.b)));
    Array(12)
      .fill("Battle Ox")
      .forEach((n) => (t += add(n, s, "LOCATION_DECK", POS.b)));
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
  const steps = [];
  for (
    let i = 0;
    i < 800 && e.pending && !e.finished && e.turn <= maxTurn;
    i++
  ) {
    const m = e.pending;
    if (m.player === 0) {
      let r;
      if (m.type === M.SELECT_BATTLECMD && oppAttack && m.attacks.length)
        r = { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 };
      else
        r =
          m.type === M.SELECT_IDLECMD
            ? {
                type: R.SELECT_IDLECMD,
                action: m.to_bp ? I.TO_BP : I.TO_EP,
                index: null,
              }
            : m.type === M.SELECT_BATTLECMD
              ? {
                  type: R.SELECT_BATTLECMD,
                  action: m.to_ep ? B.TO_EP : B.TO_M2,
                  index: null,
                }
              : m.type === M.SELECT_CHAIN
                ? { type: R.SELECT_CHAIN, index: m.forced ? 0 : null }
                : (e
                    .choices(m)
                    .at(
                      m.type === M.SELECT_EFFECTYN || m.type === M.SELECT_YESNO
                        ? -1
                        : 0,
                    )?.response ?? e.auto(m));
      e.respond(r);
      continue;
    }
    const r = e.auto(m),
      at = { turn: e.turn, own: e.player === 1, phase: e.phase };
    if (m.type === M.SELECT_CHAIN && r.index != null && r.index >= 0)
      steps.push({ act: "chain", n: e.name(m.selects[r.index].code), ...at });
    if (m.type === M.SELECT_BATTLECMD && r.action === B.SELECT_CHAIN)
      steps.push({ act: "chain", n: e.name(m.chains[r.index].code), ...at });
    if (m.type === M.SELECT_IDLECMD && r.action === I.SELECT_ACTIVATE)
      steps.push({ act: "chain", n: e.name(m.activates[r.index].code), ...at });
    e.respond(r);
  }
  return steps;
}
const first = (steps, n) => steps.find((s) => s.act === "chain" && s.n === n);
const battle = (s) => s.phase >= 0x08 && s.phase <= 0x80;
const opening = (s) => !s.own && s.phase < 0x04;

// lockTrapHold: players fire Spellbinding Circle / Nightmare Wheel on an attacker or on their own turn, not in the
// opponent's Draw Phase (CPU first window: opponent's Draw 15, Main 1 12 of 29 duels).
for (const [rule, card] of [
  ["lockTrapHold", "Spellbinding Circle"],
  ["stallTrapHold", "Gravity Bind"],
]) {
  const set = {
    cpu: { back: [card] },
    opp: { field: ["Battle Ox"] },
    maxTurn: 3,
    oppAttack: true,
  };
  const off = first(play({ ...set, rules: {} }), card),
    on = first(play({ ...set, rules: { [rule]: [false, true] } }), card);
  ok(
    off && opening(off),
    `${rule} OFF: ${card} fires at the first window (${JSON.stringify(off)})`,
  );
  ok(
    on && (on.own || battle(on)),
    `${rule} ON: ${card} waits for the battle or the CPU's own turn (${JSON.stringify(on)})`,
  );
}
// endPhaseRemoval: players fire MST / Dust Tornado in the opponent's End Phase (32 of 78 uses).
{
  const set = {
    cpu: { back: ["Dust Tornado"] },
    opp: { back: ["Gravity Bind"] },
    maxTurn: 2,
  };
  const off = first(play({ ...set, rules: {} }), "Dust Tornado"),
    on = first(
      play({ ...set, rules: { endPhaseRemoval: [false, true] } }),
      "Dust Tornado",
    );
  ok(
    off && opening(off),
    `endPhaseRemoval OFF: Dust Tornado fires at once (${JSON.stringify(off)})`,
  );
  ok(
    on && !on.own && on.phase === 0x200,
    `endPhaseRemoval ON: Dust Tornado waits for the End Phase (${JSON.stringify(on)})`,
  );
}
// equipHold: players keep plain ATK equips for a target they need to beat; with nothing to fight the CPU holds it.
{
  const set = {
    cpu: { hand: ["Axe of Despair"], field: ["Battle Ox"] },
    maxTurn: 2,
  };
  ok(
    first(play({ ...set, rules: {} }), "Axe of Despair"),
    "equipHold OFF: Axe of Despair goes on with no opponent monster",
  );
  ok(
    !first(
      play({ ...set, rules: { equipHold: [false, true] } }),
      "Axe of Despair",
    ),
    "equipHold ON: Axe of Despair stays in hand",
  );
}
e.destroy?.();
console.log(`human replay rules dec14: ${checks} checks passed`);
