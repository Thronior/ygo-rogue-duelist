// The Chef T2 deck review (MAGIKYLE's Discord deck, 2026-11-30): a Ritual "fiendish frycook" deck (Turtle Oath / Crab
// Turtle, Hamburger Recipe / Hungry Burger, Sonic Bird, Marshmallon, Snatch Steal + Bad Reaction to Simochi). The rules
// checked here, each for both seats with a negative case or a control:
// - smart generic Ritual Spell: never pays a stronger monster we keep on the field for a weaker Ritual Monster (Hamburger
//   Recipe Tributed a face-up Crab Turtle for a Hungry Burger, 3 of 50 sim duels).
// - smart ritualMaterialCost + duel.js SELECT_SUM: a spare copy of a Ritual Monster in hand (more copies than its Ritual
//   Spells in hand) is the material of choice; Marshmallon costs its battle immunity, not its 300 ATK.
// - smart attackNowSummon + duel.js SELECT_POSITION: a Ritual Summon in our Main Phase 1 that no face-up monster of theirs
//   beats goes to Attack Position when it can destroy one of their monsters now (Hungry Burger went to Defense because of
//   Spirit of the Harp's 2000 DEF beside a Set Hourglass of Courage).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  cards = [...meta.cards, ...(meta.tokenCards || [])];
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

// Unit checks on a stubbed field (as test_vagabond_deck_nov29.mjs).
const card = (
  name,
  location,
  controller,
  sequence,
  position = 1,
  extra = {},
) => ({
  code: id(name),
  attack: data[id(name)]?.attack ?? 0,
  defense: data[id(name)]?.defense ?? 0,
  race: data[id(name)]?.race,
  level: data[id(name)]?.level,
  owner: controller,
  position,
  controller,
  location,
  sequence,
  type: data[id(name)]?.type,
  ...extra,
});
function stub(p, mine, theirs, state = {}) {
  const e = new MobileDuel(cards),
    zones = { [p]: mine, [1 - p]: theirs };
  Object.assign(
    e,
    {
      data,
      lp: [8000, 8000],
      turn: 6,
      player: p,
      phase: 4,
      events: [],
      visuals: [],
      peak: {},
      pendingSummons: [],
      activeChain: [],
      battleProtected: [false, false],
      aiModifiers: {},
    },
    state,
  );
  const fill = (loc, list) => {
    const out = Array(loc === L.SZONE ? 6 : 5).fill(null);
    for (const c of list || []) out[c.sequence] = c;
    return out;
  };
  const z = {};
  for (const side of [0, 1]) {
    const deck =
      zones[side].deck ||
      Array.from({ length: 20 }, (_, i) =>
        card("Battle Ox", L.DECK, side, i, 10),
      );
    z[side] = {
      [L.MZONE]: fill(L.MZONE, zones[side].mzone),
      [L.SZONE]: fill(L.SZONE, zones[side].szone),
      [L.HAND]: zones[side].hand || [],
      [L.DECK]: deck,
      [L.GRAVE]: zones[side].grave || [],
      [L.EXTRA]: [],
    };
  }
  e.query = (side, loc) => z[side]?.[loc] || [];
  e.core = {
    duelQueryCount: (_, side, loc) =>
      (z[side]?.[loc] || []).filter(Boolean).length,
  };
  return e;
}
for (const p of [0, 1]) {
  const o = 1 - p,
    seat = `(seat ${p})`,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10);
  // 1. Generic Ritual Spell: no downgrade of a stronger field monster.
  {
    const recipe = inHand("Hamburger Recipe", 0),
      burger = inHand("Hungry Burger", 1);
    let t = smartContext(
      stub(
        p,
        { mzone: [mon("Crab Turtle", p, 0)], hand: [recipe, burger] },
        { mzone: [mon("Battle Ox", o, 0)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(recipe, false) < 0,
      `Hamburger Recipe is not cast when only our 2550 Crab Turtle pays ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        {
          mzone: [mon("Sonic Bird", p, 0), mon("7 Colored Fish", p, 1)],
          hand: [recipe, burger],
        },
        { mzone: [mon("Battle Ox", o, 0)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(recipe, false) >= 0,
      `control: Sonic Bird and 7 Colored Fish pay for Hungry Burger ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        {
          mzone: [mon("Crab Turtle", p, 0)],
          hand: [recipe, burger, inHand("Crab Turtle", 2)],
        },
        { mzone: [mon("Battle Ox", o, 0)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(recipe, false) >= 0,
      `control: a Crab Turtle in hand still pays ${seat}`,
    );
    // A stolen monster (Snatch Steal) is no downgrade of ours.
    t = smartContext(
      stub(
        p,
        {
          mzone: [mon("Summoned Skull", p, 0, 1, { owner: o })],
          hand: [recipe, burger],
        },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(recipe, false) >= 0,
      `control: their stolen Summoned Skull may pay ${seat}`,
    );
    const oath = inHand("Turtle Oath", 0),
      crab = inHand("Crab Turtle", 1);
    t = smartContext(
      stub(
        p,
        {
          mzone: [mon("Hungry Burger", p, 0), mon("Sonic Bird", p, 1)],
          hand: [oath, crab],
        },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(oath, false) >= 0,
      `control: Hungry Burger (2000) and Sonic Bird may pay for the stronger Crab Turtle ${seat}`,
    );
  }
  // 2. Ritual material prices.
  {
    const crabs = [inHand("Crab Turtle", 2), inHand("Crab Turtle", 3)],
      marsh = mon("Marshmallon", p, 0, 4);
    let t = smartContext(
      stub(
        p,
        {
          mzone: [marsh],
          hand: [
            inHand("Hamburger Recipe", 0),
            inHand("Hungry Burger", 1),
            ...crabs,
          ],
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.ritualMaterialCost(crabs[0], "Hungry Burger") <= 100,
      `a second Crab Turtle with no Turtle Oath in hand is spare material ${seat}`,
    );
    ok(
      t.ritualMaterialCost(marsh, "Hungry Burger") >=
        t.expendable(marsh) + 1000,
      `Marshmallon costs its battle immunity ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        {
          mzone: [],
          hand: [
            inHand("Hamburger Recipe", 0),
            inHand("Hungry Burger", 1),
            ...crabs,
            inHand("Turtle Oath", 4),
            inHand("Turtle Oath", 5),
          ],
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.ritualMaterialCost(crabs[0], "Hungry Burger") > 2000,
      `with a Turtle Oath for each Crab Turtle neither is spare ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        {
          mzone: [],
          hand: [
            inHand("Hamburger Recipe", 0),
            inHand("Hungry Burger", 1),
            crabs[0],
          ],
        },
        { mzone: [] },
      ),
      p,
      L,
    );
    ok(
      t.ritualMaterialCost(crabs[0], "Hungry Burger") > 2000,
      `control: a single Crab Turtle is not spare ${seat}`,
    );
    const fish = inHand("7 Colored Fish", 2);
    ok(
      t.ritualMaterialCost(fish, "Hungry Burger") === t.expendable(fish),
      `control: a vanilla monster costs its ATK as before ${seat}`,
    );
  }
  // 3. Attack Position for a Main Phase 1 Ritual Summon that can destroy a monster now.
  {
    const burger = { ...card("Hungry Burger", L.HAND, p, 0, 10) },
      harp = mon("Spirit of the Harp", o, 0, 4),
      setOne = mon("Hourglass of Courage", o, 1, 8);
    let t = smartContext(
      stub(p, { mzone: [], hand: [burger] }, { mzone: [harp, setOne] }),
      p,
      L,
    );
    ok(
      t.attackNowSummon(burger) === true,
      `Hungry Burger attacks the Set monster beside Spirit of the Harp ${seat}`,
    );
    t = smartContext(
      stub(p, { mzone: [], hand: [burger] }, { mzone: [harp] }),
      p,
      L,
    );
    ok(
      t.attackNowSummon(burger) === false,
      `not when its 2000 ATK destroys nothing (Spirit of the Harp alone) ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [], hand: [burger] },
        { mzone: [setOne, mon("Gemini Elf", o, 1, 1, { attack: 2100 })] },
      ),
      p,
      L,
    );
    ok(
      t.attackNowSummon(burger) === false,
      `not beside a face-up 2100 ATK Gemini Elf ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [], hand: [burger] },
        { mzone: [harp, setOne] },
        { turn: 1 },
      ),
      p,
      L,
    );
    ok(t.attackNowSummon(burger) === false, `not on the opening turn ${seat}`);
    t = smartContext(
      stub(
        p,
        { mzone: [], hand: [burger] },
        { mzone: [harp, setOne] },
        { phase: 256 },
      ),
      p,
      L,
    );
    ok(t.attackNowSummon(burger) === false, `not in Main Phase 2 ${seat}`);
    t = smartContext(
      stub(p, { mzone: [], hand: [burger] }, { mzone: [] }),
      p,
      L,
    );
    ok(
      t.attackNowSummon(burger) === true,
      `control: an empty field is a direct attack ${seat}`,
    );
  }
}

// Real duels (as test_zorc_deck_nov30.mjs): the CPU plays one turn, the other seat passes.
const duel = await new MobileDuel(cards).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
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
function play(body, { cpu = 1, lp = [8000, 8000] } = {}) {
  duel.start([], [], lp[0], lp[1], 0, 7, [], [], field(body, lp), 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  const did = [];
  const seen = duel.onMessage.bind(duel);
  duel.onMessage = (m) => {
    if (m.type === M.CHAINING) did.push(["chain", duel.name(m.code)]);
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
      if (m.player === cpu && m.type === M.SELECT_POSITION)
        did.push(["position", duel.name(m.code), r.position]);
      duel.respond(r);
    }
  } finally {
    duel.onMessage = seen;
  }
  return {
    materials: did
      .filter((x) => x[0] === "material")
      .flatMap((x) => x.slice(1)),
    chained: (n) => did.some((x) => x[0] === "chain" && x[1] === n),
    position: (n) => did.find((x) => x[0] === "position" && x[1] === n)?.[2],
  };
}
for (const cpu of [0, 1]) {
  const o = 1 - cpu,
    seat = `(CPU seat ${cpu})`,
    hand = (names) =>
      names.map((n) => add(n, cpu, "HAND", "FACEDOWN")).join("");
  // 1. Only a face-up Crab Turtle could pay: Hamburger Recipe stays in hand.
  {
    const r = play(
      add("Crab Turtle", cpu, "MZONE", "FACEUP_ATTACK", 0) +
        hand(["Hamburger Recipe", "Hungry Burger"]) +
        add("Spirit of the Harp", o, "MZONE", "FACEUP_DEFENSE", 0),
      { cpu },
    );
    ok(
      !r.chained("Hamburger Recipe"),
      `Hamburger Recipe does not Tribute the field Crab Turtle, got ${r.materials} ${seat}`,
    );
    const c = play(
      add("Sonic Bird", cpu, "MZONE", "FACEUP_ATTACK", 0) +
        add("7 Colored Fish", cpu, "MZONE", "FACEUP_ATTACK", 1) +
        hand(["Hamburger Recipe", "Hungry Burger"]) +
        add("Spirit of the Harp", o, "MZONE", "FACEUP_DEFENSE", 0),
      { cpu },
    );
    ok(
      c.chained("Hamburger Recipe") && c.materials.length === 2,
      `control: Sonic Bird and 7 Colored Fish pay, got ${c.materials} ${seat}`,
    );
  }
  // 2. A spare Crab Turtle in hand pays for Hungry Burger, not Marshmallon and 7 Colored Fish.
  {
    const r = play(
      hand([
        "Hamburger Recipe",
        "Hungry Burger",
        "Crab Turtle",
        "Crab Turtle",
        "Marshmallon",
        "7 Colored Fish",
      ]) + add("Spirit of the Harp", o, "MZONE", "FACEUP_DEFENSE", 0),
      { cpu },
    );
    ok(
      r.chained("Hamburger Recipe") &&
        r.materials.join() === "Crab Turtle@hand",
      `the spare Crab Turtle pays, got ${r.materials} ${seat}`,
    );
  }
  // 3. Hungry Burger's position: Attack beside a Set monster it destroys, Defense when it destroys nothing.
  {
    const r = play(
      hand([
        "Hamburger Recipe",
        "Hungry Burger",
        "7 Colored Fish",
        "Ghoul with an Appetite",
      ]) +
        add("Spirit of the Harp", o, "MZONE", "FACEUP_DEFENSE", 0) +
        add("Hourglass of Courage", o, "MZONE", "FACEDOWN_DEFENSE", 1),
      { cpu },
    );
    ok(
      r.chained("Hamburger Recipe") && r.position("Hungry Burger") === 1,
      `Hungry Burger in Attack Position beside the Set Hourglass, got ${r.position("Hungry Burger")} ${seat}`,
    );
    const d = play(
      hand([
        "Hamburger Recipe",
        "Hungry Burger",
        "7 Colored Fish",
        "Ghoul with an Appetite",
      ]) + add("Spirit of the Harp", o, "MZONE", "FACEUP_DEFENSE", 0),
      { cpu },
    );
    ok(
      !d.chained("Hamburger Recipe") || d.position("Hungry Burger") === 4,
      `Defense Position (or no Ritual) when only Spirit of the Harp is there, got ${d.position("Hungry Burger")} ${seat}`,
    );
  }
}
console.log(`The Chef deck (Nov 30b): ${checks} checks passed`);
