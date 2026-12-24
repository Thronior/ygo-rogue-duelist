// cpu-decks forum review Dec 24 (g6): CPU rules for UberTrainer3000's Johnny Gale, Blue, Bob McGuire, Shougo Aoyama,
// Shotaro Akaboshi, Warashibe and Kekeru Goyu decks. Hand-built boards ask the CPU policy directly; each rule in both
// seats, with a negative or control case. Code carries "cpu-decks forum review Dec 24 (g6".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g6.test.mjs
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "../../android/web/src/engine/duel.js";
import { smartContext } from "../../android/web/src/ai/smart_policy.js";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const json = (p) =>
  JSON.parse(
    fs.readFileSync(path.join(ROOT, p), "utf8").replace(/^\uFEFF/, ""),
  );
const meta = json("android/web/public/content.json"),
  data = json("android/web/public/engine-data.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])];
const id = (n) => {
  const c = allCards.find((c) => c.name === n);
  if (!c) throw Error("no card " + n);
  return c.id;
};
const DEF_UP = 4,
  DOWN = 8,
  UP = 5;

function board(
  seat,
  {
    turn = 5,
    phase = 4,
    lp = [8000, 8000],
    player = seat,
    relics = [[], []],
    stats = [[], []],
    decks = [12, 12],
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
    aiModifiers: { activeRelics: relics, statRelics: stats, firstPlayer: 0 },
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
  for (const s of [0, 1])
    for (let i = 0; i < decks[s]; i++) put("Kuriboh", s, L.DECK);
  return {
    e,
    put,
    me: seat,
    foe: 1 - seat,
    ctx: (prompt) => smartContext(e, seat, L, prompt),
  };
}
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
  to_ep: true,
  ...more,
});
const chainP = (seat, cards) => ({
  type: M.SELECT_CHAIN,
  player: seat,
  selects: cards,
});
const link = (c, player, targets = []) => ({
  code: c.code,
  player,
  location: c.location,
  sequence: c.sequence,
  targets,
});
const at = (c) => ({
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});

const side = (seat, mine, theirs) => (seat ? [theirs, mine] : [mine, theirs]);
const VETO = -1000;
const END_PHASE = 0x200,
  MAIN2 = 0x100;

for (const seat of [0, 1]) {
  describe(`cpu-decks forum review Dec 24, g6 (seat ${seat})`, () => {
    it("Restructer Revolution waits for 3 cards in their hand", () => {
      const make = (cards) => {
        const b = board(seat),
          { put, me, foe } = b;
        const card = put("Restructer Revolution", me, L.HAND);
        for (let i = 0; i < cards; i++) put("Kuriboh", foe, L.HAND);
        return b.ctx(idle(me, { activates: [card] })).activation(card);
      };
      expect(make(3)).toBeGreaterThan(0);
      expect(make(1)).toBeLessThan(0); // control: 200 damage only
    });

    it("Raimei burns like the other simple burn Spells", () => {
      const b = board(seat),
        { put, me } = b;
      const card = put("Raimei", me, L.HAND);
      expect(
        b.ctx(idle(me, { activates: [card] })).activation(card),
      ).toBeGreaterThan(0);
    });

    it("D.D. Dynamite waits for 1200 damage unless it wins", () => {
      const make = (banished, lp = 8000) => {
        const b = board(seat, { player: 1 - seat, lp: side(seat, 8000, lp) }),
          { put, me, foe } = b;
        const card = put("D.D. Dynamite", me, L.SZONE, { position: DOWN });
        for (let i = 0; i < banished; i++) put("Kuriboh", foe, L.REMOVED);
        return b.ctx(chainP(me, [card])).activation(card, true);
      };
      expect(make(4)).toBeGreaterThan(0);
      expect(make(1)).toBeLessThan(0); // control: 300 damage
      expect(make(1, 300)).toBeGreaterThan(0); // 300 wins
    });

    it("Inferno Fire Blast in Main Phase 1 only when Red-Eyes has no battle", () => {
      const make = (foeName, phase = 4) => {
        const b = board(seat, { phase }),
          { put, me, foe } = b;
        put("Red-Eyes Black Dragon", me, L.MZONE, { sequence: 0 });
        if (foeName) put(foeName, foe, L.MZONE, { sequence: 0 });
        const card = put("Inferno Fire Blast", me, L.HAND);
        return b.ctx(idle(me, { activates: [card] })).activation(card);
      };
      expect(make("Gemini Elf")).toBeLessThan(0); // 2400 beats it: attack
      expect(make("Blue-Eyes White Dragon")).toBeGreaterThan(0); // no battle
      expect(make("Gemini Elf", MAIN2)).toBeGreaterThan(0); // did not attack
    });

    it("Black Dragon's Chick goes for a Red-Eyes Black Dragon in hand", () => {
      const make = (red) => {
        const b = board(seat),
          { put, me } = b;
        const chick = put("Black Dragon's Chick", me, L.MZONE, {
          sequence: 0,
          position: UP,
        });
        if (red) put("Red-Eyes Black Dragon", me, L.HAND);
        return b.ctx(idle(me, { activates: [chick] })).activation(chick);
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0);
    });

    it("Swords of Concealing Light needs a face-up monster of theirs", () => {
      const make = (position) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Summoned Skull", foe, L.MZONE, { sequence: 0, position });
        const card = put("Swords of Concealing Light", me, L.HAND);
        return b.ctx(idle(me, { activates: [card] })).activation(card);
      };
      expect(make(1)).toBeGreaterThan(0);
      expect(make(DOWN)).toBeLessThan(0); // already face-down
    });

    it("Dark Snake Syndrome only with a clear Life Point lead", () => {
      const make = (lp) => {
        const b = board(seat, { lp: side(seat, lp, 4000) }),
          { put, me } = b;
        const card = put("Dark Snake Syndrome", me, L.HAND);
        return b.ctx(idle(me, { activates: [card] })).activation(card);
      };
      expect(make(8000)).toBeGreaterThan(0);
      expect(make(4000)).toBeLessThan(0);
    });

    it("Solomon's Lawbook keeps our Swords of Concealing Light a turn longer", () => {
      const make = (swords) => {
        const b = board(seat, { player: 1 - seat, phase: END_PHASE }),
          { put, me } = b;
        if (swords)
          put("Swords of Concealing Light", me, L.SZONE, {
            sequence: 1,
            position: UP,
          });
        const card = put("Solomon's Lawbook", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        return b.ctx(chainP(me, [card])).activation(card, true);
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0);
    });

    it("Pyro Clock of Destiny moves our Final Countdown, never theirs", () => {
      const b = board(seat),
        { put, me, foe } = b;
      const card = put("Pyro Clock of Destiny", me, L.SZONE, {
        position: DOWN,
      });
      const before = b.ctx(chainP(me, [card])).activation(card, true);
      const ours = put("Final Countdown", me, L.GRAVE);
      const theirs = put("Final Countdown", foe, L.GRAVE);
      const ctx = b.ctx(chainP(me, [card]));
      expect(before).toBeLessThan(0); // nothing of ours to move
      expect(ctx.activation(card, true)).toBeGreaterThan(0);
      expect(ctx.targetScore("Pyro Clock of Destiny", ours)).toBeGreaterThan(
        ctx.targetScore("Pyro Clock of Destiny", theirs),
      );
    });

    it("Armed Dragon LV7 sends the monster that destroys the most", () => {
      const make = (foeAtk) => {
        const b = board(seat),
          { put, me, foe } = b;
        const lv7 = put("Armed Dragon LV7", me, L.MZONE, {
          sequence: 0,
          position: UP,
        });
        const small = put("Kuriboh", me, L.HAND);
        const big = put("Summoned Skull", me, L.HAND);
        put("Gemini Elf", foe, L.MZONE, { sequence: 0, attack: foeAtk });
        put("Vorse Raider", foe, L.MZONE, { sequence: 1, attack: foeAtk });
        const ctx = b.ctx(idle(me, { activates: [lv7] }));
        return {
          score: ctx.activation(lv7),
          big: ctx.targetScore("Armed Dragon LV7", big),
          small: ctx.targetScore("Armed Dragon LV7", small),
        };
      };
      const hit = make(1900);
      expect(hit.score).toBeGreaterThan(0);
      expect(hit.big).toBeGreaterThan(hit.small);
      expect(make(2600).score).toBeLessThan(0); // control: nothing within 2500
    });

    it("Ocean Dragon Lord - Neo-Daedalus wipes only when they lose more", () => {
      const make = (theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Umi", me, L.SZONE, { sequence: 5, position: UP });
        const lord = put("Ocean Dragon Lord - Neo-Daedalus", me, L.MZONE, {
          sequence: 0,
          position: UP,
        });
        for (let i = 0; i < theirs; i++)
          put("Summoned Skull", foe, L.MZONE, { sequence: i });
        return b.ctx(idle(me, { activates: [lord] })).activation(lord);
      };
      expect(make(3)).toBeGreaterThan(0);
      expect(make(0)).toBeLessThan(0);
    });

    it("Inferno Hammer turns a non-Flip monster face-down", () => {
      const b = board(seat),
        { put, me, foe } = b;
      put("Inferno Hammer", me, L.MZONE, { sequence: 0 });
      const flip = put("Man-Eater Bug", foe, L.MZONE, {
        sequence: 0,
        position: UP,
      });
      const plain = put("Celtic Guardian", foe, L.MZONE, {
        sequence: 1,
        position: UP,
      });
      const ctx = b.ctx(chainP(me, []));
      expect(ctx.targetScore("Inferno Hammer", plain)).toBeGreaterThan(
        ctx.targetScore("Inferno Hammer", flip),
      );
    });

    it("Manticore of Darkness pays with the other Manticore while Card of Safe Return draws", () => {
      const make = (safeReturn, drawsUsed = 0) => {
        const b = board(seat, { phase: END_PHASE, decks: [20, 20] }),
          { put, me, e } = b;
        if (safeReturn) {
          const card = put("Card of Safe Return", me, L.SZONE, {
            sequence: 0,
            position: UP,
          });
          e.activationCounts = new Map([
            [`${e.turn}:${me}:${card.code}`, drawsUsed],
          ]);
        }
        const field = put("Manticore of Darkness", me, L.MZONE, {
          sequence: 0,
          position: UP,
        });
        const gy = put("Manticore of Darkness", me, L.GRAVE);
        const ctx = b.ctx(chainP(me, [gy]));
        return {
          score: ctx.activation(gy, true),
          pay: ctx.targetScore("Manticore of Darkness", field),
        };
      };
      expect(make(true).score).toBeGreaterThan(0);
      expect(make(true).pay).toBeGreaterThan(0);
      expect(make(false).score).toBeLessThan(0); // control: no draw, no loop
      expect(make(true, 3).pay).toBeLessThan(0); // its 3 draws this turn are spent
    });

    it("Black Dragon's Chick is Summoned face-up beside a Red-Eyes Black Dragon", () => {
      const make = (red) => {
        const b = board(seat),
          { put, me } = b;
        const chick = put("Black Dragon's Chick", me, L.HAND);
        if (red) put("Red-Eyes Black Dragon", me, L.HAND);
        return b
          .ctx(idle(me, { summons: [chick], monster_sets: [chick] }))
          .summonUtility(chick);
      };
      expect(make(true)).toBe(true);
      expect(make(false)).toBe(false); // control: nothing to send it for
    });
  });
}
