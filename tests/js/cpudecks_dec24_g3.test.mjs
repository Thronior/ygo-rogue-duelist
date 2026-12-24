// cpu-decks forum review Dec 24 (group g3: Villager 1-3, Mage Soldier, Sebek, Neku): CPU rules for the cards these decks
// had none for. Hand-built boards ask the CPU policy directly; each rule has a control case, both seats.
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g3.test.mjs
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

for (const seat of [0, 1]) {
  describe(`cpu-decks forum review Dec 24, g3 (seat ${seat})`, () => {
    it("Cemetary Bomb fires for lethal, at 1200 burn, or when their removal comes", () => {
      const make = (cards, lp = 8000, threat = false) => {
        const b = board(seat, { player: 1 - seat, lp: side(seat, 8000, lp) }),
          { put, me, foe, e } = b;
        for (let i = 0; i < cards; i++) put("Kuriboh", foe, L.GRAVE);
        const bomb = put("Cemetary Bomb", me, L.SZONE, { sequence: 0 });
        if (threat) {
          const mst = put("Mystical Space Typhoon", foe, L.SZONE, {
            sequence: 0,
            position: UP,
          });
          e.activeChain = [link(mst, foe, [at(bomb)])];
        }
        return b.ctx(chainP(me, [bomb])).activation(bomb, true);
      };
      expect(make(12)).toBeGreaterThanOrEqual(75);
      expect(make(5)).toBeLessThan(0); // control: 500 is not worth the card yet
      expect(make(9, 900)).toBe(120); // lethal
      expect(make(5, 8000, true)).toBe(95); // their Typhoon aims at it
    });

    it("Minor Goblin Official goes up at once, not under Des Wombat", () => {
      const make = (wombat) => {
        const b = board(seat, { player: 1 - seat, lp: side(seat, 8000, 2500) }),
          { put, me, foe } = b;
        if (wombat) put("Des Wombat", foe, L.MZONE, { sequence: 0 });
        const goblin = put("Minor Goblin Official", me, L.SZONE);
        return b.ctx(chainP(me, [goblin])).activation(goblin, true);
      };
      expect(make(false)).toBe(85);
      expect(make(true)).toBeLessThan(0); // control: no effect damage gets through
    });

    it("Barrel Behind the Door answers any link that burns us, our own Ring of Destruction too", () => {
      const make = (card, owner, chain = true) => {
        const b = board(seat, { player: 1 - seat }),
          { put, me, foe, e } = b;
        const who = owner === "foe" ? foe : me;
        const source = put(card, who, L.SZONE, { sequence: 1, position: UP });
        e.activeChain = [link(source, who)];
        const barrel = put("Barrel Behind the Door", me, L.SZONE, {
          sequence: 0,
        });
        return b
          .ctx(chain ? chainP(me, [barrel]) : idle(me, { activates: [barrel] }))
          .activation(barrel, chain);
      };
      expect(make("Ookazi", "foe")).toBe(95);
      expect(make("Ring of Destruction", "me")).toBe(95); // they take its damage twice
      expect(make("Ookazi", "foe", false)).toBeLessThan(0); // control: never outside a chain
    });

    it("Skull Invitation goes up only with an LP lead, once", () => {
      const make = (lp, second = false) => {
        const b = board(seat, {
            player: 1 - seat,
            lp: side(seat, lp[0], lp[1]),
          }),
          { put, me } = b;
        if (second)
          put("Skull Invitation", me, L.SZONE, { sequence: 1, position: UP });
        const skull = put("Skull Invitation", me, L.SZONE, { sequence: 0 });
        return b.ctx(chainP(me, [skull])).activation(skull, true);
      };
      expect(make([8000, 6000])).toBe(70);
      expect(make([3000, 1200])).toBe(70); // they are low and we lead
      expect(make([6000, 8000])).toBeLessThan(0); // control: we are behind
      expect(make([8000, 6000], true)).toBeLessThan(0); // one is already up
    });

    it("Triangle Power is played only when it wins now; Opti-Camouflage Armor attacks over blockers", () => {
      const make = ({ lp, opti, blocker }) => {
        const b = board(seat, { lp: side(seat, 8000, lp) }),
          { put, me, foe } = b;
        const jar = put("Ancient Jar", me, L.MZONE, {
          sequence: 0,
          attack_count: 0,
        });
        if (opti)
          put("Opti-Camouflage Armor", me, L.SZONE, {
            sequence: 1,
            position: UP,
            equipCard: at(jar),
          });
        if (blocker) put("Dark Magician", foe, L.MZONE, { sequence: 0 });
        const tp = put("Triangle Power", me, L.HAND);
        return b.ctx(idle(me, { activates: [tp] })).activation(tp, false);
      };
      expect(make({ lp: 2400 })).toBe(110); // 400 + 2000 direct
      expect(make({ lp: 8000 })).toBeLessThan(0); // control: not lethal
      expect(make({ lp: 2400, blocker: true, opti: true })).toBe(110);
      expect(make({ lp: 2400, blocker: true })).toBeLessThan(0); // control: Dark Magician blocks
    });

    it("Opti-Camouflage Armor goes on a ready Level 1 monster facing blockers", () => {
      const make = (holder, blocker = true) => {
        const b = board(seat),
          { put, me, foe } = b;
        put(holder, me, L.MZONE, { sequence: 0, attack_count: 0 });
        if (blocker) put("Dark Magician", foe, L.MZONE, { sequence: 0 });
        const opti = put("Opti-Camouflage Armor", me, L.HAND);
        return b.ctx(idle(me, { activates: [opti] })).activation(opti, false);
      };
      expect(make("Ancient Jar")).toBe(65);
      expect(make("Ancient Jar", false)).toBeLessThan(0); // control: nothing blocks
      expect(make("Leghul")).toBeLessThan(0); // control: attacks directly already
    });

    it("Opti-Camouflage Armor and Buster Rancher go on our strongest monster, never theirs", () => {
      const b = board(seat),
        { put, me, foe } = b;
      const ter = put("Thousand-Eyes Restrict", me, L.MZONE, {
        sequence: 0,
        attack: 2000,
      });
      const token = put("Sheep Token", me, L.MZONE, { sequence: 1 });
      const leghul = put("Leghul", me, L.MZONE, { sequence: 2 });
      const theirs = put("Ancient Jar", foe, L.MZONE, { sequence: 0 });
      const s = b.ctx({
        type: M.SELECT_CARD,
        player: me,
        selects: [ter, token, leghul, theirs],
      });
      const score = (c) => s.targetScore("Opti-Camouflage Armor", c, {});
      expect(score(ter)).toBeGreaterThan(score(token));
      expect(score(token)).toBeGreaterThan(score(leghul)); // control: Leghul attacks directly already
      expect(score(theirs)).toBeLessThan(-100000);
      expect(s.targetScore("Buster Rancher", theirs, {})).toBeLessThan(-100000);
    });

    it("Buster Rancher waits for a 2500+ monster its holder then beats", () => {
      const make = (theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Kuriboh", me, L.MZONE, { sequence: 0 });
        put(theirs, foe, L.MZONE, { sequence: 0 });
        const rancher = put("Buster Rancher", me, L.HAND);
        return b
          .ctx(idle(me, { activates: [rancher] }))
          .activation(rancher, false);
      };
      expect(make("Dark Magician")).toBe(80); // 300 + 2500 beats 2500
      expect(make("Blue-Eyes White Dragon")).toBeLessThan(0); // 2800 still loses to 3000
      expect(make("Celtic Guardian")).toBeLessThan(0); // control: no boost under 2500
    });

    it("Creature Swap hands over our face-up Ameba first", () => {
      const make = (amebaUp) => {
        const b = board(seat),
          { put, me, foe } = b;
        const ameba = put("Ameba", me, L.MZONE, {
          sequence: 0,
          position: amebaUp ? UP : DOWN,
        });
        const guardian = put("Celtic Guardian", me, L.MZONE, { sequence: 1 });
        put("Kuriboh", foe, L.MZONE, { sequence: 0 });
        const swap = put("Creature Swap", me, L.HAND);
        const s = b.ctx(idle(me, { activates: [swap] }));
        return {
          score: s.activation(swap, false),
          ameba: s.targetScore("Creature Swap", ameba, {}),
          guardian: s.targetScore("Creature Swap", guardian, {}),
        };
      };
      const up = make(true);
      expect(up.score).toBeGreaterThanOrEqual(90);
      expect(up.ameba).toBeGreaterThan(up.guardian);
      expect(make(false).score).toBeLessThan(90); // control: a Set Ameba burns nobody
    });

    it("Ameba face-up, then Creature Swap, is a combo line", () => {
      const make = (swap) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Celtic Guardian", foe, L.MZONE, { sequence: 0 });
        const ameba = put("Ameba", me, L.HAND);
        const cards = [ameba];
        if (swap) cards.push(put("Creature Swap", me, L.HAND));
        return b
          .ctx(
            idle(me, {
              summons: [ameba],
              monster_sets: [ameba],
              activates: swap ? [cards[1]] : [],
            }),
          )
          .comboChoice(() => true)?.id;
      };
      expect(make(true)).toBe("ameba-swap");
      expect(make(false)).not.toBe("ameba-swap"); // control: no Swap in hand
    });

    it("their face-up Ameba is the last monster stolen", () => {
      const make = (spell, theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        const prey = put(theirs, foe, L.MZONE, { sequence: 0 });
        const steal = put(spell, me, L.HAND);
        const s = b.ctx(idle(me, { activates: [steal] }));
        return {
          score: s.activation(steal, false),
          target: s.targetScore(spell, prey, {}),
        };
      };
      expect(make("Brain Control", "Ameba").score).toBeLessThan(0); // nothing else to take
      expect(make("Brain Control", "Summoned Skull").score).toBeGreaterThan(0); // control
      expect(make("Mind Control", "Ameba").target).toBeLessThan(
        make("Mind Control", "Summoned Skull").target,
      );
    });

    it("FLIP stealers are flipped in our Main Phase 1 for a monster worth taking", () => {
      const make = (stealer, theirs, player = seat) => {
        const b = board(seat, { player }),
          { put, me, foe } = b;
        const set = put(stealer, me, L.MZONE, { sequence: 0, position: DOWN });
        const prey = put(theirs, foe, L.MZONE, { sequence: 0 });
        const s = b.ctx(idle(me, { pos_changes: [set] }));
        return {
          flip: s.flipUseful(stealer, set),
          target: s.targetScore(stealer, prey, {}),
        };
      };
      expect(make("Shadow Tamer", "Summoned Skull").flip).toBe(true);
      expect(make("Shadow Tamer", "Celtic Guardian").flip).toBe(null); // control: not a Fiend
      expect(make("Dragon Manipulator", "Blue-Eyes White Dragon").flip).toBe(
        true,
      );
      expect(make("Brain Jacker", "Celtic Guardian").flip).toBe(true);
      expect(make("Brain Jacker", "Ameba").flip).toBe(null); // their Ameba would burn us
      expect(make("Brain Jacker", "Celtic Guardian", 1 - seat).flip).toBe(null); // control: their turn
      expect(make("Brain Jacker", "Ameba").target).toBe(0); // their Ameba is the last pick
      expect(make("Brain Jacker", "Celtic Guardian").target).toBeGreaterThan(
        20000,
      );
    });

    it("Union Rider takes their Union monster in our Main Phase", () => {
      const make = (chain) => {
        const b = board(seat),
          { put, me } = b;
        const rider = put("Union Rider", me, L.MZONE, { sequence: 0 });
        return b
          .ctx(chain ? chainP(me, [rider]) : idle(me, { activates: [rider] }))
          .activation(rider, chain);
      };
      expect(make(false)).toBe(85);
      expect(make(true)).toBeLessThan(0); // control: never in a chain
    });

    it("Possessed Dark Soul does not take their face-up Ameba", () => {
      const make = (theirs) => {
        const b = board(seat),
          { put, me, foe } = b;
        const soul = put("Possessed Dark Soul", me, L.MZONE, { sequence: 0 });
        put("Kuriboh", foe, L.MZONE, { sequence: 0 });
        put(theirs, foe, L.MZONE, { sequence: 1 });
        return b.ctx(idle(me, { activates: [soul] })).activation(soul, false);
      };
      expect(make("Ameba")).toBeLessThan(0);
      expect(make("Leghul")).toBe(84); // control: two harmless Level 1s
    });
  });
}
