// cpu-decks forum review 2026-12-14, misc group (Big Koala, Champion of 2003 Vagabond, Alister T3, Aknadin by Prunk44).
// Hand-built boards ask the CPU's policy directly; every rule is checked for both seats, with a negative and a control case.
// The rules carry the comment tag "cpu-decks forum review 2026-12-14 (misc group" in android/web/smart_policy.js,
// deck_policy.js and cpu-combos.js.
//   runtime/ai/node.exe android/test_cpudecks_misc_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L, I } from "./web/duel.js";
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
// One board for the CPU in `seat` (0 or 1); `foe` is the other side.
function board(
  seat,
  { turn = 5, phase = 4, lp = [8000, 8000], player = seat } = {},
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
    aiModifiers: { activeRelics: [[], []], firstPlayer: 0 },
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
for (const seat of [0, 1]) {
  const tag = ` (seat ${seat})`;
  // Big Koala game 46 turn 5: Behemoth the King of All Animals offered with one monster out is its own 1-Tribute summon,
  // not a Soul Exchange Tribute: the planner's soul-exchange line Tributed the Des Kangaroo Polymerization needed.
  {
    const make = (exchanged) => {
      const b = board(seat),
        { e, put, me, foe } = b;
      put("Des Kangaroo", me, L.MZONE, { sequence: 0 });
      const beh = put("Behemoth the King of All Animals", me, L.HAND);
      put("Big Koala", me, L.HAND);
      const poly = put("Polymerization", me, L.HAND);
      put("Master of Oz", me, L.EXTRA);
      put("Abyss Soldier", foe, L.MZONE, { sequence: 0 });
      put("Nightmare Penguin", foe, L.MZONE, { sequence: 1 });
      if (exchanged)
        e.soulExchange = {
          player: me,
          turn: e.turn,
          target: { location: L.MZONE, sequence: 0 },
        };
      const s = b.ctx(idle(me, { summons: [h(beh)], activates: [h(poly)] }));
      return {
        combo: s.comboChoice(() => true),
        poly: s.activation(poly, false),
      };
    };
    const plain = make(false);
    ok(
      plain.combo?.id !== "soul-exchange",
      "Behemoth 1-Tribute summon is no Soul Exchange line" + tag,
    );
    ok(
      plain.poly >= 80,
      "Polymerization (Des Kangaroo + Big Koala -> Master of Oz) is planned" +
        tag,
    );
    ok(
      make(true).combo?.id === "soul-exchange",
      "control: after Soul Exchange resolved the line stays" + tag,
    );
  }
  // The Earth - Hex-Sealed Fusion substitutes for a Fusion Material (Polymerization was refused beside Big Koala + Hex).
  {
    const make = (sub) => {
      const b = board(seat),
        { put, me, foe } = b;
      const poly = put("Polymerization", me, L.HAND);
      put("Big Koala", me, L.HAND);
      if (sub) put(sub, me, L.HAND);
      put("Master of Oz", me, L.EXTRA);
      put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
      return b.ctx(idle(me, { activates: [h(poly)] })).activation(poly, false);
    };
    ok(
      make("The Earth - Hex-Sealed Fusion") >= 80,
      "Polymerization with Big Koala + The Earth - Hex-Sealed Fusion" + tag,
    );
    ok(
      make("Berserk Gorilla") < 0,
      "negative: no substitute, no Polymerization" + tag,
    );
    ok(make("Des Kangaroo") >= 80, "control: the real material" + tag);
  }
  // The Earth - Hex-Sealed Fusion's own effect: Hex + Big Koala on the field -> Master of Oz (Tribute both).
  {
    const make = (partner, foeName = "Gemini Elf") => {
      const b = board(seat),
        { put, me, foe } = b;
      const hex = put("The Earth - Hex-Sealed Fusion", me, L.MZONE, {
        sequence: 0,
      });
      put(partner, me, L.MZONE, { sequence: 1 });
      put("Master of Oz", me, L.EXTRA);
      put(foeName, foe, L.MZONE, { sequence: 0 });
      const s = b.ctx(idle(me, { activates: [h(hex)] }));
      return {
        act: s.activation(hex, false),
        pick: s.targetScore("The Earth - Hex-Sealed Fusion", {
          ...data[id("Master of Oz")],
          code: id("Master of Oz"),
          controller: me,
          location: L.EXTRA,
          sequence: 0,
        }),
      };
    };
    const koala = make("Big Koala");
    ok(
      koala.act >= 80,
      "Hex + Big Koala fuse into Master of Oz even when Koala already beats their monster" +
        tag,
    );
    ok(koala.pick >= 50000, "Hex picks Master of Oz" + tag);
    ok(
      make("Berserk Gorilla").act < 0,
      "negative: Hex beside a non-material does nothing" + tag,
    );
    ok(
      make("Des Kangaroo", "Blue-Eyes White Dragon").act >= 80,
      "control: Hex + Des Kangaroo against a 3000 Blue-Eyes" + tag,
    );
  }
  // The Dark Hex still judges only DARK Fusions (no EARTH Master of Oz from The Dark Hex).
  {
    const b = board(seat),
      { put, me, foe } = b;
    const hex = put("The Dark - Hex-Sealed Fusion", me, L.MZONE, {
      sequence: 0,
    });
    put("Big Koala", me, L.MZONE, { sequence: 1 });
    put("Master of Oz", me, L.EXTRA);
    put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
    ok(
      b.ctx(idle(me, { activates: [h(hex)] })).activation(hex, false) < 0,
      "The Dark - Hex-Sealed Fusion does not make the EARTH Master of Oz" + tag,
    );
  }
  // Big Koala game 00 turn 1: Graceful Charity discarded Big Koala and Des Kangaroo beside Polymerization.
  {
    const make = (withPoly) => {
      const b = board(seat),
        { put, me } = b;
      const koala = put("Big Koala", me, L.HAND);
      put("Des Kangaroo", me, L.HAND);
      const art = put("Ninjitsu Art of Transformation", me, L.HAND);
      if (withPoly) put("Polymerization", me, L.HAND);
      put("Master of Oz", me, L.EXTRA);
      const s = b.ctx({ type: M.SELECT_CARD, player: me });
      return { koala: s.handLoss(koala), art: s.handLoss(art) };
    };
    const keep = make(true),
      free = make(false);
    ok(
      keep.koala > keep.art,
      "with Polymerization Big Koala is kept over a Ninjitsu Art" + tag,
    );
    ok(
      keep.koala >= free.koala + 2500,
      "control: the keep is the Polymerization plan" + tag,
    );
    // A spare copy is not part of the plan.
    const b = board(seat),
      { put, me } = b;
    put("Big Koala", me, L.HAND);
    const spare = put("Big Koala", me, L.HAND);
    put("Des Kangaroo", me, L.HAND);
    put("Polymerization", me, L.HAND);
    put("Master of Oz", me, L.EXTRA);
    ok(
      b.ctx({ type: M.SELECT_CARD, player: me }).handLoss(spare) < keep.koala,
      "negative: the second Big Koala is no Fusion Material" + tag,
    );
  }
  // Manticore of Darkness is a cheap discard while another Beast is there to pay for its return.
  {
    const make = (other) => {
      const b = board(seat),
        { put, me } = b;
      const man = put("Manticore of Darkness", me, L.HAND);
      put("Gemini Elf", me, L.MZONE, { sequence: 0 });
      if (other) put(other, me, L.HAND);
      return b.ctx({ type: M.SELECT_CARD, player: me }).handLoss(man);
    };
    ok(
      make("Berserk Gorilla") <= 300,
      "Manticore beside a Beast is a cheap discard" + tag,
    );
    ok(
      make("Gemini Elf") > 1000,
      "negative: no Beast to pay, Manticore (Tribute ready) keeps its worth" +
        tag,
    );
  }
  // Big Koala game 46 turn 5: Monster Reborn took Des Kangaroo for the Fusion while Master of Oz lay in our GY.
  {
    const make = (oz) => {
      const b = board(seat),
        { put, me } = b;
      const kang = put("Des Kangaroo", me, L.GRAVE);
      if (oz) put("Master of Oz", me, L.GRAVE);
      put("Big Koala", me, L.HAND);
      put("Polymerization", me, L.HAND);
      put("Master of Oz", me, L.EXTRA);
      return b
        .ctx({ type: M.SELECT_CARD, player: me })
        .fusionReviveMaterial(kang);
    };
    ok(
      make(true) === false,
      "Master of Oz in the GY: Des Kangaroo is no revive-for-Fusion pick" + tag,
    );
    ok(make(false) === true, "control: without it Des Kangaroo is" + tag);
  }
  // Behemoth returns Des Kangaroo (Fusion Material with Polymerization + Big Koala in hand), never Master of Oz.
  {
    const b = board(seat),
      { e, put, me } = b;
    const kang = put("Des Kangaroo", me, L.GRAVE),
      oz = put("Master of Oz", me, L.GRAVE),
      gor = put("Berserk Gorilla", me, L.GRAVE);
    put("Big Koala", me, L.HAND);
    put("Polymerization", me, L.HAND);
    put("Master of Oz", me, L.EXTRA);
    const beh = put("Behemoth the King of All Animals", me, L.MZONE, {
      sequence: 0,
    });
    e.effect = beh;
    e.selectionHint = 506;
    const s = b.ctx({ type: M.SELECT_CARD, player: me }),
      score = (c) => s.targetScore("Behemoth the King of All Animals", c, {});
    ok(
      score(kang) > score(gor),
      "Behemoth takes Des Kangaroo for Polymerization first" + tag,
    );
    ok(
      score(oz) < score(gor),
      "negative: Master of Oz would only go back to the Extra Deck" + tag,
    );
    ok(score(gor) > 0, "control: a plain Beast is still a fine pick" + tag);
  }
  // Wild Nature's Release: Big Koala (2700/2000) beats their 3000 Blue-Eyes after the boost.
  {
    const make = ({
      foeName = "Blue-Eyes White Dragon",
      phase = 4,
      turnPlayer = seat,
      beast = "Big Koala",
      foeLp = 8000,
    } = {}) => {
      const b = board(seat, {
          phase,
          player: turnPlayer,
          lp: seat ? [foeLp, 8000] : [8000, foeLp],
        }),
        { put, me, foe } = b;
      const wild = put("Wild Nature's Release", me, L.HAND);
      const koala = put(beast, me, L.MZONE, { sequence: 0 });
      if (foeName) put(foeName, foe, L.MZONE, { sequence: 0 });
      const s = b.ctx(idle(me, { activates: [h(wild)] }));
      return {
        act: s.activation(wild, false),
        pick: s.targetScore("Wild Nature's Release", koala, {}),
      };
    };
    const hit = make();
    ok(
      hit.act >= 80 && hit.pick >= 50000,
      "Wild Nature's Release on Big Koala to beat a 3000 Blue-Eyes" + tag,
    );
    ok(
      make({ foeName: "Gemini Elf" }).act < 0,
      "negative: Big Koala already beats a 1900 Gemini Elf" + tag,
    );
    ok(
      make({ foeName: "Five-Headed Dragon" }).act < 0,
      "negative: 4700 does not beat a 5000 Five-Headed Dragon" + tag,
    );
    ok(make({ phase: 256 }).act < 0, "negative: not in Main Phase 2" + tag);
    ok(make({ beast: "Gemini Elf" }).act < 0, "negative: not a Beast" + tag);
    ok(
      make({ foeName: null, foeLp: 4500 }).act >= 80,
      "control: lethal on their empty field (2700 + 2000 >= 4500)" + tag,
    );
    ok(
      make({ foeName: null, foeLp: 8000 }).act < 0,
      "negative: no lethal on their empty field" + tag,
    );
  }
  // Manticore of Darkness's End Phase trigger from the GY, paid with the cheapest Beast in hand.
  {
    const make = (others) => {
      const b = board(seat, { phase: 512 }),
        { put, me } = b;
      const man = put("Manticore of Darkness", me, L.GRAVE);
      const list = others.map(([n, loc]) =>
        put(n, me, loc, loc === L.MZONE ? { sequence: 1 } : {}),
      );
      const s = b.ctx({ type: M.SELECT_CHAIN, player: me });
      return {
        act: s.activation(man, true),
        scores: list.map((c) => s.targetScore("Manticore of Darkness", c, {})),
      };
    };
    const two = make([
      ["Berserk Gorilla", L.HAND],
      ["Bazoo the Soul-Eater", L.HAND],
    ]);
    ok(two.act >= 80, "Manticore returns for a Beast in hand" + tag);
    ok(
      two.scores[1] > two.scores[0],
      "the 1600 Bazoo pays before the 2000 Berserk Gorilla" + tag,
    );
    ok(
      make([["Gemini Elf", L.HAND]]).act < 0,
      "negative: no Beast to pay" + tag,
    );
    ok(
      make([["Big Koala", L.MZONE]]).act < 0,
      "negative: only a 2700 Big Koala on the field to pay" + tag,
    );
    ok(
      make([["Berserk Gorilla", L.MZONE]]).act >= 80,
      "control: a 2000 Berserk Gorilla on the field pays" + tag,
    );
  }
  // Ninjitsu Art of Transformation: in their turn only at the End Phase or to save the Ninja; Big Koala over Behemoth (both
  // 2700), Des Kangaroo once Big Koala and Polymerization are in hand.
  {
    const make = ({
      turnPlayer = 1 - seat,
      phase = 1,
      attacked = false,
      koalaInHand = false,
      poly = false,
    } = {}) => {
      const b = board(seat, { player: turnPlayer, phase }),
        { e, put, me, foe } = b;
      const sasuke = put("Ninja Grandmaster Sasuke", me, L.MZONE, {
        sequence: 0,
      });
      const art = put("Ninjitsu Art of Transformation", me, L.SZONE, {
        sequence: 0,
        position: 10,
      });
      const beh = put("Behemoth the King of All Animals", me, L.DECK),
        koala = put("Big Koala", me, L.DECK),
        kang = put("Des Kangaroo", me, L.DECK);
      if (koalaInHand) put("Big Koala", me, L.HAND);
      if (poly) put("Polymerization", me, L.HAND);
      put("Master of Oz", me, L.EXTRA);
      if (attacked) {
        const a = put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        e.attackCard = { ...a };
        e.attackTarget = { ...sasuke };
      }
      const s = b.ctx({ type: M.SELECT_CHAIN, player: me }),
        score = (c) => s.targetScore("Ninjitsu Art of Transformation", c, {});
      return {
        act: s.activation(art, true),
        beh: score(beh),
        koala: score(koala),
        kang: score(kang),
      };
    };
    ok(make().act < 0, "Ninjitsu Art waits in their Draw Phase" + tag);
    ok(make({ phase: 512 }).act >= 80, "Ninjitsu Art in their End Phase" + tag);
    ok(
      make({ phase: 8, attacked: true }).act >= 80,
      "Ninjitsu Art saves an attacked Sasuke" + tag,
    );
    ok(
      make({ turnPlayer: seat, phase: 4 }).act >= 80,
      "control: in our own turn" + tag,
    );
    const pick = make({ turnPlayer: seat, phase: 4 });
    ok(pick.koala > pick.beh, "Big Koala over Behemoth at equal ATK" + tag);
    const fuse = make({
      turnPlayer: seat,
      phase: 4,
      koalaInHand: true,
      poly: true,
    });
    ok(
      fuse.kang > fuse.koala,
      "Des Kangaroo with Big Koala + Polymerization in hand" + tag,
    );
  }
  // Alister T3: beside a face-up Toon World, Toon Gemini Elf (1900/900) is Normal Summoned face-up, not Set as a 900 DEF wall.
  {
    const make = ({
      toonName = "Toon Gemini Elf",
      world = true,
      foeName = "Cannonball Spear Shellfish",
      foePos = 8,
    } = {}) => {
      const b = board(seat),
        { put, me, foe } = b;
      const toon = put(toonName, me, L.HAND);
      if (world) put("Toon World", me, L.SZONE, { sequence: 0, position: 1 });
      put(foeName, foe, L.MZONE, { sequence: 0, position: foePos });
      const s = b.ctx(
        idle(me, { summons: [h(toon)], monster_sets: [h(toon)] }),
      );
      return { util: s.summonUtility(toon), set: s.preferSet(toon) };
    };
    const elf = make();
    ok(
      elf.util === true && !elf.set,
      "Toon Gemini Elf goes up face-up beside Toon World" + tag,
    );
    ok(make({ world: false }).util !== true, "negative: no Toon World" + tag);
    ok(
      make({ toonName: "Toon Masked Sorcerer" }).util !== true,
      "negative: Toon Masked Sorcerer (900/1400) may still be Set" + tag,
    );
    ok(
      make({ foeName: "Blue-Eyes White Dragon", foePos: 1 }).util !== true,
      "negative: not into a face-up 3000 attacker" + tag,
    );
    ok(
      make({ foeName: "Toon Mermaid", foePos: 1 }).util !== true,
      "negative: their Toon stops the direct attack" + tag,
    );
  }
  // Big Koala game 23: Beast Soul Swap only answers an attack when a Beast of that Level holds the attacker off.
  {
    const make = ({ attacker = "Obelisk the Tormentor" } = {}) => {
      const b = board(seat, { phase: 8, player: 1 - seat }),
        { e, put, me, foe } = b;
      const koala = put("Big Koala", me, L.MZONE, { sequence: 0, position: 4 });
      const swap = put("Beast Soul Swap", me, L.SZONE, { sequence: 0 });
      put("Big Koala", me, L.HAND);
      const a = put(attacker, foe, L.MZONE, { sequence: 0 });
      e.attackCard = { ...a };
      e.attackTarget = { ...koala };
      return b.ctx({ type: M.SELECT_CHAIN, player: me }).activation(swap, true);
    };
    ok(
      make() < 0,
      "negative: Big Koala for Big Koala against 4000 Obelisk is no save" + tag,
    );
    ok(
      make({ attacker: "Gaia the Dragon Champion" }) > 0,
      "Defense Koala attacked by 2600 Gaia comes back in Attack Position (2700)" +
        tag,
    );
  }
  // Champion of 2003 Vagabond game 05: our Imperial Order is let go while it locks our own game-winning Spells in hand.
  {
    const make = ({ cards = ["Dark Hole", "Heavy Storm"], lp = 8000 } = {}) => {
      const b = board(seat, { phase: 2, lp: seat ? [8000, lp] : [lp, 8000] }),
        { put, me } = b;
      const io = put("Imperial Order", me, L.SZONE, {
        sequence: 0,
        position: 1,
      });
      for (const n of cards) put(n, me, L.HAND);
      return b.ctx({ type: M.SELECT_YESNO, player: me }).releaseUpkeep(io.code);
    };
    ok(
      make() === true,
      "Imperial Order is let go with Dark Hole and Heavy Storm in hand" + tag,
    );
    ok(
      make({ cards: ["Dark Hole"], lp: 3500 }) === true,
      "one game-winning Spell at 3500 LP" + tag,
    );
    ok(
      make({ cards: ["Dark Hole"] }) !== true,
      "negative: one Spell at 8000 LP, keep paying" + tag,
    );
    ok(
      make({ cards: ["Gemini Elf", "Sangan"] }) !== true,
      "negative: no Spell locked, keep paying" + tag,
    );
  }
  // Champion of 2003 Vagabond game 10: Dark Hole, then a Normal Summon, wins through a Set Spirit Reaper at 1350 LP.
  {
    const make = ({ wipe = "Dark Hole", foeLp = 1350 } = {}) => {
      const b = board(seat, {
          turn: 13,
          lp: seat ? [foeLp, 6250] : [6250, foeLp],
        }),
        { put, me, foe } = b;
      put("Gemini Elf", me, L.MZONE, { sequence: 0 });
      put("Mystic Tomato", me, L.MZONE, { sequence: 1 });
      put("Spirit Reaper", foe, L.MZONE, { sequence: 0, position: 8 });
      const hole = put(wipe, me, L.HAND),
        elf = put("Gemini Elf", me, L.HAND);
      return b
        .ctx(
          idle(me, {
            summons: [h(elf)],
            monster_sets: [h(elf)],
            activates: [h(hole)],
          }),
        )
        .comboChoice(() => true);
    };
    const line = make();
    ok(
      line?.id === "wipe-lethal" && line.start.code === "Dark Hole",
      "Dark Hole then Gemini Elf for lethal" + tag,
    );
    ok(
      make({ wipe: "Raigeki" })?.id === "wipe-lethal",
      "control: Raigeki keeps our monsters too" + tag,
    );
    ok(
      make({ foeLp: 8000 })?.id !== "wipe-lethal",
      "negative: no lethal, no wipe line" + tag,
    );
    // Game 10 itself: three Ojama Tokens fill our zone, so no Normal Summon is offered until Dark Hole clears it.
    const full = () => {
      const b = board(seat, {
          turn: 13,
          lp: seat ? [1350, 6250] : [6250, 1350],
        }),
        { put, me, foe } = b;
      put("Gemini Elf", me, L.MZONE, { sequence: 0 });
      put("Mystic Tomato", me, L.MZONE, { sequence: 1 });
      for (const s of [2, 3, 4])
        put("Ojama Token", me, L.MZONE, { sequence: s, position: 4 });
      put("Spirit Reaper", foe, L.MZONE, { sequence: 0, position: 4 });
      const hole = put("Dark Hole", me, L.HAND);
      put("Gemini Elf", me, L.HAND);
      return b.ctx(idle(me, { activates: [h(hole)] })).comboChoice(() => true);
    };
    ok(
      full()?.id === "wipe-lethal",
      "full Monster Zone: Dark Hole, then Gemini Elf from hand" + tag,
    );
  }
  // Bazoo the Soul-Eater banishes the weakest GY monsters first, the Fusion Material for Polymerization last.
  {
    const make = (dimension) => {
      const b = board(seat),
        { put, me } = b;
      const dandy = put("Dandylion", me, L.GRAVE),
        koala = put("Big Koala", me, L.GRAVE),
        gor = put("Berserk Gorilla", me, L.GRAVE);
      put("Des Kangaroo", me, L.HAND);
      put("Polymerization", me, L.HAND);
      put("Master of Oz", me, L.EXTRA);
      if (dimension) put("Dimension Fusion", me, L.HAND);
      const s = b.ctx({ type: M.SELECT_CARD, player: me }),
        score = (c) => s.targetScore("Bazoo the Soul-Eater", c, {});
      return { dandy: score(dandy), koala: score(koala), gor: score(gor) };
    };
    const plain = make(false);
    ok(
      plain.dandy > plain.gor && plain.gor > plain.koala,
      "Bazoo banishes Dandylion, then Berserk Gorilla, Big Koala last" + tag,
    );
    const dim = make(true);
    ok(
      dim.koala > dim.dandy,
      "control: with Dimension Fusion the strongest go first" + tag,
    );
  }
}
// Aknadin game 23 turn 36 (duel.js idle defend): 100 LP, their Swords of Revealing Light stops our Asura Priest (1700/1200),
// and a summoned Obelisk took the last 2300 from it in Attack Position. Low LP and no attack this turn: Defense.
for (const seat of [0, 1]) {
  const tag = ` (seat ${seat})`;
  const make = ({ lp = 100, swords = true, foe = null } = {}) => {
    const b = board(seat, {
        lp: [8000, 8000].map((v, i) => (i === seat ? lp : v)),
      }),
      { e, put, me } = b;
    const other = 1 - seat;
    const asura = put("Asura Priest", me, L.MZONE, {
      sequence: 0,
      position: 1,
    });
    put("Maharaghi", me, L.MZONE, { sequence: 1, position: 8 });
    if (swords)
      put("Swords of Revealing Light", other, L.SZONE, {
        sequence: 0,
        position: 1,
      });
    put("Spirit Reaper", other, L.MZONE, { sequence: 0, position: 4 });
    if (foe) put(foe, other, L.MZONE, { sequence: 1, position: 1 });
    e.lastIdle = null;
    const r = e.chooseDecision(
      idle(me, { pos_changes: [h(asura)], to_bp: false, to_ep: true }),
    );
    return r;
  };
  const r = make();
  ok(
    r?.action === I.SELECT_POS_CHANGE && r.index === 0,
    "Asura Priest to Defense at 100 LP under Swords" + tag,
  );
  ok(
    make({ lp: 8000 })?.action !== I.SELECT_POS_CHANGE,
    "control: stays in Attack at 8000 LP" + tag,
  );
  ok(
    make({ foe: "Little-Winguard" })?.action !== I.SELECT_POS_CHANGE,
    "not when every visible attacker of theirs is weaker than its ATK and beats its DEF" +
      tag,
  );
}
console.log(`PASS cpu-decks forum review misc group: ${checks} checks`);
