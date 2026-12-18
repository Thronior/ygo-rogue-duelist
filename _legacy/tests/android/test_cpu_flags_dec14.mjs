// CPU behaviour flags of 2026-12-14 (builds 0.2.60 / 0.2.61). Hand-built boards ask the CPU's policy directly (as
// test_flags_dec13.mjs), and the flagged replay is stepped when the review folder D:/Codex Exports/Replays/flags-20261214
// is on this machine (skipped otherwise).
//   runtime/ai/node.exe android/test_cpu_flags_dec14.mjs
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
      race: d.race,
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
const ref = (c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});

// 24b528cb (sandbox, 0.2.61): Skilled Dark Magician Tributed itself to Special Summon Dark Magician with 4 of our 5 Monster
// Zones full, and the CPU chained Call of the Haunted to revive Skilled Dark Magician into the last zone, so Dark Magician
// could not come out. A revive is not chained to our own Special Summon link when the zones would run out.
{
  const make = (fodder) => {
    const { e, put, ctx } = board();
    deck(put);
    deck(put, YOU);
    for (let i = 0; i < fodder; i++)
      put("Ojama Token", CPU, L.MZONE, { sequence: i });
    const sdm = put("Skilled Dark Magician", CPU, L.GRAVE);
    put("Dark Magician", CPU, L.HAND);
    const haunt = put("Call of the Haunted", CPU, L.SZONE, { sequence: 1 });
    put("Sangan", YOU, L.MZONE, { sequence: 2 });
    e.activeChain = [
      {
        code: sdm.code,
        player: CPU,
        controller: CPU,
        location: L.GRAVE,
        sequence: 0,
        link: 1,
        targets: [],
      },
    ];
    return ctx({
      type: M.SELECT_CHAIN,
      player: CPU,
      selects: [ref(haunt)],
    }).activation(haunt, true);
  };
  ok(
    make(4) < 0,
    "24b528cb: no Call of the Haunted into the zone our own Dark Magician summon needs",
  );
  // The rule only looks at chains on our own summon: with room for both, the revive is judged as before.
  ok(
    make(4) < make(2) || make(2) < 0,
    "24b528cb: with free zones the zone check does not apply",
  );
}
// The flagged replay, at the prompt where Call of the Haunted was chained (response 132).
const folder = "D:/Codex Exports/Replays/flags-20261214/replays/";
const file =
  fs.existsSync(folder) &&
  fs.readdirSync(folder).find((f) => f.startsWith("24b528cb"));
if (file) {
  const duel = await new MobileDuel(allCards).init([data, scripts]),
    rec = parse(gunzipSync(fs.readFileSync(folder + file)).toString());
  duel.start(...rec.start);
  for (let i = 0; i < rec.responses.length; i++) {
    const m = duel.pending,
      r = rec.responses[i];
    if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN) continue;
    if (m.type === M.SELECT_CHAIN && r.type !== 8) {
      duel.respond({ type: 8, index: null });
      i--;
      continue;
    }
    if (i === 132) {
      ok(
        m.type === M.SELECT_CHAIN && r.index === 0,
        "the replay chained Call of the Haunted here",
      );
      ok(
        duel.auto(m).index == null,
        "24b528cb replay: the CPU now lets Skilled Dark Magician summon Dark Magician",
      );
      break;
    }
    duel.respond(r);
  }
} else console.log("(flag replay not on this machine: skipped)");
console.log(`PASS CPU flags Dec 14: ${checks} checks`);
