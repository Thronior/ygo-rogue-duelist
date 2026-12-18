// Zorc Turbo deck review (Araw's Discord deck, 2026-11-30). Araw: Contract with the Dark Master should pay The Masked
// Beast when it can, and never Tribute a Dark Master - Zorc already on the field to summon another Zorc (seen in 2 duels;
// 3 of 50 sim duels). The rules checked here, each for both seats with a negative case or a control:
// - smart ritualMaterialReady + duel.js SELECT_SUM: a copy of the Ritual Monster we own on the field is never material
//   for another copy (Contract is not cast when only that copy would pay).
// - duel.js SELECT_SUM: summoning Zorc, The Masked Beast in hand is the material (not with Curse of the Masked Beast).
// - smart targetScore + cpu-combos zorcFodderLine: Senju fetches The Masked Beast when a Zorc and a Contract are in hand,
//   and is Normal Summoned for it when the 8 Levels are short; otherwise it fetches Zorc.
// - deck_policy: Thunder Dragon is discarded before a Ritual Spell in hand.
// - smart summonScore: Sonic Bird is summoned for its search under Swords of Revealing Light.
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
// The seat `cpu` plays with the CPU policy from turn 2 on; the other seat passes. Stops after the CPU's first turn.
function play(body, { cpu = 1, lp = [8000, 8000] } = {}) {
  duel.start([], [], lp[0], lp[1], 0, 7, [], [], field(body, lp), 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  const did = [];
  const seen = duel.onMessage.bind(duel);
  duel.onMessage = (m) => {
    if (m.type === M.CHAINING) did.push(["chain", duel.name(m.code)]);
    if (m.type === M.SUMMONING) did.push(["summon", duel.name(m.code)]);
    if (m.type === M.SPSUMMONING) did.push(["special", duel.name(m.code)]);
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
          ...r.indicies.map(
            (i) =>
              duel.name(m.selects[i].code) +
              (m.selects[i].location === L.MZONE ? "@field" : "@hand"),
          ),
        ]);
      if (
        m.player === cpu &&
        m.type === M.SELECT_CARD &&
        duel.name(duel.effect?.code) === "Senju of the Thousand Hands"
      )
        did.push([
          "search",
          ...(r.indicies || []).map((i) => duel.name(m.selects[i].code)),
        ]);
      duel.respond(r);
    }
  } finally {
    duel.onMessage = seen;
  }
  const materials = did
    .filter((x) => x[0] === "material")
    .flatMap((x) => x.slice(1));
  const order = did.filter((x) => x[0] === "chain").map((x) => x[1]);
  return {
    did,
    materials,
    order,
    chained: (n) => order.includes(n),
    summoned: (n) => did.some((x) => x[0] === "summon" && x[1] === n),
    specials: (n) => did.filter((x) => x[0] === "special" && x[1] === n).length,
    searched: did.filter((x) => x[0] === "search").flatMap((x) => x.slice(1)),
    own: () =>
      duel
        .query(cpu, L.MZONE)
        .filter(Boolean)
        .map((c) => ({ name: duel.name(c.code), position: c.position })),
  };
}

for (const cpu of [0, 1]) {
  const o = 1 - cpu,
    seat = `(CPU seat ${cpu})`,
    hand = (names) =>
      names.map((n) => add(n, cpu, "HAND", "FACEDOWN")).join(""),
    deck = (names) =>
      names.map((n) => add(n, cpu, "DECK", "FACEDOWN")).join("");
  const theirs = add("Uraby", o, "MZONE", "FACEUP_ATTACK", 0);
  // 1. Never a field Zorc for another Zorc.
  {
    const fieldZorc =
      add("Dark Master - Zorc", cpu, "MZONE", "FACEUP_ATTACK", 0) +
      add("Senju of the Thousand Hands", cpu, "MZONE", "FACEUP_ATTACK", 1);
    const r = play(
      fieldZorc +
        hand(["Contract with the Dark Master", "Dark Master - Zorc"]) +
        theirs,
      { cpu },
    );
    ok(
      !r.chained("Contract with the Dark Master"),
      `Contract is not cast when only the field Zorc pays the Levels, got ${r.materials} ${seat}`,
    );
    ok(
      !r.materials.includes("Dark Master - Zorc@field"),
      `the field Zorc is never paid ${seat}`,
    );
    // Control: two hand Tsukuyomi pay the Levels, and the field Zorc stays beside the new one.
    const c = play(
      fieldZorc +
        hand([
          "Contract with the Dark Master",
          "Dark Master - Zorc",
          "Tsukuyomi",
          "Tsukuyomi",
        ]) +
        theirs,
      { cpu },
    );
    ok(
      c.chained("Contract with the Dark Master") &&
        !c.materials.includes("Dark Master - Zorc@field"),
      `control: Contract pays the hand monsters, got ${c.materials} ${seat}`,
    );
    ok(
      c.own().filter((x) => x.name === "Dark Master - Zorc").length === 2,
      `control: two Zorc on the field ${seat}`,
    );
    // Control: with no Zorc on the field, the field monsters pay as before.
    const plain = play(
      add("Senju of the Thousand Hands", cpu, "MZONE", "FACEUP_ATTACK", 0) +
        add(
          "Manju of the Ten Thousand Hands",
          cpu,
          "MZONE",
          "FACEUP_ATTACK",
          1,
        ) +
        hand(["Contract with the Dark Master", "Dark Master - Zorc"]) +
        theirs,
      { cpu },
    );
    ok(
      plain.chained("Contract with the Dark Master") &&
        plain.materials.length === 2,
      `control: Senju and Manju pay for Zorc, got ${plain.materials} ${seat}`,
    );
  }
  // 2. The Masked Beast is the material of choice for Zorc.
  {
    const r = play(
      hand([
        "Contract with the Dark Master",
        "Dark Master - Zorc",
        "The Masked Beast",
        "Tsukuyomi",
        "Tsukuyomi",
      ]) + theirs,
      { cpu },
    );
    ok(
      r.chained("Contract with the Dark Master") &&
        r.materials.length === 1 &&
        r.materials[0] === "The Masked Beast@hand",
      `The Masked Beast alone pays, got ${r.materials} ${seat}`,
    );
    // Control: without it, the two Tsukuyomi pay.
    const c = play(
      hand([
        "Contract with the Dark Master",
        "Dark Master - Zorc",
        "Tsukuyomi",
        "Tsukuyomi",
      ]) + theirs,
      { cpu },
    );
    ok(
      c.materials.length === 2 &&
        c.materials.every((x) => x === "Tsukuyomi@hand"),
      `control: two Tsukuyomi pay without The Masked Beast, got ${c.materials} ${seat}`,
    );
    // Negative: with Curse of the Masked Beast in hand The Masked Beast is a live card, and the cheaper Tsukuyomi pay.
    const curse = play(
      hand([
        "Contract with the Dark Master",
        "Dark Master - Zorc",
        "The Masked Beast",
        "Tsukuyomi",
        "Tsukuyomi",
        "Curse of the Masked Beast",
      ]) + theirs,
      { cpu },
    );
    ok(
      !curse.materials.includes("The Masked Beast@hand"),
      `with Curse of the Masked Beast in hand The Masked Beast is kept, got ${curse.materials} ${seat}`,
    );
  }
  // 3. Senju fetches The Masked Beast as the material (and is summoned for it when the Levels are short).
  {
    const r = play(
      hand([
        "Contract with the Dark Master",
        "Dark Master - Zorc",
        "Senju of the Thousand Hands",
      ]) +
        deck(["The Masked Beast", "Dark Master - Zorc"]) +
        theirs,
      { cpu },
    );
    ok(
      r.summoned("Senju of the Thousand Hands"),
      `Senju is Normal Summoned, not Set ${seat}`,
    );
    ok(
      r.searched.length === 1 && r.searched[0] === "The Masked Beast",
      `Senju fetches The Masked Beast, got ${r.searched} ${seat}`,
    );
    ok(
      r.chained("Contract with the Dark Master") &&
        r.materials.join() === "The Masked Beast@hand" &&
        r.own().some((x) => x.name === "Dark Master - Zorc"),
      `Contract then pays it for Zorc, got ${r.materials} ${seat}`,
    );
    // Control: with a Contract but no Zorc in hand, Senju fetches Zorc.
    const c = play(
      hand([
        "Contract with the Dark Master",
        "Senju of the Thousand Hands",
        "Tsukuyomi",
      ]) +
        deck(["The Masked Beast", "Dark Master - Zorc"]) +
        theirs,
      { cpu },
    );
    ok(
      c.searched[0] === "Dark Master - Zorc",
      `control: Senju fetches Zorc when the hand has none, got ${c.searched} ${seat}`,
    );
  }
  // 4. Thunder Dragon is discarded before the Ritual Spell, so the Thunder Dragons it adds pay the Levels.
  {
    const r = play(
      hand([
        "Thunder Dragon",
        "Contract with the Dark Master",
        "Dark Master - Zorc",
        "Tsukuyomi",
      ]) +
        deck(["Thunder Dragon", "Thunder Dragon"]) +
        theirs,
      { cpu },
    );
    const td = r.order.indexOf("Thunder Dragon"),
      contract = r.order.indexOf("Contract with the Dark Master");
    ok(
      td >= 0 && contract > td,
      `Thunder Dragon goes before Contract, got ${r.order} ${seat}`,
    );
    ok(
      r.materials.includes("Thunder Dragon@hand") &&
        r.own().some((x) => x.name === "Dark Master - Zorc"),
      `an added Thunder Dragon pays for Zorc, got ${r.materials} ${seat}`,
    );
    // Control: with no Thunder Dragon left in the Deck, it is not discarded and pays for Zorc itself.
    const c = play(
      hand([
        "Thunder Dragon",
        "Contract with the Dark Master",
        "Dark Master - Zorc",
        "Tsukuyomi",
      ]) + theirs,
      { cpu },
    );
    ok(
      !c.chained("Thunder Dragon") &&
        c.materials.includes("Thunder Dragon@hand"),
      `control: no search left, Thunder Dragon pays, got ${c.order} / ${c.materials} ${seat}`,
    );
  }
  // 5. Under their Swords of Revealing Light, Sonic Bird is still summoned for its Ritual Spell search.
  {
    const swords = add("Swords of Revealing Light", o, "SZONE", "FACEUP", 0);
    const r = play(
      hand(["Sonic Bird", "Dark Master - Zorc"]) +
        deck(["Contract with the Dark Master"]) +
        theirs +
        swords,
      { cpu },
    );
    ok(
      r.summoned("Sonic Bird"),
      `Sonic Bird is summoned under Swords to fetch Contract ${seat}`,
    );
    // Negative: with no Ritual Monster in hand its search fetches nothing useful, and it is not summoned into the lock.
    const c = play(
      hand(["Sonic Bird"]) +
        deck(["Contract with the Dark Master"]) +
        theirs +
        swords,
      { cpu },
    );
    ok(
      !c.summoned("Sonic Bird"),
      `negative: Sonic Bird is not summoned under Swords with no Zorc in hand ${seat}`,
    );
  }
}
console.log(`Zorc deck review checks passed: ${checks}`);
