// Player review Dec 10 (Discord, itch and behaviour flags since 2026-12-09T12:40Z).
// itch Bunchielover (iPhone): "EDOPro core error (WebAssembly.Exception)" on every duel since 0.2.56; before, "it would always
//   work the third time". The core's memory only grows and a failed grow throws std::bad_alloc, so a retry on the same core gets
//   further; 0.2.56 dropped the core after each exception. Now only a trap drops it, and core errors get two retries.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "./web/duel.js";
import { isCoreCrash, isCoreTrap, dropSharedCore } from "./web/engine.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(read(p));
let checks = 0;
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

// itch Bunchielover: keep the core after a Wasm exception, retry twice.
{
  const meta = json("android/web/content.json"),
    data = json("android/web/engine-data.json"),
    scripts = json("android/web/scripts.json");
  const x = new WebAssembly.Exception(
      new WebAssembly.Tag({ parameters: ["i32"] }),
      [1],
    ),
    trap = new WebAssembly.RuntimeError("unreachable");
  same(
    [
      isCoreTrap(x),
      isCoreTrap(trap),
      isCoreTrap(Error("x")),
      isCoreTrap(undefined),
    ],
    [false, true, false, false],
    "only a trap counts as a broken core",
  );
  ok(
    isCoreCrash(x) && isCoreCrash(trap),
    "both still count as core errors (two retries)",
  );
  dropSharedCore();
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  const add = e.core.duelNewCard;
  let n = 0;
  e.core.duelNewCard = (...a) => {
    if (++n === 2) throw x;
    return add.apply(e.core, a);
  };
  let thrown = null;
  try {
    e.start(
      Array(40).fill(46986414),
      Array(40).fill(46986414),
      8000,
      8000,
      5,
      3,
    );
  } catch (error) {
    thrown = error;
  } finally {
    e.core.duelNewCard = add;
  }
  ok(thrown === x, "a core exception mid-start reaches startDuel");
  const core = e.core;
  e.destroy();
  const again = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  same(
    again.core,
    core,
    "the retry runs on the same core (its grown memory kept)",
  );
  again.start(
    Array(40).fill(46986414),
    Array(40).fill(46986414),
    8000,
    8000,
    5,
    3,
  );
  same(
    [again.turn, again.errors],
    [1, []],
    "and the same core duels after the exception",
  );
  for (
    let i = 0;
    i < 60 && again.pending && !again.finished && again.turn < 3;
    i++
  )
    again.respond(again.auto());
  same([again.turn >= 3, again.errors], [true, []], "for several turns");
  again.destroy();
  const mobile = read("android/web/mobile.js");
  ok(
    /if\(isCoreTrap\(e\)\)dropSharedCore\(\);/.test(mobile) &&
      !/if\(isCoreCrash\(e\)\)dropSharedCore\(\)/.test(mobile),
    "startDuel drops the core on a trap only",
  );
  ok(
    /startDuelRetries<\(isCoreCrash\(e\)\?2:1\)/.test(mobile),
    "startDuel: two retries for core errors, one otherwise",
  );
  ok(
    /finally\{startDuelRetries--\}/.test(mobile) &&
      /let startDuelRetries=0;/.test(mobile),
    "the retry count unwinds",
  );
}

console.log(`test_flags_dec10: ${checks} checks passed`);
