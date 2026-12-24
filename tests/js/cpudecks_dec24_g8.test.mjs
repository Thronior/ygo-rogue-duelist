// cpu-decks forum review Dec 24 (group g8: Sealmaster Meisei, People Running About, Cyber Commander, Woodland Sprite, Celtic
// Guardian, Mucus Yolk, Orichalcos Soldier, Shadow Coliseum Manager). Hand-built boards ask the CPU policy directly; each new
// rule is checked from both seats with a negative case and a control case. Code carries "cpu-decks forum review Dec 24 (g8".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g8.test.mjs
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "../../android/web/src/engine/duel.js";
import { smartContext } from "../../android/web/src/ai/smart_policy.js";
import { dnaSurgeryRace } from "../../android/web/src/ai/dna-surgery-policy.js";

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
const DOWN = 8,
  UP = 5;
const MAIN1 = 4,
  MAIN2 = 0x100,
  STANDBY = 2;
const WARRIOR_RACE = 0x1; // EDOPro RACE_WARRIOR
const ALL_RACES = 0x1ffffff;

function board(
  seat,
  {
    turn = 5,
    phase = MAIN1,
    lp = [8000, 8000],
    player = seat,
    decks = [30, 30],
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
const at = (c) => ({
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
const link = (c, player, targets = []) => ({
  code: c.code,
  player,
  location: c.location,
  sequence: c.sequence,
  targets,
});

for (const seat of [0, 1]) {
  describe(`cpu-decks forum review Dec 24, g8 (seat ${seat})`, () => {
    it("Sealmaster Meisei: a Talisman goes up first beside a face-up Meisei, never a second copy", () => {
      const make = (copy) => {
        const b = board(seat),
          { put, me } = b;
        put("Sealmaster Meisei", me, L.MZONE, { sequence: 0 });
        if (copy)
          put("Talisman of Trap Sealing", me, L.SZONE, {
            sequence: 1,
            position: UP,
          });
        const t = put("Talisman of Trap Sealing", me, L.HAND);
        return b.ctx(idle(me, { activates: [t] })).activation(t, false);
      };
      expect(make(false)).toBeGreaterThanOrEqual(110);
      expect(make(true)).toBeLessThan(0); // control: one is already up
    });

    it("Talisman of Spell Sealing waits while Heart of Clear Water guards our monster, and never answers our own Spell", () => {
      const make = ({ heart = false, ownSpell = false } = {}) => {
        const b = board(seat, { player: ownSpell ? seat : 1 - seat }),
          { put, me, foe, e } = b;
        const meisei = put("Sealmaster Meisei", me, L.MZONE, { sequence: 0 });
        if (heart)
          put("Heart of Clear Water", me, L.SZONE, {
            sequence: 1,
            position: UP,
            equipCard: at(meisei),
          });
        const t = put("Talisman of Spell Sealing", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        const spell = ownSpell
          ? put("Pot of Greed", me, L.SZONE, { sequence: 2, position: UP })
          : put("Raigeki", foe, L.SZONE, { sequence: 0, position: UP });
        e.activeChain = [link(spell, ownSpell ? me : foe)];
        return b.ctx(chainP(me, [t])).activation(t, true);
      };
      expect(make()).toBeGreaterThanOrEqual(110); // their Raigeki is negated
      expect(make({ heart: true })).toBeLessThan(0);
      expect(make({ ownSpell: true })).toBeLessThan(0);
      // after2 game 14 / 08: our own face-up The Seal of Orichalcos with no face-up Spell of theirs to trade it for
      const seal = (theirs) => {
        const b = board(seat, { player: 1 - seat, phase: 1 }),
          { put, me, foe } = b;
        put("Sealmaster Meisei", me, L.MZONE, { sequence: 0 });
        put("The Seal of Orichalcos", me, L.SZONE, {
          sequence: 5,
          position: UP,
        });
        if (theirs)
          put("Swords of Revealing Light", foe, L.SZONE, {
            sequence: 0,
            position: UP,
          });
        const t = put("Talisman of Spell Sealing", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        return b.ctx(chainP(me, [t])).activation(t, true);
      };
      expect(seal(false)).toBeLessThan(0);
      expect(seal(true)).toBeGreaterThanOrEqual(110); // control: their Swords goes down with it
    });

    it("Sealmaster Meisei is Summoned face-up beside a Talisman only where it lives", () => {
      const make = ({
        talisman = true,
        butcher = false,
        heart = false,
      } = {}) => {
        const b = board(seat),
          { put, me, foe } = b;
        if (talisman) put("Talisman of Spell Sealing", me, L.HAND);
        if (heart) put("Heart of Clear Water", me, L.HAND);
        if (butcher) put("The Bistro Butcher", foe, L.MZONE, { sequence: 0 });
        const m = put("Sealmaster Meisei", me, L.HAND);
        const ctx = b.ctx(idle(me, { summons: [m], monster_sets: [m] }));
        return { set: ctx.preferSet(m), score: ctx.summonScore(m) };
      };
      expect(make().set).toBe(false);
      expect(make().score).toBeGreaterThanOrEqual(130);
      expect(make({ butcher: true, heart: true }).set).toBe(false); // Heart of Clear Water will guard it
      expect(make({ butcher: true }).score).toBeLessThan(130); // a 2300 attacker runs it over
      expect(make({ talisman: false }).score).toBeLessThan(130); // control: no Talisman
    });

    it("Heart of Clear Water goes on Sealmaster Meisei before a stronger holder", () => {
      const b = board(seat),
        { put, me } = b;
      const meisei = put("Sealmaster Meisei", me, L.MZONE, { sequence: 0 });
      const tomato = put("Mystic Tomato", me, L.MZONE, {
        sequence: 1,
        attack: 1200,
      });
      const ctx = b.ctx(idle(me));
      expect(ctx.targetScore("Heart of Clear Water", meisei)).toBeGreaterThan(
        ctx.targetScore("Heart of Clear Water", tomato),
      );
    });

    it("Mass Driver: Sangan always goes, a lone Normal Monster stays, Two-Man Cell Battle's replacement lets it go beside two others", () => {
      const make = ({
        sangan = false,
        twoMan = false,
        phase = MAIN2,
        others = 2,
      } = {}) => {
        const b = board(seat, { phase }),
          { put, me } = b;
        const driver = put("Mass Driver", me, L.SZONE, {
          sequence: 0,
          position: UP,
        });
        const celtic = put("Celtic Guardian", me, L.MZONE, { sequence: 0 });
        for (let i = 0; i < others; i++)
          put("Warrior Lady of the Wasteland", me, L.MZONE, {
            sequence: 2 + i,
          });
        const s = sangan
          ? put("Sangan", me, L.MZONE, { sequence: 1, position: DOWN })
          : null;
        if (twoMan) {
          put("Two-Man Cell Battle", me, L.SZONE, {
            sequence: 1,
            position: UP,
          });
          put("Beautiful Headhuntress", me, L.HAND);
        }
        const ctx = b.ctx(
          idle(me, { activates: [driver], to_bp: phase === MAIN1 }),
        );
        return {
          score: ctx.activation(driver, false),
          pick: s
            ? ctx.targetScore("Mass Driver", s) >
              ctx.targetScore("Mass Driver", celtic)
            : null,
        };
      };
      expect(make({ sangan: true }).score).toBeGreaterThan(0);
      expect(make({ sangan: true }).pick).toBe(true);
      expect(make({ others: 0 }).score).toBeLessThan(0); // a lone Celtic Guardian is kept
      expect(make({ twoMan: true }).score).toBeGreaterThan(0); // replaced this End Phase
      expect(make({ twoMan: true, others: 1 }).score).toBeLessThan(0); // final run game 18: the field emptied
      expect(make({ twoMan: true, phase: MAIN1 }).score).toBeLessThan(0); // control: before the battle
    });

    it("Mass Driver burns any monster for lethal", () => {
      const b = board(seat, {
          lp: seat ? [300, 8000] : [8000, 300],
          phase: MAIN1,
        }),
        { put, me } = b;
      const driver = put("Mass Driver", me, L.SZONE, {
        sequence: 0,
        position: UP,
      });
      put("Warrior Lady of the Wasteland", me, L.MZONE, { sequence: 0 });
      expect(
        b.ctx(idle(me, { activates: [driver] })).activation(driver, false),
      ).toBeGreaterThan(0);
    });

    it("Mass Driver and Two-Man Cell Battle go up from the hand unless one is face-up; Two-Man's End Phase summon is taken", () => {
      const make = (name, copy) => {
        const b = board(seat),
          { put, me } = b;
        if (copy) put(name, me, L.SZONE, { sequence: 0, position: UP });
        const c = put(name, me, L.HAND);
        return b.ctx(idle(me, { activates: [c] })).activation(c, false);
      };
      for (const name of ["Mass Driver", "Two-Man Cell Battle"]) {
        expect(make(name, false)).toBeGreaterThan(0);
        expect(make(name, true)).toBeLessThan(0);
      }
      const b = board(seat, { phase: 0x200 }),
        { put, me } = b;
      const cell = put("Two-Man Cell Battle", me, L.SZONE, {
        sequence: 0,
        position: UP,
      });
      expect(b.ctx(chainP(me, [cell])).activation(cell, true)).toBeGreaterThan(
        0,
      );
    });

    it("Huge Revolution is played in our Main Phase, never in a chain", () => {
      const b = board(seat),
        { put, me } = b;
      const hr = put("Huge Revolution", me, L.SZONE, {
        sequence: 0,
        position: DOWN,
      });
      expect(
        b.ctx(idle(me, { activates: [hr] })).activation(hr, false),
      ).toBeGreaterThanOrEqual(130);
      expect(b.ctx(chainP(me, [hr])).activation(hr, true)).toBeLessThan(0);
    });

    it("the People are Summoned face-up for Huge Revolution once the other two are ours", () => {
      const make = (others) => {
        const b = board(seat),
          { put, me } = b;
        put("Huge Revolution", me, L.SZONE, { sequence: 0, position: DOWN });
        put("Oppressed People", me, L.MZONE, { sequence: 0, position: UP });
        if (others)
          put("United Resistance", me, L.MZONE, {
            sequence: 1,
            position: DOWN,
          });
        const people = put("People Running About", me, L.HAND);
        return b
          .ctx(idle(me, { summons: [people], monster_sets: [people] }))
          .summonScore(people);
      };
      expect(make(true)).toBeGreaterThanOrEqual(130);
      expect(make(false)).toBeLessThan(130); // control: United Resistance is missing
    });

    it("Spirit Caller's FLIP brings back a low-Level Normal Monster, even beside another trigger", () => {
      const make = (normal) => {
        const b = board(seat),
          { put, me } = b;
        put(normal, me, L.GRAVE);
        const caller = put("Spirit Caller", me, L.MZONE, {
          sequence: 0,
          position: UP,
        });
        return b.ctx(chainP(me, [caller])).activation(caller, true);
      };
      expect(make("United Resistance")).toBeGreaterThan(0);
      expect(make("Celtic Guardian")).toBeLessThan(0); // control: Level 4 is too high
    });

    it("Toll goes up after our attacks when their side attacks harder", () => {
      const make = (theirs) => {
        const b = board(seat, { phase: MAIN2 }),
          { put, me, foe } = b;
        put("Oppressed People", me, L.MZONE, { sequence: 0, position: UP });
        put(theirs, foe, L.MZONE, { sequence: 0 });
        const toll = put("Toll", me, L.HAND);
        return b
          .ctx(idle(me, { activates: [toll], to_bp: false }))
          .activation(toll, false);
      };
      expect(make("Summoned Skull")).toBeGreaterThan(0);
      expect(make("Kuriboh")).toBeLessThan(0); // control: their side is the weaker one
    });

    it("Woodland Sprite sends its Equip Card after the battle, at once for lethal", () => {
      const make = ({ phase = MAIN2, lp = 8000, equip = true } = {}) => {
        const b = board(seat, { phase, lp: seat ? [lp, 8000] : [8000, lp] }),
          { put, me } = b;
        const sprite = put("Woodland Sprite", me, L.MZONE, { sequence: 0 });
        if (equip)
          put("Black Pendant", me, L.SZONE, {
            sequence: 0,
            position: UP,
            equipCard: at(sprite),
          });
        return b
          .ctx(idle(me, { to_bp: phase === MAIN1 }))
          .activation(sprite, false);
      };
      expect(make()).toBeGreaterThan(0);
      expect(make({ phase: MAIN1 })).toBeLessThan(0); // the Pendant's ATK attacks first
      expect(make({ phase: MAIN1, lp: 1000 })).toBeGreaterThanOrEqual(120); // 500 + the Pendant's 500
      expect(make({ equip: false })).toBeLessThan(0); // control: nothing to send
    });

    it("Fairy of the Spring takes back the Equip Spell worth the most", () => {
      const make = (equip) => {
        const b = board(seat),
          { put, me } = b;
        const horn = equip ? put("Horn of the Unicorn", me, L.GRAVE) : null;
        const pendant = equip ? put("Black Pendant", me, L.GRAVE) : null;
        put("Pot of Greed", me, L.GRAVE);
        const fairy = put("Fairy of the Spring", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [fairy] }));
        return {
          score: ctx.activation(fairy, false),
          pendant:
            pendant &&
            ctx.targetScore("Fairy of the Spring", pendant) >
              ctx.targetScore("Fairy of the Spring", horn),
        };
      };
      expect(make(true).score).toBeGreaterThan(0);
      expect(make(true).pendant).toBe(true); // its 500 burn counts beside the 500 ATK
      expect(make(false).score).toBeLessThan(0); // control: no Equip Spell in the GY
    });

    it("Fairy's Hand Mirror turns their Spell on our monster onto theirs", () => {
      const make = (aimOurs) => {
        const b = board(seat, { player: 1 - seat }),
          { put, me, foe, e } = b;
        const ours = put("Celtic Guardian", me, L.MZONE, { sequence: 0 });
        const theirs = put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        const mirror = put("Fairy's Hand Mirror", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        const spell = put(
          aimOurs ? "Book of Moon" : "Pot of Greed",
          foe,
          L.SZONE,
          { sequence: 0, position: UP },
        );
        e.activeChain = [link(spell, foe, [at(aimOurs ? ours : theirs)])];
        const ctx = b.ctx(chainP(me, [mirror]));
        return {
          score: ctx.activation(mirror, true),
          theirs:
            ctx.targetScore("Fairy's Hand Mirror", theirs) >
            ctx.targetScore("Fairy's Hand Mirror", ours),
        };
      };
      expect(make(true).score).toBeGreaterThan(0);
      expect(make(true).theirs).toBe(true);
      expect(make(false).score).toBeLessThan(0); // control: their Spell helps nobody of ours
    });

    it("Tailor of the Fickle moves their ATK Equip Card onto our monster", () => {
      const make = (equip) => {
        const b = board(seat),
          { put, me, foe } = b;
        const ours = put("Oppressed People", me, L.MZONE, {
          sequence: 0,
          position: UP,
        });
        const theirs = put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        const axe = equip
          ? put("Axe of Despair", foe, L.SZONE, {
              sequence: 0,
              position: UP,
              equipCard: at(theirs),
            })
          : null;
        const tailor = put("Tailor of the Fickle", me, L.HAND);
        const ctx = b.ctx(idle(me, { activates: [tailor] }));
        return {
          score: ctx.activation(tailor, false),
          axe: axe && ctx.targetScore("Tailor of the Fickle", axe) > 0,
          ours:
            ctx.targetScore("Tailor of the Fickle", ours) >
            ctx.targetScore("Tailor of the Fickle", theirs),
        };
      };
      expect(make(true).score).toBeGreaterThan(0);
      expect(make(true).axe).toBe(true);
      expect(make(true).ours).toBe(true);
      expect(make(false).score).toBeLessThan(0); // control: no Equip Card to move
    });

    it("DNA Surgery goes up for Cipher Soldier and declares Warrior", () => {
      const make = (cipher) => {
        const b = board(seat),
          { put, me, foe } = b;
        put(cipher ? "Cipher Soldier" : "Battle Footballer", me, L.MZONE, {
          sequence: 0,
          position: DOWN,
        });
        put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        const dna = put("DNA Surgery", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        return b.ctx(idle(me, { activates: [dna] })).activation(dna, false);
      };
      expect(make(true)).toBeGreaterThan(0);
      expect(make(false)).toBeLessThan(0); // control: no Cipher Soldier
      const declare = (cipher) => {
        const b = board(seat),
          { put, me, e } = b;
        if (cipher) put("Cipher Soldier", me, L.DECK);
        for (let i = 0; i < 3; i++) put("Battle Footballer", me, L.DECK);
        return Number(dnaSurgeryRace(e, me, L, ALL_RACES));
      };
      expect(declare(true)).toBe(WARRIOR_RACE);
      expect(declare(false)).not.toBe(WARRIOR_RACE); // control: Machines are declared
    });

    it("Warrior Elimination only when their Warriors are worth more than ours", () => {
      const make = (mine, theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        mine.forEach((n, i) => put(n, me, L.MZONE, { sequence: i }));
        theirs.forEach((n, i) => put(n, foe, L.MZONE, { sequence: i }));
        const we = put("Warrior Elimination", me, L.HAND);
        return b.ctx(idle(me, { activates: [we] })).activation(we, false);
      };
      expect(
        make(["Cyber-Tech Alligator"], ["Gilford the Lightning"]),
      ).toBeGreaterThan(0);
      expect(make(["Gilford the Lightning"], ["Celtic Guardian"])).toBeLessThan(
        0,
      );
    });

    it("Ectoplasmer goes up for the Sinister Serpent loop, not under our Banisher of the Light; the Serpent is the Tribute", () => {
      const make = (banisher) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Sinister Serpent", me, L.HAND);
        if (banisher)
          put("Banisher of the Light", me, L.MZONE, { sequence: 1 });
        put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        const ecto = put("Ectoplasmer", me, L.HAND);
        return b.ctx(idle(me, { activates: [ecto] })).activation(ecto, false);
      };
      expect(make(false)).toBeGreaterThan(0);
      expect(make(true)).toBeLessThan(0);
      const b = board(seat, { phase: 0x200 }),
        { put, me } = b;
      put("Gravekeeper's Servant", me, L.SZONE, { sequence: 0, position: UP });
      const serpent = put("Sinister Serpent", me, L.MZONE, {
        sequence: 0,
        position: UP,
      });
      const banisher = put("Banisher of the Light", me, L.MZONE, {
        sequence: 1,
        position: UP,
      });
      const gagagigo = put("Gagagigo", me, L.MZONE, { sequence: 2 });
      const ctx = b.ctx(idle(me));
      const score = (x) =>
        ctx.targetScore("Ectoplasmer", x, {
          cands: [serpent, banisher, gagagigo],
        });
      expect(score(serpent)).toBeGreaterThan(score(gagagigo));
      expect(score(gagagigo)).toBeGreaterThan(score(banisher)); // Banisher keeps the Servant lock
    });

    it("Banisher of the Light is flipped face-up beside our face-up Gravekeeper's Servant", () => {
      const make = (servant) => {
        const b = board(seat),
          { put, me } = b;
        if (servant)
          put("Gravekeeper's Servant", me, L.SZONE, {
            sequence: 0,
            position: UP,
          });
        const banisher = put("Banisher of the Light", me, L.MZONE, {
          sequence: 0,
          position: DOWN,
        });
        return b
          .ctx(idle(me, { pos_changes: [banisher] }))
          .flipUseful("Banisher of the Light", banisher);
      };
      expect(make(true)).toBe(true);
      expect(make(false)).not.toBe(true); // control: no lock to complete
    });

    it("Mucus Yolk is Summoned face-up only when its direct attack deals damage", () => {
      const make = (field) => {
        const b = board(seat),
          { put, me } = b;
        if (field) put(field, me, L.SZONE, { sequence: 5, position: UP });
        const yolk = put("Mucus Yolk", me, L.HAND);
        return b
          .ctx(idle(me, { summons: [yolk], monster_sets: [yolk] }))
          .preferSet(yolk);
      };
      expect(make("Umi")).toBe(false); // an Aqua: 200 ATK under Umi
      expect(make("Umiiruka")).toBe(true); // a DARK monster: Umiiruka gives it nothing
    });

    it("Prohibition waits until they have shown cards to name", () => {
      const make = (shown) => {
        const b = board(seat),
          { put, me, foe } = b;
        for (let i = 0; i < shown; i++) put("Raigeki", foe, L.GRAVE);
        const pro = put("Prohibition", me, L.HAND);
        return b.ctx(idle(me, { activates: [pro] })).activation(pro, false);
      };
      expect(make(3)).toBeGreaterThan(0);
      expect(make(0)).toBeLessThan(0);
    });
  });
}
