// D.D. Warrior Lady deck rules (Xaddgx's submitted deck, CPU deck review 2026-12-08): Soul Absorption is activated,
// Primal Seed takes back the best two banished cards, Black Luster Soldier's "attack again" trigger is used (asked with
// the system text 221), Caius is not summoned into an empty field unless its self-banish burns the last LP, and
// Banisher of the Light is never switched to Attack Position.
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
  const e = new MobileDuel(meta.cards),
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
      [L.REMOVED]: zones[side].removed || [],
    };
  }
  e.query = (side, loc) => z[side]?.[loc] || [];
  e.core = {
    duelQueryCount: (_, side, loc) =>
      (z[side]?.[loc] || []).filter(Boolean).length,
  };
  return e;
}
const lp = (p, mine, theirs) => {
  const v = [0, 0];
  v[p] = mine;
  v[1 - p] = theirs;
  return v;
};
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10),
    gone = (name, seq) => card(name, L.REMOVED, p, seq, 5);
  // 1. Soul Absorption goes up on our Main Phase, not on their turn (rule from the Soul deck review, same day).
  {
    const soul = inHand("Soul Absorption", 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [], hand: [soul] },
          { mzone: [mon("Gemini Elf", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(soul, false) >= 0,
      "Soul Absorption on our Main Phase 1",
    );
    ok(
      smartContext(
        duel(p, { mzone: [], hand: [soul] }, { mzone: [] }, { player: o }),
        p,
        L,
      ).activation(soul, false) < 0,
      "not on their turn",
    );
  }
  // 2. Primal Seed: two worthwhile banished cards; takes Pot of Greed before D.D. Warrior Lady.
  {
    const seed = inHand("Primal Seed", 0),
      bls = mon("Black Luster Soldier - Envoy of the Beginning", p, 0),
      pot = gone("Pot of Greed", 0),
      lady = gone("D.D. Warrior Lady", 1);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [bls], hand: [seed], removed: [pot, lady] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(seed, false) >= 80,
      "Primal Seed with two banished cards",
    );
    ok(
      smartContext(
        duel(p, { mzone: [bls], hand: [seed], removed: [pot] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(seed, false) < 0,
      "not with one",
    );
    const t = smartContext(
      duel(
        p,
        {
          mzone: [bls],
          removed: [lady, pot, gone("Mystical Space Typhoon", 2)],
        },
        { mzone: [] },
        { effect: { code: id("Primal Seed"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Primal Seed", pot, {}) >
        t.targetScore("Primal Seed", lady, {}),
      "Pot of Greed first",
    );
    ok(
      t.targetScore("Primal Seed", lady, {}) >
        t.targetScore("Primal Seed", gone("Mystical Space Typhoon", 2), {}),
      "then the monster",
    );
  }
  // 3. Black Luster Soldier attacks again after destroying a monster (SELECT_EFFECTYN, description 221, Battle Phase).
  {
    const bls = mon("Black Luster Soldier - Envoy of the Beginning", p, 0),
      ask = {
        code: bls.code,
        controller: p,
        location: L.MZONE,
        sequence: 0,
        description: 221,
      };
    ok(
      smartContext(
        duel(p, { mzone: [bls] }, { mzone: [] }, { phase: 0x20 }),
        p,
        L,
      ).activation(ask, true) >= 0,
      "second attack in the Battle Phase",
    );
    ok(
      smartContext(
        duel(p, { mzone: [bls] }, { mzone: [] }, { phase: 4 }),
        p,
        L,
      ).activation(ask, false) < 0,
      "control: no banish target in Main Phase",
    );
  }
  // 4. Caius: no summon into an empty field, unless its self-banish burns the last 1000 LP; then it targets itself.
  {
    const caius = inHand("Caius the Shadow Monarch", 0),
      fodder = mon("Peten the Dark Clown", p, 0);
    ok(
      smartContext(
        duel(p, { mzone: [fodder], hand: [caius] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).summonScore(caius) < 0,
      "no Caius into an empty field",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [fodder], hand: [caius] },
          { mzone: [mon("Gemini Elf", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonScore(caius) >= 0,
      "control: Caius with a target",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [fodder], hand: [caius] },
          { mzone: [] },
          { lp: lp(p, 8000, 900) },
        ),
        p,
        L,
        { to_bp: true },
      ).summonScore(caius) > 0,
      "Caius for the last 900 LP",
    );
    const field = mon("Caius the Shadow Monarch", p, 1),
      trap = card("Bottomless Trap Hole", L.SZONE, p, 0, 10);
    let t = smartContext(
      duel(
        p,
        { mzone: [field], szone: [trap] },
        { mzone: [] },
        {
          lp: lp(p, 8000, 900),
          effect: { code: id("Caius the Shadow Monarch"), player: p },
        },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Caius the Shadow Monarch", field, {}) >
        t.targetScore("Caius the Shadow Monarch", trap, {}),
      "banishes itself for the win",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [field], szone: [trap] },
        { mzone: [mon("Gemini Elf", o, 0)] },
        { effect: { code: id("Caius the Shadow Monarch"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Caius the Shadow Monarch", mon("Gemini Elf", o, 0), {}) >
        t.targetScore("Caius the Shadow Monarch", field, {}),
      "control: their monster at 8000 LP",
    );
  }
  // 6. A Black Luster Soldier that its LIGHT + DARK in the GY can summon is no cheap discard (Dark Core, game 40).
  {
    const bls = inHand("Black Luster Soldier - Envoy of the Beginning", 0),
      ext = inHand("Nobleman of Extermination", 1),
      gy = (name, seq) => card(name, L.GRAVE, p, seq, 5);
    let ctx = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [bls, ext],
          grave: [
            gy("Banisher of the Light", 0),
            gy("Peten the Dark Clown", 1),
          ],
        },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ),
      p,
      L,
    );
    ok(
      ctx.handLoss(bls) > ctx.handLoss(ext),
      "Black Luster Soldier kept over Nobleman of Extermination",
    );
    ctx = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [bls, ext],
          grave: [gy("Banisher of the Light", 0)],
        },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ),
      p,
      L,
    );
    ok(
      ctx.handLoss(bls) < ctx.handLoss(ext),
      "control: no DARK in the GY, still a stranded discard",
    );
  }
  // 7. Card Destruction redraws a dead hand (T3 game 49: held 10 turns beside two targetless Noblemen and a stranded BLS).
  {
    const cd = inHand("Card Destruction", 0),
      dead = [
        cd,
        inHand("Nobleman of Crossout", 1),
        inHand("Nobleman of Crossout", 2),
        inHand("Black Luster Soldier - Envoy of the Beginning", 3),
      ];
    const idle = (extra) => ({
      to_bp: true,
      summons: [],
      monster_sets: [],
      special_summons: [],
      pos_changes: [],
      activates: [cd],
      ...extra,
    });
    ok(
      smartContext(
        duel(p, { mzone: [], hand: dead }, { mzone: [], hand: [] }),
        p,
        L,
        idle(),
      ).activation(cd, false) >= 0,
      "Card Destruction on a dead hand",
    );
    const lady = inHand("D.D. Warrior Lady", 4);
    ok(
      smartContext(
        duel(p, { mzone: [], hand: [...dead, lady] }, { mzone: [], hand: [] }),
        p,
        L,
        idle({ summons: [lady], monster_sets: [lady] }),
      ).activation(cd, false) < 0,
      "control: not with a monster to summon",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [], hand: dead },
          {
            mzone: [],
            hand: Array.from({ length: 5 }, (_, i) =>
              card("Battle Ox", L.HAND, o, i, 10),
            ),
          },
        ),
        p,
        L,
        idle(),
      ).activation(cd, false) < 0,
      "control: not when they hold more cards",
    );
  }
  // 8. Card Destruction keeps a hand with a monster playable next turn (T2 game 15: a Peten after the Normal Summon).
  {
    const cd = inHand("Card Destruction", 0),
      hand = [
        cd,
        inHand("Peten the Dark Clown", 1),
        inHand("Chaos Sorcerer", 2),
        inHand("Primal Seed", 3),
      ];
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Banisher of the Light", p, 0, 8)], hand },
          { mzone: [], hand: [] },
        ),
        p,
        L,
        {
          to_bp: true,
          summons: [],
          monster_sets: [],
          special_summons: [],
          pos_changes: [],
          activates: [cd],
        },
      ).activation(cd, false) < 0,
      "not with a Peten in hand",
    );
  }
  // 9. Dark Core's discard completes the LIGHT + DARK pair: Black Luster Soldier goes when a DARK is in the GY (T1 games 20, 45).
  {
    const bls = inHand("Black Luster Soldier - Envoy of the Beginning", 0),
      chaos = inHand("Chaos Sorcerer", 1),
      gy = (name, seq) => card(name, L.GRAVE, p, seq, 5);
    let ctx = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [bls, chaos],
          grave: [gy("Peten the Dark Clown", 0)],
        },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ),
      p,
      L,
    );
    ok(
      ctx.handLoss(bls) < ctx.handLoss(chaos),
      "Black Luster Soldier is the discard that frees Chaos Sorcerer",
    );
    ctx = smartContext(
      duel(
        p,
        {
          mzone: [],
          hand: [bls, chaos],
          grave: [gy("Banisher of the Light", 0)],
        },
        { mzone: [mon("Gemini Elf", o, 0)] },
      ),
      p,
      L,
    );
    ok(
      ctx.handLoss(chaos) < ctx.handLoss(bls),
      "with a LIGHT there, Chaos Sorcerer is (frees Black Luster Soldier)",
    );
  }
  // 10. D.D. Warrior Lady does not banish a monster the battle destroys anyway ("would be destroyed" is no float), but does
  // banish a floater (T1 game 01: a 0/0 Relinquished).
  {
    const lady = mon("D.D. Warrior Lady", p, 0),
      ask = { code: lady.code, controller: p, location: L.MZONE, sequence: 0 };
    const relinquished = mon("Relinquished", o, 0, 1, {
        attack: 0,
        defense: 0,
      }),
      tomato = mon("Mystic Tomato", o, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [lady] },
          { mzone: [relinquished] },
          { phase: 0x20, attackCard: lady, attackTarget: relinquished },
        ),
        p,
        L,
      ).activation(ask, true) < 0,
      "no banish of a 0/0 Relinquished she destroys",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [lady] },
          { mzone: [tomato] },
          { phase: 0x20, attackCard: lady, attackTarget: tomato },
        ),
        p,
        L,
      ).activation(ask, true) >= 0,
      "control: banishes a Mystic Tomato",
    );
    const held = card("Gemini Elf", L.SZONE, o, 0, 1, {
      equipCard: { controller: o, location: L.MZONE, sequence: 0 },
    });
    ok(
      smartContext(
        duel(
          p,
          { mzone: [lady] },
          { mzone: [relinquished], szone: [held] },
          { phase: 0x20, attackCard: lady, attackTarget: relinquished },
        ),
        p,
        L,
      ).activation(ask, true) >= 0,
      "control: banishes a Relinquished that holds a monster",
    );
  }
  // 11. Under their Gravity Bind, Caius is still Tribute Summoned to banish it; a plain Level 6 is not (T2 game 36).
  {
    const caius = inHand("Caius the Shadow Monarch", 0),
      skull = inHand("Summoned Skull", 1),
      peten = mon("Peten the Dark Clown", p, 0);
    const theirs = {
      mzone: [mon("Nimble Momonga", o, 0, 8)],
      szone: [card("Gravity Bind", L.SZONE, o, 0, 1)],
    };
    const ctx = smartContext(
      duel(
        p,
        { mzone: [peten, mon("Chaos Sorcerer", p, 1)], hand: [caius, skull] },
        theirs,
      ),
      p,
      L,
      {
        to_bp: true,
        summons: [caius, skull],
        monster_sets: [caius, skull],
        pos_changes: [],
      },
    );
    ok(
      ctx.tributeWorth(caius, false) !== false && ctx.summonScore(caius) >= 0,
      "Caius summoned to banish Gravity Bind",
    );
    ok(
      ctx.tributeWorth(skull, false) === false || ctx.summonScore(skull) < 0,
      "control: Summoned Skull stays in hand under Gravity Bind",
    );
  }
  // 5. Banisher of the Light stays a wall.
  {
    const banisher = mon("Banisher of the Light", p, 0, 4),
      lady = mon("D.D. Warrior Lady", p, 1, 4);
    const ctx = smartContext(
      duel(p, { mzone: [banisher, lady] }, { mzone: [] }),
      p,
      L,
      { to_bp: true, pos_changes: [banisher, lady] },
    );
    ok(
      ctx.flipUseful("Banisher of the Light", banisher) === false,
      "Banisher never to Attack Position",
    );
    ok(
      ctx.flipUseful("D.D. Warrior Lady", lady) !== false,
      "control: D.D. Warrior Lady is not blocked by the rule",
    );
  }
}
console.log(`PASS ${checks} D.D. Warrior Lady deck rule cases for both sides`);
