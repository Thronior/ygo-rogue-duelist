// cpu-decks forum review Dec 24 (group g2: UberTrainer3000's Ocean, Forest, Mountain, Desert, Meadow and Labyrinth Mage
// and Duel Master K decks). Hand-built boards ask the CPU policy directly: each new rule for both seats, with a negative
// case and a control case. Code carries "cpu-decks forum review Dec 24 (g2".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g2.test.mjs
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L, I } from "../../android/web/src/engine/duel.js";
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
// EDOPro positions and phases.
const DEF_UP = 4,
  DOWN = 8;
const MAIN1 = 0x4,
  BATTLE_STEP = 0x8,
  END_PHASE = 0x200;

function board(
  seat,
  {
    turn = 5,
    phase = MAIN1,
    lp = [8000, 8000],
    player = seat,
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
    aiModifiers: {
      activeRelics: [[], []],
      statRelics: [[], []],
      firstPlayer: 0,
    },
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

for (const seat of [0, 1]) {
  describe(`cpu-decks forum review Dec 24, g2 (seat ${seat})`, () => {
    it("Desert Sunlight turns our losing Attack Position monster to Defense at their attack", () => {
      const make = (attack, player = 1 - seat) => {
        const b = board(seat, { player, phase: BATTLE_STEP }),
          { put, me, foe, e } = b;
        const sun = put("Desert Sunlight", me, L.SZONE, { sequence: 0 });
        const ours = put("Giant Soldier of Stone", me, L.MZONE, {
          sequence: 0,
        });
        const theirs = put("Vorse Raider", foe, L.MZONE, {
          sequence: 0,
          attack,
        });
        e.attackCard = theirs;
        e.attackTarget = ours;
        return b.ctx(chainP(me, [sun])).activation(sun, true);
      };
      expect(make(1900)).toBeGreaterThanOrEqual(80); // 2000 DEF holds against 1900
      expect(make(1200)).toBeLessThan(0); // control: our 1300 ATK wins anyway
      expect(make(1900, seat)).toBeLessThan(0); // negative: not on our own turn
    });

    it("Judgment of the Desert is flipped at their End Phase while they have a Set monster", () => {
      const make = (theirSet, ourSet = false) => {
        const b = board(seat, { player: 1 - seat, phase: END_PHASE }),
          { put, me, foe } = b;
        const judgment = put("Judgment of the Desert", me, L.SZONE, {
          sequence: 0,
        });
        put("Vorse Raider", foe, L.MZONE, {
          sequence: 0,
          position: theirSet ? DOWN : 1,
        });
        if (ourSet)
          put("Flying Kamakiri #1", me, L.MZONE, {
            sequence: 0,
            position: DOWN,
          });
        return b.ctx(chainP(me, [judgment])).activation(judgment, true);
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0); // control: nothing of theirs is Set
      expect(make(true, true)).toBeLessThan(0); // negative: it would lock our Set monster too
    });

    it("Ray of Hope keeps 2 LIGHT monsters for Soul of Purity and Light, or saves a short Deck", () => {
      const make = (lights, deck = 12) => {
        const b = board(seat, {
            player: 1 - seat,
            phase: END_PHASE,
            decks: seat ? [12, deck] : [deck, 12],
          }),
          { put, me } = b;
        const ray = put("Ray of Hope", me, L.SZONE, { sequence: 0 });
        for (let i = 0; i < lights; i++) put("Hoshiningen", me, L.GRAVE);
        return b.ctx(chainP(me, [ray])).activation(ray, true);
      };
      expect(make(4)).toBeGreaterThan(0);
      expect(make(2)).toBeLessThan(0); // control: Soul still needs those two
      expect(make(2, 3)).toBeGreaterThan(0); // a 3-card Deck takes them back
    });

    it("Hidden Soldiers Special Summons a Level 4 or lower DARK monster at their summon", () => {
      const make = (inHand) => {
        const b = board(seat, { player: 1 - seat }),
          { put, me, foe } = b;
        const soldiers = put("Hidden Soldiers", me, L.SZONE, { sequence: 0 });
        put(inHand, me, L.HAND);
        put("Vorse Raider", foe, L.MZONE, { sequence: 0 });
        return b.ctx(chainP(me, [soldiers])).activation(soldiers, true);
      };
      expect(make("Witch's Apprentice")).toBeGreaterThan(0);
      expect(make("Dark Magician")).toBeLessThan(0); // control: Level 7
      expect(make("Shining Angel")).toBeLessThan(0); // negative: LIGHT
    });

    it("Garuda the Wind Spirit switches the monster it opens for a kill", () => {
      const make = (theirs, position = 1) => {
        const b = board(seat, { player: 1 - seat, phase: END_PHASE }),
          { put, me, foe } = b;
        const garuda = put("Garuda the Wind Spirit", me, L.MZONE, {
          sequence: 0,
        });
        const target = put(theirs, foe, L.MZONE, { sequence: 0, position });
        const ctx = b.ctx(chainP(me, [garuda]));
        return {
          use: ctx.activation(garuda, true),
          aim: ctx.targetScore("Garuda the Wind Spirit", target, {}),
        };
      };
      const raider = make("Vorse Raider"); // 1900/1200: in Defense, 1600 beats it
      expect(raider.use).toBeGreaterThan(0);
      expect(raider.aim).toBeGreaterThan(0);
      const wall = make("Giant Soldier of Stone", DEF_UP); // 1300 ATK in Attack falls to 1600
      expect(wall.use).toBeGreaterThan(0);
      expect(make("Giant Soldier of Stone").use).toBeLessThan(0); // control: already beaten in Attack
      expect(make("Summoned Skull").aim).toBeGreaterThan(0); // 2500 ATK, but 1200 DEF in Defense
      expect(make("Blue-Eyes White Dragon", DEF_UP).use).toBeLessThan(0); // negative: 3000 ATK in Attack beats us
    });

    it("Lekunga makes a Token Tribute from spare GY WATER monsters, never its field cost", () => {
      const make = (extra) => {
        const b = board(seat),
          { put, me } = b;
        const lekunga = put("Lekunga", me, L.MZONE, { sequence: 0 });
        const graveA = put("Star Boy", me, L.GRAVE),
          graveB = put("Mother Grizzly", me, L.GRAVE);
        put("Suijin", me, L.HAND);
        if (extra) put(extra, me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [lekunga] }));
        return {
          use: ctx.activation(lekunga, false),
          field: ctx.targetScore("Lekunga", lekunga, {}),
          grave: ctx.targetScore("Lekunga", graveA, {}),
          graveB,
        };
      };
      const ready = make(null);
      expect(ready.use).toBeGreaterThan(0);
      expect(ready.grave).toBeGreaterThan(ready.field);
      expect(ready.field).toBeLessThan(0);
      expect(make("Aqua Spirit").use).toBeLessThan(0); // control: Aqua Spirit needs one of the two
    });

    it("Jowls of Dark Demise is Flip Summoned in Main Phase 1 for a 1000+ ATK monster", () => {
      const make = (theirs, phase = MAIN1) => {
        const b = board(seat, { phase }),
          { put, me, foe } = b;
        const jowls = put("Jowls of Dark Demise", me, L.MZONE, {
          sequence: 0,
          position: DOWN,
        });
        const target = put(theirs, foe, L.MZONE, { sequence: 0 });
        const ctx = b.ctx(idle(me, { pos_changes: [jowls] }));
        return {
          flip: ctx.flipUseful("Jowls of Dark Demise", jowls),
          aim: ctx.targetScore("Jowls of Dark Demise", target, {}),
        };
      };
      const raider = make("Vorse Raider");
      expect(raider.flip).toBe(true);
      expect(raider.aim).toBeGreaterThan(make("Kuriboh").aim);
      expect(make("Kuriboh").flip).toBe(false); // control: 300 ATK is not worth it
      expect(make("Vorse Raider", 0x100).flip).toBe(false); // negative: Main Phase 2
    });

    it("Rigorous Reaver is flipped while their hand is at least as big as ours", () => {
      const make = (ours, theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        const reaver = put("Rigorous Reaver", me, L.MZONE, {
          sequence: 0,
          position: DOWN,
        });
        for (let i = 0; i < ours; i++) put("Raigeki", me, L.HAND);
        for (let i = 0; i < theirs; i++) put("Raigeki", foe, L.HAND);
        return b
          .ctx(idle(me, { pos_changes: [reaver] }))
          .flipUseful("Rigorous Reaver", reaver);
      };
      expect(make(1, 3)).toBe(true);
      expect(make(4, 1)).not.toBe(true); // control: we would lose more
      expect(make(0, 0)).not.toBe(true); // negative: their hand is empty
    });

    it("Thunder Nyan Nyan is not summoned beside a face-up non-LIGHT monster", () => {
      const make = (beside) => {
        const b = board(seat),
          { put, me } = b;
        const nyan = put("Thunder Nyan Nyan", me, L.HAND);
        put(beside, me, L.MZONE, { sequence: 0 });
        return b.ctx(idle(me, { summons: [nyan] })).summonScore(nyan);
      };
      expect(make("Giant Soldier of Stone")).toBeLessThan(0);
      expect(make("Shining Angel")).toBeGreaterThanOrEqual(0); // control: LIGHT
    });

    it("Kuriboh comes out as the Tribute for a Crush Card Virus in hand", () => {
      const make = ({ virus = true, fodder = null, lp = 8000 } = {}) => {
        const b = board(seat, { lp: [lp, lp] }),
          { put, me, e } = b;
        const kuriboh = put("Kuriboh", me, L.HAND);
        if (virus) put("Crush Card Virus", me, L.HAND);
        if (fodder) put(fodder, me, L.MZONE, { sequence: 0 });
        return {
          score: b.ctx(idle(me, { summons: [kuriboh] })).summonScore(kuriboh),
          kept: e.keptInHand(kuriboh, me),
        };
      };
      expect(make().score).toBeGreaterThanOrEqual(130);
      expect(make().kept).toBe(false);
      expect(make({ virus: false }).kept).toBe(true); // control: no Virus
      expect(make({ fodder: "Witch's Apprentice" }).kept).toBe(true); // a Tribute is already out
      expect(make({ lp: 1500 }).kept).toBe(true); // negative: its hand discard is kept at low LP
    });

    it("Gold Sarcophagus takes a protective Trap, or the Ritual Spell for a Ritual Monster in hand", () => {
      const make = (ritualInHand) => {
        const b = board(seat),
          { put, me } = b;
        const mirror = put("Mirror Force", me, L.DECK),
          chant = put("Earth Chant", me, L.DECK),
          gigantes = put("Gigantes", me, L.DECK);
        if (ritualInHand) put("Super War-Lion", me, L.HAND);
        const ctx = b.ctx(idle(me));
        const score = (c) => ctx.targetScore("Gold Sarcophagus", c, {});
        return {
          mirror: score(mirror),
          chant: score(chant),
          gigantes: score(gigantes),
        };
      };
      const plain = make(false);
      expect(plain.mirror).toBeGreaterThan(plain.chant);
      expect(plain.chant).toBeGreaterThan(plain.gigantes);
      const paired = make(true);
      expect(paired.chant).toBeGreaterThan(paired.mirror);
    });

    it("facing lethal on an empty field, a hand Special Summon comes out as a blocker", () => {
      const make = (lp, guard = true) => {
        const b = board(seat, { lp: [lp, lp] }),
          { put, me, foe, e } = b;
        if (!guard) e.cpuReviewRules = { survivalGuard: false };
        const garuda = put("Garuda the Wind Spirit", me, L.HAND);
        put("Harpie Lady 1", me, L.GRAVE);
        put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        put("Vorse Raider", foe, L.MZONE, { sequence: 1 });
        return e.chooseDecision(idle(me, { special_summons: [garuda] }));
      };
      expect(make(3000)?.action).toBe(I.SELECT_SPECIAL_SUMMON); // 4400 ATK, 2500 or less after the block
      expect(make(8000)?.action).not.toBe(I.SELECT_SPECIAL_SUMMON); // control: no lethal to stop
      expect(make(3000, false)?.action).not.toBe(I.SELECT_SPECIAL_SUMMON); // negative: the guard switched off
    });

    it("Twin Swords of Flashing Light - Tryce keeps Guardian Tryce out of its discard", () => {
      const b = board(seat),
        { put, me } = b;
      const swords = put("Twin Swords of Flashing Light - Tryce", me, L.HAND);
      const guardian = put("Guardian Tryce", me, L.HAND),
        spare = put("Ray of Hope", me, L.HAND);
      const ctx = b.ctx(idle(me, { activates: [swords] }));
      const score = (c) =>
        ctx.targetScore("Twin Swords of Flashing Light - Tryce", c, {});
      expect(score(spare)).toBeGreaterThan(score(guardian));
    });

    it("Twin Swords of Flashing Light - Tryce waits while Guardian Tryce is its only discard", () => {
      const make = (other) => {
        const b = board(seat),
          { put, me } = b;
        const swords = put("Twin Swords of Flashing Light - Tryce", me, L.HAND);
        put("Guardian Tryce", me, L.HAND);
        if (other) put(other, me, L.HAND);
        put("Shining Angel", me, L.MZONE, { sequence: 0 });
        return b
          .ctx(idle(me, { activates: [swords] }))
          .activation(swords, false);
      };
      expect(make(null)).toBeLessThan(0);
      expect(make("Ray of Hope")).not.toBe(-1); // control: Ray of Hope pays the cost
    });

    it("Guardian Tryce is not Tributed onto the only Twin Swords holder", () => {
      const make = (spare) => {
        const b = board(seat),
          { put, me } = b;
        put("Soul of Purity and Light", me, L.MZONE, {
          sequence: 0,
        });
        put("Twin Swords of Flashing Light - Tryce", me, L.SZONE, {
          sequence: 0,
          position: 5,
          equipCard: { controller: me, location: L.MZONE, sequence: 0 },
        });
        if (spare) put("Hoshiningen", me, L.MZONE, { sequence: 1 });
        const guardian = put("Guardian Tryce", me, L.HAND);
        return b.ctx(idle(me, { summons: [guardian] })).summonScore(guardian);
      };
      expect(make(false)).toBeLessThan(0);
      expect(make(true)).toBeGreaterThanOrEqual(0); // control: Hoshiningen pays the Tribute
    });

    it("Iron Blacksmith Kotetsu searches the Equip Spell with the bigger ATK gain our monsters can hold", () => {
      const make = (holder) => {
        const b = board(seat),
          { put, me } = b;
        const spear = put("Burning Spear", me, L.DECK),
          salamandra = put("Salamandra", me, L.DECK);
        put(holder, me, L.MZONE, { sequence: 0 });
        const ctx = b.ctx(idle(me));
        const score = (c) => ctx.targetScore("Iron Blacksmith Kotetsu", c, {});
        return score(salamandra) - score(spear);
      };
      expect(make("UFO Turtle")).toBeGreaterThan(0); // FIRE: +700 over +400
      expect(make("Shining Angel")).toBe(0); // control: no FIRE monster holds either
    });
  });
}
