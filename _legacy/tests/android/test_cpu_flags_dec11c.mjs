// CPU behaviour flags of 2026-12-11, third round (flag Dec 11). Each block names the flag it covers; the fixes carry the same
// comments in android/web/smart_policy.js and duel.js. Hand-built boards ask the CPU's policy directly, and the flagged
// replays are stepped when the review folder D:/Codex Exports/Replays/flags-20261211d is on this machine (skipped otherwise).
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
function board({ turn = 5, player = CPU, phase = 4, lp = [8000, 8000] } = {}) {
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
  // dc3cfe46, edcb2423: Book of Moon went on the monster our own Raigeki Break (or Old Vindictive Magician) was destroying.
  {
    const make = (link) => {
      const { e, put, ctx } = board();
      deck(put);
      deck(put, YOU);
      put("Gemini Elf", CPU, L.MZONE, { sequence: 1 });
      const foe = put("Vorse Raider", YOU, L.MZONE, { sequence: 2 });
      if (link)
        e.activeChain = [
          {
            code: id(link),
            player: CPU,
            targets: [{ controller: YOU, location: L.MZONE, sequence: 2 }],
            link: 1,
          },
        ];
      return ctx({ type: M.SELECT_CARD, player: CPU }).targetScore(
        "Book of Moon",
        foe,
      );
    };
    ok(
      make("Raigeki Break") < 0,
      "edcb2423: Book of Moon skips the monster our Raigeki Break destroys",
    );
    ok(
      make("Old Vindictive Magician") < 0,
      "dc3cfe46: Book of Moon skips the monster our Old Vindictive Magician destroys",
    );
    ok(
      make(null) > 0,
      "dc3cfe46: with no removal on it, their monster is still a target",
    );
  }
  // bc10c98d: Revival of Dokurorider paid Pyramid Turtle and Manju with two Dragon Zombies in hand. A face-up battle floater
  // on the field now costs more than a spent Manju or a vanilla in hand.
  {
    const { put, ctx } = board();
    deck(put);
    deck(put, YOU);
    put("Archfiend Soldier", YOU, L.MZONE, { sequence: 2 });
    const turtle = put("Pyramid Turtle", CPU, L.MZONE, {
        sequence: 2,
        position: 4,
      }),
      manju = put("Manju of the Ten Thousand Hands", CPU, L.MZONE, {
        sequence: 3,
      });
    const zombie = put("Dragon Zombie", CPU, L.HAND),
      smart = ctx({ type: M.SELECT_SUM, player: CPU });
    const cost = (c) => smart.ritualMaterialCost(c, "Dokurorider");
    ok(
      cost(turtle) > cost(zombie) && cost(turtle) > cost(manju),
      "bc10c98d: Pyramid Turtle on the field is the dearest Ritual material",
    );
  }
  const folder = "D:/Codex Exports/Replays/flags-20261211d/replays/";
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
    const nameOf = (code) => allCards.find((c) => c.id === code)?.name;
    try {
      {
        const m = play(load("dc3cfe46"), 59);
        ok(
          /Do not/.test(label(m, duel.auto())),
          "dc3cfe46: no Book of Moon on the Toon Goblin Attack Force Old Vindictive Magician destroys",
        );
      }
      {
        const m = play(load("edcb2423"), 118);
        ok(
          /Do not/.test(label(m, duel.auto())),
          "edcb2423: no Book of Moon on the Toon Gemini Elf Raigeki Break destroys",
        );
      }
      // 931bca54: D.D. Warrior Lady survived Shining Angel (1400 into 1600 DEF) with Chaos Sorcerer and Breaker still to attack;
      // she banished the Angel and they attacked directly (3000 -> 700 LP). She waits now.
      {
        const m = play(load("931bca54"), 146);
        ok(
          /No/.test(label(m, duel.auto())),
          "931bca54: D.D. Warrior Lady keeps standing for a better attacker",
        );
      }
      // bc10c98d: the Ritual pays Manju and a Dragon Zombie from the hand, and Pyramid Turtle stays.
      {
        const m = play(load("bc10c98d"), 105),
          a = duel.auto(),
          names = a.indicies.map((i) => nameOf(m.selects[i].code));
        ok(
          !names.includes("Pyramid Turtle"),
          `bc10c98d: Pyramid Turtle is not Ritual material (${names.join(", ")})`,
        );
      }
      // 503b1087: Horn of Heaven's Tribute is a Lamb Token, not the Set Botanical Lion.
      {
        const m = play(load("503b1087"), 116);
        ok(
          /Lamb Token/.test(label(m, duel.auto())),
          "503b1087: Horn of Heaven Tributes a Token",
        );
      }
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261211d folder not present");
  console.log(`PASS cpu flags dec11c: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
