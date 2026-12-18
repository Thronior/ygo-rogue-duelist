// CPU behaviour flags of 2026-12-10, second batch (flag Dec 10, cpu-b). Each block names the flag it covers; the fixes carry
// the same comments in android/web/smart_policy.js and cpu-combos.js. Hand-built boards ask the CPU's policy directly. The
// flagged replays are then stepped to the flagged prompt when the review folder D:/Codex Exports/Replays/flags-20261210 is
// on this machine (skipped otherwise).
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const CPU = 1,
  YOU = 0;
function board({
  turn = 5,
  player = CPU,
  phase = 4,
  lp = [8000, 8000],
  relics = [[], []],
} = {}) {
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
    aiModifiers: { activeRelics: relics, firstPlayer: 0 },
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
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  return { e, put, ctx: (prompt) => smartContext(e, CPU, L, prompt) };
}
const deck = (put, side = CPU, n = 12) => {
  for (let i = 0; i < n; i++) put("Kuriboh", side, L.DECK);
};
const idle = (more = {}) => ({
  type: M.SELECT_IDLECMD,
  player: CPU,
  summons: [],
  special_summons: [],
  pos_changes: [],
  monster_sets: [],
  spell_sets: [],
  activates: [],
  to_bp: true,
  to_ep: true,
  ...more,
});
try {
  // 7c3c3431 (Free Duel): our Thousand-Eyes Restrict whose own effect is still offered takes their monster itself;
  // Metamorphosis on it (a new TER from the Extra Deck) only took the same one. Once it holds a monster (or the effect is
  // used), Metamorphosis on it is still a fair trade: the new TER takes another.
  {
    const terBoard = ({ held = false, offered = true } = {}) => {
      const { e, put, ctx } = board({ turn: 8 });
      deck(put);
      put("Thousand-Eyes Restrict", CPU, L.EXTRA);
      const ter = put("Thousand-Eyes Restrict", CPU, L.MZONE, {
        sequence: 2,
        attack: held ? 1000 : 0,
        defense: held ? 100 : 0,
      });
      put("Fluff Token", CPU, L.MZONE, { position: 4, sequence: 4 });
      const meta = put("Metamorphosis", CPU, L.HAND);
      put("Vorse Raider", YOU, L.MZONE, { sequence: 2 });
      if (held)
        put("Mystic Tomato", CPU, L.SZONE, {
          position: 5,
          sequence: 3,
          equipCard: { controller: CPU, location: L.MZONE, sequence: 2 },
        });
      const s = ctx(idle({ activates: offered ? [meta, ter] : [meta] }));
      return s.targetScore("Metamorphosis", ter);
    };
    ok(terBoard() < 0, "TER with its effect offered: no Metamorphosis on it");
    ok(
      terBoard({ held: true, offered: false }) > 0,
      "TER already holding a monster: Metamorphosis on it for a new TER",
    );
  }
  // c3754bb2 (Tag): Creature Swap hands over Inaba White Rabbit (a Spirit, back to our hand), not the Lamb Token holding
  // our United We Stand. A bare Attack Position Token still goes first.
  {
    const swapBoard = (equipped) => {
      const { put, ctx } = board({ turn: 4 });
      deck(put);
      put("Dandylion", CPU, L.MZONE, { position: 8, sequence: 1 });
      const lamb = put("Lamb Token", CPU, L.MZONE, {
        sequence: 2,
        attack: equipped ? 2600 : 0,
        defense: equipped ? 2400 : 0,
      });
      put("Lamb Token", CPU, L.MZONE, { position: 4, sequence: 3 });
      const inaba = put("Inaba White Rabbit", CPU, L.MZONE, { sequence: 4 });
      if (equipped)
        put("United We Stand", CPU, L.SZONE, {
          position: 5,
          sequence: 2,
          equipCard: { controller: CPU, location: L.MZONE, sequence: 2 },
        });
      put("Maiden of the Aqua", YOU, L.MZONE, { position: 8, sequence: 2 });
      const s = ctx({ type: M.SELECT_CARD });
      return [
        s.targetScore("Creature Swap", lamb),
        s.targetScore("Creature Swap", inaba),
      ];
    };
    {
      const [lamb, inaba] = swapBoard(true);
      ok(
        inaba > lamb,
        "Inaba White Rabbit over the United We Stand Lamb Token",
      );
    }
    {
      const [lamb, inaba] = swapBoard(false);
      ok(lamb > inaba, "a bare Attack Position Lamb Token still goes first");
    }
  }
  // c4ef44d7: only one Field Spell is face-up at a time (Master Rule 1/2): with The Sanctuary in the Sky in hand on our turn,
  // Mystical Space Typhoon is not spent on their Jurassic World (our Field Spell replaces it).
  {
    const fieldBoard = (withField) => {
      const { put, ctx } = board({ turn: 2, phase: 4 });
      deck(put);
      put("Jurassic World", YOU, L.SZONE, { position: 5, sequence: 5 });
      put("Two-Headed King Rex", YOU, L.MZONE, { sequence: 2 });
      const mst = put("Mystical Space Typhoon", CPU, L.HAND);
      put("Agido", CPU, L.HAND);
      if (withField) put("The Sanctuary in the Sky", CPU, L.HAND);
      return ctx(idle({ activates: [mst] })).activation(mst);
    };
    ok(
      fieldBoard(true) <= 0,
      "no Mystical Space Typhoon on their Field Spell with ours in hand",
    );
    ok(
      fieldBoard(false) > 0,
      "without a Field Spell in hand it still destroys Jurassic World",
    );
  }
  // 9eee99c4: Swarm of Scarabs (and the other position/destroy picks of that rule) reads a Set monster it has not seen as
  // 1000, not its hidden ATK: the face-up 1800 Gearfried goes over a Set 1800 Exarion Universe, and two Set monsters tie.
  {
    const { put, ctx } = board({ turn: 44 });
    deck(put);
    const knight = put("Familiar Knight", YOU, L.MZONE, {
        position: 8,
        sequence: 1,
      }),
      gear = put("Gearfried the Iron Knight", YOU, L.MZONE, { sequence: 2 });
    const roo = put("Des Kangaroo", YOU, L.MZONE, { position: 8, sequence: 3 }),
      exarion = put("Exarion Universe", YOU, L.MZONE, {
        position: 8,
        sequence: 4,
      });
    put("Swarm of Scarabs", CPU, L.MZONE, { sequence: 1 });
    const s = ctx({ type: M.SELECT_CARD }),
      score = (c) => s.targetScore("Swarm of Scarabs", c, {});
    ok(
      score(gear) > score(exarion),
      "face-up Gearfried over the Set Exarion Universe",
    );
    ok(
      score(knight) === score(roo) && score(roo) === score(exarion),
      "Set monsters look the same (no hidden ATK)",
    );
  }
  // afdd907e (not a bug): Royal Decree is activated on the count of their Spell/Trap cards against ours, never on what a Set
  // card is. The same board with their Set card a Spell or a Trap gives the same answer.
  {
    const decree = (setCard) => {
      const { put, ctx } = board({ player: YOU, turn: 3 });
      deck(put);
      const rd = put("Royal Decree", CPU, L.SZONE, { sequence: 3 });
      put("Waboku", CPU, L.SZONE, { sequence: 4 });
      put("Legacy of Yata-Garasu", YOU, L.SZONE, { sequence: 3 });
      put("Swords of Revealing Light", YOU, L.SZONE, {
        position: 5,
        sequence: 4,
      });
      put(setCard, YOU, L.SZONE, { sequence: 2 });
      return ctx({ type: M.SELECT_CHAIN, selects: [rd] }).activation(rd, true);
    };
    ok(
      decree("Pot of Greed") === decree("Trap Hole"),
      "Royal Decree does not read their Set card",
    );
  }
  // Replays (when the review folder is present): the CPU's answer at the flagged prompt.
  const folder = "D:/Codex Exports/Replays/flags-20261210/replays/";
  if (fs.existsSync(folder)) {
    const duel = await new MobileDuel(allCards).init([data, scripts]);
    const load = (prefix) =>
      parse(
        gunzipSync(
          fs.readFileSync(
            folder + fs.readdirSync(folder).find((f) => f.startsWith(prefix)),
          ),
        ).toString(),
      );
    const play = (rec, stop) => {
      duel.start(...rec.start);
      for (let i = 0; i < rec.responses.length; i++) {
        const m = duel.pending,
          r = rec.responses[i];
        assert(m, `no prompt at ${i}`);
        if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
          continue;
        if (m.type === M.SELECT_CHAIN && r.type !== 8) {
          duel.respond({ type: 8, index: null });
          i--;
          continue;
        }
        if (i === stop) return m;
        duel.respond(r);
      }
      return duel.pending;
    };
    const label = (m, a) =>
      duel
        .choices(m)
        .find((c) => JSON.stringify(c.response) === JSON.stringify(a))?.label ||
      "";
    const answerAt = (prefix, step) => {
      const m = play(load(prefix), step);
      assert.equal(m.player, 1, "the CPU answers this prompt");
      const a = duel.auto();
      return { m, a, label: label(m, a) };
    };
    try {
      ok(
        /Thousand-Eyes Restrict/.test(answerAt("7c3c3431", 98).label),
        "7c3c3431: TER takes Giant Germ itself, no Metamorphosis",
      );
      {
        const { m, a } = answerAt("c3754bb2", 49);
        ok(
          duel.name(m.selects[a.indicies[0]].code) === "Inaba White Rabbit",
          "c3754bb2: Creature Swap gives Inaba White Rabbit",
        );
      }
      ok(
        answerAt("c4ef44d7", 4).a.index == null,
        "c4ef44d7: no Mystical Space Typhoon on Jurassic World",
      );
      {
        const { m, a } = answerAt("9eee99c4", 300);
        ok(
          duel.name(m.selects[a.indicies[0]].code) ===
            "Gearfried the Iron Knight",
          "9eee99c4: Swarm of Scarabs destroys the face-up Gearfried",
        );
      }
      // e8bdd96e (not a bug): the first Enemy Controller was negated by the player's Solemn Relic, so the second on the same
      // attacker is right.
      ok(
        /Enemy Controller/.test(answerAt("e8bdd96e", 59).label),
        "e8bdd96e: second Enemy Controller after the negated first",
      );
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261210 folder not present");
  console.log(`PASS cpu flags dec10b: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
