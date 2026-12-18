// Soul deck rules (Xaddgx's T1/T2/T3 "Soul" decks, Discord 2026-12-07; review 2026-12-08): Soul Exchange plans
// Metamorphosis on their monster and the Tribute Summon past it, Metamorphosis counts Fusion Weapon and Tributes the
// exchanged monster, The Dark - Hex-Sealed Fusion fuses into any DARK Fusion that beats their best, Crush Card Virus keeps a
// Set Cyber Jar, Thunder Dragon goes before the draw Spells, Card of Safe Return before the revival, Soul Charge waits for
// Main Phase 2, and Soul Taker, Soul Absorption, Frozen Soul, Soul Reversal, Soul Demolition, Beast Soul Swap and Possessed
// Dark Soul have rules. Each rule: both seats, a negative and a control case.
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
  const e = new MobileDuel([...meta.cards, ...meta.tokenCards]),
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
const idle = (extra = {}) => ({
  summons: [],
  special_summons: [],
  activates: [],
  monster_sets: [],
  spell_sets: [],
  pos_changes: [],
  to_bp: true,
  ...extra,
});
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, seq) => card(name, L.HAND, p, seq, 10);
  const setCard = (name, seq, side = p) => card(name, L.SZONE, side, seq, 10),
    upCard = (name, seq, side = p) => card(name, L.SZONE, side, seq, 1);
  const ex = (name, seq) => card(name, L.EXTRA, p, seq, 10),
    gy = (name, seq, side = p) => card(name, L.GRAVE, side, seq, 10);
  // 1. Soul Exchange then Metamorphosis on their face-up Summoned Skull (Level 6) makes our Soul Hunter.
  {
    const exch = inHand("Soul Exchange", 0),
      meta2 = inHand("Metamorphosis", 1),
      skull = mon("Summoned Skull", o, 0);
    let t = smartContext(
      duel(
        p,
        { hand: [exch, meta2], extra: [ex("Soul Hunter", 0)] },
        { mzone: [skull] },
      ),
      p,
      L,
      idle({ activates: [exch, meta2] }),
    );
    let pick = t.comboChoice(() => true);
    ok(
      pick?.id === "soul-meta" &&
        pick.start.kind === "activate" &&
        pick.start.code === "Soul Exchange",
      "Soul Exchange starts the Metamorphosis line on Summoned Skull",
    );
    t = smartContext(
      duel(
        p,
        { hand: [exch], extra: [ex("Soul Hunter", 0)] },
        { mzone: [skull] },
      ),
      p,
      L,
      idle({ activates: [exch] }),
    );
    ok(
      t.comboChoice(() => true)?.id !== "soul-meta",
      "no Metamorphosis in hand: no such line",
    );
    t = smartContext(
      duel(
        p,
        { hand: [exch, meta2], extra: [ex("Dark Balter the Terrible", 0)] },
        { mzone: [skull] },
      ),
      p,
      L,
      idle({ activates: [exch, meta2] }),
    );
    ok(
      t.comboChoice(() => true)?.id !== "soul-meta",
      "no Level 6 Fusion in the Extra Deck: no such line",
    );
    // The target: the monster whose Level Metamorphosis can use, over a slightly more valuable one it cannot.
    const ox = mon("Vorse Raider", o, 1);
    t = smartContext(
      duel(
        p,
        { hand: [exch, meta2], extra: [ex("Soul Hunter", 0)] },
        { mzone: [skull, ox] },
        { effect: { code: id("Soul Exchange"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Soul Exchange", skull, {}) >
        t.targetScore("Soul Exchange", ox, {}),
      "Soul Exchange takes the Level 6 monster for Metamorphosis",
    );
  }
  // 2. Soul Exchange for a Tribute Summon: the monster it Tributes leaves, so the summon only has to beat what stays.
  {
    const exch = inHand("Soul Exchange", 0),
      td = inHand("Thunder Dragon", 1),
      neo = mon("Neo the Magic Swordsman", o, 0);
    let t = smartContext(
      duel(p, { hand: [exch, td], deck: [] }, { mzone: [neo] }),
      p,
      L,
      idle({ activates: [exch] }),
    );
    ok(
      t.comboChoice((c) => false)?.id === "soul-exchange",
      "Thunder Dragon via Soul Exchange past a lone 1700 Neo",
    );
    t = smartContext(
      duel(
        p,
        { hand: [exch, td], deck: [] },
        { mzone: [neo, mon("Blue-Eyes White Dragon", o, 1)] },
      ),
      p,
      L,
      idle({ activates: [exch] }),
    );
    ok(
      t.comboChoice((c) => false)?.id !== "soul-exchange",
      "not when a 3000 Blue-Eyes stays in front of it",
    );
    // Thunder Dragon's discard goes first while a copy is left in the Deck.
    t = smartContext(
      duel(
        p,
        { hand: [exch, td], deck: [card("Thunder Dragon", L.DECK, p, 0, 10)] },
        { mzone: [neo] },
      ),
      p,
      L,
      idle({ activates: [exch, td] }),
    );
    ok(
      t.comboChoice((c) => false)?.id !== "soul-exchange",
      "Thunder Dragon searches before Soul Exchange",
    );
    ok(
      t.activation(td, false) >= 90,
      "Thunder Dragon discards itself for the search",
    );
  }
  // 3. Under our resolved Soul Exchange, Metamorphosis Tributes their monster, never ours.
  {
    const shield = mon("Summoned Skull", o, 2),
      lord = mon("Lord of the Lamp", p, 0),
      state = {
        soulExchange: {
          player: p,
          turn: 6,
          target: {
            controller: o,
            location: L.MZONE,
            sequence: 2,
            code: id("Summoned Skull"),
          },
        },
        effect: { code: id("Metamorphosis"), player: p },
      };
    let t = smartContext(
      duel(
        p,
        {
          mzone: [lord],
          hand: [inHand("Metamorphosis", 0)],
          extra: [ex("Soul Hunter", 0), ex("Darkfire Dragon", 1)],
        },
        { mzone: [shield] },
        state,
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Metamorphosis", shield, {}) >
        t.targetScore("Metamorphosis", lord, {}),
      "Metamorphosis Tributes the exchanged Summoned Skull",
    );
    t = smartContext(
      duel(
        p,
        {
          mzone: [lord],
          hand: [inHand("Metamorphosis", 0)],
          extra: [ex("Soul Hunter", 0), ex("Darkfire Dragon", 1)],
        },
        { mzone: [shield] },
        { ...state, soulExchange: { ...state.soulExchange, turn: 5 } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Metamorphosis", shield, {}) < 0,
      "last turn's Soul Exchange counts no more",
    );
  }
  // 4. Metamorphosis counts a Fusion Weapon in hand: Thunder Dragon (1600) into Dark Balter (2000 + 1500).
  {
    const td = mon("Thunder Dragon", p, 0),
      mm = inHand("Metamorphosis", 0),
      balter = ex("Dark Balter the Terrible", 0);
    let t = smartContext(
      duel(
        p,
        {
          mzone: [td],
          hand: [mm, inHand("Fusion Weapon", 1)],
          extra: [balter],
        },
        { mzone: [mon("Vorse Raider", o, 0)] },
      ),
      p,
      L,
      idle({ activates: [mm] }),
    );
    ok(
      t.comboChoice(() => true)?.id === "metamorphosis",
      "Metamorphosis on Thunder Dragon with Fusion Weapon in hand",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [td], hand: [mm], extra: [balter] },
        { mzone: [mon("Vorse Raider", o, 0)] },
      ),
      p,
      L,
      idle({ activates: [mm] }),
    );
    ok(
      t.comboChoice(() => true)?.id !== "metamorphosis",
      "not for a 400 ATK gain without it",
    );
  }
  // 5. The Dark - Hex-Sealed Fusion fuses with Lord of the Lamp into Soul Hunter when Soul Hunter beats their best and Lord does not.
  {
    const hex = mon("The Dark - Hex-Sealed Fusion", p, 0),
      lord = mon("Lord of the Lamp", p, 1),
      extra = [ex("Soul Hunter", 0)];
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hex, lord], extra },
          { mzone: [mon("Neo the Magic Swordsman", o, 0)] },
        ),
        p,
        L,
        idle(),
      ).activation(hex, false) >= 90,
      "Hex makes Soul Hunter past a 1700 Neo",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hex, lord], extra },
          { mzone: [mon("Kuriboh", o, 0)] },
        ),
        p,
        L,
        idle(),
      ).activation(hex, false) < 0,
      "not when Lord of the Lamp already beats Kuriboh",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hex, lord], extra },
          { mzone: [mon("Neo the Magic Swordsman", o, 0)] },
        ),
        p,
        L,
      ).activation(hex, true) < 0,
      "never in a chain window",
    );
    // Beside a face-up Hex, the missing material is Normal Summoned face-up.
    const inv = inHand("Invader from Another Dimension", 0);
    let t = smartContext(
      duel(
        p,
        { mzone: [hex], hand: [inv], extra },
        { mzone: [mon("Neo the Magic Swordsman", o, 0)] },
      ),
      p,
      L,
      idle({ summons: [inv], monster_sets: [inv] }),
    );
    let pick = t.comboChoice(() => true);
    ok(
      pick?.id === "hex" && pick.start.kind === "summon",
      "Invader is summoned face-up beside Hex",
    );
    t = smartContext(
      duel(
        p,
        { mzone: [hex], hand: [inv], extra },
        { mzone: [mon("Kuriboh", o, 0)] },
      ),
      p,
      L,
      idle({ summons: [inv], monster_sets: [inv] }),
    );
    ok(
      t.comboChoice(() => true)?.id !== "hex",
      "not when the Fusion is not needed",
    );
  }
  // 6. Crush Card Virus never Tributes a Set Flip monster (Cyber Jar).
  {
    const ccv = setCard("Crush Card Virus", 0),
      foe = mon("Vorse Raider", o, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Cyber Jar", p, 0, 10)], szone: [ccv] },
          { mzone: [foe] },
        ),
        p,
        L,
      ).activation(ccv, true) < 0,
      "not with only a Set Cyber Jar",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("The Dark - Hex-Sealed Fusion", p, 0)], szone: [ccv] },
          { mzone: [foe] },
        ),
        p,
        L,
      ).activation(ccv, true) >= 90,
      "with a face-up Hex-Sealed Fusion",
    );
  }
  // 7. Thunder Dragon before a draw Spell; Card of Safe Return before a revival.
  {
    const td = inHand("Thunder Dragon", 0),
      deck = [
        card("Thunder Dragon", L.DECK, p, 0, 10),
        ...Array.from({ length: 15 }, (_, i) =>
          card("Battle Ox", L.DECK, p, i + 1, 10),
        ),
      ];
    ok(
      smartContext(
        duel(p, { hand: [td, inHand("Pot of Greed", 1)], deck }, { mzone: [] }),
        p,
        L,
        idle(),
      ).activation(td, false) >= 97,
      "Thunder Dragon before Pot of Greed",
    );
    ok(
      smartContext(
        duel(p, { hand: [td, inHand("Battle Ox", 1)], deck }, { mzone: [] }),
        p,
        L,
        idle(),
      ).activation(td, false) < 97,
      "no draw Spell: the old score",
    );
    const ret = inHand("Card of Safe Return", 0),
      grave = [gy("Thunder Dragon", 0)];
    let t = smartContext(
      duel(
        p,
        { hand: [ret, inHand("Soul Charge", 1)], grave, deck },
        { mzone: [] },
      ),
      p,
      L,
      idle(),
    );
    ok(
      t.activation(ret, false) > t.activation(inHand("Soul Charge", 1), false),
      "Card of Safe Return before Soul Charge",
    );
    ok(
      smartContext(
        duel(p, { hand: [ret], grave, deck }, { mzone: [] }),
        p,
        L,
        idle(),
      ).activation(ret, false) < 90,
      "no revival in hand: no hurry",
    );
  }
  // 8. Soul Charge (Main Phase 1 only: its cost refuses Main Phase 2) keeps its rule: a 1500+ monster to revive, LP over 2500.
  {
    const sc = inHand("Soul Charge", 0),
      grave = [gy("Thunder Dragon", 0)],
      foe = mon("Neo the Magic Swordsman", o, 0);
    ok(
      smartContext(
        duel(p, { hand: [sc], grave }, { mzone: [foe] }),
        p,
        L,
        idle(),
      ).activation(sc, false) >= 90,
      "Soul Charge revives Thunder Dragon",
    );
    ok(
      smartContext(
        duel(p, { hand: [sc], grave }, { mzone: [foe] }, { lp: [2500, 2500] }),
        p,
        L,
        idle(),
      ).activation(sc, false) < 0,
      "not at 2500 LP",
    );
    // It costs this turn's Battle Phase: not while an attacker of ours beats their monster (game 52: two Twin-Headed Thunder
    // Dragons stayed home beside a lone Humanoid Slime), except after Soul Exchange, which already gave the battle up.
    const twin = mon("Twin-Headed Thunder Dragon", p, 0);
    ok(
      smartContext(
        duel(p, { hand: [sc], grave, mzone: [twin] }, { mzone: [foe] }),
        p,
        L,
        idle(),
      ).activation(sc, false) < 0,
      "not while Twin-Headed Thunder Dragon beats Neo",
    );
    ok(
      smartContext(
        duel(p, { hand: [sc], grave, mzone: [twin] }, { mzone: [foe] }),
        p,
        L,
        idle({ to_bp: false }),
      ).activation(sc, false) >= 90,
      "after Soul Exchange (no Battle Phase): revive",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [sc], grave, mzone: [mon("Lord of the Lamp", p, 0)] },
          { mzone: [foe] },
        ),
        p,
        L,
        idle(),
      ).activation(sc, false) >= 90,
      "Lord of the Lamp loses to Neo: revive",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            hand: [sc],
            grave: [...grave, gy("Lord of the Lamp", 1)],
            mzone: [twin],
            szone: [upCard("Card of Safe Return", 0)],
          },
          { mzone: [foe] },
        ),
        p,
        L,
        idle(),
      ).activation(sc, false) >= 90,
      "Card of Safe Return up: two revivals draw two, worth the battle",
    );
    // Soul Charge brings Hex back with Lord of the Lamp (Soul Hunter, 2200) past a 1700 Neo, over a lone 1600 Thunder Dragon.
    {
      const hexGy = gy("The Dark - Hex-Sealed Fusion", 0),
        lordGy = gy("Lord of the Lamp", 1),
        tdGy = gy("Thunder Dragon", 2);
      let t = smartContext(
        duel(
          p,
          { grave: [hexGy, lordGy, tdGy], extra: [ex("Soul Hunter", 0)] },
          { mzone: [foe] },
          { effect: { code: id("Soul Charge"), player: p } },
        ),
        p,
        L,
      );
      ok(
        t.targetScore("Soul Charge", hexGy, {}) >
          t.targetScore("Soul Charge", tdGy, {}) &&
          t.targetScore("Soul Charge", lordGy, {}) >
            t.targetScore("Soul Charge", tdGy, {}),
        "Soul Charge takes Hex and Lord of the Lamp",
      );
      t = smartContext(
        duel(
          p,
          { grave: [hexGy, lordGy, tdGy], extra: [ex("Soul Hunter", 0)] },
          { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
          { effect: { code: id("Soul Charge"), player: p } },
        ),
        p,
        L,
      );
      ok(
        t.targetScore("Soul Charge", tdGy, {}) >
          t.targetScore("Soul Charge", hexGy, {}),
        "not when Soul Hunter loses to their Blue-Eyes",
      );
    }
    // Crush Card Virus held: Polymerization keeps one DARK 1000-ATK monster for it (game 45: Invader and Hex both fused,
    // Lord of the Lamp kept, three 1500+ monsters of theirs left standing).
    const virusHand = [
      inHand("Polymerization", 0),
      inHand("Crush Card Virus", 1),
      inHand("Lord of the Lamp", 2),
      inHand("Invader from Another Dimension", 3),
      inHand("The Dark - Hex-Sealed Fusion", 4),
    ];
    let t = smartContext(
      duel(
        p,
        { hand: virusHand },
        { mzone: [foe] },
        { effect: { code: id("Polymerization"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Polymerization", virusHand[2], {}) >
        t.targetScore("Polymerization", virusHand[3], {}),
      "Lord of the Lamp goes before Invader while Crush Card Virus is held",
    );
    t = smartContext(
      duel(
        p,
        { hand: virusHand.filter((_, i) => i !== 1) },
        { mzone: [foe] },
        { effect: { code: id("Polymerization"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Polymerization", virusHand[3], {}) >
        t.targetScore("Polymerization", virusHand[2], {}),
      "no Virus: the weaker Invader goes first, as before",
    );
    // With a Set Crush Card Virus, Invader is summoned as its Tribute while their 1500+ monster is up.
    const inv = inHand("Invader from Another Dimension", 0);
    ok(
      smartContext(
        duel(
          p,
          { hand: [inv], szone: [setCard("Crush Card Virus", 0)] },
          { mzone: [foe] },
        ),
        p,
        L,
        idle({ summons: [inv] }),
      ).summonUtility(inv),
      "Invader summoned for the Set Crush Card Virus",
    );
    ok(
      !smartContext(
        duel(p, { hand: [inv] }, { mzone: [foe] }),
        p,
        L,
        idle({ summons: [inv] }),
      ).summonUtility(inv),
      "not without one",
    );
  }
  // 9. Soul Taker: their face-up monster stronger than ours; not a weak one our attacker beats.
  {
    const taker = inHand("Soul Taker", 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Lord of the Lamp", p, 0)], hand: [taker] },
          { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
        ),
        p,
        L,
        idle(),
      ).activation(taker, false) >= 80,
      "Soul Taker on Blue-Eyes",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Blue-Eyes White Dragon", p, 0)], hand: [taker] },
          { mzone: [mon("Neo the Magic Swordsman", o, 0)] },
        ),
        p,
        L,
        idle(),
      ).activation(taker, false) < 0,
      "not on a Neo our Blue-Eyes beats",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [taker] },
          { mzone: [mon("Blue-Eyes White Dragon", o, 0, 10)] },
        ),
        p,
        L,
        idle(),
      ).activation(taker, false) < 0,
      "not on a Set monster",
    );
    const t = smartContext(
      duel(
        p,
        { hand: [taker] },
        {
          mzone: [
            mon("Blue-Eyes White Dragon", o, 0),
            mon("Neo the Magic Swordsman", o, 1),
          ],
        },
        { effect: { code: id("Soul Taker"), player: p } },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Soul Taker", mon("Blue-Eyes White Dragon", o, 0), {}) >
        t.targetScore("Soul Taker", mon("Neo the Magic Swordsman", o, 1), {}),
      "targets the strongest",
    );
  }
  // 10. Soul Absorption goes up while the back row has room, a second copy too (each gains on its own: flag Dec 13,
  // 551ea98e); Frozen Soul before their attacks.
  {
    const abs = inHand("Soul Absorption", 0);
    ok(
      smartContext(
        duel(p, { hand: [abs] }, { mzone: [] }),
        p,
        L,
        idle(),
      ).activation(abs, false) >= 60,
      "Soul Absorption activated",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [abs], szone: [upCard("Soul Absorption", 0)] },
          { mzone: [] },
        ),
        p,
        L,
        idle(),
      ).activation(abs, false) >= 0,
      "a second copy beside the first",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            hand: [abs],
            szone: [
              upCard("Soul Absorption", 0),
              setCard("Mirror Force", 1),
              setCard("Waboku", 2),
              setCard("Trap Hole", 3),
            ],
          },
          { mzone: [] },
        ),
        p,
        L,
        idle(),
      ).activation(abs, false) < 0,
      "not a second copy into a crowded back row",
    );
    const fz = setCard("Frozen Soul", 0),
      big = mon("Blue-Eyes White Dragon", o, 0);
    ok(
      smartContext(
        duel(p, { szone: [fz] }, { mzone: [big] }, { player: o, phase: 4 }),
        p,
        L,
      ).activation(fz, true) >= 80,
      "Frozen Soul in their Main Phase 1 before Blue-Eyes attacks",
    );
    ok(
      smartContext(
        duel(p, { szone: [fz] }, { mzone: [big] }, { player: o, phase: 8 }),
        p,
        L,
      ).activation(fz, true) < 0,
      "not in their Battle Phase (it would skip the next one)",
    );
    ok(
      smartContext(
        duel(p, { szone: [fz] }, { mzone: [] }, { player: o, phase: 4 }),
        p,
        L,
      ).activation(fz, true) < 0,
      "not against an empty field",
    );
  }
  // 11. Soul Reversal tops a Flip monster at their End Phase; Soul Demolition banishes their better GY monster.
  {
    const rev = setCard("Soul Reversal", 0);
    ok(
      smartContext(
        duel(
          p,
          { szone: [rev], grave: [gy("Cyber Jar", 0)] },
          { mzone: [] },
          { player: o, phase: 512 },
        ),
        p,
        L,
      ).activation(rev, true) >= 70,
      "Soul Reversal at their End Phase with Cyber Jar in the GY",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [rev], grave: [gy("Battle Ox", 0)] },
          { mzone: [] },
          { player: o, phase: 512 },
        ),
        p,
        L,
      ).activation(rev, true) < 0,
      "not without a Flip monster",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [rev], grave: [gy("Cyber Jar", 0)] },
          { mzone: [] },
          { player: o, phase: 4 },
        ),
        p,
        L,
      ).activation(rev, true) < 0,
      "not in their Main Phase",
    );
    const dem = upCard("Soul Demolition", 0),
      fiend = mon("Lord of the Lamp", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [fiend], szone: [dem], grave: [gy("Battle Ox", 0)] },
          { mzone: [], grave: [gy("Blue-Eyes White Dragon", 0, o)] },
        ),
        p,
        L,
        idle(),
      ).activation(dem, false) >= 70,
      "Soul Demolition banishes their Blue-Eyes",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [mon("Battle Ox", p, 0)],
            szone: [dem],
            grave: [gy("Battle Ox", 0)],
          },
          { mzone: [], grave: [gy("Blue-Eyes White Dragon", 0, o)] },
        ),
        p,
        L,
        idle(),
      ).activation(dem, false) < 0,
      "not without a face-up Fiend",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [fiend],
            szone: [dem],
            grave: [gy("Blue-Eyes White Dragon", 0)],
          },
          { mzone: [], grave: [gy("Battle Ox", 0, o)] },
        ),
        p,
        L,
        idle(),
      ).activation(dem, false) < 0,
      "not when ours is the better monster to lose",
    );
    // Soul Resurrection (offered 954 times, never used): a Normal Monster back in Defense at their End Phase, or in front of
    // a direct attack.
    const res = setCard("Soul Resurrection", 1),
      lordGy = gy("Lord of the Lamp", 0);
    ok(
      smartContext(
        duel(
          p,
          { szone: [res], grave: [lordGy] },
          { mzone: [] },
          { player: o, phase: 512 },
        ),
        p,
        L,
      ).activation(res, true) >= 70,
      "Soul Resurrection at their End Phase",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [res], grave: [gy("Bazoo the Soul-Eater", 0)] },
          { mzone: [] },
          { player: o, phase: 512 },
        ),
        p,
        L,
      ).activation(res, true) < 0,
      "not without a Normal Monster in the GY",
    );
    const bewd = mon("Blue-Eyes White Dragon", o, 0);
    ok(
      smartContext(
        duel(
          p,
          { szone: [res], grave: [lordGy] },
          { mzone: [bewd] },
          { player: o, phase: 8, attackCard: bewd, attackTarget: null },
        ),
        p,
        L,
      ).activation(res, true) >= 70,
      "a blocker in front of a direct attack",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [res], grave: [lordGy] },
          { mzone: [bewd] },
          { player: o, phase: 4 },
        ),
        p,
        L,
      ).activation(res, true) < 0,
      "not in their Main Phase",
    );
  }
  // 12. Beast Soul Swap saves a Beast losing the battle; Possessed Dark Soul takes two Level 3 or lower monsters.
  {
    const swap = setCard("Beast Soul Swap", 0),
      bazoo = mon("Bazoo the Soul-Eater", p, 0);
    const attacked = (attacker) => ({
      player: o,
      phase: 8,
      attackCard: attacker,
      attackTarget: bazoo,
    });
    // cpu-decks forum review 2026-12-14 (misc group, Big Koala game 23): Bazoo comes back to face the replayed Blue-Eyes
    // attack and dies anyway; a Berserk Gorilla of its Level in hand beats a 1900 attacker, so that swap saves it.
    ok(
      smartContext(
        duel(
          p,
          { mzone: [bazoo], szone: [swap] },
          { mzone: [mon("Blue-Eyes White Dragon", o, 0)] },
          attacked(mon("Blue-Eyes White Dragon", o, 0)),
        ),
        p,
        L,
      ).activation(swap, true) < 0,
      'Beast Soul Swap does not "save" Bazoo into a replayed Blue-Eyes attack',
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [bazoo],
            szone: [swap],
            hand: [card("Berserk Gorilla", L.HAND, p, 0)],
          },
          { mzone: [mon("Gemini Elf", o, 0)] },
          attacked(mon("Gemini Elf", o, 0)),
        ),
        p,
        L,
      ).activation(swap, true) >= 80,
      "Beast Soul Swap saves Bazoo from Gemini Elf with Berserk Gorilla in hand",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [bazoo], szone: [swap] },
          { mzone: [mon("Kuriboh", o, 0)] },
          attacked(mon("Kuriboh", o, 0)),
        ),
        p,
        L,
      ).activation(swap, true) < 0,
      "not when Bazoo wins",
    );
    const pds = mon("Possessed Dark Soul", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [pds] },
          { mzone: [mon("Sangan", o, 0), mon("Kuriboh", o, 1)] },
        ),
        p,
        L,
        idle(),
      ).activation(pds, false) >= 80,
      "Possessed Dark Soul takes Sangan and Kuriboh",
    );
    ok(
      smartContext(
        duel(p, { mzone: [pds] }, { mzone: [mon("Kuriboh", o, 0)] }),
        p,
        L,
        idle(),
      ).activation(pds, false) < 0,
      "not for a lone Kuriboh",
    );
  }
}
console.log(`Soul deck rules: ${checks} checks passed`);
