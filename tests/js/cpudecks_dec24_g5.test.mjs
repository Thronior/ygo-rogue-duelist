// cpu-decks forum review Dec 24 (group g5: Ms. Chono, Mr. Karita, Ridley Sheldon, Ryuichi Fuwa, Aileen Rao, Daimon): the
// CPU rules added for cards that had none. Hand-built boards ask the CPU policy directly (both seats), each rule with a
// negative or control case. Code carries "cpu-decks forum review Dec 24 (g5".
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/cpudecks_dec24_g5.test.mjs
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
  describe(`cpu-decks forum Dec 24 g5 (seat ${seat})`, () => {
    it("Royal Command answers their Flip effect, or goes face-up early when we run no Flip monster", () => {
      const make = ({ flipLink = false, ourFlip = false } = {}) => {
        const b = board(seat, { player: 1 - seat }),
          { put, me, foe, e } = b;
        const rc = put("Royal Command", me, L.SZONE, { sequence: 0 });
        const bug = put("Man-Eater Bug", foe, L.MZONE, {
          sequence: 0,
          position: flipLink ? UP : DOWN,
        });
        if (ourFlip) put("Man-Eater Bug", me, L.HAND);
        if (flipLink) e.activeChain = [link(bug, foe)];
        return b.ctx(chainP(me, [rc])).activation(rc, true);
      };
      expect(make({ flipLink: true, ourFlip: true })).toBe(95);
      expect(make()).toBe(60); // their Set monster, no Flip monster of ours
      expect(make({ ourFlip: true })).toBe(-1); // control: it would stop our own Flip
    });

    it("Royal Oppression pays 800 only for a real threat's Special Summon", () => {
      const make = (monster, lp = 8000) => {
        const b = board(seat, { player: 1 - seat, lp: side(seat, lp, 8000) }),
          { put, me, foe, e } = b;
        const ro = put("Royal Oppression", me, L.SZONE, {
          sequence: 0,
          position: 1,
        });
        const mon = put(monster, foe, L.MZONE, { sequence: 0, position: UP });
        e.summoningPlayer = foe;
        e.chainDepth = 0;
        e.lastSummoned = [at(mon)];
        return b.ctx(chainP(me, [ro])).activation(ro, true);
      };
      expect(make("Summoned Skull")).toBe(100);
      expect(make("Kuriboh")).toBe(-1); // control: not worth 800 LP
      expect(make("Summoned Skull", 1500)).toBe(-1); // control: LP too low
    });

    it("A Set Royal Oppression goes face-up early unless our own cards Special Summon", () => {
      const make = (reborn) => {
        const b = board(seat, { player: 1 - seat }),
          { put, me } = b;
        const ro = put("Royal Oppression", me, L.SZONE, { sequence: 0 });
        if (reborn) put("Monster Reborn", me, L.HAND);
        return b.ctx(chainP(me, [ro])).activation(ro, true);
      };
      expect(make(false)).toBe(60);
      expect(make(true)).toBe(-1); // control: they could negate our Monster Reborn
    });

    it("The Emperor's Holiday when their face-up Equips outnumber ours", () => {
      const make = (ours) => {
        const b = board(seat),
          { put, me, foe } = b;
        const eh = put("The Emperor's Holiday", me, L.SZONE, { sequence: 0 });
        put("Axe of Despair", foe, L.SZONE, { sequence: 0, position: 1 });
        if (ours)
          put("Axe of Despair", me, L.SZONE, { sequence: 1, position: 1 });
        return b.ctx(idle(me, { activates: [eh] })).activation(eh, false);
      };
      expect(make(false)).toBe(75);
      expect(make(true)).toBe(-1); // control: as many of ours
    });

    it("A-Team negates their Trap and Gemini Imps their effect; Arcana Knight Joker only when targeted", () => {
      const b = board(seat, { player: 1 - seat }),
        { put, me, foe, e } = b;
      const team = put("A-Team: Trap Disposal Unit", me, L.MZONE, {
        sequence: 0,
      });
      const joker = put("Arcana Knight Joker", me, L.MZONE, { sequence: 1 });
      const imps = put("Gemini Imps", me, L.HAND);
      const trap = put("Trap Hole", foe, L.SZONE, { sequence: 0, position: 1 });
      const spell = put("Snatch Steal", foe, L.SZONE, {
        sequence: 1,
        position: 1,
      });
      e.activeChain = [link(trap, foe)];
      const ctx = b.ctx(chainP(me, [team, imps]));
      expect(ctx.activation(team, true)).toBe(95);
      expect(ctx.activation(imps, true)).toBe(95);
      e.activeChain = [link(spell, foe, [at(joker)])];
      const ctx2 = b.ctx(chainP(me, [team, joker]));
      expect(ctx2.activation(team, true)).toBe(-1); // control: a Spell
      expect(ctx2.activation(joker, true)).toBe(95);
      e.activeChain = [link(spell, foe, [at(team)])];
      expect(b.ctx(chainP(me, [joker])).activation(joker, true)).toBe(-1); // control: aimed elsewhere
    });

    it("Thunder Crash only as the finishing blow", () => {
      const make = (theirLp) => {
        const b = board(seat, { lp: side(seat, 8000, theirLp) }),
          { put, me } = b;
        const tc = put("Thunder Crash", me, L.HAND);
        put("Soul Tiger", me, L.MZONE, { sequence: 0 });
        put("Ojama Green", me, L.MZONE, { sequence: 1 });
        return b.ctx(idle(me, { activates: [tc] })).activation(tc, false);
      };
      expect(make(600)).toBe(130);
      expect(make(8000)).toBe(-1); // control: 600 damage is not lethal
    });

    it("Painful Choice is played with Deck to spare, always offers Thunder Crash, and hands them the weakest card", () => {
      const make = (deck) => {
        const b = board(seat, { decks: side(seat, deck, 12) }),
          { put, me, foe, e } = b;
        const pc = put("Painful Choice", me, L.HAND);
        const crash = put("Thunder Crash", me, L.DECK);
        const tiger = put("Soul Tiger", me, L.DECK);
        const skull = put("Summoned Skull", foe, L.DECK);
        const weak = put("Kuriboh", foe, L.DECK);
        const ctx = b.ctx(idle(me, { activates: [pc] }));
        e.effect = { code: pc.code, player: me };
        const ours = [crash, tiger].map((x) =>
          ctx.targetScore("Painful Choice", x, {}),
        );
        e.effect = { code: pc.code, player: foe };
        const theirs = [skull, weak].map((x) =>
          ctx.targetScore("Painful Choice", x, {}),
        );
        e.effect = null;
        return { act: ctx.activation(pc, false), ours, theirs };
      };
      const r = make(20);
      expect(r.act).toBe(55);
      expect(r.ours[0]).toBeGreaterThan(r.ours[1]); // Thunder Crash first
      expect(r.theirs[1]).toBeGreaterThan(r.theirs[0]); // they get the Kuriboh
      expect(make(10).act).toBe(-1); // control: Deck too thin
    });

    it("Checkmate: Terrorking Archfiend goes direct past a wall, Tributing the cheapest Archfiend", () => {
      const make = ({ theirLp = 8000, fodder = true } = {}) => {
        const b = board(seat, { lp: side(seat, 8000, theirLp) }),
          { put, me, foe } = b;
        const cm = put("Checkmate", me, L.HAND);
        const king = put("Terrorking Archfiend", me, L.MZONE, {
          sequence: 0,
          attack_count: 0,
        });
        const pawn = fodder
          ? put("Vilepawn Archfiend", me, L.MZONE, {
              sequence: 1,
              position: DOWN,
            })
          : null;
        const knight = put("Shadowknight Archfiend", me, L.MZONE, {
          sequence: 2,
        });
        put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        const ctx = b.ctx(idle(me, { activates: [cm] }));
        return {
          act: ctx.activation(cm, false),
          tribute: [pawn, knight, king].map((x) =>
            x ? ctx.targetScore("Checkmate", x, {}) : null,
          ),
        };
      };
      const r = make();
      expect(r.act).toBe(80);
      expect(r.tribute[0]).toBeGreaterThan(r.tribute[1]); // the Set Vilepawn before Shadowknight
      expect(r.tribute[2]).toBeLessThan(VETO); // never the Terrorking
      expect(make({ theirLp: 2000, fodder: false }).act).toBe(120); // lethal
      expect(make({ fodder: false }).act).toBe(-1); // control: only a 2000 ATK Tribute, not lethal
    });

    it("Battle-Scarred needs no Pandemonium and goes on the costliest Archfiend", () => {
      const make = (pandemonium) => {
        const b = board(seat),
          { put, me } = b;
        const bs = put("Battle-Scarred", me, L.SZONE, { sequence: 0 });
        const pawn = put("Vilepawn Archfiend", me, L.MZONE, { sequence: 0 });
        const knight = put("Shadowknight Archfiend", me, L.MZONE, {
          sequence: 1,
        });
        if (pandemonium)
          put("Pandemonium", me, L.SZONE, { sequence: 5, position: 1 });
        const ctx = b.ctx(idle(me, { activates: [bs] }));
        return {
          act: ctx.activation(bs, false),
          picks: [pawn, knight].map((x) =>
            ctx.targetScore("Battle-Scarred", x, {}),
          ),
        };
      };
      const r = make(false);
      expect(r.act).toBe(70);
      expect(r.picks[1]).toBeGreaterThan(r.picks[0]); // Shadowknight pays 900
      expect(make(true).act).toBe(-1); // control: Pandemonium waives the cost
    });

    it("Falling Down waits for a face-up Archfiend card", () => {
      const make = (archfiend) => {
        const b = board(seat),
          { put, me, foe } = b;
        const fd = put("Falling Down", me, L.HAND);
        put("Turtle Tiger", me, L.MZONE, { sequence: 0 });
        if (archfiend)
          put("Pandemonium", me, L.SZONE, { sequence: 5, position: 1 });
        if (archfiend) put("Vilepawn Archfiend", me, L.MZONE, { sequence: 1 });
        put("Summoned Skull", foe, L.MZONE, { sequence: 0 });
        return b.ctx(idle(me, { activates: [fd] })).activation(fd, false);
      };
      expect(make(false)).toBe(-1);
      expect(make(true)).toBeGreaterThan(0); // control: the steal rules decide
    });

    it("Pitch-Dark Dragon equips to our face-up Dark Blade", () => {
      const make = (blade, poly = false) => {
        const b = board(seat),
          { put, me } = b;
        const pdd = put("Pitch-Dark Dragon", me, L.MZONE, { sequence: 0 });
        if (blade) put("Dark Blade", me, L.MZONE, { sequence: 1 });
        if (poly) put("Polymerization", me, L.HAND);
        return b.ctx(idle(me, { activates: [pdd] })).activation(pdd, false);
      };
      expect(make(true)).toBe(75);
      expect(make(false)).toBe(-1); // control: no Dark Blade
      expect(make(true, true)).toBe(-1); // control: Polymerization fuses them instead
    });

    it("Goblin King in hand reads 1000 ATK per other face-up Fiend", () => {
      const make = (fiends) => {
        const b = board(seat),
          { put, me, foe } = b;
        const king = put("Goblin King", me, L.HAND);
        if (fiends) {
          put("Goblin of Greed", me, L.MZONE, { sequence: 0 });
          put("Archfiend Soldier", foe, L.MZONE, { sequence: 0 });
          put("Archfiend Soldier", foe, L.MZONE, {
            sequence: 1,
            position: DOWN,
          });
        }
        return b.ctx(idle(me)).projectedAttack(king);
      };
      expect(make(true)).toBe(2000); // the Set one does not count
      expect(make(false)).toBe(0); // control
    });
  });
}
