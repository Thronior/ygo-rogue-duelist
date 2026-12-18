// CPU behaviour flags of 2026-12-13 (build 0.2.60), second batch. Each block names the flag it covers; the fixes carry the
// same comments in android/web/duel.js, smart_policy.js and deck_policy.js. The flagged replays are stepped when the review
// folder D:/Codex Exports/Replays/flags-20261213b is on this machine (skipped otherwise).
//   runtime/ai/node.exe android/test_flags_dec13_cpu.mjs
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
const CPU = 1;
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
try {
  // 6a11e486: a face-up Shining Angel floats from Defense Position too, so it is no longer switched to Attack for its own
  // sake (only a Set one is flipped up for it).
  {
    const { e, put, ctx } = board();
    const up = put("Shining Angel", CPU, L.MZONE, { sequence: 1, position: 4 }),
      down = put("Shining Angel", CPU, L.MZONE, { sequence: 2, position: 8 });
    put("Dark Magician", 0, L.MZONE, { sequence: 2 });
    const smart = ctx({
      type: M.SELECT_IDLECMD,
      player: CPU,
      pos_changes: [],
      summons: [],
      to_bp: true,
    });
    ok(
      smart.flipUseful("Shining Angel", up) !== true,
      "6a11e486: a face-up Defense Position Shining Angel is not flipped for its own sake",
    );
    ok(
      smart.flipUseful("Shining Angel", down) === true,
      "6a11e486: a Set Shining Angel still is",
    );
    e.destroy?.();
  }
  const folder = "D:/Codex Exports/Replays/flags-20261213b/replays/";
  if (fs.existsSync(folder)) {
    const duel = await new MobileDuel(allCards).init([data, scripts]);
    const files = fs.readdirSync(folder);
    // A run's randomized cards (ids 191000000+) are not in the replay; a stand-in with the same behaviour keeps it legal.
    const load = (prefix, map = {}) => {
      const rec = parse(
        gunzipSync(
          fs.readFileSync(folder + files.find((f) => f.startsWith(prefix))),
        ).toString(),
      );
      for (const k of [0, 1, 6, 7])
        if (Array.isArray(rec.start[k]))
          rec.start[k] = rec.start[k].map((c) => map[c] || c);
      return rec;
    };
    // Replays the record up to (not including) response `stop` (to the end without one), and returns the prompt there.
    const play = (rec, stop = Infinity) => {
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
    const S = (x) =>
      JSON.stringify(x, (k, v) => (typeof v === "bigint" ? String(v) : v));
    const label = (m, a = duel.auto()) =>
      duel.choices(m).find((c) => S(c.response) === S(a))?.label || "";
    const labels = (m) => duel.choices(m).map((c) => c.label);
    const names = (side, loc) =>
      duel
        .query(side, loc)
        .filter(Boolean)
        .map((c) => duel.name(c.code));
    // Answers `n` prompts with duel.auto() and returns their labels.
    const follow = (n) => {
      const out = [];
      for (let k = 0; k < n && duel.pending; k++) {
        const m = duel.pending,
          a = duel.auto();
        out.push(label(m, a));
        duel.respond(a);
      }
      return out;
    };
    try {
      // e1e6d119f165 (not a bug): the report is the player's own turn 1. Old Vindictive Magician and Ultimate Offering are
      // Set and Gold Sarcophagus resolved, so End Turn is the only legal move; the CPU then plays its turn 2 normally.
      {
        const m = play(load("e1e6d119"));
        ok(
          duel.turn === 1 &&
            m.type === M.SELECT_IDLECMD &&
            m.player === 0 &&
            labels(m).join() === "End turn →",
          "e1e6d119: only End Turn is left for the player",
        );
        const line = follow(40);
        ok(
          duel.turn >= 3 &&
            line.some((l) => /^(Summon|Special summon|Set) · /.test(l)),
          `e1e6d119: the CPU plays its turn 2 (${line.filter((l) => !/^Do not/.test(l))})`,
        );
      }
      // 0fc20ad116b5 (not a bug): Sudden Death set both players to 2000 LP, and the player's own relics burned the opponent
      // 8 times (3450 in all) in their first Standby Phase; the Duel ends with the player's win.
      {
        play(load("0fc20ad1"));
        ok(
          duel.turn === 1 && duel.lp[1] === 0,
          "0fc20ad1: the opponent is at 0 LP on turn 1",
        );
        follow(10);
        ok(
          duel.finished && duel.finished.player === 0,
          "0fc20ad1: the player wins the Duel",
        );
      }
      // 6a11e486: under its own Messenger of Peace (their 1500+ ATK monsters cannot attack) the CPU switched Shining Angel and
      // Fire Princess between Attack and Defense Position every turn for 25 turns.
      {
        const rec = load("6a11e486", { 191000008: 26376390 });
        let m = play(rec, 650);
        ok(
          duel.turn === 28 &&
            names(CPU, L.SZONE).includes("Messenger of Peace"),
          "6a11e486: turn 28 under Messenger of Peace",
        );
        ok(
          !/^Change position/.test(label(m)),
          "6a11e486: an Attack Position Shining Angel stays there when nothing of theirs can attack",
        );
        m = play(rec, 605);
        ok(
          !/^Change position · Shining Angel/.test(label(m)),
          "6a11e486: a face-up Defense Position Shining Angel is not switched to Attack for nothing",
        );
        m = play(rec, 746);
        ok(
          !/^Change position · Fire Princess/.test(label(m)),
          "6a11e486: an Attack Position Fire Princess is not sent back to Defense",
        );
      }
      // d8139945: Ra pays down to 100 LP for 10100 ATK when attacking the weaker of their two 1300 Bowganians wins the Duel.
      {
        const rec = load("d8139945");
        const m = play(rec, 199);
        ok(
          m.type === M.SELECT_EFFECTYN &&
            duel.name(m.code) === "The Winged Dragon of Ra" &&
            duel.auto().yes === true,
          "d8139945: Ra boosts itself",
        );
        follow(30);
        ok(
          duel.finished && duel.finished.player === 0,
          "d8139945: the boosted Ra wins the Duel",
        );
        // d8139945: under Anti-Spell Fragrance the Spells in hand are Set (no slot kept free), and a Set Monster Reincarnation is
        // activated the next turn.
        const idle = play(rec, 855);
        ok(
          names(1, L.SZONE).includes("Anti-Spell Fragrance") &&
            /^Set · /.test(label(idle)) &&
            labels(idle).includes(label(idle)),
          `d8139945: a Spell is Set under Anti-Spell Fragrance (${label(idle)})`,
        );
        ok(
          follow(60).includes("Activate · Monster Reincarnation"),
          "d8139945: the Set Monster Reincarnation is activated",
        );
      }
      // 633315ae9ec1 (not a bug, Tag Duel): every move replays legally. Sacred Phoenix of Nephthys, destroyed by Old Vindictive
      // Magician in their turn 6, came back in their next Standby Phase (turn 8) and destroyed every Spell/Trap but The Seal of
      // Orichalcos (once per turn it cannot be destroyed by card effects); then two direct attacks took 5300.
      {
        play(load("633315ae"));
        ok(
          duel.turn === 9 &&
            duel.lp[0] === 1200 &&
            names(1, L.SZONE).join() === "The Seal of Orichalcos" &&
            names(1, L.MZONE).includes("Sacred Phoenix of Nephthys"),
          "633315ae: the replay ends legally at 1200 LP",
        );
      }
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261213b folder not present");
  console.log(`PASS flags dec13 cpu: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
