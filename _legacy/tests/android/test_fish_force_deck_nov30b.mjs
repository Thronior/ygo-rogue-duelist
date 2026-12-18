// Fish Force deck review (Nazz's Discord deck for The Vagabond Tier 2, 2026-11-30): the Tag Force starter deck, WATER
// monsters, traps and Equip Spells. The rules checked here, each for both seats with a negative case or a control:
// - smart sharePainPrice (Share the Pain's activation) + duel.js Share the Pain Tribute pick: a Defense Position monster
//   whose DEF holds every face-up monster of theirs is not cheap (a just-Set Aqua Madoor was Tributed to make them Tribute
//   the Gemini Elf it already stopped).
// - smart starBoyLift (preferSet / summonScore): Star Boy is Normal Summoned face-up when its 500 ATK lets one of our
//   face-up WATER attackers beat a monster it could not (their WATER monsters gain it too, FIRE ones lose 400).
// Round 2 (same day): Back to Square One skips monsters our attacks destroy anyway (smart squareOneTargets); Mother Grizzly
// and Salvage pick Star Boy / Yomi Ship / Nightmare Penguin / Orca fuel (deck_policy); an Orca Tribute keeps Torpedo Fish or
// Cannonball Spear Shellfish (tributeAdj); Nightmare Penguin is Flip Summoned to return a costly card (flipUseful); Steel
// Shell, Power of Kaishin and Stim-Pack wait for a battle they change.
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
  attribute: data[id(name)]?.attribute,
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
  // 1. Share the Pain.
  {
    const share = inHand("Share the Pain", 0),
      madoor = mon("Aqua Madoor", p, 0, 8),
      elf = mon("Gemini Elf", o, 0, 1, { attack: 1900 });
    let t = smartContext(
      stub(p, { mzone: [madoor], hand: [share] }, { mzone: [elf] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.sharePainPrice(madoor) === 2000,
      `a Set Aqua Madoor holding Gemini Elf is priced at its 2000 DEF ${seat}`,
    );
    ok(
      t.activation(share, false) < 0,
      `no Share the Pain on the wall that already stops Gemini Elf ${seat}`,
    );
    const kappa = mon("Kappa Avenger", p, 0, 8);
    t = smartContext(
      stub(p, { mzone: [kappa], hand: [share] }, { mzone: [elf] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.sharePainPrice(kappa) === t.expendable(kappa),
      `control: a Set Kappa Avenger (900 DEF) that Gemini Elf destroys costs its ATK ${seat}`,
    );
    ok(
      t.activation(share, false) >= 0,
      `control: Share the Pain trades Kappa Avenger for Gemini Elf ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [madoor], hand: [share] },
        { mzone: [mon("Summoned Skull", o, 0)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.sharePainPrice(madoor) === t.expendable(madoor),
      `control: Aqua Madoor does not hold Summoned Skull (2500) ${seat}`,
    );
    ok(
      t.activation(share, false) >= 0,
      `control: Share the Pain trades Aqua Madoor for Summoned Skull ${seat}`,
    );
    const slime = mon("Humanoid Slime", p, 0, 8),
      penguin = mon("Flying Penguin", p, 1);
    t = smartContext(
      stub(p, { mzone: [slime, penguin] }, { mzone: [elf] }),
      p,
      L,
    );
    ok(
      t.sharePainPrice(penguin) < t.sharePainPrice(slime),
      `the face-up Flying Penguin is cheaper than the Humanoid Slime wall ${seat}`,
    );
  }
  // 2. Star Boy.
  {
    const star = inHand("Star Boy", 0),
      snake = mon("Giant Red Seasnake", p, 0);
    let t = smartContext(
      stub(
        p,
        { mzone: [snake], hand: [star] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 2000 })] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.preferSet(star) === false && t.summonScore(star) >= 120,
      `Star Boy is summoned: Giant Red Seasnake 1800 + 500 beats 2000 ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [snake], hand: [star] },
        { mzone: [mon("Summoned Skull", o, 0)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      !(t.summonScore(star) >= 120),
      `not when 2300 still loses to Summoned Skull ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [snake], hand: [star] },
        { mzone: [mon("Giant Red Seasnake", o, 0, 1, { attack: 2000 })] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      !(t.summonScore(star) >= 120),
      `not when their WATER monster gains the 500 too ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [snake], hand: [star] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 1500 })] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      !(t.summonScore(star) >= 120),
      `not when Giant Red Seasnake already wins ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [snake, mon("Fiend Kraken", p, 1)], hand: [star] },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.summonScore(star) >= 120,
      `control: two WATER attackers on an empty field ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [snake], hand: [star] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 2000 })] },
        { turn: 1 },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(!(t.summonScore(star) >= 120), `not on the opening turn ${seat}`);
  }
  // Round 2 (2026-11-30b). 3. Back to Square One skips a monster our attack destroys anyway.
  {
    const bso = inHand("Back to Square One", 0),
      fodder = inHand("Fiend Kraken", 1),
      giga = mon("Gagagigo", p, 0);
    let t = smartContext(
      stub(
        p,
        { mzone: [giga], hand: [bso, fodder] },
        { mzone: [mon("Battle Ox", o, 0, 4)] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(bso, false) < 0,
      `no Back to Square One on a Defense Battle Ox our Gagagigo destroys ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [giga], hand: [bso, fodder] },
        { mzone: [mon("Summoned Skull", o, 0)] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(bso, false) >= 0,
      `control: on a Summoned Skull our Gagagigo cannot beat ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [], hand: [bso, fodder] },
        { mzone: [mon("Battle Ox", o, 0, 4)] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(bso, false) >= 0,
      `control: with no attacker of ours the Battle Ox is a target ${seat}`,
    );
  }
  // 4. Mother Grizzly and Salvage picks.
  {
    const deck = (n) => card(n, L.DECK, p, 0, 10),
      gy = (n) => card(n, L.GRAVE, p, 0, 1),
      kraken = mon("Fiend Kraken", p, 1);
    let t = smartContext(
      stub(
        p,
        { mzone: [kraken] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { effect: { code: id("Mother Grizzly"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Mother Grizzly", deck("Star Boy"), {}) >
        t.targetScore("Mother Grizzly", deck("Jellyfish"), {}),
      `Mother Grizzly floats Star Boy beside a face-up WATER monster ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { effect: { code: id("Mother Grizzly"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Mother Grizzly", deck("Jellyfish"), {}) >
        t.targetScore("Mother Grizzly", deck("Star Boy"), {}),
      `control: alone, Jellyfish (1200) over Star Boy ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [], hand: [] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { effect: { code: id("Salvage"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Salvage", gy("Nightmare Penguin"), {}) >
        t.targetScore("Salvage", gy("Fiend Kraken"), {}),
      `Salvage takes Nightmare Penguin over Fiend Kraken ${seat}`,
    );
    ok(
      t.targetScore("Salvage", gy("Fiend Kraken"), {}) >
        t.targetScore("Salvage", gy("Torpedo Fish"), {}),
      `control: no Orca, Torpedo Fish is a plain 1000 ATK ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [], hand: [inHand("Orca Mega-Fortress of Darkness", 0)] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { effect: { code: id("Salvage"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Salvage", gy("Torpedo Fish"), {}) >
        t.targetScore("Salvage", gy("Fiend Kraken"), {}),
      `with Orca in hand, Torpedo Fish is its fuel ${seat}`,
    );
  }
  // 5. Orca's Tribute keeps its fuel.
  {
    const shell = mon("Cannonball Spear Shellfish", p, 0, 4),
      yomi = mon("Yomi Ship", p, 1, 4);
    let t = smartContext(
      stub(
        p,
        { mzone: [shell, yomi] },
        {
          mzone: [mon("Battle Ox", o, 0)],
          szone: [card("Waboku", L.SZONE, o, 0, 10)],
        },
        { materialSubject: id("Orca Mega-Fortress of Darkness") },
      ),
      p,
      L,
    );
    ok(
      t.tributeAdj(shell) < t.tributeAdj(yomi) - 2000,
      `summoning Orca, Cannonball is kept while they have a Spell/Trap ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [shell, yomi] },
        { mzone: [mon("Battle Ox", o, 0)] },
        { materialSubject: id("Orca Mega-Fortress of Darkness") },
      ),
      p,
      L,
    );
    ok(
      !(t.tributeAdj(shell) < t.tributeAdj(yomi) - 2000),
      `control: with no Spell/Trap of theirs Cannonball is plain fodder ${seat}`,
    );
  }
  // 6. Nightmare Penguin is Flip Summoned in our Main Phase 1 to return their costly card.
  {
    const peng = mon("Nightmare Penguin", p, 0, 8);
    let t = smartContext(
      stub(p, { mzone: [peng] }, { mzone: [mon("Summoned Skull", o, 0)] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.flipUseful("Nightmare Penguin", peng) === true,
      `flip to return Summoned Skull ${seat}`,
    );
    t = smartContext(
      stub(p, { mzone: [peng] }, { mzone: [mon("Kappa Avenger", o, 0)] }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.flipUseful("Nightmare Penguin", peng) === false,
      `not for a 1200 Kappa Avenger ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [peng] },
        { mzone: [mon("Summoned Skull", o, 0)] },
        { phase: 256 },
      ),
      p,
      L,
      { to_bp: false },
    );
    ok(
      t.flipUseful("Nightmare Penguin", peng) === false,
      `not in Main Phase 2 ${seat}`,
    );
  }
  // 7. Fish equips wait for a battle they change.
  {
    const shell = inHand("Steel Shell", 0),
      kappa = mon("Kappa Avenger", p, 0);
    let t = smartContext(
      stub(
        p,
        { mzone: [kappa], hand: [shell] },
        { mzone: [mon("Battle Ox", o, 0, 4)] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(shell, false) < 0,
      `no Steel Shell when Kappa Avenger already destroys the Defense Battle Ox (1000) ${seat}`,
    );
    t = smartContext(
      stub(
        p,
        { mzone: [kappa], hand: [shell] },
        { mzone: [mon("Battle Ox", o, 0, 1, { attack: 1500 })] },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(shell, false) >= 0,
      `control: 1200 + 400 beats their 1500 ${seat}`,
    );
    t = smartContext(
      stub(p, { mzone: [kappa], hand: [shell] }, { mzone: [] }),
      p,
      L,
      { to_bp: true, pos_changes: [] },
    );
    ok(
      t.activation(shell, false) >= 0,
      `control: an empty field takes the extra damage ${seat}`,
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
    if (m.type === M.SUMMONING) did.push(["summon", duel.name(m.code)]);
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
      if (
        m.player === cpu &&
        m.type === M.SELECT_UNSELECT_CARD &&
        duel.name(duel.effect?.code) === "Share the Pain" &&
        Number.isInteger(r.index)
      )
        did.push(["tribute", duel.name(m.select_cards[r.index].code)]);
      duel.respond(r);
    }
  } finally {
    duel.onMessage = seen;
  }
  return {
    chained: (n) => did.some((x) => x[0] === "chain" && x[1] === n),
    summoned: (n) => did.some((x) => x[0] === "summon" && x[1] === n),
    tributes: did.filter((x) => x[0] === "tribute").map((x) => x[1]),
  };
}
for (const cpu of [0, 1]) {
  const o = 1 - cpu,
    seat = `(CPU seat ${cpu})`,
    hand = (names) =>
      names.map((n) => add(n, cpu, "HAND", "FACEDOWN")).join("");
  {
    const r = play(
      add("Aqua Madoor", cpu, "MZONE", "FACEDOWN_DEFENSE", 0) +
        hand(["Share the Pain"]) +
        add("Gemini Elf", o, "MZONE", "FACEUP_ATTACK", 0),
      { cpu },
    );
    ok(
      !r.chained("Share the Pain"),
      `Share the Pain keeps the Set Aqua Madoor that stops Gemini Elf ${seat}`,
    );
    const c = play(
      add("Kappa Avenger", cpu, "MZONE", "FACEDOWN_DEFENSE", 0) +
        hand(["Share the Pain"]) +
        add("Gemini Elf", o, "MZONE", "FACEUP_ATTACK", 0),
      { cpu },
    );
    ok(
      c.chained("Share the Pain") && c.tributes.join() === "Kappa Avenger",
      `control: Kappa Avenger is traded for Gemini Elf, got ${c.tributes} ${seat}`,
    );
  }
  {
    const r = play(
      add("Giant Red Seasnake", cpu, "MZONE", "FACEUP_ATTACK", 0) +
        hand(["Star Boy"]) +
        add("Gemini Elf", o, "MZONE", "FACEUP_ATTACK", 0),
      { cpu },
    );
    ok(
      r.summoned("Star Boy"),
      `Star Boy is summoned so Giant Red Seasnake (2300) beats Gemini Elf (1900) ${seat}`,
    );
    const c = play(
      add("Giant Red Seasnake", cpu, "MZONE", "FACEUP_ATTACK", 0) +
        hand(["Star Boy"]) +
        add("Summoned Skull", o, "MZONE", "FACEUP_ATTACK", 0),
      { cpu },
    );
    ok(
      !c.summoned("Star Boy"),
      `control: Star Boy is not summoned face-up into Summoned Skull ${seat}`,
    );
  }
}
console.log(`Fish Force deck (Nov 30b): ${checks} checks passed`);
