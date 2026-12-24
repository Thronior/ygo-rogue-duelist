// cpu-decks forum review Dec 24 (group g10): CPU rules for Xaddgx's Dinosaur Extinction Event, Knights of Jackal, Gadgets,
// Roboyarou & Robolady and Rare Fish decks. Hand-built boards ask the CPU policy directly; each rule for both seats with a
// negative and a control case. Code carries "cpu-decks forum review Dec 24 (g10".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g10.test.mjs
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
const ATK_UP = 1;

for (const seat of [0, 1]) {
  describe(`cpu-decks forum Dec 24 g10 (seat ${seat})`, () => {
    it("Jurassic World is activated for the Dinosaurs in hand", () => {
      const make = (theirDinos) => {
        const b = board(seat),
          { put, me, foe } = b;
        const world = put("Jurassic World", me, L.HAND);
        put("Giant Rex", me, L.HAND);
        for (let i = 0; i < theirDinos; i++)
          put("Two-Headed King Rex", foe, L.MZONE, { sequence: i });
        return b.ctx(idle(me, { activates: [world] })).activation(world);
      };
      expect(make(0)).toBeGreaterThan(0);
      expect(make(2)).toBeLessThan(0); // control: it would help their two Dinosaurs more
    });

    it("Destroyersaurus fetches Jurassic World only when none is in hand or face-up", () => {
      const make = (inHand, gigantes) => {
        const b = board(seat),
          { put, me } = b;
        const saur = put("Destroyersaurus", me, L.HAND);
        if (inHand) put("Jurassic World", me, L.HAND);
        if (gigantes) put("Gigantes", me, L.HAND);
        return b.ctx(idle(me, { activates: [saur] })).activation(saur);
      };
      expect(make(false, false)).toBeGreaterThan(0);
      expect(make(true, false)).toBeLessThan(0);
      expect(make(true, true)).toBeGreaterThan(0); // feeds Gigantes an EARTH monster in the GY
    });

    it("Inferno Tempest is activated when it is offered", () => {
      const b = board(seat, { player: 1 - seat, phase: 8 }),
        { put, me } = b;
      const tempest = put("Inferno Tempest", me, L.SZONE, {
        sequence: 0,
        position: DOWN,
      });
      const ctx = b.ctx(chainP(me, [tempest]));
      expect(ctx.activation(tempest, true)).toBeGreaterThan(0);
      expect(ctx.activation(tempest, false)).toBeLessThan(0);
    });

    it("Return from the Different Dimension keeps a banished Giant Rex in their End Phase at low LP", () => {
      const make = (lp, rex = true) => {
        const b = board(seat, {
            player: 1 - seat,
            phase: 0x200,
            lp: side(seat, lp, 8000),
          }),
          { put, me } = b;
        const rfdd = put("Return from the Different Dimension", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        put(rex ? "Giant Rex" : "Kuriboh", me, L.REMOVED, { position: UP });
        return b.ctx(chainP(me, [rfdd])).activation(rfdd, true);
      };
      expect(make(3000)).toBeGreaterThan(0);
      expect(make(8000)).toBeLessThan(0); // control: half of 8000 is too much
      expect(make(3000, false)).toBeLessThan(0); // a banished Kuriboh is not worth it
    });

    it("Foolish Burial sends Giant Rex for the Gigantes in hand", () => {
      const make = (gigantes) => {
        const b = board(seat),
          { put, me } = b;
        const burial = put("Foolish Burial", me, L.HAND);
        const rex = put("Giant Rex", me, L.DECK);
        const other = put("Hydrogeddon", me, L.DECK);
        if (gigantes) put("Gigantes", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [burial] }));
        return {
          score: ctx.activation(burial),
          rex: ctx.targetScore("Foolish Burial", rex, { cands: [rex, other] }),
          other: ctx.targetScore("Foolish Burial", other, {
            cands: [rex, other],
          }),
        };
      };
      const ready = make(true);
      expect(ready.score).toBeGreaterThan(0);
      expect(ready.rex).toBeGreaterThan(ready.other);
      expect(make(false).score).toBeLessThan(0); // control: no Gigantes
    });

    it("Giant Rex is discarded first while Gigantes waits in hand", () => {
      const make = (gigantes) => {
        const b = board(seat),
          { put, me } = b;
        const rex = put("Giant Rex", me, L.HAND);
        const other = put("Hydrogeddon", me, L.HAND);
        if (gigantes) put("Gigantes", me, L.HAND);
        const ctx = b.ctx(idle(me));
        return ctx.handLoss(rex) < ctx.handLoss(other);
      };
      expect(make(true)).toBe(true);
      expect(make(false)).toBe(false); // control
    });

    it("Perfect Machine King forecasts 500 ATK per other Machine (Gren Maju Da Eiza too)", () => {
      const b = board(seat),
        { put, me, foe } = b;
      const gren = put("Gren Maju Da Eiza", me, L.HAND);
      const king = put("Perfect Machine King", me, L.HAND);
      for (let i = 0; i < 3; i++)
        put("Kuriboh", me, L.REMOVED, { position: UP });
      put("Green Gadget", me, L.MZONE, { sequence: 0 });
      put("Red Gadget", foe, L.MZONE, { sequence: 0 });
      const ctx = b.ctx(idle(me));
      expect(ctx.projectedAttack(gren)).toBe(1200); // already forecast (questionStat): kept as a check
      expect(ctx.projectedAttack(king)).toBe(2700 + 1000);
    });

    it("Mystic Probe answers their Continuous Spell, never ours", () => {
      const make = (theirs) => {
        const b = board(seat, { player: theirs ? 1 - seat : seat }),
          { put, me, foe, e } = b;
        const probe = put("Mystic Probe", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        const owner = theirs ? foe : me;
        const spell = put("Messenger of Peace", owner, L.SZONE, {
          sequence: 1,
          position: UP,
        });
        e.activeChain = [link(spell, owner)];
        return b.ctx(chainP(me, [probe])).activation(probe, true);
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0);
    });

    it("Mystical Knight of Jackal returns its victim unless it is a Flip monster", () => {
      const make = (victim) => {
        const b = board(seat, { phase: 8 }),
          { put, me, foe, e } = b;
        const knight = put("Mystical Knight of Jackal", me, L.MZONE, {
          sequence: 0,
        });
        e.attackCard = knight;
        e.attackTarget = put(victim, foe, L.GRAVE);
        return b.ctx(chainP(me, [knight])).activation(knight, true);
      };
      expect(make("Celtic Guardian")).toBeGreaterThan(0);
      expect(make("Man-Eater Bug")).toBeLessThan(0);
    });

    it("Ghost Knight of Jackal takes the monster it destroyed while a zone is free", () => {
      const make = (fill) => {
        const b = board(seat, { phase: 8 }),
          { put, me } = b;
        const knight = put("Ghost Knight of Jackal", me, L.MZONE, {
          sequence: 0,
        });
        for (let i = 1; i <= fill; i++)
          put("Kuriboh", me, L.MZONE, { sequence: i });
        return b.ctx(chainP(me, [knight])).activation(knight, true);
      };
      expect(make(0)).toBeGreaterThan(0);
      expect(make(4)).toBeLessThan(0); // control: no zone for it
    });

    it("Invader of the Throne flips for a stronger monster, Spear Cretin never flips", () => {
      const make = (theirAtk) => {
        const b = board(seat),
          { put, me, foe } = b;
        const invader = put("Invader of the Throne", me, L.MZONE, {
          sequence: 0,
          position: DOWN,
        });
        put("Celtic Guardian", foe, L.MZONE, { sequence: 0, attack: theirAtk });
        const cretin = put("Spear Cretin", me, L.MZONE, {
          sequence: 1,
          position: DOWN,
        });
        const ctx = b.ctx(idle(me, { pos_changes: [invader, cretin] }));
        return {
          invader: ctx.flipUseful("Invader of the Throne", invader),
          cretin: ctx.flipUseful("Spear Cretin", cretin),
          set: ctx.preferSet(put("Invader of the Throne", me, L.HAND)),
        };
      };
      expect(make(1900).invader).toBe(true);
      expect(make(1000).invader).toBe(false); // control: theirs is weaker
      expect(make(1900).cretin).toBe(false);
      expect(make(1900).set).toBe(true);
    });

    it("the Gadgets are Normal Summoned face-up", () => {
      const b = board(seat),
        { put, me } = b;
      const ctx = b.ctx(idle(me));
      expect(ctx.preferSet(put("Green Gadget", me, L.HAND))).toBe(false);
    });

    it("Stronghold the Moving Fortress blocks a weak direct attack and waits for three Gadgets", () => {
      const direct = (attack) => {
        const b = board(seat, { player: 1 - seat, phase: 8 }),
          { put, me, foe, e } = b;
        const fort = put("Stronghold the Moving Fortress", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        e.attackCard = put("Celtic Guardian", foe, L.MZONE, {
          sequence: 0,
          attack,
        });
        e.attackTarget = null;
        return b.ctx(chainP(me, [fort])).activation(fort, true);
      };
      expect(direct(1800)).toBeGreaterThan(0);
      expect(direct(2400)).toBeLessThan(0); // control: 2400 beats its 2000 DEF and is not lethal
      const ownTurn = (gadgets) => {
        const b = board(seat),
          { put, me } = b;
        const fort = put("Stronghold the Moving Fortress", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        ["Green Gadget", "Red Gadget", "Yellow Gadget"]
          .slice(0, gadgets)
          .forEach((n, i) => put(n, me, L.MZONE, { sequence: i }));
        return b.ctx(idle(me, { activates: [fort] })).activation(fort);
      };
      expect(ownTurn(3)).toBeGreaterThan(0);
      expect(ownTurn(2)).toBeLessThan(0);
    });

    it("Perfect Machine King is summoned in Attack Position beside Limiter Removal", () => {
      const make = (limiter) => {
        const b = board(seat),
          { put, me } = b;
        if (limiter) put("Limiter Removal", me, L.HAND);
        const king = put("Perfect Machine King", me, L.HAND);
        return b.ctx(idle(me)).position("Perfect Machine King", king);
      };
      expect(make(true)).toBe(true);
      expect(make(false)).not.toBe(true);
    });

    it("Super Roboyarou and Super Robolady swap only in Main Phase 1 for the matching board", () => {
      const make = (fusion, theirs, phase = 4) => {
        const b = board(seat, { phase }),
          { put, me, foe } = b;
        const robo = put(fusion, me, L.MZONE, { sequence: 0 });
        put("Super Roboyarou", me, L.EXTRA);
        put("Super Robolady", me, L.EXTRA);
        if (theirs) put("Celtic Guardian", foe, L.MZONE, { sequence: 0 });
        return b.ctx(idle(me, { activates: [robo] })).activation(robo);
      };
      expect(make("Super Roboyarou", false)).toBeGreaterThan(0);
      expect(make("Super Roboyarou", true)).toBeLessThan(0);
      expect(make("Super Robolady", true)).toBeGreaterThan(0);
      expect(make("Super Robolady", true, 0x100)).toBeLessThan(0); // control: Main Phase 2
    });

    it("Polymerization counts the Robo Fusions' +1000 battle ATK", () => {
      const make = (theirAtk) => {
        const b = board(seat),
          { put, me, foe } = b;
        const poly = put("Polymerization", me, L.HAND);
        put("Roboyarou", me, L.HAND);
        put("Robolady", me, L.HAND);
        put("Super Roboyarou", me, L.EXTRA);
        put("Super Robolady", me, L.EXTRA);
        put("Celtic Guardian", foe, L.MZONE, { sequence: 0, attack: theirAtk });
        return b.ctx(idle(me, { activates: [poly] })).activation(poly);
      };
      expect(make(1800)).toBeGreaterThan(0); // 2200 in battle beats 1800
      expect(make(2400)).toBeLessThan(0); // control: still too weak
    });

    it("Disappear banishes the GY card their chain link targets", () => {
      const make = (anubis, targeted = true) => {
        const b = board(seat, { player: 1 - seat }),
          { put, me, foe, e } = b;
        const gone = put("Disappear", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        const dm = put("Dark Magician", foe, L.GRAVE);
        const other = put("Kuriboh", foe, L.GRAVE);
        const reborn = put("Monster Reborn", foe, L.SZONE, {
          sequence: 0,
          position: UP,
        });
        if (anubis) put("The End of Anubis", foe, L.MZONE, { sequence: 0 });
        e.activeChain = [link(reborn, foe, targeted ? [at(dm)] : [])];
        const ctx = b.ctx(chainP(me, [gone]));
        return {
          score: ctx.activation(gone, true),
          pick:
            ctx.targetScore("Disappear", dm, { cands: [dm, other] }) >
            ctx.targetScore("Disappear", other, { cands: [dm, other] }),
        };
      };
      expect(make(false).score).toBeGreaterThan(0);
      expect(make(false).pick).toBe(true);
      expect(make(true).score).toBeLessThan(0); // The End of Anubis negates it
      expect(make(false, false).score).toBeLessThan(0); // control: nothing in their GY is targeted
    });
  });
}
