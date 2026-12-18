// Discord reports, 2026-11-30 (client and engine side). Python side: tests/game/test_discord_nov30.py.
// 1. De-Fusion on "Chain sometimes" asked in every window while a Fusion Monster was out (Sigma): it waits for a summon,
//    an attack or a chain, like Kunai with Chain.
// 2. A plain "the relic acted" hint (Healing Echo's +200) no longer names the next card choice: the End Phase hand-size
//    discard read "Relic effect Healing Echo" (Kamon). Relic prompts keep their name (test_relic_ask.mjs covers them all).
// 3. DNA Rewrite (all Rock) + Restless Stone: a Battle Ox Normal Summoned this turn can change position (lasthorizon2114;
//    it works in the core, this keeps it working).
// 4. Toon Premiere / Toon Kingdom place the Deck's Toon World at the start of the Duel (Florenz; works, kept working).
// 5. Field of Attraction also searches Valkyrion the Magna Warrior (JadeTakesNaps, user "will do").
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { OcgHintTiming as Timing } from "./web/vendor/package/dist/index.js";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const { chainWindowAllowed } = await import("./web/duel-presentation.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";

// 1. De-Fusion.
const card = (code) => meta.cards.find((c) => c.id === Number(code));
const defusion = {
  type: M.SELECT_CHAIN,
  player: 0,
  selects: [{ code: id("De-Fusion") }],
  hint_timing: 0,
  hint_timing_other: 0,
};
const ask = (m, chain = []) =>
  chainWindowAllowed(m, "sometimes", chain, { card, turnPlayer: 1, phase: 4 });
assert.equal(
  ask({ ...defusion, hint_timing: Timing.MAIN_END }),
  false,
  "a plain window: no prompt",
);
assert.equal(
  ask({ ...defusion, hint_timing: Timing.ATTACK }),
  true,
  "an attack declaration",
);
assert.equal(
  ask({ ...defusion, hint_timing: Timing.SPSUMMON }),
  true,
  "a Special Summon",
);
assert.equal(
  ask({ ...defusion, hint_timing: Timing.MAIN_END }, [{ code: 1 }]),
  true,
  "a chain to answer",
);
assert.equal(
  chainWindowAllowed(
    { ...defusion, hint_timing: Timing.MAIN_END },
    "always",
    [],
    { card },
  ),
  true,
  "Chain always still asks",
);

// 2. Prompt relic names.
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
const keys = Object.keys(meta.artifactInfo);
e.aiModifiers = { relicFeedback: keys };
const k = keys.indexOf("healing_echo");
const hint = (v) => ({ type: M.HINT, hint_type: 2, player: 0, hint: v });
const tag = (...msgs) => {
  e.promptRelic = null;
  let last;
  for (const m of msgs) {
    e.trackPromptRelic(m);
    last = m;
  }
  return last.relic;
};
assert.equal(
  tag(
    hint(1800000000 + k),
    { type: M.HINT, hint_type: 3, player: 0, hint: 501 },
    { type: M.SELECT_CARD, player: 0 },
  ),
  undefined,
  "a plain hint does not name a card choice",
);
assert.equal(
  tag(hint(1860000000 + k), { type: M.SELECT_CARD, player: 0 }),
  "healing_echo",
  "a relic name hint does",
);
assert.equal(
  tag(hint(1850000000 + k), { type: M.SELECT_CARD, player: 0 }),
  "healing_echo",
  "an ask hint does",
);
assert.equal(
  tag(hint(1800000000 + k), { type: M.SELECT_POSITION, player: 0 }),
  "healing_echo",
  "a plain hint still names a summon position pick",
);

// 3 + 4 + 5 in the core, with the Lua passives.py writes.
const sc = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives
base={'curses':[],'challenge_level':0,'character':0}
runs={'dna':dict(base,artifacts=['restless_stone','dna_rewrite'],monster_type='Rock'),'premiere':dict(base,artifacts=['toon_premiere']),'kingdom':dict(base,artifacts=['toon_kingdom']),'magnet':dict(base,artifacts=['field_of_attraction'])}
print(json.dumps({k:passives.script(r,telemetry=False) for k,r in runs.items()}))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);
const field = (p = 0, loc = L.MZONE) => e.query(p, loc).filter(Boolean);
function turnOne(lua, deck, plan) {
  e.start(deck, Array(40).fill(id("Kuriboh")), 8000, 8000, 5, 5, [], [], lua);
  for (let i = 0; i < 500 && e.pending && e.turn <= 1; i++) {
    const m = e.pending,
      own = plan(m);
    if (own) {
      e.respond(own);
      continue;
    }
    if (m.type === M.SELECT_IDLECMD) {
      e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    if (m.type === M.SELECT_BATTLECMD) {
      e.respond({ type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null });
      continue;
    }
    e.respond(e.auto());
  }
  assert.deepEqual(
    e.errors.filter((x) => String(x).trim()),
    [],
    "no script errors",
  );
}
let summoned = false,
  repos = null;
turnOne(sc.dna, Array(40).fill(id("Battle Ox")), (m) => {
  if (m.type !== M.SELECT_IDLECMD || m.player !== 0) return null;
  if (!summoned) {
    summoned = true;
    return {
      type: R.SELECT_IDLECMD,
      action: I.SELECT_SUMMON,
      index: m.summons.findIndex((c) => c.code === id("Battle Ox")),
    };
  }
  if (repos === null)
    repos = m.pos_changes.some((c) => c.code === id("Battle Ox"));
  return null;
});
assert.ok(
  repos,
  "DNA Rewrite Rock + Restless Stone: the Battle Ox Summoned this turn can change position",
);

const TW = id("Toon World");
for (const key of ["premiere", "kingdom"]) {
  turnOne(sc[key], [...Array(39).fill(id("Battle Ox")), TW], () => null);
  assert.ok(
    field(0, L.SZONE).some((c) => c.code === TW),
    key + ": Toon World is on the field",
  );
}

const ALPHA = id("Alpha The Magnet Warrior"),
  VALK = id("Valkyrion the Magna Warrior");
let picked = null;
summoned = false;
const valkyrions = () => field(0, L.HAND).filter((c) => c.code === VALK).length;
let before = 0;
turnOne(sc.magnet, [...Array(5).fill(VALK), ...Array(35).fill(ALPHA)], (m) => {
  if (m.type === M.SELECT_IDLECMD && m.player === 0 && !summoned) {
    summoned = true;
    before = valkyrions();
    return {
      type: R.SELECT_IDLECMD,
      action: I.SELECT_SUMMON,
      index: m.summons.findIndex((c) => c.code === ALPHA),
    };
  }
  if (m.type === M.SELECT_CARD && m.player === 0 && picked === null) {
    picked = m.selects.map((c) => c.code);
    return { type: R.SELECT_CARD, indicies: [0] };
  }
  return null;
});
assert.deepEqual(
  [...new Set(picked)],
  [VALK],
  "Field of Attraction offers Valkyrion (Alpha itself is excluded by name)",
);
assert.equal(valkyrions(), before + 1, "Valkyrion added to the hand");
e.destroy?.();
console.log(
  "PASS Discord Nov 30: De-Fusion on Chain sometimes, plain relic hints and card choices, DNA Rewrite + Restless Stone, Toon World at the start, Field of Attraction finds Valkyrion",
);
