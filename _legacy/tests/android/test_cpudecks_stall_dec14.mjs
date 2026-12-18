// cpu-decks forum review 2026-12-14, "stall" group: Butcher's Greed, Shadow Coliseum Manager, Satyr Spirit Caller,
// Strings Endless and Blast Magician. Each rule is checked for both seats, with a negative and a control case.
//   runtime/ai/node.exe android/test_cpudecks_stall_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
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
const fillerDeck = (side, n = 20) =>
  Array.from({ length: n }, (_, i) => card("Battle Ox", L.DECK, side, i, 10));
function duel(p, mine, theirs, state = {}) {
  const e = new MobileDuel(allCards),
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
    const deck = zones[side].deck || fillerDeck(side);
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
    inHand = (name, seq, side = p) => card(name, L.HAND, side, seq, 10);
  const setST = (name, seq, side = p) => card(name, L.SZONE, side, seq, 10),
    upST = (name, seq, side = p, extra) =>
      card(name, L.SZONE, side, seq, 1, extra);
  const theirHand = (n) =>
    Array.from({ length: n }, (_, i) => inHand("Battle Ox", i, o));
  // 1. Greed: flipped while we hold a card that makes them draw; in answer to their draw, never to ours.
  {
    const greed = setST("Greed", 0),
      bistro = mon("The Bistro Butcher", p, 0);
    ok(
      smartContext(
        duel(p, { mzone: [bistro], szone: [greed] }, { mzone: [] }),
        p,
        L,
        { to_bp: true },
      ).activation(greed, false) >= 0,
      "Greed up with The Bistro Butcher on the field",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Battle Ox", p, 0)], szone: [greed] },
          { mzone: [] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(greed, false) < 0,
      "not with nothing that makes them draw",
    );
    let e = duel(
      p,
      { mzone: [mon("Battle Ox", p, 0)], szone: [greed] },
      { mzone: [] },
      { player: o, activeChain: [{ code: id("Pot of Greed"), player: o }] },
    );
    ok(
      smartContext(e, p, L).activation(greed, true) >= 80,
      "in answer to their Pot of Greed",
    );
    e = duel(
      p,
      { mzone: [bistro], szone: [greed] },
      { mzone: [] },
      { activeChain: [{ code: id("Pot of Greed"), player: p }] },
    );
    ok(
      smartContext(e, p, L).activation(greed, true) < 0,
      "never in answer to our own Pot of Greed",
    );
    e = duel(
      p,
      { mzone: [bistro], szone: [greed] },
      { mzone: [] },
      { player: o, phase: 4 },
    );
    ok(
      smartContext(e, p, L).activation(greed, true) < 0,
      "not in their Main Phase with nothing to answer",
    );
    e = duel(
      p,
      { mzone: [bistro], szone: [greed] },
      { mzone: [] },
      { player: o, phase: 0x200 },
    );
    ok(
      smartContext(e, p, L).activation(greed, true) >= 0,
      "in their End Phase, ready for our attack",
    );
  }
  // 2. Disturbance Strategy: burn through a resolved face-up Greed only.
  {
    const ds = setST("Disturbance Strategy", 1);
    ok(
      smartContext(
        duel(p, { szone: [upST("Greed", 0), ds] }, { hand: theirHand(4) }),
        p,
        L,
      ).activation(ds, true) >= 80,
      "4 cards under Greed: 2000 burn",
    );
    ok(
      smartContext(
        duel(p, { szone: [ds] }, { hand: theirHand(4) }),
        p,
        L,
      ).activation(ds, true) < 0,
      "no Greed: no reason",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [upST("Greed", 0), ds] },
          { hand: theirHand(4) },
          { activeChain: [{ code: id("Greed"), player: p }] },
        ),
        p,
        L,
      ).activation(ds, true) < 0,
      "not while Greed is still on the chain",
    );
    ok(
      smartContext(
        duel(
          p,
          { szone: [upST("Greed", 0), ds] },
          { hand: theirHand(4) },
          { phase: 0x200 },
        ),
        p,
        L,
      ).activation(ds, true) < 0,
      "not in the End Phase",
    );
  }
  // 3. Card Destruction is burn under Magical Thorn; the old redraw rule is the control.
  {
    const cd = inHand("Card Destruction", 0),
      hand = [
        cd,
        inHand("Battle Ox", 1),
        inHand("Battle Ox", 2),
        inHand("Battle Ox", 3),
      ];
    ok(
      smartContext(
        duel(
          p,
          { hand, szone: [upST("Magical Thorn", 0)] },
          { hand: theirHand(4) },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(cd, false) >= 75,
      "Thorn: 2000 burn",
    );
    ok(
      smartContext(duel(p, { hand }, { hand: theirHand(4) }), p, L, {
        to_bp: true,
      }).activation(cd, false) < 0,
      "no Thorn or Greed: kept",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand, szone: [upST("Greed", 0)] },
          { hand: theirHand(4) },
          { lp: p === 0 ? [1000, 8000] : [8000, 1000] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(cd, false) < 0,
      "never redraw into our own Greed death",
    );
  }
  // 4. Hiro's Shadow Scout: a Deck of 3 or fewer, or face-up Greed.
  {
    const scout = mon("Hiro's Shadow Scout", p, 0, 8);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [scout] },
          { hand: theirHand(1), deck: fillerDeck(o, 3) },
        ),
        p,
        L,
      ).flipUseful("Hiro's Shadow Scout", scout) === true,
      "their Deck of 3 empties",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [scout], szone: [upST("Greed", 0)] },
          { hand: theirHand(1) },
        ),
        p,
        L,
      ).flipUseful("Hiro's Shadow Scout", scout) === true,
      "1500 Greed burn",
    );
    ok(
      smartContext(
        duel(p, { mzone: [scout] }, { hand: theirHand(1) }),
        p,
        L,
      ).flipUseful("Hiro's Shadow Scout", scout) === false,
      "no Greed, big Deck, small hand: not a gift",
    );
  }
  // 5. Gale Lizard is flipped in our Main Phase 1 to bounce their best monster.
  {
    const lizard = mon("Gale Lizard", p, 0, 8);
    ok(
      smartContext(
        duel(p, { mzone: [lizard] }, { mzone: [mon("Summoned Skull", o, 0)] }),
        p,
        L,
        { to_bp: true },
      ).flipUseful("Gale Lizard", lizard) === true,
      "bounce Summoned Skull",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [lizard] },
          { mzone: [mon("Summoned Skull", o, 0)] },
          { player: o },
        ),
        p,
        L,
      ).flipUseful("Gale Lizard", lizard) !== true,
      "not on their turn",
    );
    ok(
      smartContext(duel(p, { mzone: [lizard] }, { mzone: [] }), p, L, {
        to_bp: true,
      }).flipUseful("Gale Lizard", lizard) !== true,
      "not with nothing to bounce",
    );
  }
  // 6. The Bistro Butcher and Sasuke Samurai #3 hit under Greed; without it they hold back.
  {
    const bistro = mon("The Bistro Butcher", p, 0),
      sasuke = mon("Sasuke Samurai #3", p, 1);
    const greedy = smartContext(
      duel(
        p,
        { mzone: [bistro, sasuke], szone: [upST("Greed", 0)] },
        { hand: theirHand(2) },
      ),
      p,
      L,
      { to_bp: true },
    );
    const plain = smartContext(
      duel(p, { mzone: [bistro, sasuke] }, { hand: theirHand(2) }),
      p,
      L,
      { to_bp: true },
    );
    ok(
      greedy.attackScore(bistro, null, { dmg: 1800 }) >
        plain.attackScore(bistro, null, { dmg: 1800 }),
      "Bistro hit wanted under Greed",
    );
    ok(
      greedy.attackScore(sasuke, null, { dmg: 1000 }) > 0 &&
        plain.attackScore(sasuke, null, { dmg: 1000 }) < 0,
      "Sasuke hit only under Greed",
    );
    const empty = smartContext(
      duel(
        p,
        { mzone: [sasuke] },
        { hand: theirHand(2), deck: fillerDeck(o, 4) },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      empty.attackScore(sasuke, null, { dmg: 1000 }) >= 100000,
      "Sasuke empties a Deck of 4",
    );
  }
  // 7. Morphing Jar under Greed: only when the burn finishes them and not us.
  {
    const jar = mon("Morphing Jar", p, 0, 8),
      greed = upST("Greed", 0);
    ok(
      smartContext(
        duel(p, { mzone: [jar], szone: [greed] }, { hand: theirHand(2) }),
        p,
        L,
      ).flipUseful("Morphing Jar", jar) === false,
      "2500 both ways at 8000: no",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [jar], szone: [greed] },
          { hand: theirHand(2) },
          { lp: p === 0 ? [8000, 2000] : [2000, 8000] },
        ),
        p,
        L,
      ).flipUseful("Morphing Jar", jar) === true,
      "finishes them at 2000",
    );
  }
  // 8. The Selection: a 1500+ Summon, never below 2001 LP.
  {
    const sel = setST("The Selection", 0),
      skull = mon("Summoned Skull", o, 0),
      state = {
        player: o,
        summoningPlayer: o,
        lastSummoned: [{ controller: o, location: L.MZONE, sequence: 0 }],
      };
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Summoned Skull", p, 0)], szone: [sel] },
          { mzone: [skull] },
          state,
        ),
        p,
        L,
      ).activation(sel, true) >= 90,
      "negate Summoned Skull",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Summoned Skull", p, 0)], szone: [sel] },
          { mzone: [mon("Kuriboh", o, 0)] },
          state,
        ),
        p,
        L,
      ).activation(sel, true) < 0,
      "not a Kuriboh",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Summoned Skull", p, 0)], szone: [sel] },
          { mzone: [skull] },
          { ...state, lp: [2000, 2000] },
        ),
        p,
        L,
      ).activation(sel, true) < 0,
      "not at 2000 LP",
    );
  }
  // 9. Pineapple Blast after our Normal Summon; 10. Really Eternal Rest on their equipped monsters; 11. Final Flame.
  {
    const blast = setST("Pineapple Blast", 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Battle Ox", p, 0)], szone: [blast] },
          { mzone: [mon("Kuriboh", o, 0), mon("Kuriboh", o, 1)] },
        ),
        p,
        L,
      ).activation(blast, true) >= 90,
      "Pineapple Blast on their surplus",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Battle Ox", p, 0)], szone: [blast] },
          { mzone: [mon("Kuriboh", o, 0), mon("Kuriboh", o, 1)] },
          { player: o },
        ),
        p,
        L,
      ).activation(blast, true) < 0,
      "not on their turn",
    );
    const rest = setST("Really Eternal Rest", 1),
      skull = mon("Summoned Skull", o, 0),
      axe = upST("Axe of Despair", 0, o, {
        equipCard: { controller: o, location: L.MZONE, sequence: 0 },
      });
    ok(
      smartContext(
        duel(p, { szone: [rest] }, { mzone: [skull], szone: [axe] }),
        p,
        L,
      ).activation(rest, true) >= 85,
      "their equipped Summoned Skull",
    );
    ok(
      smartContext(
        duel(p, { szone: [rest] }, { mzone: [skull] }),
        p,
        L,
      ).activation(rest, true) < 0,
      "nothing equipped",
    );
    const flame = inHand("Final Flame", 0);
    ok(
      smartContext(duel(p, { hand: [flame] }, {}), p, L, {
        to_bp: true,
      }).activation(flame, false) >= 0,
      "Final Flame burns",
    );
    ok(
      smartContext(
        duel(p, { hand: [flame] }, { mzone: [mon("Des Wombat", o, 0)] }),
        p,
        L,
        { to_bp: true },
      ).activation(flame, false) < 0,
      "not into Des Wombat",
    );
  }
  // 12. Book of Moon resets our own flip monster at their End Phase; Needle Worm and Morphing Jar count.
  {
    const moon = setST("Book of Moon", 0),
      faith = mon("Magician of Faith", p, 0, 4),
      grave = [card("Pot of Greed", L.GRAVE, p, 0, 5)];
    ok(
      smartContext(
        duel(
          p,
          { mzone: [faith], szone: [moon], grave },
          { mzone: [mon("Battle Ox", o, 0)] },
          { player: o, phase: 0x200 },
        ),
        p,
        L,
      ).activation(moon, true) >= 70,
      "their End Phase: reset Magician of Faith",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [faith], szone: [moon], grave },
          { mzone: [mon("Battle Ox", o, 0)] },
          { player: o, phase: 4 },
        ),
        p,
        L,
      ).activation(moon, true) < 0,
      "not in their Main Phase",
    );
    const e = duel(
      p,
      { mzone: [faith], szone: [moon], grave },
      { mzone: [mon("Battle Ox", o, 0)] },
      {
        player: o,
        phase: 0x200,
        effect: { code: id("Book of Moon"), player: p },
      },
    );
    const t = smartContext(e, p, L);
    ok(
      t.targetScore("Book of Moon", faith, {}) >
        t.targetScore("Book of Moon", mon("Battle Ox", o, 0), {}),
      "targets our Magician of Faith",
    );
    const worm = mon("Needle Worm", p, 0, 4);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [worm], szone: [moon] },
          { mzone: [] },
          { player: o, phase: 0x200 },
        ),
        p,
        L,
      ).activation(moon, true) >= 70,
      "reset Needle Worm",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [worm], szone: [moon] },
          { mzone: [] },
          { player: o, phase: 0x200 },
        ),
        p,
        L,
      ).activation(moon, true) >= 70 &&
        smartContext(
          duel(
            p,
            { mzone: [mon("Battle Ox", p, 0, 4)], szone: [moon] },
            { mzone: [] },
            { player: o, phase: 0x200 },
          ),
          p,
          L,
        ).activation(moon, true) < 0,
      "not for a monster with no flip",
    );
  }
  // 13. Needle Worm is flipped behind our lock while our Deck outlasts theirs.
  {
    const worm = mon("Needle Worm", p, 0, 8);
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [worm],
            szone: [upST("Gravity Bind", 0)],
            deck: fillerDeck(p, 30),
          },
          { deck: fillerDeck(o, 20) },
        ),
        p,
        L,
        { to_bp: true },
      ).flipUseful("Needle Worm", worm) === true,
      "flip behind Gravity Bind",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [worm], deck: fillerDeck(p, 30) },
          { deck: fillerDeck(o, 20) },
        ),
        p,
        L,
        { to_bp: true },
      ).flipUseful("Needle Worm", worm) === false,
      "no lock: wait",
    );
  }
  // 14. Blast Magician is Summoned face-up with a Spell in hand; it destroys any face-up monster its counters pay for.
  {
    const blastMag = inHand("Blast Magician", 0),
      foe = mon("Gemini Elf", o, 0),
      small = mon("Kuriboh", o, 0);
    ok(
      smartContext(
        duel(
          p,
          { hand: [blastMag, inHand("Pot of Greed", 1)] },
          { mzone: [small] },
        ),
        p,
        L,
        { to_bp: true },
      ).preferSet(blastMag) === false,
      "face-up with a Spell in hand",
    );
    ok(
      smartContext(
        duel(p, { hand: [blastMag, inHand("Battle Ox", 1)] }, { mzone: [foe] }),
        p,
        L,
        { to_bp: true },
      ).preferSet(blastMag) === true,
      "Set with no Spell and no Messenger",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [blastMag, inHand("Pot of Greed", 1)] },
          { mzone: [small] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(blastMag) === true,
      "a summon worth making with a Spell in hand",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [blastMag, inHand("Pot of Greed", 1)] },
          { mzone: [foe] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(blastMag) !== true,
      "not face-up into a 1900 Gemini Elf with no lock",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [blastMag], szone: [upST("Messenger of Peace", 0)] },
          { mzone: [foe] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(blastMag) === true,
      "under our Messenger of Peace even facing Gemini Elf",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [blastMag, inHand("Battle Ox", 1)] },
          { mzone: [small] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(blastMag) !== true,
      "not with neither",
    );
    const onField = mon("Blast Magician", p, 0, 1, { counters: { 1: 1 } });
    ok(
      smartContext(
        duel(p, { mzone: [onField] }, { mzone: [mon("Kuriboh", o, 0)] }),
        p,
        L,
        { to_bp: true },
      ).activation(onField, false) >= 90,
      "1 counter destroys a 300 ATK Kuriboh",
    );
    ok(
      smartContext(duel(p, { mzone: [onField] }, { mzone: [foe] }), p, L, {
        to_bp: true,
      }).activation(onField, false) < 0,
      "1 counter cannot pay for 1900 ATK",
    );
    // Blast Magician recheck 2026-12-14: the copy in the hand is not -1 (duel.js reads -1 as "do not summon it before the
    // Spells"); Messenger of Peace goes up in Main Phase 2 beside it, but not when it would also stop our 1500+ attackers.
    ok(
      smartContext(
        duel(
          p,
          { hand: [blastMag, inHand("Graceful Charity", 1)] },
          { mzone: [foe] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(blastMag, false) !== -1,
      "the hand copy is not -1",
    );
    const messenger = inHand("Messenger of Peace", 1),
      bm = mon("Blast Magician", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [bm], hand: [messenger] },
          { mzone: [] },
          { phase: 256 },
        ),
        p,
        L,
      ).activation(messenger, false) >= 80,
      "Messenger of Peace in Main Phase 2 beside Blast Magician",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [bm], hand: [messenger] },
          { mzone: [] },
          { phase: 4 },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(messenger, false) < 80,
      "not in Main Phase 1 with nothing to stop",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [bm, mon("Toon Goblin Attack Force", p, 1)],
            hand: [messenger],
          },
          { mzone: [] },
          { phase: 256 },
        ),
        p,
        L,
      ).activation(messenger, false) < 80,
      "not when it would lock our 2300 Toon Goblin Attack Force",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [mon("Battle Ox", p, 0)], hand: [messenger] },
          { mzone: [] },
          { phase: 256 },
        ),
        p,
        L,
      ).activation(messenger, false) < 80,
      "control: no Spell Counter monster, no change",
    );
    // Blast Magician check 2026-12-14 (user: Giant Trunade goes last, to fill the counters further), and three misplays of
    // the T2 trace: Blast Magician Set while a lock was in the hand, Messenger held beside a 1900 Blast Magician (Molten
    // Destruction), Toon Goblin Attack Force Set with 0 DEF.
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [mon("Blast Magician", p, 0, 1, { attack: 1900 })],
            hand: [messenger],
          },
          { mzone: [] },
          { phase: 256 },
        ),
        p,
        L,
      ).activation(messenger, false) >= 80,
      "Messenger beside a 1900 Blast Magician: its own ATK is no attacker to keep",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [blastMag, inHand("Messenger of Peace", 1)] },
          { mzone: [foe] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(blastMag) === true,
      "face-up into Gemini Elf with Messenger of Peace in the hand",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            hand: [blastMag, inHand("Messenger of Peace", 1)],
            szone: [0, 1, 2, 3, 4].map((i) => setST("Trap Hole", i)),
          },
          { mzone: [foe] },
        ),
        p,
        L,
        { to_bp: true },
      ).summonUtility(blastMag) !== true,
      "not when the Spell & Trap Zones are full",
    );
    const trunade = inHand("Giant Trunade", 2),
      molten = inHand("Molten Destruction", 3),
      bm2 = mon("Blast Magician", p, 0, 1, { counters: { 1: 2 } });
    let sc = smartContext(
      duel(
        p,
        {
          mzone: [bm2],
          hand: [trunade, molten],
          szone: [upST("Messenger of Peace", 0)],
        },
        { mzone: [mon("Battle Ox", o, 0)], szone: [setST("Trap Hole", 0, o)] },
      ),
      p,
      L,
      { to_bp: true },
    );
    ok(
      sc.activation(trunade, false) >= 0 &&
        sc.activation(trunade, false) < sc.activation(molten, false),
      "Giant Trunade after Molten Destruction beside Blast Magician",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [bm2],
            hand: [trunade],
            szone: [upST("Messenger of Peace", 0), upST("Spell Absorption", 1)],
          },
          { mzone: [mon("Battle Ox", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(trunade, false) >= 0,
      "Giant Trunade sends our Messenger and Spell Absorption back to be played again",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [bm2], hand: [trunade] },
          { mzone: [mon("Battle Ox", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(trunade, false) < 0,
      "not with nothing to send back",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            mzone: [mon("Battle Ox", p, 0, 4)],
            hand: [trunade],
            szone: [upST("Messenger of Peace", 0)],
          },
          { mzone: [mon("Battle Ox", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).activation(trunade, false) < 0,
      "control: no Blast Magician, no change",
    );
    const goblin = inHand("Toon Goblin Attack Force", 4);
    ok(
      smartContext(
        duel(p, { hand: [goblin] }, { mzone: [mon("Battle Ox", o, 0)] }),
        p,
        L,
        { to_bp: true },
      ).saferPosition(goblin) === true,
      "Toon Goblin Attack Force is never Set (0 DEF)",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [inHand("Battle Ox", 4)] },
          { mzone: [mon("Battle Ox", o, 0)] },
        ),
        p,
        L,
        { to_bp: true },
      ).saferPosition(inHand("Battle Ox", 4)) !== true,
      "control: Battle Ox unchanged",
    );
  }
  // 15. Toon Goblin Attack Force attacks only for the win or behind our Swords of Revealing Light.
  {
    const toon = mon("Toon Goblin Attack Force", p, 0);
    const setFoe = mon("Mudora", o, 0, 8);
    ok(
      smartContext(duel(p, { mzone: [toon] }, { mzone: [setFoe] }), p, L, {
        to_bp: true,
      }).attackScore(toon, null, { dmg: 2300 }) <= -99999,
      "no plain 2300 hit beside their Set monster",
    );
    ok(
      smartContext(duel(p, { mzone: [toon] }, {}), p, L, {
        to_bp: true,
      }).attackScore(toon, null, { dmg: 2300 }) > -99999,
      "direct hit on an empty monster zone",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [toon], szone: [upST("Swords of Revealing Light", 0)] },
          { mzone: [setFoe] },
        ),
        p,
        L,
        { to_bp: true },
      ).attackScore(toon, null, { dmg: 2300 }) > -99999,
      "behind Swords",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [toon] },
          { mzone: [setFoe] },
          { lp: p === 0 ? [8000, 2000] : [2000, 8000] },
        ),
        p,
        L,
        { to_bp: true },
      ).attackScore(toon, null, { dmg: 2300 }) > -99999,
      "for the win",
    );
  }
}
console.log(`PASS ${checks} stall-group CPU deck rule cases for both seats`);
