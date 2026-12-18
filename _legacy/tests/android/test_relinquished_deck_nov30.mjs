// "Relinquished Turbo chaos" deck by Araw, Discord 2026-11-30 (CPU deck review): Relinquished and Thousand-Eyes Restrict
// absorb targets (0 ATK from a Set monster), Black Illusion Ritual only with a monster Relinquished can take (King Dragun),
// Dark Magician of Chaos summoned face-up for its Spell, Chaos Sorcerer / Black Luster Soldier summoned for their banish
// when they cannot attack, Black Luster Soldier banishing Ryu Kokki, and the duel.js prompts that took the first card listed:
// a full-field Ritual's Tributes, Metamorphosis' Tribute and the Chaos summon's banish cost. Both seats, each rule with a
// negative case and a control.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  cards = [...meta.cards, ...meta.tokenCards];
const id = (n) => {
  const c = cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
let checks = 0;
const ok = (v, m) => {
  assert(v, m);
  checks++;
};

// --- Policy rules on a mocked board ---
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
  attribute: data[id(name)]?.attribute,
  owner: controller,
  position,
  controller,
  location,
  sequence,
  type: data[id(name)]?.type,
  ...extra,
});
function duel(p, mine, theirs, state = {}) {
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
      [L.EXTRA]: zones[side].extra || [],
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
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10),
    grave = (name, seq) => card(name, L.GRAVE, p, seq, 1);
  // 1. Relinquished copies the printed ATK of a face-up monster, 0 from a Set one; taking a monster is removal too.
  {
    const rel = mon("Relinquished", p, 0),
      giant = mon("Giant Soldier of Stone", o, 0, 1),
      setSenju = mon("Senju of the Thousand Hands", o, 1, 10);
    const t = smartContext(
      duel(
        p,
        { mzone: [rel] },
        { mzone: [giant, setSenju] },
        { effect: { code: id("Relinquished"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Relinquished", giant, {}) >
        t.targetScore("Relinquished", setSenju, {}),
      "Relinquished takes the face-up 1300 Giant Soldier over a Set Senju",
    );
    // Control: a face-up Thousand-Eyes Restrict at 1900 (printed 0) is still worth more than a Set Senju (game 09).
    const ter = mon("Thousand-Eyes Restrict", o, 0, 1, {
      attack: 1900,
      defense: 900,
    });
    const t2 = smartContext(
      duel(
        p,
        { mzone: [rel] },
        { mzone: [ter, setSenju] },
        { effect: { code: id("Relinquished"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t2.targetScore("Relinquished", ter, {}) >
        t2.targetScore("Relinquished", setSenju, {}),
      "control: a 1900 ATK Thousand-Eyes Restrict goes before a Set Senju",
    );
    // Negative: between two face-up monsters the bigger printed ATK wins.
    const ox = mon("Battle Ox", o, 0, 1),
      angel = mon("Shining Angel", o, 1, 1);
    const t3 = smartContext(
      duel(
        p,
        { mzone: [rel] },
        { mzone: [ox, angel] },
        { effect: { code: id("Relinquished"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t3.targetScore("Relinquished", ox, {}) >
        t3.targetScore("Relinquished", angel, {}),
      "1700 Battle Ox over 1400 Shining Angel",
    );
  }
  // 2. Thousand-Eyes Restrict: same copy rule.
  {
    const ter = mon("Thousand-Eyes Restrict", p, 0),
      angel = mon("Shining Angel", o, 0, 1),
      abyss = mon("Shining Abyss", o, 1, 10);
    const t = smartContext(
      duel(
        p,
        { mzone: [ter] },
        { mzone: [angel, abyss] },
        { effect: { code: id("Thousand-Eyes Restrict"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Thousand-Eyes Restrict", angel, {}) >
        t.targetScore("Thousand-Eyes Restrict", abyss, {}),
      "TER takes the face-up Shining Angel over a Set Shining Abyss",
    );
    const ox = mon("Battle Ox", o, 0, 1),
      giant = mon("Giant Soldier of Stone", o, 1, 1);
    const t2 = smartContext(
      duel(
        p,
        { mzone: [ter] },
        { mzone: [ox, giant] },
        { effect: { code: id("Thousand-Eyes Restrict"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t2.targetScore("Thousand-Eyes Restrict", ox, {}) >
        t2.targetScore("Thousand-Eyes Restrict", giant, {}),
      "control: both face-up, the 1700 Battle Ox goes before the 1300 Giant Soldier",
    );
  }
  // 3. Black Illusion Ritual needs a monster Relinquished can take: King Dragun keeps Dragons from being targeted.
  {
    const hand = [
        inHand("Black Illusion Ritual", 0),
        inHand("Relinquished", 1),
      ],
      manju = mon("Manju of the Ten Thousand Hands", p, 0);
    let t = smartContext(
      duel(
        p,
        { mzone: [manju], hand },
        {
          mzone: [
            mon("King Dragun", o, 0),
            mon("Blue-Eyes White Dragon", o, 1),
          ],
        },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(hand[0], false) < 0,
      "no Ritual when every monster of theirs is a Dragon under King Dragun",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [manju], hand },
        {
          mzone: [
            mon("King Dragun", o, 0),
            mon("Blue-Eyes White Dragon", o, 1),
            mon("Battle Ox", o, 2),
          ],
        },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(hand[0], false) >= 95,
      "control: a Battle Ox beside them can be taken",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [manju], hand },
        { mzone: [mon("Blue-Eyes White Dragon", o, 1)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(hand[0], false) >= 95,
      "control: without King Dragun the Blue-Eyes can be taken",
    );
  }
  // 4. Dark Magician of Chaos: summoned for its Spell when it cannot attack (our Thousand-Eyes Restrict); Set otherwise.
  {
    const dmoc = inHand("Dark Magician of Chaos", 0),
      ter = mon("Thousand-Eyes Restrict", p, 0),
      senju = mon("Senju of the Thousand Hands", p, 1, 10);
    let t = smartContext(
      duel(
        p,
        {
          mzone: [ter, senju],
          hand: [dmoc],
          grave: [grave("Pot of Greed", 0)],
        },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true, summons: [dmoc], monster_sets: [dmoc] },
    );
    ok(
      t.summonScore(dmoc) >= 0 && t.summonUtility(dmoc),
      "with Pot of Greed in the GY Dark Magician of Chaos is summoned beside our TER",
    );
    t = smartContext(
      duel(
        p,
        {
          mzone: [ter, senju],
          hand: [dmoc],
          grave: [grave("Senju of the Thousand Hands", 0)],
        },
        { mzone: [] },
      ),
      p,
      L,
      { to_bp: true, summons: [dmoc], monster_sets: [dmoc] },
    );
    ok(
      t.summonScore(dmoc) < 0 && !t.summonUtility(dmoc),
      "negative: no Spell in the GY, it stays a blocked attacker (not summoned for nothing)",
    );
  }
  // 5. Chaos Sorcerer / Black Luster Soldier: summoned for the banish when our TER stops them attacking.
  {
    const cs = inHand("Chaos Sorcerer", 0),
      bls = inHand("Black Luster Soldier - Envoy of the Beginning", 1),
      ter = mon("Thousand-Eyes Restrict", p, 0);
    const gy = [
      grave("Senju of the Thousand Hands", 0),
      grave("Tsukuyomi", 1),
      grave("Manju of the Ten Thousand Hands", 2),
      grave("Relinquished", 3),
    ];
    let t = smartContext(
      duel(
        p,
        { mzone: [ter], hand: [cs, bls], grave: gy },
        { mzone: [mon("Relinquished", o, 0, 4)] },
      ),
      p,
      L,
      { to_bp: true, special_summons: [cs, bls] },
    );
    ok(
      t.summonUtility(cs) && t.summonScore(cs) >= 0,
      "Chaos Sorcerer comes out to banish their face-up Relinquished beside our TER",
    );
    ok(t.summonUtility(bls), "Black Luster Soldier too");
    t = smartContext(
      duel(
        p,
        { mzone: [ter], hand: [cs, bls], grave: gy },
        { mzone: [mon("Battle Ox", o, 0, 10)] },
      ),
      p,
      L,
      { to_bp: true, special_summons: [cs, bls] },
    );
    ok(
      !t.summonUtility(cs),
      "negative: Chaos Sorcerer cannot banish a Set monster",
    );
    ok(t.summonUtility(bls), "control: Black Luster Soldier can");
    t = smartContext(
      duel(
        p,
        { mzone: [], hand: [cs, bls], grave: gy },
        { mzone: [mon("Relinquished", o, 0, 4)] },
      ),
      p,
      L,
      { to_bp: true, special_summons: [cs, bls] },
    );
    ok(
      !t.summonUtility(cs) && !t.summonUtility(bls),
      "control: free to attack, the rule stays out (the attacker checks decide)",
    );
  }
  // 5b. A Set Relinquished holding nothing is flipped to take a monster again (game 30: two sat Set for three turns).
  {
    const setRel = mon("Relinquished", p, 0, 10);
    let t = smartContext(
      duel(p, { mzone: [setRel] }, { mzone: [mon("Ryu Kokki", o, 0)] }),
      p,
      L,
      { to_bp: true, pos_changes: [setRel] },
    );
    ok(
      t.flipUseful("Relinquished", setRel) === true,
      "a Set Relinquished is flipped to take Ryu Kokki",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [setRel] },
        {
          mzone: [
            mon("King Dragun", o, 0),
            mon("Blue-Eyes White Dragon", o, 1),
          ],
        },
      ),
      p,
      L,
      { to_bp: true, pos_changes: [setRel] },
    );
    ok(
      t.flipUseful("Relinquished", setRel) !== true,
      "negative: nothing it can take under King Dragun",
    );
    t = smartContext(duel(p, { mzone: [setRel] }, { mzone: [] }), p, L, {
      to_bp: true,
      pos_changes: [setRel],
    });
    ok(
      t.flipUseful("Relinquished", setRel) !== true,
      "control: nothing across, it stays Set",
    );
  }
  // 6. Black Luster Soldier banishes Ryu Kokki (it destroys a Warrior that battles it) instead of attacking it.
  {
    const bls = mon("Black Luster Soldier - Envoy of the Beginning", p, 0);
    let t = smartContext(
      duel(
        p,
        { mzone: [bls] },
        { mzone: [mon("Ryu Kokki", o, 0), mon("Master Kyonshee", o, 1)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(bls, false) >= 100,
      "Black Luster Soldier banishes Ryu Kokki",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [bls] },
        { mzone: [mon("Battle Ox", o, 0), mon("Master Kyonshee", o, 1)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(bls, false) < 0,
      "control: against Battle Ox it attacks (twice)",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [bls, mon("Thousand-Eyes Restrict", p, 1)] },
        { mzone: [mon("Battle Ox", o, 0)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.activation(bls, false) >= 100,
      "beside our TER it cannot attack: it banishes",
    );
  }
}

// --- duel.js prompts, in the real engine (the CPU's monsters on either seat) ---
const engine = await new MobileDuel(cards).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n" +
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
        : engine.auto(m);
// Plays the CPU's first turn on seat `cpu` (the other seat passes) and returns the CPU's zones afterwards.
function play(cpu, build) {
  engine.start([], [], 8000, 8000, 0, 7, [], [], field(build(cpu, 1 - cpu)), 0);
  engine.core.startDuel(engine.h);
  engine.advance();
  const last = cpu === 0 ? 2 : 3;
  for (
    let n = 0;
    n < 400 && engine.pending && !engine.finished && engine.turn < last;
    n++
  ) {
    const m = engine.pending;
    engine.respond(m.player === cpu ? engine.auto(m) : pass(m));
  }
  const names = (loc) =>
    engine
      .query(cpu, loc)
      .filter(Boolean)
      .map((c) => engine.name(c.code));
  return {
    field: names(L.MZONE),
    grave: names(L.GRAVE),
    banished: names(L.REMOVED),
  };
}
const count = (list, n) => list.filter((x) => x === n).length;
for (const s of [0, 1]) {
  // 7. Full field: Black Illusion Ritual asks for Tributes one card at a time; the cheapest goes (a Sheep Token), never
  // Chaos Sorcerer or Dark Magician of Chaos (the first cards listed).
  let r = play(
    s,
    (p, o) =>
      add("Black Illusion Ritual", p, "HAND", "FACEDOWN") +
      add("Relinquished", p, "HAND", "FACEDOWN") +
      add("Chaos Sorcerer", p, "MZONE", "FACEUP_ATTACK", 0) +
      add("Manju of the Ten Thousand Hands", p, "MZONE", "FACEUP_ATTACK", 1) +
      add("Sheep Token", p, "MZONE", "FACEUP_DEFENSE", 2) +
      add("Sheep Token", p, "MZONE", "FACEUP_DEFENSE", 3) +
      add("Dark Magician of Chaos", p, "MZONE", "FACEUP_ATTACK", 4) +
      add("Vorse Raider", o, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    r.field.includes("Relinquished") && count(r.field, "Sheep Token") === 1,
    `seat ${s}: a Sheep Token paid for Relinquished (field ${r.field})`,
  );
  ok(
    r.field.includes("Chaos Sorcerer") &&
      r.field.includes("Dark Magician of Chaos"),
    `seat ${s}: Chaos Sorcerer and Dark Magician of Chaos stay`,
  );
  // Control: with no Token the next cheapest, Manju, goes.
  r = play(
    s,
    (p, o) =>
      add("Black Illusion Ritual", p, "HAND", "FACEDOWN") +
      add("Relinquished", p, "HAND", "FACEDOWN") +
      add("Chaos Sorcerer", p, "MZONE", "FACEUP_ATTACK", 0) +
      add("Manju of the Ten Thousand Hands", p, "MZONE", "FACEUP_ATTACK", 1) +
      add(
        "Black Luster Soldier - Envoy of the Beginning",
        p,
        "MZONE",
        "FACEUP_ATTACK",
        2,
      ) +
      add("Senju of the Thousand Hands", p, "MZONE", "FACEUP_ATTACK", 3) +
      add("Dark Magician of Chaos", p, "MZONE", "FACEUP_ATTACK", 4) +
      add("Vorse Raider", o, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    r.field.includes("Relinquished") &&
      r.field.includes("Chaos Sorcerer") &&
      r.field.includes("Black Luster Soldier - Envoy of the Beginning") &&
      r.field.includes("Dark Magician of Chaos"),
    `seat ${s}: control, a 1400 Senju or Manju goes (field ${r.field})`,
  );
  // 8. Metamorphosis: the Sheep Token becomes Thousand-Eyes Restrict, Relinquished stays.
  r = play(
    s,
    (p, o) =>
      add("Metamorphosis", p, "HAND", "FACEDOWN") +
      add("Relinquished", p, "MZONE", "FACEUP_ATTACK", 0) +
      add("Sheep Token", p, "MZONE", "FACEUP_DEFENSE", 1) +
      add("Thousand-Eyes Restrict", p, "EXTRA", "FACEDOWN") +
      add("Vorse Raider", o, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    r.field.includes("Relinquished") &&
      r.field.includes("Thousand-Eyes Restrict") &&
      !r.field.includes("Sheep Token"),
    `seat ${s}: Metamorphosis pays the Sheep Token (field ${r.field})`,
  );
  // Control: Relinquished alone becomes Thousand-Eyes Restrict.
  r = play(
    s,
    (p, o) =>
      add("Metamorphosis", p, "HAND", "FACEDOWN") +
      add("Relinquished", p, "MZONE", "FACEUP_ATTACK", 0) +
      add("Thousand-Eyes Restrict", p, "EXTRA", "FACEDOWN") +
      add("Vorse Raider", o, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    r.field.includes("Thousand-Eyes Restrict") &&
      r.grave.includes("Relinquished"),
    `seat ${s}: control, Relinquished becomes Thousand-Eyes Restrict (field ${r.field})`,
  );
  // Negative: never a second Thousand-Eyes Restrict beside ours (two lock every attack, game 31 decked out at 7400 LP).
  r = play(
    s,
    (p, o) =>
      add("Metamorphosis", p, "HAND", "FACEDOWN") +
      add("Thousand-Eyes Restrict", p, "MZONE", "FACEUP_ATTACK", 0) +
      add("Sheep Token", p, "MZONE", "FACEUP_DEFENSE", 1) +
      add("Thousand-Eyes Restrict", p, "EXTRA", "FACEDOWN") +
      add("Vorse Raider", o, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    count(r.field, "Thousand-Eyes Restrict") === 1,
    `seat ${s}: no second Thousand-Eyes Restrict (field ${r.field})`,
  );
  // 9. Chaos Sorcerer's cost: Tsukuyomi and Senju go, Relinquished and Chaos Sorcerer stay in the GY for a revival.
  r = play(
    s,
    (p, o) =>
      add("Chaos Sorcerer", p, "HAND", "FACEDOWN") +
      [
        "Senju of the Thousand Hands",
        "Tsukuyomi",
        "Chaos Sorcerer",
        "Relinquished",
      ]
        .map((n) => add(n, p, "GRAVE", "FACEUP"))
        .join("") +
      add("Battle Ox", o, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    r.banished.includes("Tsukuyomi") &&
      r.banished.includes("Senju of the Thousand Hands"),
    `seat ${s}: Tsukuyomi and Senju banished (banished ${r.banished})`,
  );
  ok(
    r.grave.includes("Relinquished") && r.grave.includes("Chaos Sorcerer"),
    `seat ${s}: Relinquished and Chaos Sorcerer kept`,
  );
  // Negative: Relinquished is the only DARK monster, so it is the one that goes.
  r = play(
    s,
    (p, o) =>
      add("Chaos Sorcerer", p, "HAND", "FACEDOWN") +
      [
        "Senju of the Thousand Hands",
        "Manju of the Ten Thousand Hands",
        "Relinquished",
      ]
        .map((n) => add(n, p, "GRAVE", "FACEUP"))
        .join("") +
      add("Battle Ox", o, "MZONE", "FACEUP_ATTACK", 2),
  );
  ok(
    r.banished.includes("Relinquished") && r.banished.length === 2,
    `seat ${s}: the only DARK monster pays (banished ${r.banished})`,
  );
  // 10. Dark Magician of Chaos beside our Thousand-Eyes Restrict: Normal Summoned (Pot of Greed comes back), not Set.
  r = play(
    s,
    (p, o) =>
      add("Dark Magician of Chaos", p, "HAND", "FACEDOWN") +
      add("Senju of the Thousand Hands", p, "MZONE", "FACEDOWN_DEFENSE", 0) +
      add("Thousand-Eyes Restrict", p, "MZONE", "FACEUP_ATTACK", 1) +
      add("Pot of Greed", p, "GRAVE", "FACEUP"),
  );
  const dmoc = engine
    .query(s, L.MZONE)
    .find((c) => c && engine.name(c.code) === "Dark Magician of Chaos");
  ok(
    dmoc && dmoc.position & 5,
    `seat ${s}: Dark Magician of Chaos face-up (field ${r.field})`,
  );
}
console.log(`PASS ${checks} Relinquished deck rule cases for both sides`);
