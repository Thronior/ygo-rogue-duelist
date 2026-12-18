// Discord Dec 15 (Lunabell's "Ancient Gears" mod, more-gears 1.0.0): the relic "Gadget Intigration" put "you can Normal
// Summon 1 Ancient Gear monster in addition" after the moment "When your Gadget monster is Normal Summoned". The Mod Maker
// saved it, then the game dropped the relic with `"extra_normal_summon" does not work at that moment`.
// User, Dec 15 ("Allow it after when"): after a moment the extra Normal Summon lasts that turn (mod_relic_blocks.MOMENT_TOO,
// like Double Summon). The other always-on blocks (piercing, battle damage...) still need no "when" block: the game names
// the block in plain words, and the Maker's Check page and block editor say so first.
//   runtime/ai/node.exe tools/tests/test_mod_relic_moment_dec15c.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { MobileDuel, M, R, I, L } from "../../android/web/duel.js";
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const gadget = [
  {
    when: { k: "normal_summon", side: "you", monster: "set:Gadget" },
    do: [{ k: "extra_normal_summon", monster: "set:Ancient Gear" }],
  },
];
const always = [
  { do: [{ k: "extra_normal_summon", monster: "set:Ancient Gear" }] },
];
const pierce = [
  {
    when: { k: "attack_declared", side: "you" },
    if: [{ k: "it_is", monster: "set:Ancient Gear" }],
    do: [{ k: "it_pierce" }],
  },
];
const piercing = [
  { when: { k: "normal_summon", side: "you" }, do: [{ k: "pierce" }] },
];

// 1. The game (mod_relic_blocks): the moment version is accepted, says "this turn" and writes a this-turn effect.
const PY = `
import json, sys
sys.path.insert(0, 'game')
import mod_relic_blocks as m
out = {}
for name, blocks in json.loads(sys.argv[1]).items():
    try:
        m.check(blocks); out[name] = dict(ok=True, text=m.text(blocks), lua=m.lua(blocks))
    except ValueError as e:
        out[name] = dict(ok=False, error=str(e))
print(json.dumps(out))`;
const res = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    ["-B", "-c", PY, JSON.stringify({ gadget, always, pierce, piercing })],
    { cwd: ROOT, encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .pop(),
);
assert.ok(res.gadget.ok, res.gadget.error);
assert.equal(
  res.gadget.text,
  'When your "Gadget" monster is Normal Summoned: you can Normal Summon 1 "Ancient Gear" monster in addition to your Normal Summon this turn.',
);
assert.match(
  res.gadget.lua,
  /EFFECT_EXTRA_SUMMON_COUNT.*SetReset\(RESET_PHASE\+PHASE_END\)/,
  "after a moment it ends with the turn",
);
assert.ok(
  res.always.ok && /each turn\.$/.test(res.always.text),
  'with no "when" block it is every turn, as before',
);
assert.doesNotMatch(res.always.lua, /RESET_PHASE/);
assert.ok(res.pierce.ok, "the mod's other relic was always fine");
assert.ok(
  !res.piercing.ok,
  "the other always-on blocks still cannot follow a moment",
);
assert.doesNotMatch(
  res.piercing.error,
  /"pierce"/,
  "no raw block key in the message",
);
assert.match(
  res.piercing.error,
  /is always active, so it cannot follow .*take the "when" block away/,
  res.piercing.error,
);

// 2. The Mod Maker: Check page and block editor accept the moment version and still refuse piercing after a moment.
const store = await import("../../mod-maker/store.js");
const game = JSON.parse(
  fs.readFileSync(path.join(ROOT, "mod-maker/data/game-data.json"), "utf8"),
);
assert.ok(
  !game.relicBlocks.continuousOnly.includes("extra_normal_summon"),
  "game-data.json: run tools/export_mod_maker_data.py",
);
assert.ok(
  game.relicBlocks.always.includes("extra_normal_summon"),
  'it still works with no "when" block',
);
assert.deepEqual(
  store.alwaysOnAfterMoment(gadget, game.relicBlocks.continuousOnly),
  [],
);
assert.deepEqual(
  store
    .alwaysOnAfterMoment(piercing, game.relicBlocks.continuousOnly)
    .map((b) => b.k),
  ["pierce"],
);
const relics = (blocks) => ({
  "mod.json": {
    format: 1,
    id: "gear-test",
    name: "Gear Test",
    version: "1.0.0",
  },
  "relics.json": {
    add: [
      {
        key: "ancientgadget",
        name: "Gadget",
        price: 105,
        description: "x",
        blocks,
      },
    ],
  },
});
const problems = (blocks) => {
  store.project.files = relics(blocks);
  store.project.text = {};
  store.project.assets = {};
  return store
    .check(game)
    .filter((c) => c.level === "error" && /ancientgadget/.test(c.text))
    .map((c) => c.text);
};
assert.deepEqual(
  problems(gadget),
  [],
  "Lunabell's relic passes the Check page",
);
assert.ok(
  problems(piercing).some((t) =>
    /is always active, so it cannot follow a "when" block/.test(t),
  ),
);
const editor = fs.readFileSync(
  path.join(ROOT, "mod-maker/blocks-editor.js"),
  "utf8",
);
assert.match(
  editor,
  /alwaysOnAfterMoment\(v,game\.relicBlocks\.continuousOnly\)/,
  "the block editor's Save uses the same list",
);
assert.match(
  editor,
  /always===false\?'Normal Summon each turn'.*'Normal Summon this turn'/,
  'its preview says "this turn" after a moment',
);

// 3. A real duel with the relic's Lua: after Green Gadget, 1 more Normal Summon of an Ancient Gear monster that turn only.
const json = (p) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const GREEN = 41172955,
  SOLDIER = 56094445,
  KURIBOH = 40640057;
async function turns(relic) {
  const duel = await new MobileDuel([
    ...meta.cards,
    ...(meta.tokenCards || []),
  ]).init([data, scripts]);
  const add = (code, p, loc, pos, seq = 0) =>
    `Debug.AddCard(${code},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add(KURIBOH, p, "DECK", "FACEDOWN");
  [GREEN, SOLDIER, SOLDIER, KURIBOH, SOLDIER].forEach(
    (c, i) => (s += add(c, 0, "HAND", "FACEDOWN", i)),
  );
  s += "Debug.ReloadFieldEnd()\n" + (relic ? res.gadget.lua + "\n" : "");
  duel.start([], [], 8000, 8000, 0, 7, [], [], s, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  const log = [];
  for (
    let i = 0;
    i < 400 && duel.pending && !duel.finished && duel.turn <= 3;
    i++
  ) {
    const m = duel.pending;
    let r = null;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const can = m.summons.map((c) => c.code);
      log.push({ turn: duel.turn, can });
      // Turn 1: Green Gadget, then whatever may still be Normal Summoned. Turn 3: one Ancient Gear Soldier, then nothing.
      const pick =
        duel.turn === 1
          ? can.includes(GREEN)
            ? GREEN
            : can.includes(SOLDIER)
              ? SOLDIER
              : null
          : log.filter((x) => x.turn === 3).length === 1 &&
              can.includes(SOLDIER)
            ? SOLDIER
            : null;
      r = pick
        ? {
            type: R.SELECT_IDLECMD,
            action: I.SELECT_SUMMON,
            index: can.indexOf(pick),
          }
        : { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
    } else if (
      m.player === 0 &&
      (m.type === M.SELECT_CHAIN || m.type === M.SELECT_EFFECTYN) &&
      !m.forced
    ) {
      r =
        m.type === M.SELECT_CHAIN
          ? { type: R.SELECT_CHAIN, index: null }
          : { type: R.SELECT_EFFECTYN, yes: false };
    }
    duel.respond(r || duel.auto(m));
  }
  assert.deepEqual(duel.errors || [], [], "no script errors");
  const field = duel
    .query(0, L.MZONE)
    .filter(Boolean)
    .map((c) => c.code);
  duel.destroy();
  return { log, field };
}
const on = await turns(true),
  off = await turns(false);
const t1 = on.log.filter((x) => x.turn === 1),
  t3 = on.log.filter((x) => x.turn === 3);
assert.ok(
  t1[0].can.includes(GREEN) && t1[0].can.includes(KURIBOH),
  "turn 1 starts with the usual Normal Summon",
);
assert.ok(
  t1[1].can.length === 3 && t1[1].can.every((c) => c === SOLDIER),
  "after Green Gadget: only the 3 Ancient Gear Soldiers may be Normal Summoned in addition (not Kuriboh): " +
    t1[1].can,
);
assert.deepEqual(t1[2].can, [], "and only one");
assert.equal(
  on.field.filter((c) => c === SOLDIER).length +
    on.field.filter((c) => c === GREEN).length >=
    2,
  true,
  "Green Gadget and Ancient Gear Soldier are on the field",
);
assert.ok(t3[0].can.includes(SOLDIER), "turn 3: the usual Normal Summon");
assert.deepEqual(t3[1]?.can, [], "the extra Normal Summon ended with turn 1");
assert.deepEqual(
  off.log.filter((x) => x.turn === 1)[1].can,
  [],
  "without the relic, Green Gadget used the turn's Normal Summon",
);
console.log("test_mod_relic_moment_dec15c: ok");
