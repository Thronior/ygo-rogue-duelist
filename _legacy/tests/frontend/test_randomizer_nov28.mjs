// Randomizer fixes of Nov 28 (Discord Nov 27-28). Runs tests/game/test_randomizer_nov28.py (generator checks: no Exodia /
// Destiny Board piece names, at most GENRE_CAP effect categories) and plays its cards in the duel engine:
//  1. "Shinato's Ark" with Swords of Revealing Light's effect (a Normal Spell): stays on the field, the opponent's monsters
//     cannot attack, destroyed in the opponent's 3rd End Phase (it went to the GY at once). Nightmare's Steelcage too.
//  2. "Darkness Approaches" with Wave-Motion Cannon's effects: after 2 of your Standby Phases, sending it inflicts 2000
//     (its cost cleared the count first: 0 damage).
//  3. Slifer / Obelisk / Ra blocks on a Level 4 monster: "cannot be Normal Set" holds (they could be Set).
//  4. Reload's block (all=True): the player chooses how many cards to shuffle (it took the whole hand).
//  Also: the Python genre patterns are the client's (android/web/card-genres.js), and the client counts the same.
//   runtime/ai/node.exe tests/frontend/test_randomizer_nov28.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, L, I, B } from "../../android/web/engine.js";
import { GENRES } from "../../android/web/card-genres.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "android", "web");
const readJson = (file) =>
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const file = path.join(os.tmpdir(), `randomizer-nov28-${process.pid}.json`);
const fails = [];
try {
  execFileSync(
    path.join(ROOT, "python", "python.exe"),
    [
      "-B",
      path.join(ROOT, "tests", "game", "test_randomizer_nov28.py"),
      "--engine-cards",
      file,
    ],
    { stdio: "inherit" },
  );
} catch {
  fails.push("generator checks (tests/game/test_randomizer_nov28.py) failed");
}
if (!fs.existsSync(file)) {
  console.log("FAIL no engine cards were written");
  process.exit(1);
}
const { cards, genres: pyGenres } = readJson(file);
fs.rmSync(file, { force: true });

// the Python patterns are the client's
for (const g of GENRES) {
  if (!g.pattern || g.pattern === "(?!)" || g.flag) continue;
  if (["flip-effect", "fusion-material", "ritual", "equip"].includes(g.id)) {
    if (pyGenres[g.id]) fails.push(`${g.id} is a kind of card, not counted`);
    continue;
  }
  if (pyGenres[g.id] !== g.pattern)
    fails.push(`genre ${g.id}: Python ${pyGenres[g.id]} / client ${g.pattern}`);
}

const meta = readJson(path.join(WEB, "content.json"));
const data = readJson(path.join(WEB, "engine-data.json"));
const scripts = readJson(path.join(WEB, "scripts.json"));
// RANDOMIZER_LUA=<file>: play another randomizer.lua (to see the old one fail)
scripts["randomizer.lua"] = fs.readFileSync(
  process.env.RANDOMIZER_LUA ||
    path.join(ROOT, "data", "randomizer", "randomizer.lua"),
  "utf8",
);
for (const { card, script } of Object.values(cards)) {
  data[card.id] = card.data;
  scripts[`c${card.id}.lua`] = script;
}
const engine = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
  ...Object.values(cards).map((g) => g.card),
]).init([data, scripts]);
const normals = meta.cards.filter(
  (c) =>
    c.data &&
    c.data.type & 0x10 &&
    c.data.type & 1 &&
    c.level <= 4 &&
    c.atk >= 1000,
);
const theirs = Array.from(
  { length: 40 },
  (_, i) => normals[i % normals.length].id,
);
const NEUTRAL = "-- SHADOW_RUN_RNG 2";
const idle = (action, index = null) => ({
  type: R.SELECT_IDLECMD,
  action,
  index,
});
const on = (p, loc, code) => engine.query(p, loc).some((c) => c?.code === code);

// Plays player 0 with `mine` (idle prompts) until `until` says stop; player 1 is the game's CPU.
function play(deck, mine, until, maxTurn = 9) {
  engine.errors.length = 0;
  let state = engine.start(deck, theirs, 8000, 8000, 5, 11, [], [], NEUTRAL),
    steps = 0;
  while (!state.finished && steps++ < 4000 && state.turn <= maxTurn) {
    const m = engine.pending;
    if (until(m, state)) break;
    let response = null;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD)
      response = mine(m, state) || idle(I.TO_EP);
    else if (m.player === 0 && m.type === M.SELECT_BATTLECMD)
      response = { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null };
    else if (m.player === 0 && mine.other) response = mine.other(m, state);
    state = engine.respond(response || engine.auto());
  }
  if (engine.errors.length)
    fails.push(
      `Lua errors: ${engine.errors.slice(0, 2).join(" | ").slice(0, 300)}`,
    );
  return state;
}

// 1. Swords of Revealing Light's block, and Nightmare's Steelcage
for (const [key, turns, lockBoth] of [
  ["swords", 3, false],
  ["steelcage", 2, true],
]) {
  const code = cards[key].card.id;
  let used = false,
    staying = null,
    attacks = 0,
    gone = null;
  play(
    Array(40).fill(code),
    (m) => {
      if (used) return null;
      const i = m.activates.findIndex((c) => c.code === code);
      if (i < 0) return null;
      used = true;
      return idle(I.SELECT_ACTIVATE, i);
    },
    (m, s) => {
      if (
        used &&
        staying === null &&
        m.type === M.SELECT_IDLECMD &&
        m.player === 0
      )
        staying = on(0, L.SZONE, code);
      if (
        staying &&
        m.type === M.SELECT_BATTLECMD &&
        m.player === 1 &&
        engine.query(0, L.SZONE).some((c) => c?.code === code)
      )
        attacks += m.attacks.length;
      // the opponent's turns are 2, 4, 6: gone after its turn 2 * turns
      if (staying && s.turn === 2 * turns + 1 && gone === null)
        gone = !on(0, L.SZONE, code);
      if (
        staying &&
        s.turn === 2 * turns &&
        m.player === 1 &&
        m.type === M.SELECT_IDLECMD &&
        !on(0, L.SZONE, code)
      )
        gone = "early";
      return gone !== null;
    },
  );
  console.log(
    `${key}: activated ${used}, stays on the field ${staying}, opponent attacks offered ${attacks}, destroyed after the opponent's End Phase ${turns}: ${gone}`,
  );
  if (!used) fails.push(`${key}: never activated`);
  else if (!staying) fails.push(`${key}: went to the GY when it resolved`);
  else {
    if (attacks)
      fails.push(`${key}: the opponent could attack ${attacks} times`);
    if (gone !== true)
      fails.push(
        `${key}: not destroyed after the opponent's End Phase ${turns} (${gone})`,
      );
  }
}

// 2. Wave-Motion Cannon's blocks
{
  const code = cards.wave.card.id;
  let placed = false,
    fired = false,
    lpBefore = null,
    lpAfter = null;
  play(
    Array(40).fill(code),
    (m, s) => {
      if (!placed) {
        const i = m.activates.findIndex(
          (c) => c.code === code && c.location === L.HAND,
        );
        if (i >= 0) {
          placed = true;
          return idle(I.SELECT_ACTIVATE, i);
        }
      }
      if (placed && !fired && s.turn >= 5) {
        const i = m.activates.findIndex(
          (c) => c.code === code && c.location === L.SZONE,
        );
        if (i >= 0) {
          fired = true;
          lpBefore = engine.lp[1];
          return idle(I.SELECT_ACTIVATE, i);
        }
      }
      return null;
    },
    (m, s) => {
      if (
        fired &&
        lpAfter === null &&
        m.type === M.SELECT_IDLECMD &&
        m.player === 0
      ) {
        lpAfter = engine.lp[1];
        return true;
      }
      return false;
    },
    7,
  );
  console.log(
    `wave: placed ${placed}, sent ${fired}, opponent LP ${lpBefore} -> ${lpAfter}`,
  );
  if (!fired)
    fails.push(
      "wave: the damage effect was never offered after two Standby Phases",
    );
  else if (lpBefore - lpAfter !== 2000)
    fails.push(
      `wave: inflicted ${lpBefore - lpAfter}, expected 2000 (2 Standby Phases)`,
    );
}

// 3. "cannot be Normal Set" on the Egyptian God blocks (a Level 4 dealt card)
for (const key of ["slifer", "obelisk", "ra"]) {
  const code = cards[key].card.id;
  let seen = null;
  play(
    Array(40).fill(code),
    (m) => null,
    (m) => {
      if (
        m.type === M.SELECT_IDLECMD &&
        m.player === 0 &&
        engine.query(0, L.HAND).some((c) => c?.code === code)
      ) {
        seen = {
          sets: m.monster_sets.filter((c) => c.code === code).length,
          otherSets: m.monster_sets.filter((c) => c.code !== code).length,
        };
        return true;
      }
      return false;
    },
    3,
  );
  console.log(
    `${key}: Normal Set offered ${seen?.sets} times (other monsters ${seen?.otherSets})`,
  );
  if (!seen) fails.push(`${key}: never in the hand`);
  else if (seen.sets) fails.push(`${key}: could be Normal Set`);
}

// 4. Reload's block: choose how many
{
  const code = cards.reload.card.id;
  let used = false,
    ask = null,
    handBefore = 0,
    handAfter = null;
  const mine = (m) => {
    if (used) return null;
    const i = m.activates.findIndex((c) => c.code === code);
    if (i < 0) return null;
    used = true;
    handBefore = engine.query(0, L.HAND).filter(Boolean).length;
    return idle(I.SELECT_ACTIVATE, i);
  };
  mine.other = (m) => {
    if (
      used &&
      !ask &&
      (m.type === M.SELECT_CARD || m.type === M.SELECT_UNSELECT_CARD)
    ) {
      ask = {
        type: m.type,
        min: m.min,
        max: m.max,
        offered: (m.selects || m.select_cards || []).length,
      };
      if (m.type === M.SELECT_CARD)
        return { type: R.SELECT_CARD, indicies: [0] };
    }
    return null;
  };
  play(
    Array(40).fill(code),
    mine,
    (m) => {
      if (
        used &&
        ask &&
        handAfter === null &&
        m.type === M.SELECT_IDLECMD &&
        m.player === 0
      ) {
        handAfter = engine.query(0, L.HAND).filter(Boolean).length;
        return true;
      }
      return false;
    },
    2,
  );
  console.log(
    `reload: activated ${used}, asked ${JSON.stringify(ask)}, hand ${handBefore} -> ${handAfter}`,
  );
  if (!used) fails.push("reload: never activated");
  else if (!ask)
    fails.push("reload: the player was not asked which cards to shuffle");
  else {
    if (!(ask.min <= 1 && ask.max > 1))
      fails.push(
        `reload: the choice is not "any number" (${ask.min}-${ask.max})`,
      );
    if (handAfter !== handBefore - 1)
      fails.push(
        `reload: hand ${handBefore} -> ${handAfter}, expected ${handBefore - 1} (the Spell used, 1 card shuffled and 1 drawn)`,
      );
  }
}

engine.destroy?.();
for (const f of fails) console.log("FAIL", f);
if (fails.length) process.exit(1);
console.log(
  "PASS: Swords and Steelcage stay and lock attacks, Wave-Motion damage counts, the God blocks cannot be Set, Reload lets you choose, genre patterns match the client",
);
