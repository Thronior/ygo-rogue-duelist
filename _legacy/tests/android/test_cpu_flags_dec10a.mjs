// CPU behaviour flags of 2026-12-10, part A (flag Dec 10 / Discord Dec 10). Each block names the flag or Discord report it
// covers; the fixes carry the same comments in android/web/duel.js and smart_policy.js. Hand-built boards ask the CPU's policy
// directly. The flagged replays are then stepped when the review folder D:/Codex Exports/Replays/flags-20261210 is on this
// machine (skipped otherwise).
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
  // 3ac80e45: under a must-attack effect (their Barbarian's Rage) the core offers no Main Phase 2 / End Phase. Panther Warrior's
  // declared attack asks for its Tribute; the CPU refused the stronger Giant Orc, the core brought the same declaration back and
  // the duel stood still. A forced attack pays the cost; an attack that can be stopped still declines it.
  for (const canStop of [true, false]) {
    const { e, put } = board({ phase: 8 });
    deck(put);
    const orc = put("Giant Orc", CPU, L.MZONE, { sequence: 1 });
    const panther = put("Panther Warrior", CPU, L.MZONE, { sequence: 2 });
    Object.assign(e, {
      selectionHint: 500,
      effect: null,
      attacker: {
        code: panther.code,
        controller: CPU,
        location: L.MZONE,
        sequence: 2,
        player: CPU,
        canStop,
      },
    });
    const a = e.auto({
      type: M.SELECT_UNSELECT_CARD,
      player: CPU,
      can_finish: true,
      can_cancel: true,
      min: 1,
      max: 1,
      select_cards: [{ ...orc }],
      unselect_cards: [],
    });
    if (canStop)
      ok(
        a.index === null,
        "an attack that can be stopped keeps the 2200 Giant Orc (no lethal)",
      );
    else
      ok(
        a.index === 0,
        "a forced Panther Warrior attack Tributes Giant Orc instead of cancelling forever",
      );
  }
  // 50dc7792: their face-up The Wicked Dreadroot halves every other monster, so a monster forecast from the hand is halved too.
  {
    const { put, ctx } = board();
    deck(put);
    put("The Wicked Dreadroot", YOU, L.MZONE, { sequence: 2, attack: 4000 });
    put("La Jinn the Mystical Genie of the Lamp", YOU, L.MZONE, {
      sequence: 3,
      attack: 900,
    });
    const jam = put("Revival Jam", CPU, L.HAND);
    const s = ctx(idle({ summons: [jam], monster_sets: [jam] }));
    ok(
      s.projectedAttack(jam) === 750 && s.projectedDefense(jam) === 250,
      `Revival Jam lands at 750/250 beside Dreadroot (${s.projectedAttack(jam)}/${s.projectedDefense(jam)})`,
    );
    const plain = board();
    deck(plain.put);
    plain.put("La Jinn the Mystical Genie of the Lamp", YOU, L.MZONE);
    const j2 = plain.put("Revival Jam", CPU, L.HAND);
    ok(
      plain.ctx(idle({ summons: [j2] })).projectedAttack(j2) === 1500,
      "without Dreadroot it stays 1500",
    );
    const negated = board();
    deck(negated.put);
    negated.put("The Wicked Dreadroot", YOU, L.MZONE, { position: 8 });
    const j3 = negated.put("Revival Jam", CPU, L.HAND);
    ok(
      negated.ctx(idle({ summons: [j3] })).projectedAttack(j3) === 1500,
      "a face-down Dreadroot halves nothing",
    );
  }
  // Discord Dec 10 (Cezas, #cpu-improvement): Snipe Hunter kept targeting Blue-Eyes Shining Dragon, which negates any effect
  // that targets it. It is never Snipe Hunter's target; a Set card beside it still is.
  {
    const { e, put, ctx } = board();
    deck(put);
    const hunter = put("Snipe Hunter", CPU, L.MZONE);
    put("Kuriboh", CPU, L.HAND);
    put("Kuriboh", CPU, L.HAND);
    const shining = put("Blue-Eyes Shining Dragon", YOU, L.MZONE, {
      attack: 3000,
    });
    const set = put("Mirror Force", YOU, L.SZONE, { sequence: 1 });
    e.effect = { code: hunter.code, player: CPU };
    const s = ctx({ type: M.SELECT_CARD });
    ok(
      s.targetScore("Snipe Hunter", shining, {}) === -1000000000,
      "Blue-Eyes Shining Dragon is never the target",
    );
    ok(s.targetScore("Snipe Hunter", set, {}) > 0, "the Set card is");
    const only = board();
    deck(only.put);
    const h2 = only.put("Snipe Hunter", CPU, L.MZONE);
    only.put("Kuriboh", CPU, L.HAND);
    only.put("Blue-Eyes Shining Dragon", YOU, L.MZONE, { attack: 3000 });
    ok(
      !(only.ctx(idle({ activates: [h2] })).activation(h2) > 0),
      "with Shining Dragon as their only card, no discard for Snipe Hunter",
    );
  }
  // Replays (when the review folder is present).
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
    const playOn = (prefix, steps, from = Infinity) => {
      play(load(prefix), from);
      const done = [];
      for (let k = 0; k < steps && duel.pending && !duel.finished; k++) {
        const m = duel.pending,
          a = duel.auto();
        done.push(`P${m.player} ${label(m, a)}`);
        duel.respond(a);
      }
      return done;
    };
    try {
      {
        const done = playOn("3ac80e45", 4);
        ok(
          /Attack · Panther Warrior/.test(done[0]) &&
            /Select · Giant Orc/.test(done[1]) &&
            !/Panther Warrior/.test(done[2]),
          `3ac80e45: the forced Panther Warrior pays with Giant Orc and the duel moves on (${done.join(" / ")})`,
        );
      }
      {
        const done = playOn("e802a418", 3);
        ok(
          /Attack · Berserk Gorilla/.test(done[0]),
          "e802a418: the forced Berserk Gorilla attacks (fixed in 0.2.56, flag Dec 9 6aa32c3f6a)",
        );
      }
      // 01dc82cf: not a bug. Their Marauding Captain keeps their other Warriors from being attacked and Protect the Weak (their
      // relic) keeps the Captain, their lowest-ATK monster, from being attacked: the core offers the CPU no attack at all.
      {
        const m = play(load("01dc82cf"), 115);
        ok(
          m.type === M.SELECT_BATTLECMD &&
            m.player === 1 &&
            m.attacks.length === 0,
          "01dc82cf: no attack was possible",
        );
      }
      ok(
        !/Summon · Revival Jam/.test(answerAt("50dc7792", 320).label),
        "50dc7792: Revival Jam is not summoned into Dreadroot's halving",
      );
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261210 folder not present");
  console.log(`PASS cpu flags dec10a: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
