// Slow CPU decision report (2026-12-08): a player's desktop "freezes" may be long CPU decisions on the main thread.
// mobile.js scheduleAI times each engine.auto() call; decisions over 500 ms go into a small per-duel record on the replay
// (record.cpuSlow) that rides along with the replays and flags the player sends. Nothing uploads on its own.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const S = await import("./web/cpu-slow-report.js");

// Fast decisions leave the replay untouched.
const record = { responses: [1, 2, 3] };
assert.equal(S.noteSlowDecision(record, 120, { kind: "SELECT_IDLECMD" }), null);
assert.equal(
  S.noteSlowDecision(record, 500, { kind: "SELECT_IDLECMD" }),
  null,
  "500 ms exactly is not slow",
);
assert.equal("cpuSlow" in record, false);

// Slow ones: count, max and the slowest five, newest-first ties kept small.
for (const [ms, kind, card] of [
  [700, "SELECT_IDLECMD", "Dark Magician"],
  [1200, "SELECT_CHAIN", null],
  [640, "SELECT_CARD", "Kuriboh"],
  [3400, "SELECT_BATTLECMD", "Blue-Eyes White Dragon"],
  [900, "SELECT_TRIBUTE", null],
  [510, "SELECT_POSITION", null],
  [2500, "SELECT_EFFECTYN", "Mirror Force"],
])
  S.noteSlowDecision(record, ms + 0.4, {
    kind,
    card,
    step: record.responses.length,
    turn: 4,
  });
assert.equal(record.cpuSlow.count, 7);
assert.equal(record.cpuSlow.maxMs, 3400);
assert.equal(record.cpuSlow.slowest.length, S.MAX_SLOWEST);
assert.deepEqual(
  record.cpuSlow.slowest.map((e) => e.ms),
  [3400, 2500, 1200, 900, 700],
);
assert.deepEqual(record.cpuSlow.slowest[0], {
  ms: 3400,
  kind: "SELECT_BATTLECMD",
  card: "Blue-Eyes White Dragon",
  step: 3,
  turn: 4,
});
assert.ok(JSON.stringify(record.cpuSlow).length < 800, "the record stays tiny");

// No automatic flag of any kind (user, 2026-12-08: "No flag, replay only").
assert.deepEqual(Object.keys(S).sort(), [
  "MAX_SLOWEST",
  "SLOW_MS",
  "decisionCard",
  "noteSlowDecision",
  "promptKind",
]);

// Prompt names come from the core's reverse-mapped enum; the card from the prompt or the CPU's pick.
const M = {
  SELECT_IDLECMD: 11,
  SELECT_BATTLECMD: 10,
  SELECT_CHAIN: 16,
  11: "SELECT_IDLECMD",
  10: "SELECT_BATTLECMD",
  16: "SELECT_CHAIN",
};
const I = {
  SELECT_SUMMON: 0,
  SELECT_SPECIAL_SUMMON: 1,
  SELECT_POS_CHANGE: 2,
  SELECT_MONSTER_SET: 3,
  SELECT_SPELL_SET: 4,
  SELECT_ACTIVATE: 5,
  TO_BP: 6,
};
const B = { SELECT_CHAIN: 0, SELECT_BATTLE: 1, TO_M2: 2, TO_EP: 3 };
assert.equal(S.promptKind(M, 11), "SELECT_IDLECMD");
assert.equal(S.promptKind(M, 99), "99");
assert.equal(S.promptKind(M, undefined), "none");
const idle = {
  type: 11,
  summons: [{ code: 46986414 }],
  special_summons: [],
  activates: [{ code: 44095762 }],
  monster_sets: [{ code: 40640057 }],
};
assert.equal(
  S.decisionCard(idle, { action: I.SELECT_SUMMON, index: 0 }, { M, I, B }),
  46986414,
);
assert.equal(
  S.decisionCard(idle, { action: I.SELECT_ACTIVATE, index: 0 }, { M, I, B }),
  44095762,
);
assert.equal(
  S.decisionCard(idle, { action: I.SELECT_MONSTER_SET, index: 0 }, { M, I, B }),
  40640057,
);
assert.equal(S.decisionCard(idle, { action: I.TO_BP }, { M, I, B }), 0);
assert.equal(
  S.decisionCard(
    { type: 10, attacks: [{ code: 89631139 }], chains: [] },
    { action: B.SELECT_BATTLE, index: 0 },
    { M, I, B },
  ),
  89631139,
);
assert.equal(
  S.decisionCard(
    { type: 16, selects: [{ code: 44095762 }] },
    { index: 0 },
    { M, I, B },
  ),
  44095762,
);
assert.equal(
  S.decisionCard(
    { type: 16, selects: [{ code: 44095762 }] },
    { index: null },
    { M, I, B },
  ),
  0,
  "a passed chain names no card",
);
assert.equal(
  S.decisionCard({ type: 12, code: 5318639 }, { yes: true }, { M, I, B }),
  5318639,
);

// mobile.js: one timing pair at the single place the CPU answers a solo prompt, a cheap check for the common case, and
// only a note on the replay: no flag, no upload, nothing on screen.
const mobile = readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
const timed =
  mobile.match(
    /const started=performance\.now\(\),response=engine\.auto\(\),took=performance\.now\(\)-started;if\(took>SLOW_MS\)cpuDecisionSlow\(pending,response,took\);/g,
  ) || [];
assert.equal(timed.length, 1, "scheduleAI times engine.auto() once");
assert.equal(
  (mobile.match(/performance\.now\(\)/g) || []).filter(Boolean).length >= 2,
  true,
);
const fn = mobile.slice(
  mobile.indexOf("function cpuDecisionSlow("),
  mobile.indexOf("function cpuDecisionSlow(") + 1500,
);
const body = fn.slice(0, fn.search(/\r?\n\}\r?\n/) + 3);
assert.match(
  body,
  /noteSlowDecision\(record,ms,\{/,
  "every slow decision is noted on the replay",
);
assert.ok(
  !/uploadBehaviour|captureBehaviour|sendUnsentFlags|uploadReplays|fetch\(|setTimeout|claimSlowFlag|slowFlagText/.test(
    body,
  ),
  "no flag and no upload of any kind",
);
assert.ok(!/dialog\(|toast\(/.test(body), "silent: nothing on screen");
assert.ok(
  !/claimSlowFlag|slowFlagText|'cpu-slow'/.test(mobile),
  "no auto-flag code left in mobile.js",
);
// The policy files themselves are not timed.
for (const file of ["smart_policy.js", "cpu-combos.js"])
  assert.ok(
    !readFileSync(new URL("./web/" + file, import.meta.url), "utf8").includes(
      "cpu-slow-report",
    ),
    file + " untouched",
  );

// The record rides on the replay body: a flag's capture and an uploaded replay both carry it (meta stays local).
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
globalThis.window ??= { addEventListener() {} };
globalThis.location ??= { hostname: "127.0.0.1", search: "" };
let R = null;
try {
  R = await import("./web/replays.js");
} catch (e) {
  console.log("(replays.js not importable here: " + e.message + ")");
}
if (R) {
  const capture = R.captureBehaviour(
    {
      format: "ygo-replay",
      responses: [],
      start: [],
      meta: { x: 1 },
      cpuSlow: record.cpuSlow,
    },
    { mode: "solo" },
  );
  assert.deepEqual(capture.record.cpuSlow, record.cpuSlow);
  assert.deepEqual(R.compactRecord(capture.record).cpuSlow, record.cpuSlow);
}

console.log(
  "PASS cpu slow report dec8: >500 ms decisions recorded on the replay (count, max, slowest 5), no automatic flag or upload, timing only at scheduleAI",
);
