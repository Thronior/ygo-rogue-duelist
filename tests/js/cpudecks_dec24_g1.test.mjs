// cpu-decks forum review Dec 24 (group g1: UberTrainer3000's High Mage decks, Darknite and Nitemare): the CPU rules added for
// Final Countdown, Raiza the Storm Monarch, Magical Arm Shield, Special Hurricane, A Wingbeat of Giant Dragon, Gilford the
// Lightning's 3-Tribute summon and The Forceful Sentry. Hand-built boards ask the CPU policy directly, both seats, each rule
// with a negative and a control case.
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g1.test.mjs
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

const GILFORD_THREE_TRIBUTES = (36354007n << 20n).toString();

for (const seat of [0, 1]) {
  describe(`cpu-decks Dec 24 g1 (seat ${seat})`, () => {
    it("Final Countdown is paid while the LP left survive and the Deck lasts", () => {
      const make = (lp, deck, attacker = 0) => {
        const b = board(seat, {
            lp: side(seat, lp, 8000),
            decks: side(seat, deck, 30),
          }),
          { put, me, foe } = b;
        if (attacker) put("Summoned Skull", foe, L.MZONE, { attack: attacker });
        const fc = put("Final Countdown", me, L.HAND);
        return b.ctx(idle(me, { activates: [fc] })).activation(fc, false);
      };
      expect(make(8000, 20)).toBeGreaterThan(0);
      expect(make(3000, 20, 2500)).toBeLessThan(0); // 1000 LP left would die to the 2500 attacker
      expect(make(8000, 4)).toBeLessThan(0); // we deck out first
      expect(make(3500, 20)).toBeLessThan(0); // 1500 LP left is below the 2000 floor
      expect(make(4000, 20)).toBeGreaterThan(0); // control: no attacker, 2000 left is enough
    });

    it("Raiza the Storm Monarch puts their card back, never itself", () => {
      const b = board(seat),
        { put, me, foe } = b;
      const raiza = put("Raiza the Storm Monarch", me, L.MZONE);
      const elf = put("Gemini Elf", foe, L.MZONE);
      const storm = put("Heavy Storm", foe, L.SZONE);
      const ctx = b.ctx({ type: M.SELECT_CARD, player: me, selects: [] });
      const own = ctx.targetScore("Raiza the Storm Monarch", raiza, {});
      expect(
        ctx.targetScore("Raiza the Storm Monarch", elf, {}),
      ).toBeGreaterThan(own);
      expect(
        ctx.targetScore("Raiza the Storm Monarch", storm, {}),
      ).toBeGreaterThan(own);
      expect(own).toBeLessThan(VETO);
      // control: Caius's rule beside it is unchanged
      expect(
        ctx.targetScore("Caius the Shadow Monarch", raiza, {}),
      ).toBeLessThan(VETO);
    });

    it("Magical Arm Shield redirects their attack onto another monster of theirs", () => {
      const make = (other) => {
        const b = board(seat, { player: 1 - seat, phase: 8 }),
          { put, me, foe, e } = b;
        const shield = put("Magical Arm Shield", me, L.SZONE, {
          position: DOWN,
        });
        const rat = put("Giant Rat", me, L.MZONE);
        const attacker = put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        const t = other
          ? put(other.name, foe, L.MZONE, { sequence: 1, ...other.more })
          : null;
        e.attackCard = attacker;
        e.attackTarget = rat;
        const ctx = b.ctx(chainP(me, [shield]));
        return {
          score: ctx.activation(shield, true),
          pick: t && ctx.targetScore("Magical Arm Shield", t, {}),
          attacker: ctx.targetScore("Magical Arm Shield", attacker, {}),
        };
      };
      const weak = make({ name: "Celtic Guardian" }); // 1900 destroys the 1400
      expect(weak.score).toBeGreaterThan(0);
      expect(weak.pick).toBeGreaterThan(weak.attacker); // never the attacker itself
      expect(make({ name: "Summoned Skull" }).score).toBeGreaterThan(0); // 2500 destroys the attacker
      expect(make(null).score).toBeLessThan(0); // control: nothing else to take
      expect(
        make({ name: "Celtic Guardian", more: { position: DOWN } }).score,
      ).toBeLessThan(0); // a face-down monster cannot be taken
    });

    it("Special Hurricane destroys their Special Summoned monsters for a discard", () => {
      const make = ({
        theirs = true,
        ours = false,
        spare = true,
        foeName = "Summoned Skull",
      } = {}) => {
        const b = board(seat),
          { put, me, foe, e } = b;
        const hurricane = put("Special Hurricane", me, L.HAND);
        if (spare) put("Kuriboh", me, L.HAND);
        const skull = put(foeName, foe, L.MZONE);
        const mine = put("Dark Magician", me, L.MZONE);
        const special = new Set([
          ...(theirs ? [skull] : []),
          ...(ours ? [mine] : []),
        ]);
        e.specialSummoned = (c) =>
          [...special].some(
            (x) =>
              x.controller === c.controller &&
              x.sequence === c.sequence &&
              x.code === c.code,
          );
        return b
          .ctx(idle(me, { activates: [hurricane] }))
          .activation(hurricane, false);
      };
      expect(make()).toBeGreaterThan(0);
      expect(make({ theirs: false })).toBeLessThan(0); // their monster was Normal Summoned
      expect(make({ ours: true })).toBeLessThan(0); // our Dark Magician goes too
      expect(make({ spare: false })).toBeLessThan(0); // nothing to discard
      expect(make({ foeName: "Celtic Guardian" })).toBeLessThan(0); // our Dark Magician beats their one monster anyway
    });

    it("A Wingbeat of Giant Dragon returns our cheapest Level 5+ Dragon to clear their back row", () => {
      const make = ({
        dragon = "Meteor Dragon",
        theirs = 2,
        ours = 0,
      } = {}) => {
        const b = board(seat),
          { put, me, foe } = b;
        const wing = put("A Wingbeat of Giant Dragon", me, L.HAND);
        const d = dragon ? put(dragon, me, L.MZONE) : null;
        for (let i = 0; i < theirs; i++)
          put("Mirror Force", foe, L.SZONE, { position: DOWN });
        for (let i = 0; i < ours; i++)
          put("Negate Attack", me, L.SZONE, { position: DOWN });
        const ctx = b.ctx(idle(me, { activates: [wing] }));
        return { score: ctx.activation(wing, false), ctx, d, put, me };
      };
      expect(make().score).toBeGreaterThan(0);
      expect(make({ dragon: "Cave Dragon" }).score).toBeLessThan(0); // Level 4 cannot pay
      expect(make({ dragon: null }).score).toBeLessThan(0);
      expect(make({ theirs: 1 }).score).toBeLessThan(0); // one Set card is not worth a Dragon
      expect(make({ theirs: 2, ours: 2 }).score).toBeLessThan(0); // control: as many of ours go
      const two = make();
      const big = two.put("Tri-Horned Dragon", two.me, L.MZONE, {
        sequence: 1,
      });
      const ctx = two.ctx;
      // the 1800 Meteor Dragon goes back before the 2850 Tri-Horned Dragon
      expect(
        ctx.targetScore("A Wingbeat of Giant Dragon", two.d, {}),
      ).toBeGreaterThan(ctx.targetScore("A Wingbeat of Giant Dragon", big, {}));
    });

    it("Gilford the Lightning takes 3 Tributes when its wipe is worth the third", () => {
      const make = (foes) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Kuriboh", me, L.MZONE, { sequence: 0 });
        put("Kuriboh", me, L.MZONE, { sequence: 1 });
        put("Kuriboh", me, L.MZONE, { sequence: 2 });
        for (const [i, n] of foes.entries())
          put(n, foe, L.MZONE, { sequence: i });
        return b
          .ctx({
            type: M.SELECT_OPTION,
            player: me,
            options: ["1", GILFORD_THREE_TRIBUTES],
          })
          .resourceOption(["1", GILFORD_THREE_TRIBUTES]);
      };
      expect(make(["Summoned Skull", "Gemini Elf"])).toBe(1);
      expect(make([])).toBe(0); // nothing of theirs to destroy
    });

    it("Moth LV1 is Summoned face-up so it can climb to Moth LV2", () => {
      const make = ({
        lv2 = true,
        foe: foeMonster = "down",
        lock = false,
      } = {}) => {
        const b = board(seat),
          { put, me, foe } = b;
        const moth = put("Moth LV1", me, L.HAND);
        if (lv2) put("Moth LV2", me, L.DECK);
        if (lock)
          put("Swords of Revealing Light", me, L.SZONE, { position: UP });
        if (foeMonster)
          put(
            "Gemini Elf",
            foe,
            L.MZONE,
            foeMonster === "down" ? { position: DOWN } : {},
          );
        return b
          .ctx(idle(me, { summons: [moth], monster_sets: [moth] }))
          .summonUtility(moth);
      };
      expect(make()).toBe(true); // their only monster is face-down
      expect(make({ foe: "up" })).toBe(false); // a face-up 1900 attacker would run it over
      expect(make({ foe: null })).toBe(false); // their empty field: the next monster they summon attacks it
      expect(make({ foe: "up", lock: true })).toBe(true); // our Swords of Revealing Light holds their attacks
      expect(make({ lv2: false })).toBe(false); // control: no Moth LV2 left to climb to
    });

    it("Level Up! waits for Cocoon of Evolution - S when Moth LV8 is in hand", () => {
      const make = (cocoon) => {
        const b = board(seat),
          { put, me } = b;
        put("Moth LV1", me, L.MZONE, { position: UP });
        put("Moth LV2", me, L.DECK);
        put("Moth LV8", me, L.HAND);
        if (cocoon) put("Cocoon of Evolution - S", me, L.HAND);
        const up = put("Level Up!", me, L.HAND);
        return b.ctx(idle(me, { activates: [up] })).activation(up, false);
      };
      expect(make(true)).toBeLessThan(0); // Cocoon brings the 3500 Moth LV8 instead of a 500 Moth LV2
      expect(make(false)).toBeGreaterThan(0); // control: no Cocoon, Level Up! climbs
    });

    it("The Forceful Sentry sends back the card that breaks our lock", () => {
      const make = (lock) => {
        const b = board(seat),
          { put, me, foe } = b;
        if (lock) put("Gravity Bind", me, L.SZONE, { position: UP });
        const storm = put("Heavy Storm", foe, L.HAND);
        const ctx = b.ctx({ type: M.SELECT_CARD, player: me, selects: [] });
        return ctx.targetScore("The Forceful Sentry", storm, {});
      };
      expect(make(true)).toBeGreaterThanOrEqual(100000);
      expect(make(false) ?? 0).toBeLessThan(100000); // control: no lock of ours
    });
  });
}
