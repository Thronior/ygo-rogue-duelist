// Ethan Shark deck rules (Kyky's Discord list, deck trace 2026-11-28): Ritual Weapon on Dokurorider (before Violet
// Crystal, past the reserved Spell/Trap slot, a second copy only when it wins a battle), Tutan Mask against their card
// on a Zombie, Chaosrider Gustaph only in Attack Position, and Revival of Dokurorider not trading field blockers for a
// weaker Dokurorider.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const id = (n) => {
  const c = meta.cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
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
  const e = new MobileDuel([...meta.cards, ...(meta.tokenCards || [])]),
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
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10);
  const back = (name, seq, pos = 10, extra) =>
    card(name, L.SZONE, p, seq, pos, extra);
  // 1. Ritual Weapon goes on Dokurorider, ahead of Violet Crystal; never without a Ritual Monster.
  {
    const weapon = inHand("Ritual Weapon", 0),
      crystal = inHand("Violet Crystal", 1),
      rider = mon("Dokurorider", p, 0);
    const ctx = smartContext(
      duel(
        p,
        { mzone: [rider], hand: [weapon, crystal] },
        { mzone: [mon("Summoned Skull", o, 0)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      ctx.activation(weapon, false) >= 90,
      "Ritual Weapon on a bare Dokurorider",
    );
    ok(
      ctx.activation(weapon, false) > ctx.activation(crystal, false),
      "before Violet Crystal",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Dragon Zombie", p, 0)], hand: [weapon] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(weapon, false) < 0,
      "not without a Ritual Monster",
    );
    // The reserved Spell/Trap slot does not hold it back; an ordinary Equip still keeps the slot.
    const full = [
      back("Trap Hole", 0),
      back("Widespread Ruin", 1),
      back("Tutan Mask", 2),
      back("Robbin' Zombie", 3, 1),
    ];
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rider], hand: [weapon], szone: full },
          { mzone: [mon("Island Turtle", o, 0, 4)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(weapon, false) >= 90,
      "past the reserved slot",
    );
    const axe = inHand("Axe of Despair", 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rider], hand: [axe], szone: full },
          { mzone: [mon("Island Turtle", o, 0, 4)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(axe, false) < 0,
      "control: Axe of Despair keeps the slot",
    );
    // Target: our own Ritual Monster, never theirs.
    const t = smartContext(
      duel(
        p,
        { mzone: [rider], hand: [weapon] },
        { mzone: [mon("Relinquished", o, 0)] },
        { effect: { code: id("Ritual Weapon"), player: p } },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      t.targetScore("Ritual Weapon", rider, {}) >
        t.targetScore("Ritual Weapon", mon("Relinquished", o, 0), {}),
      "equips our Dokurorider, not their Relinquished",
    );
  }
  // 2. A second Ritual Weapon waits for the next Dokurorider unless its 1500 wins a battle this turn.
  {
    const rider = mon("Dokurorider", p, 0, 1, { attack: 3400 }),
      armed = back("Ritual Weapon", 0, 1, {
        equipCard: { controller: p, location: L.MZONE, sequence: 0 },
      }),
      second = inHand("Ritual Weapon", 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rider], szone: [armed], hand: [second] },
          {
            mzone: [
              mon("Island Turtle", o, 0, 4),
              mon("Labyrinth Wall", o, 1, 4),
            ],
          },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(second, false) < 0,
      "held when 3400 already beats or never beats their walls",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [rider], szone: [armed], hand: [second] },
          { mzone: [mon("Blue-Eyes Ultimate Dragon", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(second, false) >= 80,
      "control: used when 4900 beats a 4500 attacker",
    );
  }
  // 3. Tutan Mask negates their Spell/Trap on a Zombie, never our own.
  {
    const mask = back("Tutan Mask", 0),
      zombie = mon("Dragon Zombie", p, 0),
      target = { controller: p, location: L.MZONE, sequence: 0 };
    const link = (name, player, targets) => ({
      code: id(name),
      player,
      targets,
      inactive: false,
    });
    let e = duel(
      p,
      { mzone: [zombie], szone: [mask] },
      { mzone: [] },
      {
        effect: { code: id("Change of Heart"), player: o },
        activeChain: [link("Change of Heart", o, [target])],
      },
    );
    ok(
      smartContext(e, p, L).activation(mask, true) >= 100,
      "negates Change of Heart on our Zombie",
    );
    e = duel(
      p,
      { mzone: [zombie], szone: [mask] },
      { mzone: [] },
      {
        effect: { code: id("Violet Crystal"), player: p },
        activeChain: [link("Violet Crystal", p, [target])],
      },
    );
    ok(
      smartContext(e, p, L).activation(mask, true) < 0,
      "never our own Violet Crystal",
    );
    e = duel(
      p,
      { mzone: [zombie], szone: [mask] },
      { mzone: [mon("Ryu Kokki", o, 0)] },
      {
        effect: { code: id("Violet Crystal"), player: o },
        activeChain: [
          link("Violet Crystal", o, [
            { controller: o, location: L.MZONE, sequence: 0 },
          ]),
        ],
      },
    );
    ok(
      smartContext(e, p, L).activation(mask, true) >= 80,
      "their Equip on their own Zombie",
    );
  }
  // 4. Chaosrider Gustaph spends Graveyard Spells only in Attack Position.
  {
    const grave = [
      card("Pot of Greed", L.GRAVE, p, 0, 5),
      card("Book of Life", L.GRAVE, p, 1, 5),
    ];
    const up = mon("Chaosrider Gustaph", p, 0),
      down = mon("Chaosrider Gustaph", p, 0, 4);
    ok(
      smartContext(duel(p, { mzone: [up], grave }, { mzone: [] }), p, L, {
        to_bp: true,
      }).activation(up, false) >= 60,
      "Attack Position Gustaph banishes",
    );
    ok(
      smartContext(duel(p, { mzone: [down], grave }, { mzone: [] }), p, L, {
        to_bp: true,
      }).activation(down, false) < 0,
      "not in Defense Position",
    );
  }
  // 5. Revival of Dokurorider keeps field blockers when the 1900 Dokurorider loses to their attacker.
  {
    const revival = inHand("Revival of Dokurorider", 0),
      rider = inHand("Dokurorider", 1),
      mummy = mon("Regenerating Mummy", p, 0, 4);
    const ritual = (hand, theirs) =>
      smartContext(
        duel(
          p,
          { mzone: [mummy], hand: [revival, rider, ...hand] },
          { mzone: theirs },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(revival, false);
    ok(
      ritual([inHand("Dark Assailant", 2)], [mon("Summoned Skull", o, 0)]) < 0,
      "not a field Tribute for a Dokurorider under Summoned Skull",
    );
    ok(
      ritual(
        [inHand("Dark Assailant", 2)],
        [mon("Royal Magical Library", o, 0, 4)],
      ) >= 90,
      "control: a Defense wall takes no blockers",
    );
    ok(
      ritual(
        [inHand("Dark Assailant", 2), inHand("Dragon Zombie", 3)],
        [mon("Summoned Skull", o, 0)],
      ) >= 90,
      "control: the hand pays all 6 Levels",
    );
    ok(
      ritual(
        [inHand("Dark Assailant", 2), inHand("Ritual Weapon", 3)],
        [mon("Summoned Skull", o, 0)],
      ) >= 90,
      "control: Ritual Weapon in hand makes it 3400",
    );
  }
}
console.log(`PASS ${checks} Ethan Shark deck rule cases for both sides`);
