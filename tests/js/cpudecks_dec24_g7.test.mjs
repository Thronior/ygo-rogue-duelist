// cpu-decks forum review Dec 24 (group g7): the CPU rules for UberTrainer3000's Continuous Bomber, Curator Kanekura, Hirutani,
// Street Fighter, Miyuki Sakurai, Puzzle Buyer and Old Man Dentures decks. Hand-built boards ask the CPU policy directly;
// every rule is checked for both seats with a negative case and a control case. Code carries "cpu-decks forum review Dec 24 (g7".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g7.test.mjs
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

const SET_TURN = 0x10; // EDOPro STATUS_SET_TURN
const FACE_DOWN_SPELL = 10;
const NEVER = -1000000000;

for (const seat of [0, 1]) {
  describe(`cpu-decks forum review Dec 24, g7 (seat ${seat})`, () => {
    it("Self-Destruct Button waits until the Duel slips away", () => {
      const ours = (ourAttack) => {
        const b = board(seat, { lp: side(seat, 1000, 9000) }),
          { put, me, foe } = b;
        const button = put("Self-Destruct Button", me, L.SZONE, {
          position: FACE_DOWN_SPELL,
        });
        put("Gemini Elf", me, L.MZONE, { attack: ourAttack });
        put("Celtic Guardian", foe, L.MZONE);
        return b.ctx(idle(me)).activation(button, false);
      };
      expect(ours(1000)).toBe(150); // our board is weaker: draw now
      expect(ours(1900)).toBe(-1); // control: our board leads, play on
      const thin = board(seat, {
          lp: side(seat, 1000, 9000),
          decks: side(seat, 10, 1),
        }),
        thinButton = thin.put("Self-Destruct Button", thin.me, L.SZONE, {
          position: FACE_DOWN_SPELL,
        });
      thin.put("Celtic Guardian", thin.foe, L.MZONE);
      expect(thin.ctx(idle(thin.me)).activation(thinButton, false)).toBe(-1); // they deck out first
      const theirs = (theirAttack) => {
        const b = board(seat, { lp: side(seat, 1000, 9000), player: 1 - seat }),
          { put, me, foe } = b;
        const button = put("Self-Destruct Button", me, L.SZONE, {
          position: FACE_DOWN_SPELL,
        });
        put("Celtic Guardian", foe, L.MZONE, { attack: theirAttack });
        return b.ctx(chainP(me, [button])).activation(button, true);
      };
      expect(theirs(1400)).toBe(150); // their attack next would finish us
      expect(theirs(500)).toBe(-1); // control: we survive it
      const answer = (theirCard) => {
        const b = board(seat, { lp: side(seat, 1500, 9000), player: 1 - seat }),
          { put, me, foe, e } = b;
        const button = put("Self-Destruct Button", me, L.SZONE, {
          position: FACE_DOWN_SPELL,
        });
        const spell = put(theirCard, foe, L.SZONE, { position: 5 });
        e.activeChain = [link(spell, foe)];
        return b.ctx(chainP(me, [button])).activation(button, true);
      };
      expect(answer("Ookazi")).toBe(150); // their burn at 1500 LP
      expect(answer("Pot of Greed")).toBe(-1); // control: no damage in it
    });

    it("Tribute to the Doomed destroys our flipped Immortal of Thunder for the Self-Destruct Button", () => {
      const make = ({ lp = 6000, setTurn = false } = {}) => {
        const b = board(seat, { lp: side(seat, lp, 8000) }),
          { put, me, foe } = b;
        put("Self-Destruct Button", me, L.SZONE, {
          position: FACE_DOWN_SPELL,
          status: setTurn ? SET_TURN : 0,
        });
        const immortal = put("The Immortal of Thunder", me, L.MZONE);
        const theirs = put("Celtic Guardian", foe, L.MZONE);
        const doomed = put("Tribute to the Doomed", me, L.HAND);
        put("Kuriboh", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [doomed] }));
        return {
          score: ctx.activation(doomed, false),
          own: ctx.targetScore("Tribute to the Doomed", immortal, {}),
          theirs: ctx.targetScore("Tribute to the Doomed", theirs, {}),
        };
      };
      const plan = make();
      expect(plan.score).toBe(145);
      expect(plan.own).toBe(1000000);
      expect(make({ setTurn: true }).score).not.toBe(145); // control: the Button was Set this turn
      expect(make({ lp: 4000 }).own).toBe(NEVER); // the 5000 LP loss would end the Duel
      expect(make({ lp: 9000 }).own).not.toBe(1000000); // control: still not 7000 behind afterwards
    });

    it("Gold Sarcophagus and A Cat of Ill Omen fetch the first Self-Destruct Button", () => {
      const make = (effect, held) => {
        const b = board(seat),
          { put, me } = b;
        if (held) put("Self-Destruct Button", me, L.HAND);
        const button = put("Self-Destruct Button", me, L.DECK);
        return b.ctx(idle(me)).targetScore(effect, button, {});
      };
      expect(make("Gold Sarcophagus", false)).toBe(250000);
      expect(make("A Cat of Ill Omen", false)).toBe(250000);
      expect(make("Gold Sarcophagus", true)).not.toBe(250000); // control: one in hand already
    });

    it("Abare Ushioni tosses its coin when it can win or trails, never when a wrong call loses", () => {
      const make = (lp) => {
        const b = board(seat, { lp }),
          { put, me } = b;
        const ox = put("Abare Ushioni", me, L.MZONE);
        return b.ctx(idle(me, { activates: [ox] })).activation(ox, false);
      };
      expect(make(side(seat, 4000, 6000))).toBe(65); // behind
      expect(make(side(seat, 6000, 1000))).toBe(85); // a right call wins
      expect(make(side(seat, 6000, 4000))).toBe(-1); // control: ahead, no gamble
      expect(make(side(seat, 1000, 1000))).toBe(-1); // a wrong call ends the Duel
    });

    it("Burning Land goes on their Field Spell or when well ahead", () => {
      const make = ({ theirField = false, lp = [8000, 8000] } = {}) => {
        const b = board(seat, { lp: side(seat, lp[0], lp[1]) }),
          { put, me, foe } = b;
        if (theirField)
          put("Forest", foe, L.SZONE, { sequence: 5, position: 5 });
        const land = put("Burning Land", me, L.HAND);
        return b.ctx(idle(me, { activates: [land] })).activation(land, false);
      };
      expect(make({ theirField: true })).toBe(75);
      expect(make({ lp: [6000, 3000] })).toBe(60);
      expect(make()).toBe(-1); // control: even LP, no Field Spell
    });

    it("Curse of Darkness is flipped in their turn; our Spells never kill us under it", () => {
      const flip = (player, spells) => {
        const b = board(seat, { player }),
          { put, me } = b;
        const curse = put("Curse of Darkness", me, L.SZONE, {
          position: FACE_DOWN_SPELL,
        });
        for (let i = 0; i < spells; i++) put("Pot of Greed", me, L.HAND);
        return b.ctx(chainP(me, [curse])).activation(curse, true);
      };
      expect(flip(1 - seat, 1)).toBe(70);
      expect(flip(1 - seat, 3)).toBe(-1); // we hold too many Spells ourselves
      expect(flip(seat, 0)).toBe(-1); // control: not in our own turn
      const spell = (lp) => {
        const b = board(seat, { lp: side(seat, lp, 8000) }),
          { put, me, foe } = b;
        put("Curse of Darkness", foe, L.SZONE, { position: 5 });
        const pot = put("Pot of Greed", me, L.HAND);
        return b.ctx(idle(me, { activates: [pot] })).activation(pot, false);
      };
      expect(spell(1000)).toBe(-1);
      expect(spell(3000)).toBeGreaterThan(0); // control: we survive the 1000
    });

    it("Makiu, the Magical Mist sweeps two monsters with DEF up to our Thunder's ATK", () => {
      const make = (theirDef) => {
        const b = board(seat),
          { put, me, foe } = b;
        const nyan = put("Thunder Nyan Nyan", me, L.MZONE);
        put("Celtic Guardian", foe, L.MZONE, { defense: theirDef });
        put("Gemini Elf", foe, L.MZONE, { defense: theirDef });
        const makiu = put("Makiu, the Magical Mist", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [makiu] }));
        return {
          score: ctx.activation(makiu, false),
          pick: ctx.targetScore("Makiu, the Magical Mist", nyan, {}),
        };
      };
      expect(make(900).score).toBe(92);
      expect(make(900).pick).toBe(1900);
      expect(make(2500).score).toBe(-1); // control: their DEF is too high
    });

    it("Archlord Zerato discards a LIGHT monster to destroy their monsters", () => {
      const make = (light) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("The Sanctuary in the Sky", me, L.SZONE, {
          sequence: 5,
          position: 5,
        });
        const zerato = put("Archlord Zerato", me, L.MZONE);
        put("Dark Magician", foe, L.MZONE);
        put("Gemini Elf", foe, L.MZONE);
        put(light ? "Mystical Shine Ball" : "Kuriboh", me, L.HAND);
        return b
          .ctx(idle(me, { activates: [zerato] }))
          .activation(zerato, false);
      };
      expect(make(true)).toBe(110);
      expect(make(false)).toBe(-1); // control: no LIGHT monster to discard
    });

    it("Pharaoh's Treasure is flipped at their End Phase once our GY holds a card worth taking", () => {
      const make = (grave) => {
        const b = board(seat, { player: 1 - seat, phase: 0x200 }),
          { put, me } = b;
        const treasure = put("Pharaoh's Treasure", me, L.SZONE, {
          position: FACE_DOWN_SPELL,
        });
        const back = grave ? put("Ring of Destruction", me, L.GRAVE) : null;
        const ctx = b.ctx(chainP(me, [treasure]));
        return {
          score: ctx.activation(treasure, true),
          pick: back && ctx.targetScore("Pharaoh's Treasure", back, {}),
        };
      };
      expect(make(true).score).toBe(60);
      expect(make(true).pick).toBe(1200);
      expect(make(false).score).toBe(-1); // control: nothing to take back
    });

    it("Secret Pass to the Treasures sends a small attacker past their monsters", () => {
      const make = (theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        const runner = put("Kangaroo Champ", me, L.MZONE, { attack_count: 0 });
        if (theirs) put("Dark Magician", foe, L.MZONE);
        const pass = put("Secret Pass to the Treasures", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [pass] }));
        return {
          score: ctx.activation(pass, false),
          pick: ctx.targetScore("Secret Pass to the Treasures", runner, {}),
        };
      };
      expect(make(true).score).toBe(72);
      expect(make(true).pick).toBe(10000);
      expect(make(false).score).toBe(-1); // control: it attacks directly anyway
    });

    it("Timidity shields two or more of our Set cards", () => {
      const make = (sets) => {
        const b = board(seat),
          { put, me } = b;
        for (let i = 0; i < sets; i++)
          put("Waboku", me, L.SZONE, { position: FACE_DOWN_SPELL });
        const timidity = put("Timidity", me, L.HAND);
        return b
          .ctx(idle(me, { activates: [timidity] }))
          .activation(timidity, false);
      };
      expect(make(2)).toBe(60);
      expect(make(1)).toBe(-1); // control: one Set card is not worth a card
    });

    it("Eatgaboon and Destruction Punch fire whenever they are offered in their turn", () => {
      const make = (cardName, player) => {
        const b = board(seat, { player }),
          { put, me } = b;
        const trap = put(cardName, me, L.SZONE, { position: FACE_DOWN_SPELL });
        return b.ctx(chainP(me, [trap])).activation(trap, true);
      };
      expect(make("Eatgaboon", 1 - seat)).toBe(90);
      expect(make("Destruction Punch", 1 - seat)).toBe(90);
      expect(make("Eatgaboon", seat)).toBe(-1); // control: not in our own turn
    });

    it("Batteryman Charger brings Batteryman D beside a Thunder, never a face-up Micro-Cell", () => {
      const b = board(seat),
        { put, me } = b;
      put("Batteryman Charger", me, L.MZONE);
      const d = put("Batteryman D", me, L.DECK),
        aa = put("Batteryman AA", me, L.DECK),
        cell = put("Batteryman Micro-Cell", me, L.DECK);
      const ctx = b.ctx(idle(me));
      const score = (x) => ctx.targetScore("Batteryman Charger", x, {});
      expect(score(d)).toBeGreaterThan(score(aa));
      expect(score(aa)).toBeGreaterThan(score(cell));
      // control: with no other Thunder face-up, Batteryman D is only a 1900 DEF wall
      const lone = board(seat);
      const d2 = lone.put("Batteryman D", lone.me, L.DECK);
      expect(
        lone.ctx(idle(lone.me)).targetScore("Batteryman Micro-Cell", d2, {}),
      ).toBe(1900);
    });

    it("8-Claws Scorpion hits a face-down Defense Position monster with 2400", () => {
      const make = (position) => {
        const b = board(seat),
          { put, me, foe } = b;
        const scorpion = put("8-Claws Scorpion", me, L.MZONE);
        const target = put("Celtic Guardian", foe, L.MZONE, { position });
        return b.ctx(idle(me)).combatPower(scorpion, target);
      };
      expect(make(DOWN)).toBe(2400);
      expect(make(UP)).toBe(300); // control: face-up target
    });

    it("A Set Immortal of Thunder is not flipped at 2000 LP or less", () => {
      const make = (lp) => {
        const b = board(seat, { lp: side(seat, lp, 8000) }),
          { put, me } = b;
        const immortal = put("The Immortal of Thunder", me, L.MZONE, {
          position: DOWN,
        });
        return b
          .ctx(idle(me, { pos_changes: [immortal] }))
          .flipUseful("The Immortal of Thunder", immortal);
      };
      expect(make(2000)).toBe(false);
      expect(make(6000)).not.toBe(false); // control: the loss would not end the Duel
    });

    it("Our armed Immortal of Thunder is never a Tribute while its loss ends the Duel", () => {
      const make = (lp, position) => {
        const b = board(seat, { lp: side(seat, lp, 8000) }),
          { put, me } = b;
        const immortal = put("The Immortal of Thunder", me, L.MZONE, {
          position,
        });
        return b.ctx(idle(me)).expendable(immortal);
      };
      expect(make(4000, UP)).toBe(1000000);
      expect(make(8000, UP)).toBe(5000);
      expect(make(4000, DOWN)).toBeLessThan(5000); // control: Set, it costs nothing to lose
    });

    it("Legendary Jujitsu Master is Set while they have a monster", () => {
      const make = (theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        const master = put("Legendary Jujitsu Master", me, L.HAND);
        if (theirs) put("Celtic Guardian", foe, L.MZONE);
        return b.ctx(idle(me, { summons: [master] })).preferSet(master);
      };
      expect(make(true)).toBe(true);
      expect(make(false)).not.toBe(true); // control: an empty field, it may attack
    });
  });
}
