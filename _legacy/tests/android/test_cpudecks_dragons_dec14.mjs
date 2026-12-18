// cpu-decks forum review 2026-12-14, "dragons" group (Black Luster Soldier, Mythic Dragon, Miho Nosaka T1, Orichalcos
// Soldier, Card Shop Manager). Hand-built boards ask the CPU's policy directly; each rule is checked for both seats with a
// negative and a control case. The rules carry the tag "cpu-decks forum review 2026-12-14" in android/web/duel.js,
// smart_policy.js and deck_policy.js.
//   runtime/ai/node.exe android/test_cpudecks_dragons_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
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
  CPU,
  { turn = 4, phase = 4, player = CPU, lp = [8000, 8000] } = {},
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
  for (let i = 0; i < 15; i++) {
    put("Kuriboh", 0, L.DECK);
    put("Kuriboh", 1, L.DECK);
  }
  return { e, put, ctx: (prompt) => smartContext(e, CPU, L, prompt) };
}
const ref = (c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
const idle = (cards = []) => ({
  type: M.SELECT_IDLECMD,
  activates: cards.map(ref),
  summons: [],
  to_bp: true,
});
for (const CPU of [1, 0]) {
  const YOU = 1 - CPU,
    seat = `(CPU seat ${CPU})`;
  // Super Rejuvenation: activated once a Dragon was Tributed or discarded this turn (duel.js dragonsSpent), not before,
  // not in the End Phase.
  {
    const make = ({ spent = 0, phase = 4, turn = 4 } = {}) => {
      const { e, put, ctx } = board(CPU, { phase });
      const sr = put("Super Rejuvenation", CPU, L.HAND);
      if (spent) {
        const n = [0, 0];
        n[CPU] = spent;
        e.dragonsSpent = { turn, n };
      }
      return ctx(idle([sr])).activation(sr);
    };
    ok(
      make({ spent: 1 }) >= 0,
      `Super Rejuvenation is activated after a Dragon was Tributed this turn ${seat}`,
    );
    ok(make() < 0, `Super Rejuvenation waits with no Dragon spent ${seat}`);
    ok(
      make({ spent: 2, turn: 3 }) < 0,
      `a count from an earlier turn does not count ${seat}`,
    );
    ok(
      make({ spent: 2, phase: 512 }) < 0,
      `not in the End Phase, when its draw has passed ${seat}`,
    );
  }
  // The counter itself (the core's MOVE has no reason here: duel.js reads the moment). Counted: a Dragon discarded from
  // the hand, a Dragon Tributed from the field in Main Phase with no chain resolving, a Dragon Tributed by a resolving
  // Ritual Spell. Not counted: a Warrior, a Dragon destroyed by a resolving Raigeki or in battle, a Fusion Material.
  {
    const { e } = board(CPU);
    const move = (name, from = L.HAND, { solving = 0, phase = 4 } = {}) => {
      e.resolvingChain = solving ? id(solving) : 0;
      e.phase = phase;
      try {
        e.onMessage({
          type: M.MOVE,
          card: id(name),
          from: {
            controller: CPU,
            location: from,
            sequence: 0,
            position: from === L.MZONE ? 1 : 10,
          },
          to: { controller: CPU, location: L.GRAVE, sequence: 0, position: 5 },
        });
      } catch {}
      e.resolvingChain = 0;
      e.phase = 4;
    };
    move("Luster Dragon");
    move("Black Luster Soldier");
    move("Masked Dragon", L.MZONE);
    move("Luster Dragon", L.MZONE, { solving: "Black Luster Ritual" });
    move("Luster Dragon", L.MZONE, { solving: "Raigeki" });
    move("Luster Dragon", L.MZONE, { phase: 8 });
    move("Luster Dragon", L.HAND, { solving: "Polymerization" });
    ok(
      e.dragonsSpent?.turn === e.turn &&
        e.dragonsSpent.n[CPU] === 3 &&
        e.dragonsSpent.n[YOU] === 0,
      `3 Dragons counted (a discard, a Tribute, a Ritual Tribute) ${seat}: ${JSON.stringify(e.dragonsSpent)}`,
    );
  }
  // Discards and Tributes: a Dragon is cheaper while Super Rejuvenation can still be activated.
  {
    const make = (withSr) => {
      const { e, put, ctx } = board(CPU);
      const d = put("Luster Dragon", CPU, L.HAND);
      if (withSr) put("Super Rejuvenation", CPU, L.HAND);
      const f = put("Luster Dragon", CPU, L.MZONE, { sequence: 1 });
      const s = ctx(idle());
      return { loss: s.handLoss(d), adj: s.tributeAdj(f) };
    };
    const a = make(true),
      b = make(false);
    ok(
      a.loss < b.loss && a.adj > b.adj,
      `a Dragon is the discard/Tribute to pay with Super Rejuvenation in hand ${seat}`,
    );
  }
  // Non-Spellcasting Area: up while our face-up non-Effect monsters outnumber theirs.
  {
    const make = ({
      theirs = 0,
      already = false,
      mine = true,
      ritual = false,
    } = {}) => {
      const { e, put, ctx } = board(CPU);
      const nsa = put("Non-Spellcasting Area", CPU, L.HAND);
      if (mine) put("Black Luster Soldier", CPU, L.MZONE, { sequence: 0 });
      for (let i = 0; i < theirs; i++)
        put("Luster Dragon", YOU, L.MZONE, { sequence: i });
      if (already)
        put("Non-Spellcasting Area", YOU, L.SZONE, {
          sequence: 1,
          position: 1,
        });
      if (ritual) put("Black Luster Ritual", CPU, L.HAND);
      return ctx(idle([nsa])).activation(nsa);
    };
    ok(
      make() >= 0,
      `Non-Spellcasting Area shields our Black Luster Soldier ${seat}`,
    );
    ok(
      make({ theirs: 2 }) < 0,
      `not while it shields more of their Normal Monsters ${seat}`,
    );
    ok(
      make({ already: true }) < 0,
      `not a second Non-Spellcasting Area ${seat}`,
    );
    ok(
      make({ mine: false }) < 0,
      `not with no non-Effect monster of ours ${seat}`,
    );
    ok(
      make({ ritual: true }) < 0,
      `not while Black Luster Ritual in hand needs our Normals as Tributes ${seat}`,
    );
  }
  // Mystical Sheep #1 is in Black Luster Soldier's deck for the Fusions (user): with Black Luster Soldier it stands in for
  // Blue-Eyes Ultimate Dragon (Dragon Master Knight); with Divine Dragon Ragnarok for Lord of D. (King Dragun), even under a
  // 3000 ATK monster.
  {
    const make = ({
      mat = "Black Luster Soldier",
      matLoc = L.HAND,
      extra = "Dragon Master Knight",
      sheep = true,
    } = {}) => {
      const { e, put, ctx } = board(CPU);
      const poly = put("Polymerization", CPU, L.HAND);
      put(extra, CPU, L.EXTRA);
      if (sheep) put("Mystical Sheep #1", CPU, L.HAND);
      put(mat, CPU, matLoc, matLoc === L.MZONE ? { sequence: 0 } : {});
      put("Blue-Eyes White Dragon", YOU, L.MZONE, { sequence: 0 });
      const s = ctx(idle([poly]));
      return {
        act: s.activation(poly),
        pick: s.targetScore("Polymerization", e.query(CPU, L.EXTRA)[0], {
          min: 1,
          max: 1,
        }),
      };
    };
    ok(
      make().act >= 0 && make().pick > 0,
      `Polymerization: Mystical Sheep #1 + Black Luster Soldier make Dragon Master Knight ${seat}`,
    );
    ok(
      make({ matLoc: L.MZONE }).act >= 0,
      `also with Black Luster Soldier on the field ${seat}`,
    );
    ok(
      make({ mat: "Divine Dragon Ragnarok", extra: "King Dragun" }).act >= 0,
      `Mystical Sheep #1 + Divine Dragon Ragnarok make King Dragun under a 3000 ATK monster ${seat}`,
    );
    ok(
      make({ sheep: false }).act < 0,
      `control: no Fusion without Mystical Sheep #1 ${seat}`,
    );
  }
  // Five-Headed Dragon ("5 Dragon monsters"): Polymerization is played with five Dragons in hand and field.
  {
    const make = (dragons) => {
      const { e, put, ctx } = board(CPU);
      const poly = put("Polymerization", CPU, L.HAND);
      put("Five-Headed Dragon", CPU, L.EXTRA);
      for (let i = 0; i < dragons; i++)
        put(
          i < 2 ? "Luster Dragon" : "Masked Dragon",
          CPU,
          i < 2 ? L.MZONE : L.HAND,
          i < 2 ? { sequence: i } : {},
        );
      put("Blue-Eyes White Dragon", YOU, L.MZONE, { sequence: 0 });
      const s = ctx(idle([poly]));
      return {
        act: s.activation(poly),
        pick: s.targetScore("Polymerization", e.query(CPU, L.EXTRA)[0], {
          min: 1,
          max: 1,
        }),
      };
    };
    ok(
      make(5).act >= 0 && make(5).pick > 0,
      `Polymerization makes Five-Headed Dragon from five Dragons ${seat}`,
    );
    ok(make(4).act < 0, `not with four Dragons ${seat}`);
  }
  // Fusion Gate (the Field Spell): activated when a Fusion is ready, then its Fusion Summon is used; not otherwise while
  // their Extra Deck holds cards.
  {
    const make = ({
      materials = true,
      theirExtra = true,
      faceUp = false,
      ocean = false,
    } = {}) => {
      const { e, put, ctx } = board(CPU);
      const gate = faceUp
        ? put("Fusion Gate", CPU, L.SZONE, { sequence: 5, position: 1 })
        : put("Fusion Gate", CPU, L.HAND);
      put("Darkfire Dragon", CPU, L.EXTRA);
      if (theirExtra) put("Thousand Dragon", YOU, L.EXTRA);
      if (ocean) put("A Legendary Ocean", CPU, L.HAND);
      if (materials) {
        put("Firegrass", CPU, L.HAND);
        put("Petit Dragon", CPU, L.HAND);
      }
      return ctx(idle([gate])).activation({
        ...ref(gate),
        position: undefined,
      });
    }; // the idle prompt's card has no position
    ok(
      make() >= 0,
      `Fusion Gate goes up with Firegrass and Petit Dragon in hand ${seat}`,
    );
    ok(
      make({ faceUp: true }) >= 0,
      `face-up Fusion Gate's Fusion Summon is used ${seat}`,
    );
    ok(
      make({ materials: false }) < 0,
      `no Fusion Gate with nothing to fuse while their Extra Deck is full ${seat}`,
    );
    ok(
      make({ materials: false, faceUp: true }) < 0,
      `no Fusion Summon with no materials ${seat}`,
    );
    ok(
      make({ materials: false, theirExtra: false }) >= 0,
      `it goes up early when it only helps us ${seat}`,
    );
    ok(
      make({ materials: false, theirExtra: false, ocean: true }) < 0,
      `not as a spare Field Spell with A Legendary Ocean in hand ${seat}`,
    );
    {
      const { e, put, ctx } = board(CPU);
      const gate = put("Fusion Gate", CPU, L.SZONE, {
        sequence: 5,
        position: 1,
      });
      put("Fusionist", CPU, L.EXTRA);
      put("Petit Angel", CPU, L.HAND);
      put("Mystical Sheep #2", CPU, L.HAND);
      ok(
        ctx(idle([gate])).activation({ ...ref(gate), position: undefined }) < 0,
        `no 900 Fusionist out of two hand cards on an empty field ${seat}`,
      );
    }
    const poly = (gateUp) => {
      const { e, put, ctx } = board(CPU);
      if (gateUp)
        put("Fusion Gate", CPU, L.SZONE, { sequence: 5, position: 1 });
      put("Darkfire Dragon", CPU, L.EXTRA);
      put("Firegrass", CPU, L.HAND);
      put("Petit Dragon", CPU, L.HAND);
      const pc = put("Polymerization", CPU, L.HAND);
      return ctx(idle([pc])).activation(pc);
    };
    ok(
      poly(true) < 0 && poly(false) >= 0,
      `Polymerization is kept while a face-up Fusion Gate fuses for free ${seat}`,
    );
  }
  // Man-Thro' Tro': 800 for a weak Normal in Main Phase 2, or for lethal; not with Sword of the Soul-Eater in hand, not in
  // Main Phase 1 short of lethal, not with no Normal Monster.
  {
    const make = ({
      phase = 256,
      lp = 8000,
      sword = false,
      normal = true,
      blocker = true,
    } = {}) => {
      const { e, put, ctx } = board(CPU, {
        phase,
        lp: CPU ? [lp, 8000] : [8000, lp],
      });
      const tro = put("Man-Thro' Tro'", CPU, L.MZONE, { sequence: 0 });
      if (normal) put("Tomozaurus", CPU, L.MZONE, { sequence: 1 });
      if (blocker) {
        put("Spirit Caller", CPU, L.MZONE, { sequence: 2 });
        put("Spirit Caller", CPU, L.MZONE, { sequence: 3 });
      }
      if (sword) put("Sword of the Soul-Eater", CPU, L.HAND);
      return ctx(idle([tro])).activation(tro);
    };
    ok(make() >= 0, `Man-Thro' Tro' throws Tomozaurus in Main Phase 2 ${seat}`);
    ok(make({ phase: 4, lp: 800 }) >= 100, `Man-Thro' Tro' for lethal ${seat}`);
    ok(make({ phase: 4 }) < 0, `not in Main Phase 1 short of lethal ${seat}`);
    ok(
      make({ sword: true }) < 0,
      `not while Sword of the Soul-Eater needs our Normals ${seat}`,
    );
    ok(make({ normal: false }) < 0, `not with no Normal Monster ${seat}`);
    ok(make({ blocker: false }) < 0, `not when Tro' would stand alone ${seat}`);
  }
  // The Law of the Normal: when it costs them more cards than us.
  {
    const make = (theirCards) => {
      const { e, put, ctx } = board(CPU);
      const law = put("The Law of the Normal", CPU, L.HAND);
      for (let i = 0; i < 5; i++)
        put("Tomozaurus", CPU, L.MZONE, { sequence: i });
      for (let i = 0; i < theirCards; i++)
        put(
          i < 2 ? "Gemini Elf" : "Mirror Force",
          YOU,
          i < 2 ? L.MZONE : L.SZONE,
          { sequence: i },
        );
      return ctx(idle([law])).activation(law);
    };
    ok(make(4) >= 0, `The Law of the Normal clears their 4 cards ${seat}`);
    ok(make(0) < 0, `not when it only costs us ${seat}`);
  }
  // Masked Dragon's recruit: another Masked Dragon over a 1500 Twin-Headed Behemoth; Divine Dragon Ragnarok while
  // Polymerization and Mystical Sheep #1 wait for King Dragun.
  {
    const make = (dragun) => {
      const { e, put, ctx } = board(CPU, { player: YOU, phase: 8 });
      const picks = [
        "Masked Dragon",
        "Twin-Headed Behemoth",
        "Divine Dragon Ragnarok",
      ].map((n) => put(n, CPU, L.DECK));
      if (dragun) {
        put("Polymerization", CPU, L.HAND);
        put("Mystical Sheep #1", CPU, L.HAND);
        put("King Dragun", CPU, L.EXTRA);
      }
      const s = ctx({ type: M.SELECT_CARD, player: CPU, min: 1, max: 1 });
      const sc = picks.map((c) =>
        s.targetScore("Masked Dragon", c, { min: 1, max: 1 }),
      );
      return [
        "Masked Dragon",
        "Twin-Headed Behemoth",
        "Divine Dragon Ragnarok",
      ][sc.indexOf(Math.max(...sc))];
    };
    ok(
      make(false) === "Masked Dragon",
      `Masked Dragon recruits another Masked Dragon ${seat}`,
    );
    ok(
      make(true) === "Divine Dragon Ragnarok",
      `Masked Dragon recruits Ragnarok for King Dragun ${seat}`,
    );
  }
  // Burst Breath: the Dragon that reaches their Curse of Dragon (DEF 1500) is weighed and paid, not only the cheapest one.
  {
    const make = (withJinzo) => {
      const { e, put, ctx } = board(CPU, { player: YOU, phase: 4 });
      const masked = put("Blue-Eyes White Dragon", CPU, L.MZONE, {
          sequence: 0,
        }),
        luster = put("Luster Dragon", CPU, L.MZONE, { sequence: 1 });
      const bb = put("Burst Breath", CPU, L.SZONE, {
        sequence: 0,
        position: 10,
      });
      if (withJinzo) put("Curse of Dragon", YOU, L.MZONE, { sequence: 0 });
      put("Vorse Raider", YOU, L.MZONE, { sequence: 1 });
      const s = ctx({ type: M.SELECT_CHAIN, player: CPU, selects: [ref(bb)] });
      return {
        act: s.activation(bb, true),
        pick:
          s.targetScore("Burst Breath", luster, { min: 1, max: 1 }) >
          s.targetScore("Burst Breath", masked, { min: 1, max: 1 }),
      };
    };
    const a = make(true);
    ok(
      a.act >= 0 && a.pick,
      `Burst Breath Tributes Luster Dragon (not our Blue-Eyes) to reach Curse of Dragon and Vorse Raider ${seat}`,
    );
    ok(
      make(false).act < 0,
      `not for a lone Vorse Raider at the cost of a Dragon ${seat}`,
    );
  }
  // Jowgen the Spiritualist: destroys all Special Summoned monsters when theirs are worth 1500 more than ours.
  {
    const make = (big) => {
      const { e, put, ctx } = board(CPU);
      const SS = 0x40000000;
      const j = put("Jowgen the Spiritualist", CPU, L.MZONE, { sequence: 0 });
      put("Gigantes", CPU, L.MZONE, { sequence: 1, summon_type: SS });
      put("Hitotsu-Me Giant", CPU, L.HAND);
      put("Ogre of the Black Shadow", CPU, L.HAND);
      put(big ? "Blue-Eyes White Dragon" : "Gigantes", YOU, L.MZONE, {
        sequence: 0,
        summon_type: SS,
      });
      if (big)
        put("Dark Magician", YOU, L.MZONE, { sequence: 1, summon_type: SS });
      return ctx(idle([j])).activation(j);
    };
    ok(
      make(true) >= 0,
      `Jowgen trades our Gigantes for their Blue-Eyes and Dark Magician ${seat}`,
    );
    ok(make(false) < 0, `not Gigantes for Gigantes ${seat}`);
  }
  // Centrifugal Field: up beside our face-up Fusion Monster, not on an empty field.
  {
    const make = (fusion) => {
      const { e, put, ctx } = board(CPU);
      const cf = put("Centrifugal Field", CPU, L.HAND);
      if (fusion) put("Darkfire Dragon", CPU, L.MZONE, { sequence: 0 });
      return ctx(idle([cf])).activation(cf);
    };
    ok(make(true) >= 0, `Centrifugal Field beside our Fusion Monster ${seat}`);
    ok(make(false) < 0, `no Centrifugal Field with no Fusion Monster ${seat}`);
  }
}
console.log(`test_cpudecks_dragons_dec14: ${checks} checks passed`);
