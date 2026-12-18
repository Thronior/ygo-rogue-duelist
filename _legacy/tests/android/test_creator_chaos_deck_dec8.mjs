// Creator of Chaos deck rules (AngelSad's Discord deck suggestion "The Creator", CPU deck review 2026-12-08): The Creator's
// revive (activation, the monster revived, the card sent from the hand), The Creator Incarnate Tributing itself for The
// Creator (activation, target, summon, cpu-combos creatorIncarnateLine), Metamorphosis never making a Thousand-Eyes
// Restrict that locks our own stronger attackers, a locking TER paid first as a Tribute, The Last Warrior from Another
// Planet only as our last monster, and the cpu-combos metamorphosisSummonLine (Fusilier Dragon summoned without Tributes
// into Twin-Headed Thunder Dragon). Both seats, each rule with a negative or control case.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const all = [...meta.cards, ...meta.tokenCards];
const id = (n) => {
  const c = all.find((c) => c.name === n);
  assert(c, n);
  return Number(c.id);
};
let checks = 0;
const ok = (v, m) => {
  assert(v, m);
  checks++;
};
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
function duel(p, mine, theirs, state = {}) {
  const e = new MobileDuel(all),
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
      fieldToGraveTurn: [0, 0],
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
const CREATOR = "The Creator",
  INC = "The Creator Incarnate",
  TER = "Thousand-Eyes Restrict",
  FUS = "Fusilier Dragon, the Dual-Mode Beast",
  THTD = "Twin-Headed Thunder Dragon",
  LAST = "The Last Warrior from Another Planet",
  DMOC = "Dark Magician of Chaos";
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10),
    gy = (name, seq) => card(name, L.GRAVE, p, seq, 5),
    ex = (name, seq) => card(name, L.EXTRA, p, seq, 10);
  const prompt = (extra = {}) => ({
    to_bp: true,
    summons: [],
    monster_sets: [],
    special_summons: [],
    activates: [],
    pos_changes: [],
    spell_sets: [],
    ...extra,
  });
  const ctx = (mine, theirs, state, pr = prompt()) =>
    smartContext(duel(p, mine, theirs, state), p, L, pr);
  // 1. The Creator revives our best monster for the cheapest card in hand; never a The Creator (it cannot be Special
  //    Summoned from the GY), never with no hand or no free zone.
  {
    const creator = mon(CREATOR, p, 0);
    ok(
      ctx(
        {
          mzone: [creator],
          hand: [inHand("Book of Moon", 0)],
          grave: [gy(DMOC, 0)],
        },
        { mzone: [] },
      ).activation(creator, false) >= 0,
      "The Creator revives Dark Magician of Chaos for a Book of Moon",
    );
    ok(
      ctx(
        {
          mzone: [creator],
          hand: [inHand("Book of Moon", 0)],
          grave: [gy("Night Assailant", 0)],
        },
        { mzone: [] },
      ).activation(creator, false) < 0,
      "negative: not for a 200 ATK Night Assailant",
    );
    ok(
      ctx(
        {
          mzone: [creator],
          hand: [inHand("Book of Moon", 0)],
          grave: [gy(CREATOR, 0)],
        },
        { mzone: [] },
      ).activation(creator, false) < 0,
      "negative: a The Creator in the GY cannot come back",
    );
    ok(
      ctx(
        { mzone: [creator], hand: [], grave: [gy(DMOC, 0)] },
        { mzone: [] },
      ).activation(creator, false) < 0,
      "negative: nothing in hand to send",
    );
    const full = [creator, ...[1, 2, 3, 4].map((i) => mon("Battle Ox", p, i))];
    ok(
      ctx(
        {
          mzone: full,
          hand: [inHand("Book of Moon", 0)],
          grave: [gy(DMOC, 0)],
        },
        { mzone: [] },
      ).activation(creator, false) < 0,
      "negative: no free Monster Zone",
    );
    const state = { effect: { code: id(CREATOR), player: p } };
    let t = ctx(
      {
        mzone: [creator],
        hand: [inHand("Magician of Faith", 0), inHand("Chaos Sorcerer", 1)],
        grave: [gy(DMOC, 0), gy(INC, 1)],
      },
      { mzone: [] },
      state,
    );
    ok(
      t.targetScore(CREATOR, gy(DMOC, 0), {}) >
        t.targetScore(CREATOR, gy(INC, 1), {}),
      "revives Dark Magician of Chaos over Creator Incarnate",
    );
    ok(
      t.targetScore(CREATOR, inHand("Magician of Faith", 0), {}) >
        t.targetScore(CREATOR, inHand("Chaos Sorcerer", 1), {}),
      "sends Magician of Faith, not Chaos Sorcerer",
    );
    // A Chaos Sorcerer our GY can summon now is kept over a second The Creator (deck trace game 08).
    const two = [mon(INC, p, 1), mon("Battle Ox", p, 2)],
      ready = [gy("Magician of Faith", 0), gy("Night Assailant", 1)];
    t = ctx(
      {
        mzone: [creator, ...two],
        hand: [inHand(CREATOR, 0), inHand("Chaos Sorcerer", 1)],
        grave: ready,
      },
      { mzone: [] },
      state,
    );
    ok(
      t.targetScore(CREATOR, inHand(CREATOR, 0), {}) >
        t.targetScore(CREATOR, inHand("Chaos Sorcerer", 1), {}),
      "with a LIGHT and a DARK in the GY, the second The Creator is sent, not Chaos Sorcerer",
    );
    t = ctx(
      {
        mzone: [creator, ...two],
        hand: [inHand(CREATOR, 0), inHand("Chaos Sorcerer", 1)],
        grave: [gy("Magician of Faith", 0)],
      },
      { mzone: [] },
      state,
    );
    ok(
      t.targetScore(CREATOR, inHand("Chaos Sorcerer", 1), {}) >=
        t.targetScore(CREATOR, inHand(CREATOR, 0), {}),
      "control: no DARK in the GY, the bonus is off",
    );
    ok(
      t.targetScore(CREATOR, card("Battle Ox", L.GRAVE, o, 0, 5), {}) < -100000,
      "never a card of theirs",
    );
  }
  // 2. The Creator Incarnate Tributes itself for The Creator in hand.
  {
    const inc = mon(INC, p, 0);
    ok(
      ctx(
        { mzone: [inc], hand: [inHand(CREATOR, 0)] },
        { mzone: [] },
      ).activation(inc, false) >= 0,
      "Creator Incarnate brings out The Creator",
    );
    ok(
      ctx(
        { mzone: [inc], hand: [inHand("Book of Moon", 0)] },
        { mzone: [] },
      ).activation(inc, false) < 0,
      "negative: no The Creator in hand",
    );
    const t = ctx(
      { mzone: [inc], hand: [inHand(CREATOR, 0)] },
      { mzone: [] },
      { effect: { code: id(INC), player: p } },
    );
    ok(
      t.targetScore(INC, inHand(CREATOR, 0), {}) > 0,
      "its target is The Creator in hand",
    );
    ok(
      ctx(
        { mzone: [], hand: [inHand(INC, 0), inHand(CREATOR, 1)] },
        { mzone: [] },
      ).summonUtility(inHand(INC, 0)),
      "summoned face-up with The Creator in hand",
    );
    ok(
      !ctx(
        { mzone: [], hand: [inHand(INC, 0), inHand("Book of Moon", 1)] },
        { mzone: [] },
      ).summonUtility(inHand(INC, 0)),
      "control: no The Creator, no special reason",
    );
    const h = inHand(INC, 0),
      pr = prompt({ summons: [h], monster_sets: [h] });
    ok(
      ctx(
        { mzone: [], hand: [h, inHand(CREATOR, 1)] },
        { mzone: [] },
        {},
        pr,
      ).comboChoice(() => true)?.id === "creator-incarnate",
      "cpu-combos: the Normal Summon is a 2300 ATK line",
    );
    ok(
      ctx(
        { mzone: [], hand: [h, inHand("Book of Moon", 1)] },
        { mzone: [] },
        {},
        pr,
      ).comboChoice(() => true)?.id !== "creator-incarnate",
      "negative: no The Creator, no line",
    );
  }
  // 3. Metamorphosis never makes a Thousand-Eyes Restrict beside a stronger attacker of ours (game 35: a TER beside a 2800
  //    Dark Magician of Chaos locked it for 30 turns); with nothing of ours that attacks better, TER is still made.
  {
    const meta = inHand("Metamorphosis", 0),
      pr = prompt({ activates: [meta], spell_sets: [meta] }),
      extra = [ex(TER, 0), ex(TER, 1)];
    const sheep = mon("Sheep Token", p, 0, 4),
      dmoc = mon(DMOC, p, 1);
    let line = ctx(
      { mzone: [sheep, dmoc], hand: [meta], extra },
      {
        mzone: [
          mon("Emissary of the Afterlife", o, 0),
          mon("Aqua Madoor", o, 1, 4),
        ],
      },
      {},
      pr,
    ).comboChoice(() => true);
    ok(
      line?.id !== "metamorphosis",
      "no TER beside our 2800 Dark Magician of Chaos",
    );
    line = ctx(
      { mzone: [sheep], hand: [meta], extra },
      { mzone: [mon("Giant Soldier of Stone", o, 0)] },
      {},
      pr,
    ).comboChoice(() => true);
    ok(
      line?.id === "metamorphosis" && line.payoff[0].code === id(TER),
      "control: only Sheep Tokens of ours, TER takes their Giant Soldier of Stone",
    );
    line = ctx(
      { mzone: [sheep, mon("Night Assailant", p, 1)], hand: [meta], extra },
      { mzone: [mon("Vorse Raider", o, 0)] },
      {},
      pr,
    ).comboChoice(() => true);
    ok(
      line?.id === "metamorphosis",
      "control: their 1900 Vorse Raider beats our 200 Night Assailant, the lock helps us",
    );
  }
  // 4. A face-up TER that locks a stronger monster of ours is the Tribute to pay.
  {
    const ter = mon(TER, p, 0, 4, { attack: 0 }),
      inc = mon(INC, p, 1, 8);
    let t = ctx(
      {
        mzone: [ter, inc, mon(DMOC, p, 2)],
        hand: [inHand("Airknight Parshath", 0)],
      },
      { mzone: [] },
      { materialSubject: id("Airknight Parshath") },
    );
    const locked = t.tributeAdj(ter);
    t = ctx(
      { mzone: [ter, inc], hand: [inHand("Airknight Parshath", 0)] },
      { mzone: [] },
      { materialSubject: id("Airknight Parshath") },
    );
    ok(
      locked >= t.tributeAdj(ter) + 3000,
      "beside a 2800 DMoC the TER is a cheaper Tribute than alone",
    );
  }
  // 5. Metamorphosis on Fusilier: Twin-Headed Thunder Dragon, never The Last Warrior beside our other monsters.
  {
    const meta = inHand("Metamorphosis", 0),
      pr = prompt({ activates: [meta], spell_sets: [meta] }),
      fus = mon(FUS, p, 0, 1, { attack: 1400 });
    let line = ctx(
      { mzone: [fus], hand: [meta], extra: [ex(LAST, 0), ex(THTD, 1)] },
      { mzone: [] },
      {},
      pr,
    ).comboChoice(() => true);
    ok(
      line?.id === "metamorphosis" && line.payoff[0].code === id(THTD),
      "a 1400 ATK Fusilier becomes Twin-Headed Thunder Dragon",
    );
    line = ctx(
      {
        mzone: [fus, mon("Battle Ox", p, 1)],
        hand: [meta],
        extra: [ex(LAST, 0)],
      },
      { mzone: [] },
      {},
      pr,
    ).comboChoice(() => true);
    ok(
      line?.id !== "metamorphosis",
      "negative: The Last Warrior would destroy our Battle Ox",
    );
  }
  // 6. metamorphosisSummonLine: Normal Summon Fusilier without Tributes for Metamorphosis (game 57: Set instead).
  {
    const meta = inHand("Metamorphosis", 0),
      f = inHand(FUS, 1),
      pr = prompt({ summons: [f], monster_sets: [f], spell_sets: [meta] }),
      extra = [ex(THTD, 0), ex(LAST, 1)];
    let line = ctx(
      { mzone: [], hand: [meta, f], extra },
      { mzone: [mon("Vorse Raider", o, 0)] },
      {},
      pr,
    ).comboChoice(() => true);
    ok(
      line?.id === "metamorphosis-summon" &&
        line.start.kind === "summon" &&
        line.payoff[0].code === id(THTD),
      "Fusilier is summoned for Twin-Headed Thunder Dragon",
    );
    line = ctx(
      { mzone: [], hand: [inHand("Book of Moon", 0), f], extra },
      { mzone: [mon("Vorse Raider", o, 0)] },
      {},
      prompt({ summons: [f], monster_sets: [f] }),
    ).comboChoice(() => true);
    ok(
      line?.id !== "metamorphosis-summon",
      "negative: no Metamorphosis in hand",
    );
    line = ctx(
      { mzone: [], hand: [meta, f], extra: [ex(LAST, 1)] },
      { mzone: [mon("Vorse Raider", o, 0)] },
      {},
      pr,
    ).comboChoice(() => true);
    ok(
      line?.id !== "metamorphosis-summon",
      "negative: only The Last Warrior at Level 7",
    );
  }
}
console.log(`PASS ${checks} Creator of Chaos deck rule cases for both sides`);
