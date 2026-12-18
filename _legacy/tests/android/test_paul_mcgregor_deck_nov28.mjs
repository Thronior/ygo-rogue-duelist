// Paul McGregor deck rules (Kyky's Discord suggestion, CPU deck review 2026-11-28): Shrink (activation, target, the
// attack line, kept in hand through Main Phase 1), Drop Off, Mind Crush, Rope of Life, Sakuretsu Armor leaving the job
// to a Set Shrink, White Magical Hat and friends kept in Attack Position under a guarding back row, the attack in
// progress counted in removal targets, and the hand memory behind Great Phantom Thief and Mind Crush's names (only
// revealed cards, never hidden ones).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L, M } from "./web/duel.js";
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
    };
  }
  e.query = (side, loc) => z[side]?.[loc] || [];
  e.core = {
    duelQueryCount: (_, side, loc) =>
      (z[side]?.[loc] || []).filter(Boolean).length,
  };
  return e;
}
const at = (c) => ({
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
for (const p of [0, 1]) {
  const o = 1 - p,
    mon = (name, side, seq, pos = 1, extra) =>
      card(name, L.MZONE, side, seq, pos, extra),
    inHand = (name, side, seq) => card(name, L.HAND, side, seq, 10),
    setCard = (name, seq, extra) => card(name, L.SZONE, p, seq, 10, extra);
  const theirTurn = { player: o, phase: 8 },
    theirDamage = { player: o, phase: 8, inDamageStep: true };
  // 1. Shrink on their attack (Damage Step): 105 when our Attack Position Hat then destroys the attacker; not against a
  //    2400 Slate Warrior (printed 1900: 950 off leaves 1450); never while their destroy effect is on the chain.
  {
    const hat = mon("White Magical Hat", p, 0),
      shrink = setCard("Shrink", 0),
      butcher = mon("The Bistro Butcher", o, 0);
    const attack = (a, extra = {}) =>
      duel(
        p,
        { mzone: [hat], szone: [shrink] },
        { mzone: [a] },
        { ...theirDamage, attackCard: at(a), attackTarget: at(hat), ...extra },
      );
    ok(
      smartContext(attack(butcher), p, L).activation(shrink, true) === 105,
      "Shrink: our Hat destroys the 1800 attacker",
    );
    ok(
      smartContext(
        attack(mon("Slate Warrior", o, 0, 1, { attack: 2400 })),
        p,
        L,
      ).activation(shrink, true) < 0,
      "Shrink: not when the halved attacker still wins",
    );
    ok(
      smartContext(
        attack(butcher, {
          activeChain: [
            { code: id("Ninja Grandmaster Sasuke"), player: o, targets: [] },
          ],
        }),
        p,
        L,
      ).activation(shrink, true) < 0,
      "Shrink: not under their destroy effect on the chain",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hat], szone: [shrink] },
          { mzone: [butcher] },
          { ...theirTurn, attackCard: at(butcher), attackTarget: at(hat) },
        ),
        p,
        L,
      ).activation(shrink, true) < 0,
      "Shrink: waits for the Damage Step on their turn",
    );
    const t = smartContext(
      attack(butcher, { effect: { code: id("Shrink"), player: p } }),
      p,
      L,
    );
    ok(
      t.targetScore("Shrink", butcher, {}) > t.targetScore("Shrink", hat, {}),
      "Shrink targets their attacker, never our Hat",
    );
    // Mask of Weakness without danger: when our Attack Position Hat then destroys the 1550 attacker; not to save a Defense
    // Position monster (unchanged).
    const mask = setCard("Mask of Weakness", 1),
      bird = mon("Skull Red Bird", o, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hat], szone: [mask] },
          { mzone: [bird] },
          { ...theirDamage, attackCard: at(bird), attackTarget: at(hat) },
        ),
        p,
        L,
      ).activation(mask, true) >= 90,
      "Mask of Weakness: our Hat destroys Skull Red Bird",
    );
    const wall = mon("White Magical Hat", p, 0, 4);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [wall], szone: [mask] },
          { mzone: [bird] },
          { ...theirDamage, attackCard: at(bird), attackTarget: at(wall) },
        ),
        p,
        L,
      ).activation(mask, true) < 0,
      "Mask of Weakness: no danger, Defense Position: kept",
    );
  }
  // 2. Shrink on our attack: their face-up Attack Position Gemini Elf (1900, 950 off) loses to our Hat; not a Defense Position one.
  {
    const hat = mon("White Magical Hat", p, 0),
      shrink = inHand("Shrink", p, 0);
    const elf = mon("Gemini Elf", o, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hat], hand: [shrink] },
          { mzone: [elf] },
          { phase: 8, attackCard: at(hat), attackTarget: at(elf) },
        ),
        p,
        L,
      ).activation(shrink, true) === 95,
      "Shrink: our Hat beats the halved Gemini Elf",
    );
    const wall = mon("Gemini Elf", o, 0, 4);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hat], hand: [shrink] },
          { mzone: [wall] },
          { phase: 8, attackCard: at(hat), attackTarget: at(wall) },
        ),
        p,
        L,
      ).activation(shrink, true) < 0,
      "Shrink: not on a Defense Position target",
    );
    // The attack line, and Shrink kept in hand through Main Phase 1.
    const line = smartContext(
      duel(p, { mzone: [hat], hand: [shrink] }, { mzone: [elf] }),
      p,
      L,
      { to_bp: true },
    ).battleLine([hat]);
    ok(
      line &&
        line.target.sequence === elf.sequence &&
        line.card.sequence === hat.sequence,
      "battleLine: Hat attacks Gemini Elf with Shrink in hand",
    );
    ok(
      !smartContext(
        duel(p, { mzone: [hat], hand: [] }, { mzone: [elf] }),
        p,
        L,
        { to_bp: true },
      ).battleLine([hat]),
      "battleLine: no line without Shrink",
    );
    ok(
      !smartContext(
        duel(
          p,
          { mzone: [hat], szone: [setCard("Shrink", 0, { status: 0x10 })] },
          { mzone: [elf] },
        ),
        p,
        L,
        { to_bp: true },
      ).battleLine([hat]),
      "battleLine: not with a Shrink Set this turn",
    );
    ok(
      smartContext(
        duel(p, { mzone: [hat], hand: [shrink] }, { mzone: [elf] }),
        p,
        L,
        { to_bp: true },
      ).setAllowed(shrink) === false,
      "Shrink stays in hand in Main Phase 1",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hat], hand: [shrink] },
          { mzone: [elf] },
          { phase: 256 },
        ),
        p,
        L,
        { to_bp: false },
      ).setAllowed(shrink) !== false,
      "Shrink is Set in Main Phase 2",
    );
  }
  // 3. Sakuretsu Armor leaves the attacker to a Set Shrink that makes our Attack Position Hat win; used without one.
  {
    const hat = mon("White Magical Hat", p, 0),
      butcher = mon("The Bistro Butcher", o, 0),
      saku = setCard("Sakuretsu Armor", 1);
    const state = {
      ...theirTurn,
      attackCard: at(butcher),
      attackTarget: at(hat),
    };
    ok(
      smartContext(
        duel(
          p,
          { mzone: [hat], szone: [setCard("Shrink", 0), saku] },
          { mzone: [butcher] },
          state,
        ),
        p,
        L,
      ).activation(saku, true) < 0,
      "Sakuretsu Armor waits for the Set Shrink",
    );
    ok(
      smartContext(
        duel(p, { mzone: [hat], szone: [saku] }, { mzone: [butcher] }, state),
        p,
        L,
      ).activation(saku, true) >= 95,
      "Sakuretsu Armor without a Shrink",
    );
  }
  // 4. Drop Off on their normal draw, never on ours.
  {
    const drop = setCard("Drop Off", 0);
    ok(
      smartContext(
        duel(p, { szone: [drop] }, {}, { player: o, phase: 1 }),
        p,
        L,
      ).activation(drop, true) >= 90,
      "Drop Off on their draw",
    );
    ok(
      smartContext(
        duel(p, { szone: [drop] }, {}, { player: p, phase: 1 }),
        p,
        L,
      ).activation(drop, true) < 0,
      "Drop Off not on our turn",
    );
  }
  // 5. Rope of Life: a small cheap hand for a monster just destroyed in battle; not a hand of 3.
  {
    const rope = setCard("Rope of Life", 0),
      grave = [card("Great Phantom Thief", L.GRAVE, p, 0, 5)],
      loss = [
        { code: id("Great Phantom Thief"), controller: p, graveController: p },
      ];
    ok(
      smartContext(
        duel(
          p,
          { szone: [rope], hand: [inHand("Magical Thorn", p, 0)], grave },
          {},
          { ...theirTurn, battleLosses: loss },
        ),
        p,
        L,
      ).activation(rope, true) >= 70,
      "Rope of Life for Great Phantom Thief",
    );
    ok(
      smartContext(
        duel(
          p,
          {
            szone: [rope],
            hand: [
              inHand("Magical Thorn", p, 0),
              inHand("Pot of Greed", p, 1),
              inHand("Monster Reborn", p, 2),
            ],
            grave,
          },
          {},
          { ...theirTurn, battleLosses: loss },
        ),
        p,
        L,
      ).activation(rope, true) < 0,
      "not discarding 3 cards",
    );
  }
  // 6. White Magical Hat: summoned for a direct attack, or under a Set Shrink that beats their face-up attacker; Set
  //    otherwise. A face-up one stays in Attack Position while guarded.
  {
    const hat = inHand("White Magical Hat", p, 0),
      butcher = mon("The Bistro Butcher", o, 0);
    ok(
      smartContext(duel(p, { hand: [hat] }, { mzone: [] }), p, L, {
        to_bp: true,
        summons: [hat],
      }).summonUtility(hat) === true,
      "Hat summoned to attack directly",
    );
    ok(
      smartContext(duel(p, { hand: [hat] }, { mzone: [] }, { turn: 1 }), p, L, {
        to_bp: false,
        summons: [hat],
      }).summonUtility(hat) !== true,
      "not on the opening turn",
    );
    ok(
      smartContext(
        duel(
          p,
          { hand: [hat], szone: [setCard("Shrink", 0)] },
          { mzone: [butcher] },
        ),
        p,
        L,
        { to_bp: true, summons: [hat] },
      ).summonUtility(hat) === true,
      "Hat summoned under a Set Shrink",
    );
    ok(
      smartContext(duel(p, { hand: [hat] }, { mzone: [butcher] }), p, L, {
        to_bp: true,
        summons: [hat],
      }).summonUtility(hat) !== true,
      "no back row: no summon rule",
    );
    const up = mon("White Magical Hat", p, 0);
    ok(
      smartContext(
        duel(
          p,
          { mzone: [up], szone: [setCard("Sakuretsu Armor", 0)] },
          { mzone: [butcher] },
        ),
        p,
        L,
      ).guardedRaider(up) === true,
      "guarded by Sakuretsu Armor",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [up], szone: [setCard("Mask of Weakness", 0)] },
          { mzone: [butcher] },
        ),
        p,
        L,
      ).guardedRaider(up) === false,
      "Mask of Weakness (1100 left) does not guard it",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [up], szone: [setCard("Sakuretsu Armor", 0)] },
          { mzone: [butcher, mon("Gemini Elf", o, 1)] },
        ),
        p,
        L,
      ).guardedRaider(up) === false,
      "one answer for two attackers is not enough",
    );
    ok(
      smartContext(
        duel(
          p,
          { mzone: [up], szone: [setCard("Sakuretsu Armor", 0)] },
          { mzone: [butcher] },
        ),
        p,
        L,
      ).betterPosition(up) === true,
      "stays in Attack Position",
    );
  }
  // 7. A removal during their attack takes the attacker, not a fresh monster that has not attacked yet.
  {
    const thief = mon("Great Phantom Thief", p, 0),
      slate = mon("Slate Warrior", o, 0, 1, { attack: 2400 }),
      butcher = mon("The Bistro Butcher", o, 1),
      ced = setCard("Compulsory Evacuation Device", 0);
    const t = smartContext(
      duel(
        p,
        { mzone: [thief], szone: [ced] },
        { mzone: [slate, butcher] },
        {
          ...theirTurn,
          attackCard: at(slate),
          attackTarget: at(thief),
          attacksThisTurn: new Map([[`${o}:0`, 1]]),
          effect: { code: id("Compulsory Evacuation Device"), player: p },
        },
      ),
      p,
      L,
    );
    ok(
      t.targetScore("Compulsory Evacuation Device", slate, {}) >
        t.targetScore("Compulsory Evacuation Device", butcher, {}),
      "bounces the attacking Slate Warrior",
    );
  }
  // 8. Hand memory and Mind Crush: only revealed cards count; a whole-hand look is exact; unseen departures make cards
  //    uncertain; Mind Crush only with a known card (or good odds); Great Phantom Thief names what it saw.
  {
    const crush = setCard("Mind Crush", 0),
      theirHand = [
        "Summoned Skull",
        "Raigeki",
        "Trap Hole",
        "Slate Warrior",
      ].map((n, i) => inHand(n, o, i));
    const e = duel(
      p,
      { szone: [crush], hand: [inHand("Magical Thorn", p, 0)] },
      { hand: theirHand },
    );
    ok(
      smartContext(e, p, L).activation(crush, true) < 0,
      "Mind Crush blind: no",
    );
    e.handMemory({
      type: M.CONFIRM_CARDS,
      player: o,
      cards: [inHand("Magical Thorn", p, 0)],
    });
    ok(
      e.knownHand(p, o).sure.size === 0,
      "their hand stays unknown when we reveal ours",
    );
    e.handMemory({ type: M.CONFIRM_CARDS, player: p, cards: theirHand });
    ok(
      e.knownHand(p, o).sure.size === 4,
      "Great Phantom Thief look: whole hand known",
    );
    ok(
      smartContext(e, p, L).activation(crush, true) >= 90,
      "Mind Crush with a known card",
    );
    const m = {
        type: M.ANNOUNCE_CARD,
        player: p,
        opcodes: [7n, 4611687126528950272n],
      },
      pick = e.handNamePick(m, p);
    ok(
      pick &&
        [
          id("Summoned Skull"),
          id("Raigeki"),
          id("Trap Hole"),
          id("Slate Warrior"),
        ].includes(Number(pick.card)),
      "names a card it saw",
    );
    ok(Number(pick.card) === id("Summoned Skull"), "the most dangerous one");
    e.handMemory({
      type: M.MOVE,
      card: id("Raigeki"),
      from: { controller: o, location: L.HAND, sequence: 1 },
      to: { controller: o, location: L.GRAVE, sequence: 0, position: 5 },
    });
    ok(
      !e.knownHand(p, o).sure.has(id("Raigeki")),
      "a card leaving face-up is forgotten",
    );
    e.handMemory({
      type: M.MOVE,
      card: id("Trap Hole"),
      from: { controller: o, location: L.HAND, sequence: 2 },
      to: { controller: o, location: L.SZONE, sequence: 0, position: 10 },
    });
    ok(
      e.knownHand(p, o).sure.size === 0 && e.knownHand(p, o).kept === 2,
      "a Set card: none certain, 2 of 3 still there",
    );
    ok(
      smartContext(e, p, L).activation(crush, true) === 70,
      "Mind Crush on good odds",
    );
    e.handMemory({
      type: M.MOVE,
      card: id("Slate Warrior"),
      from: { controller: o, location: L.HAND, sequence: 3 },
      to: { controller: o, location: L.MZONE, sequence: 0, position: 8 },
    });
    ok(
      smartContext(e, p, L).activation(crush, true) < 0,
      "a second unseen card: Mind Crush waits",
    );
    // A name with nothing seen comes from their public cards, never from the hidden hand.
    const f = duel(
      p,
      { hand: [inHand("Magical Thorn", p, 0)] },
      {
        hand: [inHand("Dark Magician", o, 0)],
        grave: [card("Mystical Space Typhoon", L.GRAVE, o, 0, 5)],
      },
    );
    const guess = f.handNamePick(m, p);
    ok(
      guess && Number(guess.card) === id("Mystical Space Typhoon"),
      "guess from their Graveyard, not their hidden Dark Magician",
    );
  }
}
console.log(`paul mcgregor deck: ${checks} checks passed`);
