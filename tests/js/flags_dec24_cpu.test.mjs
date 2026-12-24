// Review Dec 24 (sub-agent "cpu"): CPU misplays from the flags after 0.2.67 (items 32-36 of review-dec24.md). Hand-built
// boards ask the CPU policy directly, each fix with a control case. Code carries "Dec 24".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/flags_dec24_cpu.test.mjs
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

for (const seat of [0, 1]) {
  describe(`review Dec 24 CPU (seat ${seat})`, () => {
    it("a759a09e: Skull Dice needs a roll of 4 or less to save our monster", () => {
      const make = (attack) => {
        const b = board(seat, { player: 1 - seat, phase: 8 }),
          { put, me, foe, e } = b;
        const dice = put("Skull Dice", me, L.SZONE, { sequence: 0 });
        const titan = put("Dark Titan of Terror", me, L.MZONE, {
          sequence: 0,
          position: DOWN,
        });
        const atk = put("Amazoness Swords Woman", foe, L.MZONE, {
          sequence: 0,
          attack,
        });
        e.attackCard = atk;
        e.attackTarget = titan;
        e.inDamageStep = true;
        return b.ctx(chainP(me, [dice])).activation(dice, true);
      };
      expect(make(1700)).toBeLessThan(0); // only a 6 saves the 1100 DEF Titan
      expect(make(1400)).toBeGreaterThanOrEqual(80); // control: a 3 or more saves it
      expect(make(1000)).toBeLessThan(0); // already safe: no die needed
    });

    if (seat === 1)
      it("8a14a38a: Man-Eater Bug is not flipped when Boss Monster guards their only monster", () => {
        const make = (relic) => {
          const b = board(seat, {
              relics: side(seat, [], relic ? ["boss_monster"] : []),
            }),
            { put, me, foe } = b;
          const bug = put("Man-Eater Bug", me, L.MZONE, {
            sequence: 0,
            position: DOWN,
          });
          put("Crawling Dragon", me, L.MZONE, { sequence: 1 });
          put("Buster Blader", foe, L.MZONE, { sequence: 0 });
          return b
            .ctx(idle(me, { pos_changes: [bug] }))
            .flipUseful("Man-Eater Bug", bug);
        };
        expect(make(true)).toBe(false);
        expect(make(false)).toBe(true); // control: no Boss Monster
      });

    it("68e8f0d9: Jirai Gumo attacks when we deck out first within 6 turns", () => {
      const make = (decks) => {
        const b = board(seat, {
            lp: side(seat, 12000, 2950),
            decks: side(seat, decks[0], decks[1]),
          }),
          { put, me, foe } = b;
        const gumo = put("Jirai Gumo", me, L.MZONE, {
          sequence: 0,
          attack_count: 0,
        });
        const alpha = put("Alpha The Magnet Warrior", foe, L.MZONE, {
          sequence: 0,
          attack: 1700,
        });
        return b.ctx(idle(me)).attackScore(gumo, alpha, { dmg: 500 });
      };
      expect(make([5, 12])).toBeGreaterThan(VETO);
      expect(make([12, 12])).toBeLessThan(VETO); // control: no deck-out race
    });

    it("4d1c9246: Graceful Charity is played with spare copies of Exodia pieces", () => {
      const make = (spares) => {
        const b = board(seat),
          { put, me } = b;
        const names = [
          "Right Arm of the Forbidden One",
          "Right Leg of the Forbidden One",
          "Left Leg of the Forbidden One",
        ];
        const pieces = [];
        for (const n of names) {
          pieces.push(put(n, me, L.HAND));
          if (spares) pieces.push(put(n, me, L.HAND));
        }
        const gc = put("Graceful Charity", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [gc] }));
        return {
          score: ctx.activation(gc, false),
          loss: pieces.map((x) => ctx.handLoss(x)),
        };
      };
      const withSpares = make(true);
      expect(withSpares.score).toBeGreaterThan(0);
      expect(withSpares.loss[0]).toBeGreaterThan(50000); // the first copy is kept
      expect(withSpares.loss[1]).toBeLessThan(1000); // the second copy is a spare
      expect(make(false).score).toBeLessThan(0); // control: no spare pieces
    });
  });
}
