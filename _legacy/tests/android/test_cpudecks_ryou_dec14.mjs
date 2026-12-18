// cpu-decks forum review 2026-12-14 (ryou group: Ryou Bakura Opening/T1/T2/T3, Yako Tenma). Fiend's Sanctuary, Cost Down,
// Tour of Doom, Graverobber, Double Spell, Witch of the Black Forest's search, Creature Swap's Attack Position gift and
// Cloning as Tribute bodies. Each rule for both seats, with a negative and a control case.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  all = [...meta.cards, ...(meta.tokenCards || [])];
const id = (n) => {
  const c = all.find((c) => c.name === n);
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
    set = (name, seq) => card(name, L.SZONE, p, seq, 10);
  const ctx = (mine, theirs, prompt = { to_bp: true }, state = {}) =>
    smartContext(duel(p, mine, theirs, state), p, L, prompt);
  // 1. Fiend's Sanctuary: a body for a Wicked God waiting in hand, or our only blocker; kept at the Standby Phase while useful.
  {
    const sanct = inHand("Fiend's Sanctuary", 0),
      hand = [
        sanct,
        inHand("Fiend's Sanctuary", 1),
        inHand("The Wicked Dreadroot", 2),
      ];
    ok(
      ctx(
        { mzone: [mon("Worm Drake", p, 0, 4)], hand },
        { mzone: [] },
      ).activation(sanct, false) >= 80,
      "two Sanctuaries + Worm Drake reach the 3 Tributes",
    );
    ok(
      ctx(
        { mzone: [], hand: [sanct, inHand("The Wicked Dreadroot", 1)] },
        { mzone: [] },
      ).activation(sanct, false) < 0,
      "not when 3 bodies cannot be reached",
    );
    ok(
      ctx(
        { mzone: [], hand: [sanct, inHand("Worm Drake", 1)] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).activation(sanct, false) >= 0,
      "control: our only blocker against their attacker",
    );
    const token = mon("Metal Fiend Token", p, 1),
      standby = { phase: 2 };
    ok(
      ctx(
        {
          mzone: [mon("Worm Drake", p, 0, 4), token],
          hand: [
            inHand("The Wicked Dreadroot", 0),
            inHand("Fiend's Sanctuary", 1),
          ],
        },
        { mzone: [] },
        {},
        standby,
      ).activation(sanct, true) >= 0,
      "Standby: pay 1000 while it is still a Tribute body",
    );
    ok(
      ctx(
        {
          mzone: [mon("Worm Drake", p, 0, 4), token],
          hand: [inHand("Worm Drake", 0)],
        },
        { mzone: [] },
        {},
        standby,
      ).activation(sanct, true) < 0,
      "Standby: let it go when nothing needs it",
    );
    // The engine asks this as SELECT_YESNO (duel.js releaseUpkeep).
    ok(
      ctx(
        {
          mzone: [mon("Worm Drake", p, 0, 4), token],
          hand: [inHand("Worm Drake", 0)],
        },
        { mzone: [] },
        {},
        standby,
      ).releaseUpkeep(id("Fiend's Sanctuary")) === true,
      "upkeep: released when nothing needs it",
    );
    ok(
      ctx(
        {
          mzone: [mon("Worm Drake", p, 0, 4), token],
          hand: [
            inHand("The Wicked Dreadroot", 0),
            inHand("Fiend's Sanctuary", 1),
          ],
        },
        { mzone: [] },
        {},
        standby,
      ).releaseUpkeep(id("Fiend's Sanctuary")) === false,
      "upkeep: paid while a Wicked God waits",
    );
  }
  // 2. Cost Down makes Vampire's Curse a Level 4 when it beats what we could summon anyway.
  {
    const cd = inHand("Cost Down", 0);
    ok(
      ctx(
        {
          mzone: [],
          hand: [
            cd,
            inHand("Vampire's Curse", 1),
            inHand("Hourglass of Life", 2),
          ],
        },
        { mzone: [] },
      ).activation(cd, false) >= 80,
      "Cost Down for Vampire's Curse",
    );
    ok(
      ctx(
        { mzone: [], hand: [cd, inHand("Vampire's Curse", 1)] },
        { mzone: [] },
      ).activation(cd, false) < 0,
      "not when the discard would be the Curse itself",
    );
    ok(
      ctx(
        {
          mzone: [mon("Worm Drake", p, 0)],
          hand: [
            cd,
            inHand("Vampire's Curse", 1),
            inHand("Hourglass of Life", 2),
          ],
        },
        { mzone: [] },
      ).activation(cd, false) < 0,
      "control: a Tribute is already there",
    );
    // Its discard never takes the monster it is played for.
    const curse = inHand("Vampire's Curse", 1),
      glass = inHand("Hourglass of Life", 2),
      fx = { effect: { code: id("Cost Down"), player: p } };
    let t = ctx({ mzone: [], hand: [curse, glass] }, { mzone: [] }, {}, fx);
    ok(
      t.handLoss(curse) > t.handLoss(glass),
      "Cost Down discards Hourglass of Life, not Vampire's Curse",
    );
    t = ctx(
      { mzone: [mon("Worm Drake", p, 0)], hand: [curse, glass] },
      { mzone: [] },
      {},
    );
    ok(t.handLoss(curse) < 1000000, "control: no Cost Down, no keep bonus");
    const god = inHand("The Wicked Dreadroot", 3),
      seal = inHand("Owner's Seal", 4);
    t = ctx({ mzone: [], hand: [god, seal, curse] }, { mzone: [] }, {}, fx);
    ok(
      t.handLoss(god) > t.handLoss(seal),
      "Cost Down discards Owner's Seal, not a Wicked God",
    );
    // Double Spell's discard keeps Snatch Steal.
    const snatch = inHand("Snatch Steal", 0),
      moon = inHand("Book of Moon", 1);
    t = ctx(
      { mzone: [], hand: [snatch, moon] },
      { mzone: [] },
      {},
      { effect: { code: id("Double Spell"), player: p } },
    );
    ok(
      t.handLoss(snatch) > t.handLoss(moon),
      "Double Spell discards Book of Moon, not Snatch Steal",
    );
    ok(
      ctx(
        { mzone: [], hand: [inHand("Double Spell", 0), snatch] },
        { mzone: [], grave: [card("Raigeki", L.GRAVE, o, 0, 5)] },
      ).activation(inHand("Double Spell", 0), false) < 0,
      "Double Spell is not played with only Snatch Steal to discard",
    );
  }
  // 3. Tour of Doom is flipped while our field is at least as strong as theirs.
  {
    const tour = set("Tour of Doom", 0);
    ok(
      ctx(
        { mzone: [mon("Dark Magician", p, 0)], szone: [tour] },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ).activation(tour, false) >= 0,
      "Tour of Doom while ahead",
    );
    ok(
      ctx(
        { mzone: [mon("Masaki the Legendary Swordsman", p, 0)], szone: [tour] },
        { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
      ).activation(tour, false) < 0,
      "not while behind",
    );
    ok(
      ctx({ mzone: [], szone: [tour] }, { mzone: [] }).activation(tour, false) <
        0,
      "not with no monster of ours",
    );
  }
  // 3b. Reaper of the Cards stays Set when its FLIP could only destroy our own Traps, and takes Call of the Haunted last.
  {
    const reaper = mon("Reaper of the Cards", p, 0, 8),
      coth = card("Call of the Haunted", L.SZONE, p, 0, 1),
      tour = card("Tour of Doom", L.SZONE, p, 1, 1);
    ok(
      ctx(
        { mzone: [reaper], szone: [coth, tour] },
        { mzone: [mon("Gemini Elf", o, 0)] },
        { to_bp: true, pos_changes: [reaper] },
      ).flipUseful("Reaper of the Cards", reaper) === false,
      "Reaper stays Set: only our Traps to hit",
    );
    ok(
      ctx(
        { mzone: [reaper], szone: [coth, tour] },
        {
          mzone: [mon("Gemini Elf", o, 0)],
          szone: [card("Mirror Force", L.SZONE, o, 0, 10)],
        },
        { to_bp: true, pos_changes: [reaper] },
      ).flipUseful("Reaper of the Cards", reaper) !== false,
      "control: a Set card of theirs to hit",
    );
    const t = ctx(
      { mzone: [mon("Reaper of the Cards", p, 0, 1)], szone: [coth, tour] },
      { mzone: [] },
      {},
      { effect: { code: id("Reaper of the Cards"), player: p } },
    );
    ok(
      t.targetScore("Reaper of the Cards", tour, {}) >
        t.targetScore("Reaper of the Cards", coth, {}),
      "Tour of Doom before Call of the Haunted",
    );
  }
  // 3c. Skelengel ("FLIP: Draw 1 card.") is Flip Summoned for its draw, not at 2000 LP or with a thin Deck.
  {
    const sk = mon("Skelengel", p, 0, 8),
      deck = Array.from({ length: 20 }, (_, i) =>
        card("Battle Ox", L.DECK, p, i, 10),
      );
    ok(
      ctx(
        { mzone: [sk], deck },
        { mzone: [mon("Giant Germ", o, 0)] },
        { to_bp: true, pos_changes: [sk] },
      ).flipUseful("Skelengel", sk) === true,
      "flip Skelengel for its draw",
    );
    ok(
      ctx(
        { mzone: [sk], deck },
        { mzone: [mon("Giant Germ", o, 0)] },
        { to_bp: true, pos_changes: [sk] },
        { lp: [2000, 2000] },
      ).flipUseful("Skelengel", sk) === false,
      "not at 2000 LP",
    );
    ok(
      ctx(
        { mzone: [sk], deck: deck.slice(0, 3) },
        { mzone: [] },
        { to_bp: true, pos_changes: [sk] },
      ).flipUseful("Skelengel", sk) === false,
      "not with 3 cards left in the Deck",
    );
    ok(
      ctx(
        { mzone: [mon("Morphing Jar", p, 0, 8)], deck },
        { mzone: [] },
        { to_bp: true },
      ).flipUseful("Mystical Elf", mon("Mystical Elf", p, 0, 8)) !== true,
      "control: a vanilla is not flipped by this rule",
    );
  }
  // 4. Graverobber / Double Spell borrow a Spell of theirs our rule would play now.
  {
    const rob = set("Graverobber", 0),
      theirGy = [card("Raigeki", L.GRAVE, o, 0, 5)],
      foes = {
        mzone: [mon("Blue-Eyes White Dragon", o, 0), mon("Gemini Elf", o, 1)],
        grave: theirGy,
      };
    const c1 = ctx(
      { mzone: [mon("Masaki the Legendary Swordsman", p, 0)], szone: [rob] },
      foes,
    );
    ok(c1.activation(rob, true) >= 80, "Graverobber takes Raigeki");
    ok(
      ctx(
        { mzone: [mon("Masaki the Legendary Swordsman", p, 0)], szone: [rob] },
        foes,
        { to_bp: true },
        { lp: p ? [2500, 2500] : [2500, 2500] },
      ).activation(rob, true) < 0,
      "not at 2500 LP (2000 damage)",
    );
    ok(
      ctx(
        { mzone: [mon("Masaki the Legendary Swordsman", p, 0)], szone: [rob] },
        { mzone: foes.mzone, grave: [] },
      ).activation(rob, true) < 0,
      "control: nothing in their GY",
    );
    ok(
      ctx(
        { mzone: [], szone: [rob] },
        foes,
        { to_bp: true },
        { player: o },
      ).activation(rob, true) < 0,
      "not on their turn",
    );
    const ds = inHand("Double Spell", 0);
    ok(
      ctx(
        { mzone: [], hand: [ds, inHand("Book of Moon", 1)] },
        foes,
      ).activation(ds, false) >= 80,
      "Double Spell discards Book of Moon for Raigeki",
    );
    ok(
      ctx(
        { mzone: [], hand: [ds, inHand("Masaki the Legendary Swordsman", 1)] },
        foes,
      ).activation(ds, false) < 0,
      "not without a Spell to discard",
    );
    const t = ctx(
      { mzone: [], szone: [rob] },
      {
        mzone: foes.mzone,
        grave: [
          card("Raigeki", L.GRAVE, o, 0, 5),
          card("Dian Keto the Cure Master", L.GRAVE, o, 1, 5),
        ],
      },
      {},
      { effect: { code: id("Graverobber"), player: p } },
    );
    ok(
      t.targetScore("Graverobber", card("Raigeki", L.GRAVE, o, 0, 5), {}) >
        t.targetScore(
          "Graverobber",
          card("Dian Keto the Cure Master", L.GRAVE, o, 1, 5),
          {},
        ),
      "Graverobber picks Raigeki over Dian Keto",
    );
  }
  // 5. Witch of the Black Forest: no Level 6 onto an empty field without a steal or revival in hand (creator's note).
  {
    const mobius = card("Mobius the Frost Monarch", L.DECK, p, 0, 10),
      germ = card("Giant Germ", L.DECK, p, 1, 10),
      state = { effect: { code: id("Witch of the Black Forest"), player: p } };
    let t = ctx(
      { mzone: [], hand: [inHand("Creature Swap", 0)], deck: [mobius, germ] },
      { mzone: [mon("Gemini Elf", o, 0)] },
      {},
      state,
    );
    ok(
      t.targetScore("Witch of the Black Forest", germ, {}) >
        t.targetScore("Witch of the Black Forest", mobius, {}),
      "empty field, only Creature Swap: Giant Germ",
    );
    t = ctx(
      { mzone: [], hand: [inHand("Change of Heart", 0)], deck: [mobius, germ] },
      { mzone: [mon("Gemini Elf", o, 0)] },
      {},
      state,
    );
    ok(
      t.targetScore("Witch of the Black Forest", mobius, {}) >
        t.targetScore("Witch of the Black Forest", germ, {}),
      "Change of Heart in hand: Mobius",
    );
    t = ctx(
      { mzone: [mon("Morphing Jar", p, 0, 8)], hand: [], deck: [mobius, germ] },
      { mzone: [mon("Gemini Elf", o, 0)] },
      {},
      state,
    );
    ok(
      t.targetScore("Witch of the Black Forest", mobius, {}) >
        t.targetScore("Witch of the Black Forest", germ, {}),
      "control: a Tribute on the field: Mobius",
    );
  }
  // 6. Creature Swap: a Set Soul Tiger is Flip Summoned first and handed over in Attack Position (creator's note).
  {
    const tiger = mon("Soul Tiger", p, 0, 8),
      dm = mon("Dark Magician", p, 1),
      foe = { mzone: [mon("Blue-Eyes White Dragon", o, 0)] };
    ok(
      ctx({ mzone: [tiger, dm], hand: [inHand("Creature Swap", 0)] }, foe, {
        to_bp: true,
        pos_changes: [tiger],
      }).flipUseful("Soul Tiger", tiger) === true,
      "flip Soul Tiger before the Swap",
    );
    ok(
      ctx({ mzone: [tiger, dm], hand: [] }, foe, {
        to_bp: true,
        pos_changes: [tiger],
      }).flipUseful("Soul Tiger", tiger) !== true,
      "no Swap in hand: it stays Set",
    );
    const up = mon("Soul Tiger", p, 0, 1),
      t = ctx(
        { mzone: [up, mon("Witch of the Black Forest", p, 1, 4)], hand: [] },
        foe,
        {},
        { effect: { code: id("Creature Swap"), player: p } },
      );
    ok(
      t.targetScore("Creature Swap", up, {}) >
        t.targetScore(
          "Creature Swap",
          mon("Witch of the Black Forest", p, 1, 4),
          {},
        ),
      "hands over the Attack Position Soul Tiger",
    );
    const jar = mon("Masaki the Legendary Swordsman", p, 0, 4),
      t2 = ctx(
        { mzone: [jar, mon("Witch of the Black Forest", p, 1, 4)], hand: [] },
        foe,
        {},
        { effect: { code: id("Creature Swap"), player: p } },
      );
    ok(
      t2.targetScore("Creature Swap", jar, {}) < 60000,
      "control: a 1100 ATK Normal Monster is no free gift",
    );
  }
  // 7. Cloning: a 1400 ATK clone is a body for a Wicked God waiting in hand.
  {
    const clon = set("Cloning", 0),
      drake = mon("Worm Drake", o, 0),
      state = { lastSummoned: [drake] };
    ok(
      ctx(
        {
          mzone: [mon("Mystical Elf", p, 0, 4)],
          szone: [clon],
          hand: [inHand("The Wicked Dreadroot", 0)],
        },
        { mzone: [drake] },
        {},
        { ...state, player: o },
      ).activation(clon, true) >= 80,
      "Clone Token as a Tribute",
    );
    ok(
      ctx(
        {
          mzone: [mon("Mystical Elf", p, 0, 4)],
          szone: [clon],
          hand: [inHand("Worm Drake", 0)],
        },
        { mzone: [drake] },
        {},
        { ...state, player: o },
      ).activation(clon, true) < 0,
      "not for a 1400 ATK monster otherwise",
    );
  }
}
console.log(`PASS ${checks} ryou group CPU rule cases for both sides`);
