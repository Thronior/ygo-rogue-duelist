// cpu-decks forum review Dec 24 (g9, the eight Opening Duel decks): with no face-up Spell, De-Spell goes on their Set Field
// Spell (a sure Spell) or, with the hand over the limit, guesses at a Set card; that guess never stops a sure Raigeki Break. Hand-built boards ask the CPU policy directly; each
// rule is checked for both seats with a negative and a control case.
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g9.test.mjs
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
const FACE_UP = 1, // a face-up Spell/Trap
  SET = 10; // a Set Spell/Trap (the harness default)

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

const side = (seat, mine, theirs) => (seat ? [theirs, mine] : [mine, theirs]);
// De-Spell's Set-card guess (DE_SPELL_SET_GUESS in smart_policy.js): played, but below the 80 bar of planned plays.
const GUESS_MIN = 1,
  PLANNED = 80,
  THEIR_TARGET = 20000, // targetScore's base for an opponent's card
  FIELD_ZONE = 5;

for (const seat of [0, 1]) {
  describe(`cpu-decks forum Dec 24 g9 (seat ${seat})`, () => {
    // Their back row holds `theirs` ([name, position, sequence, extra]); ours holds `ours`. `spare` vanilla cards join
    // De-Spell in the hand. Returns De-Spell's score in the Main Phase of `player`.
    const deSpell = ({
      theirs = [],
      ours = [],
      spare = 0,
      player = seat,
    } = {}) => {
      const b = board(seat, { player }),
        { put, me, foe } = b;
      for (const [n, position, sequence, more] of theirs)
        put(n, foe, L.SZONE, { sequence, position, ...more });
      ours.forEach(([n, position], i) =>
        put(n, me, L.SZONE, { sequence: i, position }),
      );
      for (let i = 0; i < spare; i++) put("Basic Insect", me, L.HAND);
      const card = put("De-Spell", me, L.HAND);
      return b.ctx(idle(me, { activates: [card] })).activation(card, false);
    };
    const OVER_LIMIT = 6; // 6 spare cards + De-Spell: one card is discarded at the End Phase anyway

    it("De-Spell goes on their Set Field Spell, a sure Spell", () => {
      const sure = deSpell({ theirs: [["Umi", SET, FIELD_ZONE]] });
      expect(sure).toBeGreaterThanOrEqual(GUESS_MIN);
      expect(sure).toBeLessThan(PLANNED); // after the turn's other plays
      // negative: not in their turn
      expect(
        deSpell({ theirs: [["Umi", SET, FIELD_ZONE]], player: 1 - seat }),
      ).toBeLessThan(0);
      // negative: a Set card in a Spell & Trap Zone may be a Trap (most were): kept for a face-up Spell
      expect(deSpell({ theirs: [["Trap Hole", SET, 0]] })).toBeLessThan(0);
      // control: a face-up Spell is still the sure hit (98+)
      expect(
        deSpell({
          theirs: [
            ["Swords of Revealing Light", FACE_UP, 0],
            ["Trap Hole", SET, 1],
          ],
        }),
      ).toBeGreaterThanOrEqual(98);
    });

    it("De-Spell guesses at a Set card when the hand is over the limit", () => {
      const guess = deSpell({
        theirs: [["Trap Hole", SET, 0]],
        spare: OVER_LIMIT,
      });
      expect(guess).toBeGreaterThanOrEqual(GUESS_MIN);
      expect(guess).toBeLessThan(PLANNED);
      // negative: a Set card we have seen to be a Trap is no guess
      expect(
        deSpell({
          theirs: [["Trap Hole", SET, 0, { rememberedCode: id("Trap Hole") }]],
          spare: OVER_LIMIT,
        }),
      ).toBeLessThan(0);
      // negative: only their face-up Trap and our own Set card
      expect(
        deSpell({
          theirs: [["Spellbinding Circle", FACE_UP, 0]],
          ours: [["Trap Hole", SET]],
          spare: OVER_LIMIT,
        }),
      ).toBeLessThan(0);
      // control: one card fewer is within the limit
      expect(
        deSpell({ theirs: [["Trap Hole", SET, 0]], spare: OVER_LIMIT - 1 }),
      ).toBeLessThan(0);
    });

    it("De-Spell targets their Set Field Spell first, and never our card", () => {
      const b = board(seat),
        { put, me, foe } = b;
      const field = put("Umi", foe, L.SZONE, {
        sequence: FIELD_ZONE,
        position: SET,
      });
      const trap = put("Trap Hole", foe, L.SZONE, {
        sequence: 0,
        position: SET,
      });
      const ours = put("Dust Tornado", me, L.SZONE, {
        sequence: 0,
        position: SET,
      });
      const s = b.ctx({
        type: M.SELECT_CARD,
        player: me,
        selects: [field, trap, ours],
      });
      const score = (x) => s.targetScore("De-Spell", x, {}) ?? 0;
      expect(score(field)).toBeGreaterThan(score(trap));
      // control: their other Set card is still an opponent's target (20000+); ours has no score and duel.js puts our
      // own cards last
      expect(score(trap)).toBeGreaterThanOrEqual(THEIR_TARGET);
      expect(score(ours)).toBeLessThan(THEIR_TARGET);
    });

    it("Raigeki Break is not held back for De-Spell's guess", () => {
      // Their face-up Gravity Bind stops our Blue-Eyes: Raigeki Break's target. Their other card is Set (or a face-up Swords
      // for the control). Our hand is over the limit, so De-Spell would guess at the Set card.
      const make = (faceUpSpell) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Blue-Eyes White Dragon", me, L.MZONE, { sequence: 0 });
        put("Gravity Bind", foe, L.SZONE, { sequence: 0, position: FACE_UP });
        put(
          faceUpSpell ? "Swords of Revealing Light" : "Trap Hole",
          foe,
          L.SZONE,
          { sequence: 1, position: faceUpSpell ? FACE_UP : SET },
        );
        const rb = put("Raigeki Break", me, L.SZONE, {
          sequence: 0,
          position: SET,
        });
        const ds = put("De-Spell", me, L.HAND);
        for (let i = 0; i < OVER_LIMIT; i++) put("Basic Insect", me, L.HAND);
        const s = b.ctx(idle(me, { activates: [rb, ds] }));
        return {
          raigeki: s.activation(rb, false),
          deSpell: s.activation(ds, false),
        };
      };
      const guess = make(false);
      expect(guess.deSpell).toBeGreaterThan(0); // De-Spell would guess ...
      expect(guess.raigeki).toBeGreaterThan(0); // ... but Raigeki Break still goes
      expect(make(true).raigeki).toBeLessThan(0); // control: De-Spell's sure hit on Swords goes first
    });
  });
}
