// Ethan Shark T1 deck review (Kyky's nerfed list, Discord 2026-11-28; deck trace 2026-11-29). Two CPU mistakes:
// - Overpowering Eye let Dark Assailant attack directly, then the manual position switch sent it to Defense in front of a
//   stronger Uraby, so the Eye was wasted (duel.js directAttackers).
// - Revival of Dokurorider paid Pyramid Turtle and Dark Assailant from the hand while a spare Dokurorider covered the
//   6 Levels alone: SELECT_SUM took the first legal set in cheapest-first order, not the cheapest set.
// Each case runs for both seats, with a control case.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  cards = [...meta.cards, ...(meta.tokenCards || [])];
const duel = await new MobileDuel(cards).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const id = (n) => {
  const c = cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, lp) => {
  let s =
    `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n` +
    body;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + "Debug.ReloadFieldEnd()\n";
};
const pass = (m) =>
  m.type === M.SELECT_IDLECMD
    ? { type: 1, action: 7, index: null }
    : m.type === M.SELECT_CHAIN
      ? { type: 8, index: null }
      : m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : duel.auto();
// The seat `cpu` plays with the CPU policy from turn 2 on (turn 1 has no Battle Phase); the other seat passes. Stops
// after the CPU's first turn with a Battle Phase.
function play(body, { cpu = 1, lp = [8000, 8000] } = {}) {
  duel.start([], [], lp[0], lp[1], 0, 7, [], [], field(body, lp), 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  const did = [];
  const seen = duel.onMessage.bind(duel);
  duel.onMessage = (m) => {
    if (m.type === M.CHAINING) did.push(["chain", duel.name(m.code)]);
    if (m.type === M.ATTACK) {
      const c = m.card,
        f = c && duel.query(c.controller, c.location)[c.sequence];
      did.push([
        "attack",
        duel.name(f?.code),
        c?.controller,
        m.target ? "monster" : "direct",
      ]);
    }
    return seen(m);
  };
  const last = cpu === 0 ? 3 : 2;
  try {
    for (
      let n = 0;
      n < 400 && duel.pending && !duel.finished && duel.turn <= last;
      n++
    ) {
      const m = duel.pending;
      const r = m.player === cpu && duel.turn > 1 ? duel.auto(m) : pass(m);
      if (m.player === cpu && m.type === M.SELECT_SUM)
        did.push([
          "material",
          ...r.indicies.map((i) => duel.name(m.selects[i].code)),
        ]);
      duel.respond(r);
    }
  } finally {
    duel.onMessage = seen;
  }
  const materials = did
    .filter((x) => x[0] === "material")
    .flatMap((x) => x.slice(1));
  return {
    chained: (n) => did.some((x) => x[0] === "chain" && x[1] === n),
    attacked: (n) =>
      did.some((x) => x[0] === "attack" && x[1] === n && x[2] === cpu),
    direct: (n) =>
      did.some(
        (x) =>
          x[0] === "attack" && x[1] === n && x[2] === cpu && x[3] === "direct",
      ),
    materials,
    own: () =>
      duel
        .query(cpu, L.MZONE)
        .filter(Boolean)
        .map((c) => ({ name: duel.name(c.code), position: c.position })),
  };
}

for (const cpu of [0, 1]) {
  const o = 1 - cpu,
    seat = `(CPU seat ${cpu})`;
  // 1. Overpowering Eye: its target stays in Attack Position and attacks directly past a stronger monster.
  {
    const theirs = add("Uraby", o, "MZONE", "FACEUP_ATTACK", 0);
    const eye = play(
      add("Dark Assailant", cpu, "MZONE", "FACEUP_ATTACK", 0) +
        add("Overpowering Eye", cpu, "HAND", "FACEDOWN") +
        theirs,
      { cpu },
    );
    ok(
      eye.chained("Overpowering Eye"),
      `Overpowering Eye is used on Dark Assailant ${seat}`,
    );
    ok(
      eye.direct("Dark Assailant"),
      `Dark Assailant attacks directly after the Eye instead of going to Defense ${seat}`,
    );
    // Control: without the Eye, the same Dark Assailant still goes to Defense in front of Uraby.
    const bare = play(
      add("Dark Assailant", cpu, "MZONE", "FACEUP_ATTACK", 0) + theirs,
      { cpu },
    );
    ok(
      !bare.attacked("Dark Assailant"),
      `control: no attack without the Eye ${seat}`,
    );
    ok(
      bare.own().some((c) => c.name === "Dark Assailant" && c.position & 4),
      `control: Dark Assailant goes to Defense without the Eye ${seat}`,
    );
  }
  // 2. Revival of Dokurorider pays the spare Dokurorider alone, keeping Pyramid Turtle and Dark Assailant.
  {
    const hand = (names) =>
      names.map((n) => add(n, cpu, "HAND", "FACEDOWN")).join("");
    const theirs = add("Uraby", o, "MZONE", "FACEUP_ATTACK", 0);
    const spare = play(
      hand([
        "Revival of Dokurorider",
        "Dokurorider",
        "Dokurorider",
        "Pyramid Turtle",
        "Dark Assailant",
      ]) + theirs,
      { cpu },
    );
    ok(
      spare.chained("Revival of Dokurorider"),
      `Revival of Dokurorider is used ${seat}`,
    );
    ok(
      spare.materials.length === 1 && spare.materials[0] === "Dokurorider",
      `the spare Dokurorider is the only material, got ${spare.materials} ${seat}`,
    );
    ok(
      spare
        .own()
        .some((c) => ["Pyramid Turtle", "Dark Assailant"].includes(c.name)),
      `a hand monster is still summoned beside Dokurorider ${seat}`,
    );
    // Control: with no spare copy, the two Level 4 monsters pay the 6 Levels.
    const none = play(
      hand([
        "Revival of Dokurorider",
        "Dokurorider",
        "Pyramid Turtle",
        "Dark Assailant",
      ]) + theirs,
      { cpu },
    );
    ok(
      none.chained("Revival of Dokurorider") &&
        none.materials.length === 2 &&
        none.materials.includes("Pyramid Turtle") &&
        none.materials.includes("Dark Assailant"),
      `control: Pyramid Turtle and Dark Assailant pay without a spare, got ${none.materials} ${seat}`,
    );
  }
}
console.log(`PASS ${checks} Ethan Shark T1 CPU cases for both seats`);
