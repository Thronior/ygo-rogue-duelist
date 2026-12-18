// Behaviour flags reviewed on 2026-12-15 (after v0.2.62), CPU group (helper "cpu"). Hand-built boards ask the CPU's policy
// directly; every rule is checked for both seats, with a negative and a control case. Code carries the tag "flag Dec 15".
//   runtime/ai/node.exe android/test_flags_dec15b_cpu.mjs
//
// Verdicts without a code change (replayed and read, no test):
//  28b55879  DNA Transplant at their End Phase is the designed line (Xaddgx's notes, smart_policy DNA Transplant); the Kid then did
//            not attack into D.D. Warrior Lady on purpose. Suggestion only.
//  9f846caa  Exiled Force is Set only when no monster of theirs is worth its Tribute (summonScore -1): a judgment call.
//  9cd09832  Zoma the Spirit answered Black Luster Soldier's banish: a legal, useful chain; the Battle Phase timing is a suggestion.
//  793ffd4c  The CPU offers Yu-Jo Friendship when it trails by 2000+ (deck_policy); refusing it is the player's right and has its own
//            emote since Dec 13. Suggestion only.
//  f953cf6a  The CPU's first Negate Attack was negated by the player's Boss Monster relic; Waboku afterwards was right.
//  40f0693a  No Des Koala logic exists: the CPU set its cards as it always does. 5c006717 the Set Spirit Reaper was unknown to it.
//  cbf1f6a6  White Magical Hat was Flip Summoned (#47): Torrential Tribute was legal.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, L, I, B } from "./web/duel.js";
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
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
function board(
  seat,
  {
    turn = 5,
    phase = 4,
    lp = [8000, 8000],
    player = seat,
    relics = [[], []],
  } = {},
) {
  const e = new MobileDuel(allCards);
  Object.assign(e, {
    data,
    lp: [...lp],
    turn,
    player,
    phase,
    events: [],
    visuals: [],
    peak: { turns: 0 },
    pendingSummons: [],
    activeChain: [],
    battleProtected: [false, false],
    tributeSets: new Set(),
    releasedForSet: [0, 0],
    cancelledAttacks: new Map(),
    piercingTurn: {},
    piercingCards: new Map(),
    feedbackStats: new Map(),
    misprintedHands: [new Set(), new Set()],
    misprintedHandStats: [new Map(), new Map()],
    attackLocks: new Map(),
    attacksThisTurn: new Map(),
    aiModifiers: { activeRelics: relics, firstPlayer: 0 },
  });
  const zones = [{}, {}];
  e.query = (s, l) => {
    const z = zones[s][l] || [];
    return l === L.MZONE || l === L.SZONE
      ? Array.from(
          { length: l === L.MZONE ? 5 : 6 },
          (_, i) => z.find((c) => c.sequence === i) || null,
        )
      : z;
  };
  const put = (
    name,
    side,
    loc,
    {
      position = loc === L.MZONE ? 1 : loc === L.SZONE ? 10 : 0,
      sequence,
      ...more
    } = {},
  ) => {
    const list = zones[side][loc] || (zones[side][loc] = []);
    const code = id(name),
      d = data[code] || {};
    const c = {
      code,
      controller: side,
      owner: side,
      location: loc,
      sequence: sequence ?? list.length,
      position,
      attack: d.attack,
      defense: d.defense,
      level: d.level,
      attribute: d.attribute,
      race: d.race,
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  for (let i = 0; i < 12; i++) {
    put("Kuriboh", 0, L.DECK);
    put("Kuriboh", 1, L.DECK);
  }
  return {
    e,
    put,
    me: seat,
    foe: 1 - seat,
    ctx: (prompt) => smartContext(e, seat, L, prompt),
  };
}
const h = (c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
const idle = (seat, more = {}) => ({
  type: M.SELECT_IDLECMD,
  player: seat,
  summons: [],
  monster_sets: [],
  activates: [],
  spell_sets: [],
  special_summons: [],
  pos_changes: [],
  to_bp: true,
  ...more,
});
const DOWN = 8,
  DEF_UP = 4;

for (const seat of [0, 1]) {
  const tag = ` (seat ${seat})`;
  // 035397ef: Monster Reborn behind a stronger attacker of theirs takes the wall (Giant Soldier of Stone 1300/2000), not Wandering
  // Mummy 1500/1500 that a 1600 attacker kills.
  {
    const make = (attacker) => {
      const b = board(seat),
        { e, put, me, foe } = b;
      const mummy = put("Wandering Mummy", foe, L.GRAVE),
        giant = put("Giant Soldier of Stone", me, L.GRAVE),
        ninja = put("Armed Ninja", me, L.GRAVE);
      put("Frontier Wiseman", foe, L.MZONE, { sequence: 0 });
      if (attacker) put(attacker, foe, L.MZONE, { sequence: 1 });
      const fx = put("Monster Reborn", me, L.SZONE, {
        sequence: 0,
        position: 10,
      });
      e.effect = { code: fx.code, player: me };
      const selects = [mummy, giant, ninja].map((c) => ({
        ...h(c),
        position: 0,
      }));
      const r = e.chooseDecision({
        type: M.SELECT_CARD,
        player: me,
        min: 1,
        max: 1,
        selects,
        can_cancel: false,
      });
      return [mummy, giant, ninja][r.indicies[0]];
    };
    ok(
      data[id("Frontier Wiseman")].attack === 1600,
      "Frontier Wiseman is the 1600 attacker",
    );
    const picked = make();
    ok(
      picked.code === id("Giant Soldier of Stone"),
      "behind a 1600 attacker the 2000 DEF Giant Soldier of Stone is revived, not the 1500/1500 Mummy" +
        tag,
    );
    // Control: nothing of theirs outguns the Mummy's ATK, so the highest ATK still wins.
    {
      const b = board(seat),
        { e, put, me, foe } = b;
      const mummy = put("Wandering Mummy", foe, L.GRAVE),
        giant = put("Giant Soldier of Stone", me, L.GRAVE);
      put("Kuriboh", foe, L.MZONE, { sequence: 0 });
      const fx = put("Monster Reborn", me, L.SZONE, {
        sequence: 0,
        position: 10,
      });
      e.effect = { code: fx.code, player: me };
      const r = e.chooseDecision({
        type: M.SELECT_CARD,
        player: me,
        min: 1,
        max: 1,
        selects: [mummy, giant].map((c) => ({ ...h(c), position: 0 })),
        can_cancel: false,
      });
      ok(
        [mummy, giant][r.indicies[0]].code === id("Wandering Mummy"),
        "control: no attacker above 1500, the 1500 ATK Mummy is still the pick" +
          tag,
      );
    }
  }
  // 8a4d3e21: Shadowknight Archfiend halves the battle damage it inflicts. It clears the Set monster; the full-damage Archfiend
  // Soldier then attacks directly (it went the other way round and dealt 1000).
  {
    const make = (first, second) => {
      const b = board(seat, { lp: [8000, 8000] }),
        { e, put, me, foe } = b;
      const a = put(first, me, L.MZONE, { sequence: 0 }),
        s = put(second, me, L.MZONE, { sequence: 1 });
      put("Fiend Reflection #2", foe, L.MZONE, { sequence: 0, position: DOWN });
      const m = {
        type: M.SELECT_BATTLECMD,
        player: me,
        attacks: [a, s].map((c) => ({ ...h(c), can_direct: false })),
        chains: [],
        to_m2: true,
        to_ep: true,
      };
      const r = e.chooseDecision(m);
      return [a, s][r.index];
    };
    ok(
      make("Shadowknight Archfiend", "Archfiend Soldier").code ===
        id("Shadowknight Archfiend"),
      "Shadowknight (halved damage) clears the Set monster first" + tag,
    );
    ok(
      make("Archfiend Soldier", "Shadowknight Archfiend").code ===
        id("Shadowknight Archfiend"),
      "same in the other order" + tag,
    );
    ok(
      smartContext(board(seat).e, seat, L, null).halfDamage({
        code: id("Shadowknight Archfiend"),
        controller: seat,
        location: L.MZONE,
        position: 1,
      }) === true,
      "halfDamage reads Shadowknight Archfiend" + tag,
    );
    ok(
      smartContext(board(seat).e, seat, L, null).halfDamage({
        code: id("Susa Soldier"),
        controller: seat,
        location: L.MZONE,
        position: 1,
      }) === true,
      "control: Susa Soldier still" + tag,
    );
    ok(
      smartContext(board(seat).e, seat, L, null).halfDamage({
        code: id("Archfiend Soldier"),
        controller: seat,
        location: L.MZONE,
        position: 1,
      }) === false,
      "negative: Archfiend Soldier deals full damage" + tag,
    );
    // Direct attacks: the halved 2000 ranks under a full 1100.
    {
      const b = board(seat),
        { e, put, me } = b;
      const a = put("Shadowknight Archfiend", me, L.MZONE, { sequence: 0 }),
        d = put("Desrook Archfiend", me, L.MZONE, { sequence: 1 });
      const r = e.chooseDecision({
        type: M.SELECT_BATTLECMD,
        player: me,
        attacks: [a, d].map((c) => ({ ...h(c), can_direct: true })),
        chains: [],
        to_m2: true,
        to_ep: true,
      });
      ok(
        r.index === 1,
        "direct attack: Desrook Archfiend (1100) deals more than the halved Shadowknight (1000)" +
          tag,
      );
    }
  }
  // 50385a43: Cipher Soldier gains 2000 ATK/DEF against a Warrior: a Warrior never attacks it on the board stats.
  {
    const make = ({
      attacker = "Celtic Guardian",
      pos = 1,
      cipherAtk = 1650,
      effects = true,
    } = {}) => {
      const b = board(seat),
        { put, me, foe } = b;
      const a = put(attacker, me, L.MZONE, { sequence: 0, attack: 1700 });
      const t = put("Cipher Soldier", foe, L.MZONE, {
        sequence: 0,
        position: pos,
        attack: cipherAtk,
        defense: cipherAtk + 450,
        is_disabled: !effects,
      });
      const s = b.ctx(null);
      return {
        score: s.attackScore(a, t, { dmg: 50 }),
        power: s.combatPower(a, t),
        back: s.combatPower(t, a),
      };
    };
    ok(
      make().score <= -99999,
      "a 1700 Warrior does not attack a 1650 Cipher Soldier (3650 against it)" +
        tag,
    );
    ok(
      make().back === 3650,
      "combatPower(Cipher Soldier vs a Warrior) is 3650" + tag,
    );
    ok(
      make({ pos: 4 }).score <= -99999,
      "nor a Cipher Soldier in Defense Position (2100+2000)" + tag,
    );
    ok(
      make({ attacker: "Green Gadget" }).score > -99999,
      "control: a Machine attacker (no Warrior) may attack it" + tag,
    );
    ok(
      make({ effects: false }).score > -99999,
      "control: negated, Cipher Soldier has no bonus" + tag,
    );
    // Its own attack: a Warrior target gets the 2000.
    {
      const b = board(seat),
        { put, me, foe } = b;
      const c = put("Cipher Soldier", me, L.MZONE, { sequence: 0 }),
        w = put("Celtic Guardian", foe, L.MZONE, { sequence: 0 });
      ok(
        b.ctx(null).combatPower(c, w) ===
          data[id("Cipher Soldier")].attack + 2000,
        "Cipher Soldier attacking a Warrior counts +2000" + tag,
      );
      ok(
        b.ctx(null).combatPower(c, null) === data[id("Cipher Soldier")].attack,
        "control: with no target it is the printed ATK" + tag,
      );
    }
  }
  // 770c6402: Limiter Removal destroys every face-up Machine at the End Phase: not for one Humanoid Slime.
  {
    const make = (machines, prey = "Humanoid Slime", pos = DEF_UP) => {
      const b = board(seat, { phase: 8 }),
        { e, put, me, foe } = b;
      const ms = machines.map((n, i) => put(n, me, L.MZONE, { sequence: i }));
      const lr = put("Limiter Removal", me, L.SZONE, {
        sequence: 0,
        position: DOWN,
      });
      const t = put(prey, foe, L.MZONE, {
        sequence: 0,
        position: pos,
        ...(prey === "Humanoid Slime" ? { attack: 1700, defense: 2500 } : {}),
      });
      put("Spirit Reaper", foe, L.MZONE, { sequence: 1, position: DOWN });
      e.attackCard = { ...ms[0] };
      e.attackTarget = { ...t };
      return b
        .ctx({ type: M.SELECT_CHAIN, player: me, selects: [lr] })
        .activation(lr, true);
    };
    ok(
      make([
        "Mechanicalchaser",
        "Cyber-Tech Alligator",
        "Fusilier Dragon, the Dual-Mode Beast",
      ]) < 0,
      "three Machines (all destroyed) are not worth one Humanoid Slime" + tag,
    );
    ok(
      make(["Cyber-Tech Alligator"]) < 0,
      "one 2500 Machine is not worth a 2500 wall either" + tag,
    );
    ok(
      make(["Mechanicalchaser"], "Blue-Eyes White Dragon", 1) >= 80,
      "control: one Machine for a 3000 Blue-Eyes it cannot beat alone" + tag,
    );
    ok(
      make(
        ["Mechanicalchaser", "Cyber-Tech Alligator"],
        "Blue-Eyes White Dragon",
        1,
      ) < 0,
      "negative: two Machines (5350 lost) for the same Blue-Eyes" + tag,
    );
  }
  // ef374a93: Boss Monster (the player's relic, seat 0) negates the first targeting effect on a Level 7+ monster: the CPU (seat 1)
  // picks the Hysteric Fairy for Black Luster Soldier's banish, not Master of Oz (Level 9).
  if (seat === 1) {
    const make = (relics) => {
      const b = board(seat, { relics }),
        { e, put, me, foe } = b;
      const bls = put(
        "Black Luster Soldier - Envoy of the Beginning",
        me,
        L.MZONE,
        { sequence: 0 },
      );
      const fairy = put("Hysteric Fairy", foe, L.MZONE, { sequence: 0 }),
        oz = put("Master of Oz", foe, L.MZONE, { sequence: 1 });
      e.effect = { code: bls.code, player: me };
      const r = e.chooseDecision({
        type: M.SELECT_CARD,
        player: me,
        min: 1,
        max: 1,
        selects: [bls, fairy, oz].map((c) => ({ ...h(c), position: 1 })),
        can_cancel: false,
      });
      return [bls, fairy, oz][r.indicies[0]];
    };
    ok(
      make([["boss_monster"], []]).code === id("Hysteric Fairy"),
      "Boss Monster relic: the banish takes the Hysteric Fairy" + tag,
    );
    ok(
      make([[], []]).code === id("Master of Oz"),
      "control: without the relic the 4200 Master of Oz is the pick" + tag,
    );
  }
  // 1e8beb44: a Set Dark Magician is flipped when Dark Magic Attack waits and they hold a Set back row; DMA then clears the lethal.
  {
    const make = ({
      dma = true,
      knives = false,
      theirBack = true,
      theirMonster = false,
      faceUp = false,
    } = {}) => {
      const b = board(seat),
        { e, put, me, foe } = b;
      const dm = put("Dark Magician", me, L.MZONE, {
        sequence: 0,
        position: faceUp ? 1 : DOWN,
      });
      put("Black Luster Soldier - Envoy of the Beginning", me, L.MZONE, {
        sequence: 1,
      });
      if (dma) put("Dark Magic Attack", me, L.HAND);
      if (knives) put("Thousand Knives", me, L.HAND);
      if (theirBack)
        put("Waboku", foe, L.SZONE, { sequence: 0, position: DOWN });
      if (theirMonster)
        put("Nimble Momonga", foe, L.MZONE, { sequence: 0, position: DOWN });
      e.lp[foe] = 800;
      const s = b.ctx(idle(me, { pos_changes: [h(dm)] }));
      return {
        flip: s.flipUseful("Dark Magician", dm),
        pick: e.chooseDecision(idle(me, { pos_changes: [h(dm)] })),
      };
    };
    const a = make();
    ok(
      a.flip === true,
      "flipUseful: Set Dark Magician with Dark Magic Attack in hand" + tag,
    );
    ok(
      a.pick.action === I.SELECT_POS_CHANGE && a.pick.index === 0,
      "lethal on board but their Set Waboku: the Set Dark Magician is flipped first" +
        tag,
    );
    ok(
      make({ dma: false }).pick.action === I.TO_BP,
      "negative: no Dark Magic Attack, straight to the Battle Phase" + tag,
    );
    ok(
      make({ theirBack: false }).flip !== true,
      "negative: no Set back row of theirs, nothing to clear" + tag,
    );
    ok(
      make({ dma: false, knives: true, theirBack: false, theirMonster: true })
        .flip === true,
      "Thousand Knives with a monster of theirs also wants it face-up" + tag,
    );
    ok(
      make({ faceUp: true }).pick.action !== I.SELECT_POS_CHANGE,
      "control: already face-up, no flip" + tag,
    );
    // Face-up with Dark Magic Attack and lethal: the Spell comes before the attack.
    {
      const b = board(seat),
        { e, put, me, foe } = b;
      const dm = put("Dark Magician", me, L.MZONE, { sequence: 0 });
      put("Black Luster Soldier - Envoy of the Beginning", me, L.MZONE, {
        sequence: 1,
      });
      const dma = put("Dark Magic Attack", me, L.HAND);
      put("Waboku", foe, L.SZONE, { sequence: 0, position: DOWN });
      e.lp[foe] = 800;
      const r = e.chooseDecision(idle(me, { activates: [h(dma)] }));
      ok(
        r.action === I.SELECT_ACTIVATE && r.index === 0,
        "face-up Dark Magician, lethal on board, Set Waboku: Dark Magic Attack is activated before the Battle Phase" +
          tag,
      );
    }
  }
  // 9267f98e: a second Command Knight is Summoned face-up (under Level Limit - Area B too), never Set.
  {
    const make = ({
      other = true,
      limit = true,
      ownKnightFaceUp = true,
    } = {}) => {
      const b = board(seat),
        { e, put, me, foe } = b;
      if (other)
        put("Command Knight", me, L.MZONE, {
          sequence: 0,
          position: ownKnightFaceUp ? 4 : DOWN,
        });
      if (limit)
        put("Level Limit - Area B", me, L.SZONE, { sequence: 0, position: 1 });
      const k = put("Command Knight", me, L.HAND);
      put("Banisher of the Light", foe, L.MZONE, { sequence: 0 });
      return e.chooseDecision(
        idle(me, { summons: [h(k)], monster_sets: [h(k)] }),
      );
    };
    ok(
      make().action === I.SELECT_SUMMON,
      "beside a face-up Command Knight it is Summoned (Level Limit - Area B up)" +
        tag,
    );
    ok(
      make({ limit: false }).action === I.SELECT_SUMMON,
      "and without the lock" + tag,
    );
    ok(
      make({ other: false }).action === I.SELECT_MONSTER_SET,
      "negative: with no other Command Knight under Level Limit - Area B it is still Set" +
        tag,
    );
    ok(
      make({ ownKnightFaceUp: false }).action === I.SELECT_MONSTER_SET,
      "negative: the other one is Set (not face-up): unchanged" + tag,
    );
  }
  // 5dd324ea: Manju of the Ten Thousand Hands is Normal Summoned before Black Luster Ritual when the Deck holds another Ritual card.
  {
    const make = (deckRitual, { manjuInHand = true } = {}) => {
      const b = board(seat),
        { e, put, me } = b;
      const manju = manjuInHand
          ? put("Manju of the Ten Thousand Hands", me, L.HAND)
          : null,
        sheep = put("Mystical Sheep #1", me, L.HAND),
        rag = put("Divine Dragon Ragnarok", me, L.HAND);
      const ritual = put("Black Luster Ritual", me, L.HAND);
      put("Black Luster Soldier", me, L.HAND);
      if (deckRitual) put(deckRitual, me, L.DECK);
      const sums = [rag, sheep, ...(manju ? [manju] : [])];
      const pick = e.chooseDecision(
        idle(me, { summons: sums.map(h), activates: [h(ritual)] }),
      );
      return pick.action === I.SELECT_SUMMON
        ? sums[pick.index].code
        : "activate";
    };
    ok(
      make("Black Luster Ritual") === id("Manju of the Ten Thousand Hands"),
      "Manju first with a second Black Luster Ritual in the Deck" + tag,
    );
    ok(
      make("Black Luster Soldier") === id("Manju of the Ten Thousand Hands"),
      "Manju first with a Ritual Monster in the Deck" + tag,
    );
    ok(
      make("Kuriboh") === "activate",
      "negative: no Ritual card left in the Deck, the Ritual goes first" + tag,
    );
  }
}
console.log(`test_flags_dec15b_cpu: ${checks} checks passed`);
