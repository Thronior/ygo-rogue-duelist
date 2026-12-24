// cpu-decks forum review Dec 24 (g4): CPU rules for the Ushio, Kurijada, Mayumi, Imori and Kaoruko Himekoji decks.
// Hand-built boards ask the CPU policy directly, both seats, each rule with a negative or control case.
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g4.test.mjs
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

const side = (seat, mine, theirs) => (seat ? [theirs, mine] : [mine, theirs]);

const CHAIN_END = 0x200;
const BATTLE = 8;
// Option value of option `k` of card `code` (aux.Stringid).
const option = (code, k) => String((BigInt(code) << 20n) + BigInt(k));

for (const seat of [0, 1]) {
  describe(`cpu-decks forum review Dec 24, g4 (seat ${seat})`, () => {
    it("Mayumi: Mooyan Curry burns them under our Simochi, waits for a Simochi to come", () => {
      const make = (simochi) => {
        const b = board(seat, { lp: side(seat, 7000, 8000) }),
          { put, me, e } = b;
        if (simochi === "up")
          put("Bad Reaction to Simochi", me, L.SZONE, { position: UP });
        if (simochi === "hand") put("Bad Reaction to Simochi", me, L.HAND);
        const curry = put("Mooyan Curry", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [curry] }));
        e.effect = { code: curry.code, player: me };
        const opts = [option(curry.code, 0), option(curry.code, 1)];
        return {
          score: ctx.activation(curry, false),
          pick: ctx.resourceOption(opts),
        };
      };
      const up = make("up");
      expect(up.score).toBeGreaterThan(0);
      expect(up.pick).toBe(1); // their 200 is damage
      expect(make("hand").score).toBeLessThan(0); // creator's note: only while Simochi is up
      const none = make(null);
      expect(none.score).toBeGreaterThan(0); // control: no Simochi in the deck, an ordinary heal
      expect(none.pick).toBe(0);
    });

    it("Mayumi: Rain of Mercy only while our Simochi is up", () => {
      const make = (up) => {
        const b = board(seat),
          { put, me } = b;
        if (up) put("Bad Reaction to Simochi", me, L.SZONE, { position: UP });
        const rain = put("Rain of Mercy", me, L.HAND);
        return b.ctx(idle(me, { activates: [rain] })).activation(rain, false);
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0);
    });

    it("Mayumi: Creature Swap gives away Cure Mermaid beside our Simochi", () => {
      const make = (up) => {
        const b = board(seat),
          { put, me, foe, e } = b;
        if (up) put("Bad Reaction to Simochi", me, L.SZONE, { position: UP });
        const mermaid = put("Cure Mermaid", me, L.MZONE, { sequence: 0 });
        const algae = put("Burning Algae", me, L.MZONE, {
          sequence: 1,
          position: DEF_UP,
        });
        put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        const swap = put("Creature Swap", me, L.HAND);
        const ctx = b.ctx({ type: M.SELECT_CARD, player: me, selects: [] });
        e.effect = { code: swap.code, player: me };
        return (
          ctx.targetScore("Creature Swap", mermaid, {}) -
          ctx.targetScore("Creature Swap", algae, {})
        );
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0); // control: the weaker Burning Algae is the usual gift
    });

    it("Ushio: Ante keeps Gate Guardian's pieces while the Guardian can still come", () => {
      const make = (hold) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Kuriboh", foe, L.HAND);
        for (const n of hold.hand) put(n, me, L.HAND);
        for (const n of hold.deck || []) put(n, me, L.DECK);
        const ante = put("Ante", me, L.HAND);
        return b.ctx(idle(me, { activates: [ante] })).activation(ante, false);
      };
      expect(make({ hand: ["Gate Guardian"] })).toBeGreaterThan(0);
      expect(
        make({ hand: ["Sanga of the Thunder"], deck: ["Gate Guardian"] }),
      ).toBeLessThan(0);
      expect(make({ hand: ["Sanga of the Thunder"] })).toBeGreaterThan(0); // control: no Guardian left
    });

    it("Ushio: Cross Counter, Continuous Destruction Punch and Prepare to Strike Back answer the right attacks", () => {
      const make = (cardName, attack, position = DEF_UP) => {
        const b = board(seat, { player: 1 - seat, phase: BATTLE }),
          { put, me, foe, e } = b;
        const card = put(cardName, me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        const wall = put("Ancient Dragon", me, L.MZONE, {
          sequence: 0,
          position,
          attack: 1400,
          defense: 1300,
        });
        const hitter = put("Celtic Guardian", foe, L.MZONE, {
          sequence: 0,
          attack,
        });
        e.attackCard = hitter;
        e.attackTarget = wall;
        return b.ctx(chainP(me, [card])).activation(card, true);
      };
      expect(make("Cross Counter", 1000)).toBeGreaterThan(0);
      expect(make("Continuous Destruction Punch", 1000)).toBeGreaterThan(0);
      expect(make("Continuous Destruction Punch", 1500)).toBeLessThan(0); // its DEF does not hold
      expect(make("Prepare to Strike Back", 1200)).toBeGreaterThan(0); // a right call wins, a wrong one is free
      expect(make("Prepare to Strike Back", 1500)).toBeLessThan(0); // a wrong call costs 200
      expect(make("Prepare to Strike Back", 1200, DOWN)).toBeLessThan(0); // it only sees face-up Defense monsters
    });

    it("Ushio: Meteorain before an attack that pierces a Defense monster", () => {
      const make = (position) => {
        const b = board(seat, { phase: 4 }),
          { put, me, foe } = b;
        const rain = put("Meteorain", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        put("Gate Guardian", me, L.MZONE, { sequence: 0, attack_count: 0 });
        put("Celtic Guardian", foe, L.MZONE, { sequence: 0, position });
        return b.ctx(idle(me, { activates: [rain] })).activation(rain, false);
      };
      expect(make(DEF_UP)).toBeGreaterThan(0);
      expect(make(1)).toBeLessThan(0); // control: an Attack Position monster takes the full damage anyway
    });

    it("Imori: Fuh-Rin-Ka-Zan is taken and picks the mode that takes the most", () => {
      const make = (theirs) => {
        const b = board(seat),
          { put, me, foe, e } = b;
        for (const [n, loc] of theirs)
          put(n, foe, loc, loc === L.SZONE ? { position: DOWN } : {});
        const frkz = put("Fuh-Rin-Ka-Zan", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        const ctx = b.ctx(idle(me, { activates: [frkz] }));
        e.effect = { code: frkz.code, player: me };
        return {
          score: ctx.activation(frkz, false),
          pick: ctx.resourceOption([
            option(frkz.code, 0),
            option(frkz.code, 1),
            option(frkz.code, 3),
          ]),
        };
      };
      const monsters = make([
        ["Dark Magician", L.MZONE],
        ["Summoned Skull", L.MZONE],
        ["Mirror Force", L.SZONE],
      ]);
      expect(monsters.score).toBeGreaterThan(0);
      expect(monsters.pick).toBe(0);
      expect(
        make([
          ["Kuriboh", L.MZONE],
          ["Mirror Force", L.SZONE],
          ["Magic Cylinder", L.SZONE],
          ["Sakuretsu Armor", L.SZONE],
        ]).pick,
      ).toBe(1);
    });

    it("Imori: Elemental Burst only when their field is worth more than our four Tributes", () => {
      const make = (strong) => {
        const b = board(seat),
          { put, me, foe } = b;
        ["Kabazauls", "Spear Dragon", "Masked Dragon", "Hydrogeddon"].forEach(
          (n, i) => put(n, me, L.MZONE, { sequence: i }),
        );
        if (strong) {
          put("Blue-Eyes White Dragon", foe, L.MZONE, { sequence: 0 });
          put("Summoned Skull", foe, L.MZONE, { sequence: 1 });
          put("Dark Magician", foe, L.MZONE, { sequence: 2 });
          put("Mirror Force", foe, L.SZONE, { position: DOWN });
          put("Magic Cylinder", foe, L.SZONE, { position: DOWN });
        } else put("Kuriboh", foe, L.MZONE, { sequence: 0 });
        const burst = put("Elemental Burst", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        return b.ctx(idle(me, { activates: [burst] })).activation(burst, false);
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0);
    });

    it("Kurijada: Sixth Sense at their End Phase with a safe Deck, Archfiend's Oath above the LP floor", () => {
      const sixth = (deck) => {
        const b = board(seat, {
            player: 1 - seat,
            phase: CHAIN_END,
            decks: side(seat, deck, 12),
          }),
          { put, me } = b;
        const card = put("Sixth Sense", me, L.SZONE, { position: DOWN });
        return b.ctx(chainP(me, [card])).activation(card, true);
      };
      expect(sixth(20)).toBeGreaterThan(0);
      expect(sixth(12)).toBeLessThan(0); // a 6 could leave too few cards
      const oath = (lp) => {
        const b = board(seat, {
            lp: side(seat, lp, 8000),
            decks: side(seat, 20, 12),
          }),
          { put, me } = b;
        const card = put("Archfiend's Oath", me, L.SZONE, { position: UP });
        return b.ctx(idle(me, { activates: [card] })).activation(card, false);
      };
      expect(oath(8000)).toBeGreaterThan(0);
      expect(oath(2500)).toBeLessThan(0);
    });

    it("Kurijada: searches and Mystic Tomato take Chaos Necromancer; Foolish Burial feeds it", () => {
      const b = board(seat),
        { put, me, e } = b;
      const necro = put("Chaos Necromancer", me, L.DECK);
      const sangan = put("Sangan", me, L.DECK);
      const ctx = b.ctx({ type: M.SELECT_CARD, player: me, selects: [] });
      for (const effect of [
        "Mystic Tomato",
        "Sangan",
        "Witch of the Black Forest",
      ])
        expect(ctx.targetScore(effect, necro, {})).toBeGreaterThan(
          ctx.targetScore(effect, sangan, {}),
        );
      const burial = (fed, decks = [30, 12]) => {
        const b2 = board(seat, { decks: side(seat, ...decks) }),
          { put: put2, me: me2 } = b2;
        if (fed)
          put2("Chaos Necromancer", me2, L.MZONE, { sequence: 0, attack: 0 });
        const fb = put2("Foolish Burial", me2, L.HAND);
        return b2.ctx(idle(me2, { activates: [fb] })).activation(fb, false);
      };
      expect(burial(true)).toBeGreaterThan(0);
      expect(burial(false)).toBeLessThan(0); // control: nothing gains from the GY
      expect(burial(true, [15, 25])).toBeLessThan(0); // their Deck outlasts ours: no mill
      expect(e).toBeTruthy();
    });

    it("Kaoruko: Relieve Monster swaps the attacked monster for a Level 4 wall", () => {
      const make = (target, inHand) => {
        const b = board(seat, { player: 1 - seat, phase: BATTLE }),
          { put, me, foe, e } = b;
        const relieve = put("Relieve Monster", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        const mon = put(target, me, L.MZONE, { sequence: 0 });
        const hitter = put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        put(inHand, me, L.HAND);
        e.attackCard = hitter;
        e.attackTarget = mon;
        const ctx = b.ctx(chainP(me, [relieve]));
        return {
          score: ctx.activation(relieve, true),
          target: ctx.targetScore("Relieve Monster", mon, {}),
        };
      };
      const ready = make("Rose Witch", "Big Shield Gardna");
      expect(ready.score).toBeGreaterThan(0);
      expect(ready.target).toBeGreaterThan(0);
      expect(make("Rose Witch", "Gigantic Cephalotus").score).toBeLessThan(0); // no DEF holds 2500
      expect(make("Lord Poison", "Big Shield Gardna").score).toBeLessThan(0); // it revives a Plant when destroyed
    });

    it("Archfiend's Oath names Chaos Necromancer, else the most copies in our Deck", () => {
      const b = board(seat, { decks: side(seat, 0, 0) }),
        { put, me, e } = b;
      put("Sangan", me, L.DECK);
      put("Needle Worm", me, L.DECK);
      put("Needle Worm", me, L.DECK);
      const allowed = ["Sangan", "Needle Worm", "Chaos Necromancer"].map(
        (n) => ({ code: id(n), response: { card: id(n) } }),
      );
      e.choices = () => allowed;
      expect(e.ownDeckNamePick({}, me, "Chaos Necromancer").card).toBe(
        id("Needle Worm"),
      );
      put("Chaos Necromancer", me, L.DECK);
      expect(e.ownDeckNamePick({}, me, "Chaos Necromancer").card).toBe(
        id("Chaos Necromancer"),
      );
    });
    it("Mayumi: Burning Algae is discarded only under our Simochi", () => {
      const make = (up) => {
        const b = board(seat),
          { put, me } = b;
        if (up) put("Bad Reaction to Simochi", me, L.SZONE, { position: UP });
        const algae = put("Burning Algae", me, L.HAND);
        const mars = put("Mask of Darkness", me, L.HAND);
        const ctx = b.ctx(idle(me));
        return ctx.handLoss(algae) - ctx.handLoss(mars);
      };
      expect(make(true)).toBeLessThan(0);
      expect(make(false)).toBeGreaterThan(0); // it would give them 1000 LP
      const b = board(seat),
        { put, me } = b;
      const curry = put("Mooyan Curry", me, L.HAND),
        rain = put("Rain of Mercy", me, L.HAND),
        mermaid = put("Cure Mermaid", me, L.HAND),
        ctx = b.ctx(idle(me));
      expect(ctx.handLoss(curry)).toBeLessThan(ctx.handLoss(mermaid)); // a held Curry goes before a monster
      expect(ctx.handLoss(rain)).toBeLessThan(ctx.handLoss(mermaid));
    });

    it("Mayumi: no Cure Mermaid gift while Simochi is only in the hand", () => {
      const b = board(seat),
        { put, me, foe, e } = b;
      put("Bad Reaction to Simochi", me, L.HAND);
      const mermaid = put("Cure Mermaid", me, L.MZONE, { sequence: 0 });
      const algae = put("Burning Algae", me, L.MZONE, {
        sequence: 1,
        position: DEF_UP,
      });
      put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
      const swap = put("Creature Swap", me, L.HAND);
      const ctx = b.ctx({ type: M.SELECT_CARD, player: me, selects: [] });
      e.effect = { code: swap.code, player: me };
      expect(ctx.targetScore("Creature Swap", mermaid, {})).toBeLessThan(
        ctx.targetScore("Creature Swap", algae, {}),
      );
    });
  });
}
