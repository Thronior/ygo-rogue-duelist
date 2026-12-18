// Behaviour flags of 2026-12-12 (flag Dec 12, build 0.2.57). Each block names the flag it covers; the fixes carry the same
// comments in android/web/duel.js and smart_policy.js. Hand-built boards ask the CPU's policy directly, and the flagged
// replays are stepped when the review folder D:/Codex Exports/Replays/flags-20261212 is on this machine (skipped otherwise).
//   runtime/ai/node.exe android/test_flags_dec12.mjs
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
function board({ turn = 4, player = CPU, phase = 4, lp = [8000, 8000] } = {}) {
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
    aiModifiers: { activeRelics: [[], []], firstPlayer: 0 },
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
try {
  // 6ae9e3e3: Tribute to the Doomed went twice at a Gagagigo that A Legendary Ocean made Level 3 while Aegis of the Ocean
  // Dragon Lord (resolved this turn) kept it from destruction. duel.js stamps oceanAegis; removalAffects and battleProof read it.
  {
    // aegisTurn: the turn Aegis resolved (null: never); level: Gagagigo's current Level. Returns Tribute to the Doomed's target
    // score for it (the replay below checks the activation) and whether battle can destroy it.
    const make = (aegisTurn, level = 3, turn = 4) => {
      const { e, put, ctx } = board({ turn });
      deck(put);
      deck(put, YOU);
      put("Tribute to the Doomed", CPU, L.HAND);
      put("Kuriboh", CPU, L.HAND);
      const gagagigo = put("Gagagigo", YOU, L.MZONE, { sequence: 2, level });
      if (aegisTurn != null)
        e.oceanAegis = [`${aegisTurn}/${e.presentationDuel}`, null];
      const smart = ctx({ type: M.SELECT_CARD, player: CPU });
      return {
        score: smart.targetScore("Tribute to the Doomed", gagagigo),
        battleProof: smart.battleProof(gagagigo),
      };
    };
    {
      const r = make(4);
      ok(
        r.score < 0,
        "6ae9e3e3: Aegis keeps their Level 3 WATER monster from Tribute to the Doomed",
      );
      ok(
        r.battleProof,
        "6ae9e3e3: Aegis also keeps it from destruction by battle",
      );
    }
    ok(make(null).score > 0, "6ae9e3e3: without Aegis it is a target");
    ok(make(4, 3, 6).score > 0, "6ae9e3e3: last turn's Aegis has ended");
    ok(
      make(4, 4).score > 0,
      "6ae9e3e3: a Level 4 WATER monster is not covered",
    );
  }
  const folder = "D:/Codex Exports/Replays/flags-20261212/replays/";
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
    // Replays the record up to (not including) response `stop`, and returns the prompt there.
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
    const hand = (side) =>
      duel.query(side, L.HAND).map((c) => duel.name(c.code));
    try {
      // 14cd5cc2 (not a bug): the White Magical Hat in the player's hand is Echo Glass's copy of the first Level 4 or lower
      // monster the opponent summoned; Ordeal of a Traveler's wrong guess returned the attacking Hat to its owner's hand.
      {
        const rec = load("14cd5cc2");
        play(rec, 12);
        ok(
          !hand(YOU).includes("White Magical Hat"),
          "14cd5cc2: no Hat in the player's hand before the summon",
        );
        play(rec, 13);
        ok(
          hand(YOU).includes("White Magical Hat"),
          "14cd5cc2: Echo Glass copies the summoned Hat into the player's hand",
        );
        play(rec, 22);
        ok(
          hand(CPU).includes("White Magical Hat") &&
            hand(YOU).filter((n) => n === "White Magical Hat").length === 1,
          "14cd5cc2: Ordeal of a Traveler returns the attacking Hat to the opponent's hand",
        );
      }
      // 6ae9e3e3: with Aegis resolved, the CPU opens with Pot of Greed, not Tribute to the Doomed on the protected Gagagigo.
      {
        const m = play(load("6ae9e3e3"), 19);
        ok(
          !/Tribute to the Doomed/.test(label(m, duel.auto())),
          "6ae9e3e3: no Tribute to the Doomed into Aegis",
        );
      }
      // 8f64fc8e: Kaiser Sea Horse alone pays Blue-Eyes White Dragon's two Tributes. The CPU picked it, then took it back
      // (the first choice left), forever. It now finishes and the Blue-Eyes arrives.
      {
        play(load("8f64fc8e"), 49);
        let summoned = false;
        for (let k = 0; k < 6 && duel.pending && !summoned; k++) {
          const m = duel.pending,
            a = duel.auto();
          ok(
            !/^Unselect/.test(label(m, a)),
            "8f64fc8e: the CPU never unselects its Tribute",
          );
          duel.respond(a);
          summoned = duel
            .query(CPU, L.MZONE)
            .some((c) => c && duel.name(c.code) === "Blue-Eyes White Dragon");
        }
        ok(
          summoned,
          "8f64fc8e: Blue-Eyes White Dragon is Tribute Summoned with Kaiser Sea Horse",
        );
      }
      // a768eb3c (not a bug): the CPU attacks a monster it beats (White Magician Pikeru into a 650 ATK Old Vindictive Magician),
      // and holds its 1000-1400 ATK monsters (under its own Messenger of Peace) back from 1400-4800 DEF and Set flip monsters.
      {
        const m = play(load("a768eb3c"), 383);
        ok(
          /^Attack/.test(label(m, duel.auto())),
          "a768eb3c: the CPU attacks when it wins the battle",
        );
      }
      // b91bba0a (not a bug): Tactical Espionage Expert stops Traps only in response to its Normal Summon (official ruling);
      // the opponent got no Trap window then, and Waboku came later, at the attack declaration.
      {
        play(load("b91bba0a"), 50);
        const m = duel.pending;
        ok(
          m?.type === M.SELECT_IDLECMD && m.player === YOU,
          "b91bba0a: no Trap in response to Tactical Espionage Expert's summon",
        );
      }
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261212 folder not present");
  console.log(`PASS flags dec12: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
