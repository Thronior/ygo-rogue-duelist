// cpu-decks forum review Dec 24 (g11): CPU rules for Xaddgx's Armed Dragon, Manawyddan fab Llyr, Granmarg, A Peculiar Trio,
// Slot Machine's Jackpot and Nightmare Horse decks. Hand-built boards ask the CPU policy directly; each rule has a
// negative case and a control case, for both seats. Code carries "cpu-decks forum review Dec 24 (g11".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g11.test.mjs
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

const ATTACK_UP = 1;
// Phases (e.phase) the chains below happen in.
const PHASE_DRAW = 0x1,
  PHASE_BATTLE_START = 0x8,
  PHASE_DAMAGE = 0x20,
  PHASE_END = 0x200;

for (const seat of [0, 1]) {
  describe(`cpu-decks Dec 24 g11 (seat ${seat})`, () => {
    it("Astral Barrier flips in their Battle Phase beside Spirit Barrier", () => {
      const make = (spirit) => {
        const b = board(seat, { player: 1 - seat, phase: PHASE_BATTLE_START }),
          { put, me, foe } = b;
        const astral = put("Astral Barrier", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        if (spirit)
          put("Spirit Barrier", me, L.SZONE, { sequence: 1, position: UP });
        put("Key Mace", me, L.MZONE, { sequence: 0 });
        put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        return b.ctx(chainP(me, [astral])).activation(astral, true);
      };
      expect(make(true)).toBeGreaterThanOrEqual(80);
      expect(make(false)).toBeLessThan(0); // control: alone it does nothing for us
    });

    it("Astral Barrier turns their attack direct only behind a face-up Spirit Barrier", () => {
      const make = (spirit) => {
        const b = board(seat, { player: 1 - seat, phase: PHASE_BATTLE_START }),
          { put, me, foe, e } = b;
        const astral = put("Astral Barrier", me, L.SZONE, {
          sequence: 0,
          position: UP,
        });
        put("Spirit Barrier", me, L.SZONE, {
          sequence: 1,
          position: spirit ? UP : DOWN,
        });
        const mace = put("Key Mace", me, L.MZONE, { sequence: 0 });
        e.attackCard = put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        e.attackTarget = mace;
        return b.ctx(chainP(me, [astral])).activation(astral, true);
      };
      expect(make(true)).toBeGreaterThanOrEqual(80);
      expect(make(false)).toBeLessThan(0); // control: the direct hit would reach our LP
    });

    it("barrier wall: monsters are Summoned face-up in Attack Position", () => {
      const make = (wall) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Spirit Barrier", me, L.SZONE, { sequence: 0, position: UP });
        put("Astral Barrier", me, L.SZONE, {
          sequence: 1,
          position: wall ? UP : DOWN,
        });
        put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        const inpachi = put("Charcoal Inpachi", me, L.HAND);
        const ctx = b.ctx(idle(me, { summons: [inpachi] }));
        return {
          set: ctx.preferSet(inpachi),
          attack: ctx.betterPosition(inpachi),
        };
      };
      expect(make(true)).toEqual({ set: false, attack: true });
      expect(make(false).set).toBe(true); // control: the 100/2100 wall is Set without the pair
    });

    it("7 is played while a zone stays free, and always as the third", () => {
      const make = (faceUp, others) => {
        const b = board(seat),
          { put, me } = b;
        let seq = 0;
        for (let i = 0; i < faceUp; i++)
          put("7", me, L.SZONE, { sequence: seq++, position: UP });
        for (let i = 0; i < others; i++)
          put("Shadow Spell", me, L.SZONE, { sequence: seq++, position: DOWN });
        const seven = put("7", me, L.HAND);
        return b.ctx(idle(me, { activates: [seven] })).activation(seven, false);
      };
      expect(make(0, 0)).toBeGreaterThan(0);
      expect(make(2, 2)).toBeGreaterThanOrEqual(75); // the third copy draws 3
      expect(make(1, 3)).toBeLessThan(0); // control: it would take the last free zone
    });

    it("Monster Eye takes Polymerization back while we have the LP", () => {
      const make = ({ lp = 8000, polyInHand = 0 } = {}) => {
        const b = board(seat, { lp: side(seat, lp, 8000) }),
          { put, me } = b;
        const eye = put("Monster Eye", me, L.MZONE, { sequence: 0 });
        put("Polymerization", me, L.GRAVE);
        for (let i = 0; i < polyInHand; i++) put("Polymerization", me, L.HAND);
        return b.ctx(idle(me, { activates: [eye] })).activation(eye, false);
      };
      expect(make()).toBeGreaterThan(0);
      expect(make({ lp: 1000 })).toBeLessThan(0);
      expect(make({ polyInHand: 2 })).toBeLessThan(0); // control: two are enough
    });

    it("Armed Dragon LV3 is Summoned face-up with a guard and LV5 in the Deck", () => {
      const make = ({ guard, lv5 = true }) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Dark Blade", foe, L.MZONE, { sequence: 0 });
        if (guard) put("Waboku", me, L.SZONE, { sequence: 0, position: DOWN });
        if (lv5) put("Armed Dragon LV5", me, L.DECK);
        const lv3 = put("Armed Dragon LV3", me, L.HAND);
        const ctx = b.ctx(idle(me, { summons: [lv3], monster_sets: [lv3] }));
        return !ctx.preferSet(lv3) && ctx.summonUtility(lv3);
      };
      expect(make({ guard: true })).toBe(true);
      expect(make({ guard: true, lv5: false })).toBe(false); // control: with no LV5 to call, no reason to Summon it
      expect(make({ guard: false })).toBe(false); // control: their 1800 beats it and nothing guards it
    });

    it("Armed Dragon LV3 summons LV5 from the Deck before the hand", () => {
      const b = board(seat),
        { put, me } = b;
      const fromHand = put("Armed Dragon LV5", me, L.HAND),
        fromDeck = put("Armed Dragon LV5", me, L.DECK);
      const other = put("Armed Dragon LV7", me, L.DECK);
      const ctx = b.ctx(idle(me));
      const score = (c) =>
        ctx.targetScore("Armed Dragon LV3", c, { cands: [] });
      expect(score(fromDeck)).toBeGreaterThan(score(fromHand));
      expect(score(other)).toBeLessThan(0); // control: never another card
    });

    it("Theban Nightmare reads 3000 ATK when it empties our hand and zones", () => {
      const make = (setCard) => {
        const b = board(seat),
          { put, me } = b;
        if (setCard)
          put("Nightmare Wheel", me, L.SZONE, { sequence: 0, position: DOWN });
        const theban = put("Theban Nightmare", me, L.HAND);
        return b.ctx(idle(me, { summons: [theban] })).projectedAttack(theban);
      };
      expect(make(false)).toBe(3000);
      expect(make(true)).toBe(1500); // control: a Set card turns it off
    });

    it("Invitation to a Dark Sleep locks their strongest attacker that is still free", () => {
      const b = board(seat),
        { put, me, foe, e } = b;
      const circle = put("Spellbinding Circle", me, L.SZONE, {
        sequence: 0,
        position: UP,
      });
      const big = put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
      const mid = put("Gemini Elf", foe, L.MZONE, { sequence: 1 });
      const small = put("Kuriboh", foe, L.MZONE, { sequence: 2 });
      e.attackLocks.set(`${foe}:0`, at(circle));
      const ctx = b.ctx(idle(me));
      const score = (c) =>
        ctx.targetScore("Invitation to a Dark Sleep", c, {
          cands: [big, mid, small],
        });
      expect(score(mid)).toBeGreaterThan(score(big)); // the Skull is already held
      expect(score(mid)).toBeGreaterThan(score(small)); // control: the strongest free attacker
    });

    it("a monster held by our Invitation to a Dark Sleep cannot attack", () => {
      const make = (faceUp) => {
        const b = board(seat),
          { put, me, foe, e } = b;
        put("Invitation to a Dark Sleep", me, L.MZONE, {
          sequence: 2,
          position: faceUp ? ATTACK_UP : DOWN,
        });
        const skull = put("Summoned Skull", foe, L.MZONE, { sequence: 1 });
        e.cardTargets = new Map([[`${me}:2`, at(skull)]]);
        return b.ctx(idle(me)).attackBlocked(skull, foe);
      };
      expect(make(true)).toBe(true);
      expect(make(false)).toBe(false); // control: a face-down Invitation holds nothing
    });

    it("Emes the Infinity attacks first when it wins its battle", () => {
      const make = (attackerName, targetName) => {
        const b = board(seat),
          { put, me, foe } = b;
        const attacker = put(attackerName, me, L.MZONE, {
          sequence: 0,
          attack: 2500,
        });
        const target = put(targetName, foe, L.MZONE, { sequence: 0 });
        return b.ctx(idle(me)).attackScore(attacker, target, { dmg: 0 });
      };
      const won =
        make("Emes the Infinity", "Gemini Elf") -
        make("Slot Machine", "Gemini Elf");
      expect(won).toBe(700);
      // control: no bonus for a battle it does not win
      expect(make("Emes the Infinity", "Blue-Eyes White Dragon")).toBe(
        make("Slot Machine", "Blue-Eyes White Dragon"),
      );
    });

    it("Tiki Peace blocks only an attacker it holds, and comes up at the end of their turn for a Monarch", () => {
      const onAttack = (attack) => {
        const b = board(seat, { player: 1 - seat, phase: PHASE_BATTLE_START }),
          { put, me, foe, e } = b;
        const tiki = put("Tiki Peace", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        e.attackCard = put("Gemini Elf", foe, L.MZONE, { sequence: 0, attack });
        e.attackTarget = null;
        return b.ctx(chainP(me, [tiki])).activation(tiki, true);
      };
      expect(onAttack(1500)).toBeGreaterThanOrEqual(80);
      expect(onAttack(2400)).toBeLessThan(0); // it would only be run over
      // At the end of their turn: for a Monarch short of Tributes, or when nothing of theirs can attack it.
      const theirEnd = ({ monarch, theirMonster }) => {
        const b = board(seat, { player: 1 - seat, phase: PHASE_END }),
          { put, me, foe } = b;
        const tiki = put("Tiki Peace", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        if (theirMonster) put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        put(monarch ? "Caius the Shadow Monarch" : "Kuriboh", me, L.HAND);
        return b.ctx(chainP(me, [tiki])).activation(tiki, true);
      };
      expect(theirEnd({ monarch: true, theirMonster: true })).toBeGreaterThan(
        0,
      );
      expect(theirEnd({ monarch: false, theirMonster: false })).toBeGreaterThan(
        0,
      );
      expect(theirEnd({ monarch: false, theirMonster: true })).toBeLessThan(0); // control
    });

    it("Shrink is not spent after our Waboku resolved in the same battle", () => {
      const make = (protectedByWaboku) => {
        // Shrink waits for the Damage Step on their turn.
        const b = board(seat, { player: 1 - seat, phase: PHASE_DAMAGE }),
          { put, me, foe, e } = b;
        e.inDamageStep = true;
        const shrink = put("Shrink", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        e.attackTarget = put("Mystical Elf", me, L.MZONE, {
          sequence: 0,
          position: DEF_UP,
        });
        e.attackCard = put("Blue-Eyes White Dragon", foe, L.MZONE, {
          sequence: 0,
        });
        e.battleProtected = side(seat, protectedByWaboku, false);
        return b.ctx(chainP(me, [shrink])).activation(shrink, true);
      };
      expect(make(false)).toBeGreaterThan(0); // control: halved, it no longer beats our 2000 DEF
      expect(make(true)).toBeLessThan(0);
    });

    it("Dragon's Rage waits for our Battle Phase with a face-up Attack Position Dragon", () => {
      const make = ({ ours, phase }) => {
        const b = board(seat, { player: ours ? seat : 1 - seat, phase }),
          { put, me } = b;
        const rage = put("Dragon's Rage", me, L.SZONE, {
          sequence: 0,
          position: DOWN,
        });
        put("Blue-Eyes White Dragon", me, L.MZONE, { sequence: 0 });
        return b.ctx(chainP(me, [rage])).activation(rage, true);
      };
      expect(make({ ours: true, phase: PHASE_BATTLE_START })).toBeGreaterThan(
        0,
      );
      expect(make({ ours: false, phase: PHASE_DRAW })).toBeLessThan(0); // their Draw Phase: it only waits for removal
    });

    it("a second Spirit Barrier is not Set beside the first, unless our Set Morphing Jar will discard it", () => {
      const make = ({ first, jar }) => {
        const b = board(seat),
          { put, me } = b;
        if (first)
          put("Spirit Barrier", me, L.SZONE, { sequence: 0, position: UP });
        if (jar)
          put("Morphing Jar", me, L.MZONE, { sequence: 0, position: DOWN });
        const barrier = put("Spirit Barrier", me, L.HAND);
        return b.ctx(idle(me, { spell_sets: [barrier] })).setAllowed(barrier);
      };
      expect(make({ first: true, jar: false })).toBe(false);
      expect(make({ first: false, jar: false })).toBe(true); // control
      expect(make({ first: true, jar: true })).toBe(true);
    });

    it("Nightmare Horse is Summoned face-up when Nightmare's Steelcage holds their attacks", () => {
      const make = (steelcage) => {
        const b = board(seat),
          { put, me, foe } = b;
        put("Gemini Elf", foe, L.MZONE, { sequence: 0 });
        if (steelcage) put("Nightmare's Steelcage", me, L.HAND);
        const horse = put("Nightmare Horse", me, L.HAND);
        const ctx = b.ctx(
          idle(me, { summons: [horse], monster_sets: [horse] }),
        );
        return !ctx.preferSet(horse) && ctx.summonUtility(horse);
      };
      expect(make(true)).toBe(true);
      expect(make(false)).toBe(false); // control: their 1900 attacker would run it over
    });
  });
}
