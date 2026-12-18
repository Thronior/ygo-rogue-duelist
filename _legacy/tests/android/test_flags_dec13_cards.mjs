// Card reports of 2026-12-13 (build 0.2.60): Tsukuyomi's flip loop (flag ca442a82590e), Castle of Dark Illusions (Discord),
// The Shallow Grave (Discord), Lord of D. (flag fc428cc1b825) and "I can't attack" (flag dff3d69b4053). The fix carries the
// flag id in android/web/smart_policy.js; the rest are checked against the engine and the flagged replays (skipped when
// D:/Codex Exports/Replays/flags-20261213b is not on this machine).
//   runtime/ai/node.exe android/test_flags_dec13_cards.mjs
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
const hand = (e, c) => ({
  code: c.code,
  controller: c.controller,
  location: c.location,
  sequence: c.sequence,
});
const duel = await new MobileDuel(allCards).init([data, scripts]);
const labels = (m = duel.pending) => duel.choices(m).map((c) => c.label);
const pick = (re) => {
  const c = duel.choices(duel.pending).find((c) => re.test(c.label));
  assert(c, `no ${re} in ${labels()}`);
  duel.respond(c.response);
};
const names = (side, loc) =>
  duel
    .query(side, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
try {
  // ca442a82590e: Tsukuyomi's flip trigger is mandatory ("Target 1 face-up monster on the field"). Two Set Tsukuyomi were
  // Flip Summoned against a lone face-down monster, each turned itself face-down again, and they never attacked.
  {
    const make = (foe) => {
      const { e, put, ctx } = board();
      deck(put);
      deck(put, YOU);
      const a = put("Tsukuyomi", CPU, L.MZONE, { sequence: 1, position: 8 }),
        b = put("Tsukuyomi", CPU, L.MZONE, { sequence: 2, position: 8 });
      put(foe[0], YOU, L.MZONE, { sequence: 2, position: foe[1] });
      const c = ctx({
        type: M.SELECT_IDLECMD,
        player: CPU,
        pos_changes: [hand(e, a), hand(e, b)],
        summons: [],
        to_bp: true,
      });
      return c.flipUseful("Tsukuyomi", a);
    };
    ok(
      make(["Witch of the Black Forest", 8]) === false,
      "ca442a82590e: no Tsukuyomi flip with nothing face-up but itself",
    );
    ok(
      make(["Gemini Elf", 1]) === true,
      "ca442a82590e: Tsukuyomi flips to turn their face-up Gemini Elf face-down",
    );
    // Forced to pick among our own face-up monsters, it takes a Tsukuyomi, not a 1900 attacker of ours.
    const { e, put, ctx } = board();
    deck(put);
    deck(put, YOU);
    const tsuku = put("Tsukuyomi", CPU, L.MZONE, { sequence: 1 }),
      elf = put("Gemini Elf", CPU, L.MZONE, { sequence: 2 });
    put("Witch of the Black Forest", YOU, L.MZONE, {
      sequence: 2,
      position: 8,
    });
    const c = ctx({
      type: M.SELECT_CARD,
      player: CPU,
      selects: [hand(e, tsuku), hand(e, elf)],
      min: 1,
      max: 1,
    });
    ok(
      c.targetScore("Tsukuyomi", tsuku, {}) >
        c.targetScore("Tsukuyomi", elf, {}),
      "ca442a82590e: Tsukuyomi turns itself down before another monster of ours",
    );
  }
  // Discord (Hootch, 2026-12-13), not a bug: Castle of Dark Illusions gives the Zombies on the field when it flips 200 ATK/DEF,
  // then 200 more in each of its controller's next 4 Standby Phases ("those Zombie-Type monsters": later Zombies get nothing).
  {
    const CASTLE = id("Castle of Dark Illusions"),
      SKULL = id("Skull Servant");
    duel.start(
      Array.from({ length: 40 }, (_, i) => (i % 2 ? CASTLE : SKULL)),
      Array(40).fill(id("Kuriboh")),
      8000,
      8000,
      5,
      7,
    );
    const skull = () =>
      duel
        .query(0, L.MZONE)
        .find((c) => c && duel.name(c.code) === "Skull Servant");
    const endTurn = () => {
      pick(/End turn/);
      for (
        let k = 0;
        k < 60 &&
        !(duel.pending.type === M.SELECT_IDLECMD && duel.pending.player === 0);
        k++
      ) {
        const end = duel
          .choices(duel.pending)
          .find((c) => /End turn|Do not/.test(c.label));
        duel.respond(end ? end.response : duel.auto());
      }
    };
    pick(/^Set · Castle of Dark Illusions/);
    duel.respond(duel.auto());
    endTurn();
    pick(/^Summon · Skull Servant/);
    while (duel.pending.type !== M.SELECT_IDLECMD) duel.respond(duel.auto());
    pick(/^Change position · Castle of Dark Illusions/);
    while (duel.pending.type !== M.SELECT_IDLECMD) duel.respond(duel.auto());
    const seen = [skull().attack];
    for (let t = 0; t < 5; t++) {
      endTurn();
      seen.push(skull().attack);
    }
    ok(
      JSON.stringify(seen) === "[500,700,900,1100,1300,1300]",
      `Castle of Dark Illusions: Skull Servant 300 -> +200 on flip, +200 for 4 Standby Phases (${seen})`,
    );
  }
  // Discord, not a bug: The Shallow Grave targets 1 monster in each player's GY (OCG/TCG rulings: activation needs a legal
  // target in each GY and a free Monster Zone on each side), so it cannot be activated while either GY has no monster.
  {
    const SG = id("The Shallow Grave"),
      SKULL = id("Skull Servant"),
      grave = (side) =>
        `Debug.AddCard(${SKULL},${side},${side},LOCATION_GRAVE,0,POS_FACEUP)\n`;
    const can = (lua) => {
      duel.start(
        Array(40).fill(SG),
        Array(40).fill(SKULL),
        8000,
        8000,
        5,
        7,
        [],
        [],
        lua,
      );
      return labels().some((l) => /^Activate · The Shallow Grave/.test(l));
    };
    ok(!can(""), "The Shallow Grave: no activation with both GYs empty");
    ok(
      !can(grave(0)),
      "The Shallow Grave: no activation with a monster only in our GY",
    );
    ok(
      can(grave(0) + grave(1)),
      "The Shallow Grave: activated with a monster in each GY",
    );
  }
  const folder = "D:/Codex Exports/Replays/flags-20261213b/replays/";
  if (fs.existsSync(folder)) {
    const files = fs.readdirSync(folder);
    const load = (prefix) =>
      parse(
        gunzipSync(
          fs.readFileSync(folder + files.find((f) => f.startsWith(prefix))),
        ).toString(),
      );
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
    const label = (m, a = duel.auto()) =>
      duel
        .choices(m)
        .find((c) => JSON.stringify(c.response) === JSON.stringify(a))?.label ||
      "";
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
    // ca442a82590e: on turns 8, 10 and 12 the CPU flipped both Set Tsukuyomi with no face-up monster of the player's out.
    {
      const rec = load("ca442a82590e");
      for (const stop of [59, 75, 92]) {
        play(rec, stop);
        const turn = duel.turn;
        const line = follow(10).filter((l, k) => k < 10);
        ok(
          duel.turn >= turn && !line.includes("Change position · Tsukuyomi"),
          `ca442a82590e: no Tsukuyomi flip at response ${stop} (${line})`,
        );
      }
    }
    // fc428cc1b825 (not a bug): Widespread Ruin destroyed the attacking Tyhone #2 beside Lord of D., but it does not target
    // ("Destroy the Attack Position monster ... with the highest ATK"), so Lord of D. does not stop it.
    {
      const m = play(load("fc428cc1b825"), 77);
      ok(
        m.type === M.SELECT_CHAIN &&
          m.player === CPU &&
          names(YOU, L.MZONE).includes("Lord of D.") &&
          names(YOU, L.MZONE).includes("Tyhone #2"),
        "fc428cc1b825: Tyhone #2 attacks beside Lord of D.",
      );
      const before = duel.logs.length;
      duel.respond({
        type: 8,
        index: duel
          .choices(m)
          .findIndex((c) => /Widespread Ruin/.test(c.label)),
      });
      for (let k = 0; k < 3 && duel.pending?.type === M.SELECT_CHAIN; k++)
        duel.respond({ type: 8, index: null });
      const fresh = duel.logs.slice(0, duel.logs.length - before);
      ok(
        names(YOU, L.GRAVE).includes("Tyhone #2") &&
          !fresh.includes("Effect target selected"),
        `fc428cc1b825: Widespread Ruin destroys Tyhone #2 without targeting (${fresh})`,
      );
      ok(
        !/EFFECT_FLAG_CARD_TARGET/.test(
          scripts["c77754944.lua"] ||
            fs.readFileSync(
              root + "third_party/CardScripts/official/c77754944.lua",
              "utf8",
            ),
        ),
        "fc428cc1b825: Widespread Ruin has no target",
      );
    }
    // dff3d69b4053 (not a bug): the CPU's face-up Thousand-Eyes Restrict ("Other monsters cannot change their battle
    // positions or attack") holds Freed the Brave Wanderer and King Tiger Wanghu.
    {
      const m = play(load("dff3d69b4053"));
      const ter = duel
        .query(CPU, L.MZONE)
        .find((c) => c && duel.name(c.code) === "Thousand-Eyes Restrict");
      ok(
        m.type === M.SELECT_BATTLECMD &&
          ter &&
          ter.position & 5 &&
          !m.attacks.length,
        "dff3d69b4053: no attack while their Thousand-Eyes Restrict is face-up",
      );
    }
  } else console.log("SKIP replay checks: flags-20261213b folder not present");
  console.log(`PASS flags dec13 cards: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  try {
    duel.destroy();
  } catch {}
}
