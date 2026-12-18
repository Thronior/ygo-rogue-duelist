// Draft Duels "Starter relics" (user, 2026-12-01): each loadout's starter relic, or the duel relic replacing a starter
// that only acts outside duels (android/web/draft-starters.js). Checks the table against the game data, then plays a
// few starters and replacements in the engine for their owner on both seats (passives.multiplayer_script, as Draft does).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import {
  STARTER_REPLACEMENTS,
  STARTER_RANDOM,
  STARTER_RANDOM_POOL,
  DUEL_STARTERS_OUTSIDE_DRAFT_POOL,
  draftStarter,
  loadoutStarter,
} from "./web/draft-starters.js";
import { draftBlocked } from "./web/draft-character-select.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const draft = new Set(
    json("multiplayer/cloudflare/draft-relics.json").map((r) => r.key),
  ),
  fused = new Set(meta.fusedRelics);
const hidden = new Set(
  Object.entries(json("data/loadout-relics.json"))
    .filter(([k]) => !k.startsWith("_"))
    .flatMap(([, v]) => v),
);
const all = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = all.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      "import sys;sys.path.insert(0,'.');sys.path.insert(0,'game');" + code,
    ],
    { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } },
  );
const seat = (relics, side) =>
  py(
    `import draft_relics as d,passives;print(passives.multiplayer_script(dict(d._base(0),artifacts=${JSON.stringify(relics)}),${side}))`,
  );
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};

// 1. The table: every Draft loadout (not Copycat's standard or Dueling Engine) gets a relic that acts in a duel.
const rows = [];
for (const i of meta.playable) {
  const c = meta.characters[i];
  for (const variant of c.alternate ? [0, 1] : [0]) {
    if (draftBlocked(c, variant)) continue;
    const own = loadoutStarter(c, variant),
      key = draftStarter(i, variant, own),
      swap = STARTER_REPLACEMENTS[`${i}:${variant}`];
    rows.push({ i, variant, own, key, swap });
    ok(key, `${c.name} v${variant}: has a starter`);
    // A starter outside the Draft list must either be replaced or be one of the checked duel starters.
    if (!swap)
      ok(
        draft.has(own) || DUEL_STARTERS_OUTSIDE_DRAFT_POOL.includes(own),
        `${c.name} v${variant}: ${own} is not a duel relic in Draft and has no replacement`,
      );
    else
      ok(
        swap[1] === own,
        `${c.name} v${variant}: the table replaces ${swap[1]}, the loadout now starts with ${own}`,
      );
  }
}
for (const [k, [key, own, reason]] of Object.entries(STARTER_REPLACEMENTS)) {
  const [i, v] = k.split(":").map(Number);
  ok(
    rows.some((r) => r.i === i && r.variant === v),
    `${k}: a playable Draft loadout`,
  );
  ok(
    !draft.has(own) && !DUEL_STARTERS_OUTSIDE_DRAFT_POOL.includes(own),
    `${k}: ${own} really is a non-duel starter`,
  );
  ok(reason.length > 10, `${k}: reason`);
  for (const x of key === STARTER_RANDOM ? STARTER_RANDOM_POOL : [key]) {
    ok(meta.artifacts[x] && draft.has(x), `${k}: ${x} is a Draft relic`);
    ok(
      !x.startsWith("cursed_") && !fused.has(x) && !hidden.has(x),
      `${k}: ${x} is not a shadow, fused or hidden loadout relic`,
    );
  }
}
// Starter keys the client can draw (art and name) and the engine knows.
for (const r of rows)
  if (r.key !== STARTER_RANDOM)
    ok(
      meta.artifacts[r.key] && meta.artifactInfo[r.key],
      `${r.key}: relic data`,
    );

// 2. The engine: the owner on either seat gets the effect; the other player does not.
const e = await new MobileDuel(all).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, deck = "Battle Ox") => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n" +
    body;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add(deck, p, "DECK", "FACEDOWN");
  return s + "Debug.ReloadFieldEnd()\n";
};
const begin = (body, relics, side) => {
  e.start(
    [],
    [],
    8000,
    8000,
    0,
    7,
    [],
    [],
    field(body) + "\n" + seat(relics, side),
    0,
  );
  e.core.startDuel(e.h);
  e.advance();
};
const toOwner = (
  owner,
  stop = (m) => m.player === owner && m.type === M.SELECT_IDLECMD,
) => {
  for (let i = 0; i < 160 && e.pending; i++) {
    const m = e.pending;
    if (stop(m)) return m;
    e.respond(
      m.player !== owner && m.type === M.SELECT_IDLECMD
        ? { type: 1, action: 7, index: null }
        : m.player !== owner && m.type === M.SELECT_BATTLECMD
          ? { type: 0, action: 3, index: null }
          : e.auto(m),
    );
  }
  return e.pending;
};
const atk = (p, seq = 0) => e.query(p, L.MZONE)[seq]?.attack;
const both =
  (name, seqs = [0]) =>
  (p) =>
    add(name, p, "MZONE", "FACEUP_ATTACK", seqs[0]);
for (const side of [0, 1]) {
  const other = 1 - side,
    who = `seat ${side}`;
  // Kindred Bond (Mai's Amazoness, Serenity): two Warriors each gain 100 for the other.
  begin(
    [side, other]
      .map(
        (p) =>
          add("Celtic Guardian", p, "MZONE", "FACEUP_ATTACK", 0) +
          add("Celtic Guardian", p, "MZONE", "FACEUP_ATTACK", 1),
      )
      .join(""),
    ["kindred_bond"],
    side,
  );
  toOwner(side);
  ok(
    atk(side) === 1500 && atk(side, 1) === 1500 && atk(other) === 1400,
    `${who}: Kindred Bond ${atk(side)}/${atk(side, 1)} vs ${atk(other)}`,
  );
  // Veteran's Might (Tristan's Ninjas, Ishizu's Gravekeepers): Level 4 +200.
  begin(
    [side, other].map(both("Celtic Guardian")).join(""),
    ["village_banner"],
    side,
  );
  toOwner(side);
  ok(
    atk(side) === 1600 && atk(other) === 1400,
    `${who}: Veteran's Might ${atk(side)} vs ${atk(other)}`,
  );
  // Level Bonus (Yugi Muto's Silent Resolve): LV monsters +400.
  begin(
    [side, other].map(both("Silent Swordsman LV3")).join(""),
    ["swordsman_oath"],
    side,
  );
  toOwner(side);
  ok(
    atk(side) === 1400 && atk(other) === 1000,
    `${who}: Level Bonus ${atk(side)} vs ${atk(other)}`,
  );
  // Prismatic Menagerie (Ryou Bakura): two Types, +200.
  begin(
    [side, other]
      .map(
        (p) =>
          add("Celtic Guardian", p, "MZONE", "FACEUP_ATTACK", 0) +
          add("Mystical Elf", p, "MZONE", "FACEUP_ATTACK", 1),
      )
      .join(""),
    ["menagerie"],
    side,
  );
  toOwner(side);
  ok(
    atk(side) === 1600 && atk(other) === 1400,
    `${who}: Prismatic Menagerie ${atk(side)} vs ${atk(other)}`,
  );
  // Toon Premiere (Pegasus's Toon Creator): Toon World from the owner's Deck, face-up at the start.
  begin(add("Toon World", side, "DECK", "FACEDOWN"), ["toon_premiere"], side);
  toOwner(side);
  const toon = (p) =>
    e.query(p, L.SZONE).some((c) => c && c.code === id("Toon World"));
  ok(
    toon(side) && !toon(other),
    `${who}: Toon Premiere places the owner's Toon World`,
  );
  // Ritual Vestment (Lumis and Umbra's Masked Ritual, outside the Draft offers): Ritual Monsters +300.
  begin(
    [side, other].map(both("Black Luster Soldier")).join(""),
    ["ritual_vestment"],
    side,
  );
  toOwner(side);
  ok(
    atk(side) === 3300 && atk(other) === 3000,
    `${who}: Ritual Vestment ${atk(side)} vs ${atk(other)}`,
  );
  // Grave Lantern (Rebecca's Golden Grave, outside the Draft offers): +100 DEF for each monster in the owner's GY.
  begin(
    [side, other]
      .map((p) => add("Celtic Guardian", p, "MZONE", "FACEUP_ATTACK", 0))
      .join("") +
      add("Battle Ox", side, "GRAVE", "FACEUP") +
      add("Battle Ox", side, "GRAVE", "FACEUP", 1),
    ["grave_lantern"],
    side,
  );
  toOwner(side);
  {
    const def = (p) => e.query(p, L.MZONE)[0]?.defense;
    ok(
      def(side) === 1400 && def(other) === 1200,
      `${who}: Grave Lantern DEF ${def(side)} vs ${def(other)}`,
    );
  }
  // Patient Guardian (Anubis's Patient Sphinx): no Attack Position monsters at the Standby Phase, +300 LP.
  begin("", ["patient_guardian"], side);
  toOwner(side);
  ok(
    e.lp[side] === 8300 && e.lp[other] === 8000,
    `${who}: Patient Guardian LP ${e.lp}`,
  );
  // Burn Proficiency (Marik's Divine Phoenix): Eternal Flame's 200 at the End Phase becomes 300.
  begin("", ["flame", "burn_proficiency"], side);
  toOwner(side);
  e.respond({ type: 1, action: 7, index: null });
  toOwner(other, (m) => m.player === other && m.type === M.SELECT_IDLECMD);
  ok(
    e.lp[other] === 7700 && e.lp[side] === 8000,
    `${who}: Burn Proficiency LP ${e.lp}`,
  );
}
// Trap Weaver (Odion's Living Traps) needs a Trap Monster on the field: its script is checked to exist on both seats.
for (const s of [0, 1])
  ok(
    seat(["trap_weaver"], s).replace(/-- SHADOW_RUN_AI .*/g, "") !==
      seat([], s).replace(/-- SHADOW_RUN_AI .*/g, ""),
    `seat ${s}: Trap Weaver builds a script`,
  );
assert.deepEqual(e.errors || [], [], "script errors");
e.destroy();
console.log(
  `PASS Draft starter relics (${checks} checks): ${rows.length} loadouts, ${Object.keys(STARTER_REPLACEMENTS).length} replacements, engine checks on both seats`,
);
