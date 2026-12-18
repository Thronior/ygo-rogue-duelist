// Pure Chaos (pure_chaos.py, user 2026-12-14) in the real core: effects of every kind, each rolled for a real opponent Deck,
// go into the duel script the way passives.py writes it, and that Deck then plays CPU-vs-CPU duels with them (engine.auto
// answers both seats, as the deck simulator does). No Lua error may come from any of them. The rolls themselves (blocks,
// only good ones, touching the Deck) are checked by tests/game/test_pure_chaos.py.
//   runtime/ai/node.exe android/test_pure_chaos_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M } = await import("./web/duel.js");
const { shuffleCPUDeck } = await import("./web/cpu-deck-model.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const rolls = JSON.parse(
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `
import sys,json,random;sys.path.insert(0,'.');sys.path.insert(0,'game')
import content,campaign as g,passives,pure_chaos as pc
from collections import Counter
decks=[]
for key in sorted(content.OPPONENT_TIERS,key=int):
  for tier in (0,2):
    r=content.opponent_record(tier*3,int(key));decks.append((content.CHARACTERS[int(key)]['name'],r['main'],r.get('extra',[])))
out=[];seen=Counter();rng=random.Random(1214)
for i in range(4000):
  name,main,extra=decks[i%len(decks)]
  e=pc.generate([c for c in main+extra if c in g.BY_ID],rng)
  if seen[e['template']]>=2:continue
  seen[e['template']]+=1
  run={'artifacts':[pc.KEY],'curses':[],'challenge_level':0,'character':0,pc.KEY:e}
  out.append(dict(deck=name,template=e['template'],text=e['text'],blocks=e['blocks'],main=main,extra=extra,script=passives.script(run,telemetry=False)))
  if len(seen)==len(pc.TEMPLATES) and min(seen.values())>=2:break
print(json.dumps(out))`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 },
  ),
);
const kinds = new Set(rolls.map((r) => r.template));
assert.ok(kinds.size >= 30, `only ${kinds.size} kinds of effect were rolled`);
const meta = json("android/web/content.json");
const engine = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
]).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
const plain = meta.cards
  .filter((c) => c.type === "Normal Monster")
  .slice(0, 40)
  .map((c) => c.id);
// Relic hints (passives.feedback / mod_hooks.relic_block: 1800000000+i...) tell when the effect acted: a triggered effect
// should act in most of its duels' worth of chances, so the Lua does not only load but works.
let duels = 0,
  turns = 0,
  fired = 0;
const acted = new Set(),
  track = engine.trackPromptRelic;
engine.trackPromptRelic = function (m) {
  if (m.type === M.HINT && m.hint_type === 2 && m.player === 0) {
    const v = Number(m.hint);
    if (v >= 1800000000 && v < 1870000000) fired++;
  }
  return track.call(this, m);
};
for (const [i, r] of rolls.entries()) {
  assert.ok(r.script.includes('ShadowRelicEffect("pure_chaos")'), r.text);
  for (const seat of [0, 1]) {
    const seed = (1214 + i * 7919 + seat) >>> 0;
    let state,
      decisions = 0;
    // The relic's owner is always player 0; seat 1 has the opponent go first.
    fired = 0;
    state = engine.start(
      shuffleCPUDeck(r.main, seed, 0),
      shuffleCPUDeck(plain, seed, 1),
      8000,
      8000,
      5,
      seed,
      r.extra,
      [],
      r.script,
    );
    if (seat)
      while (!state.finished && state.turn < 1 && decisions < 50) {
        state = engine.respond(engine.auto());
        decisions++;
      }
    while (!state.finished && state.turn <= 12 && decisions < 4000) {
      state = engine.respond(engine.auto());
      decisions++;
    }
    assert.deepEqual(
      engine.errors,
      [],
      `${r.deck} [${r.template}] ${r.text}: Lua errors`,
    );
    if (fired) acted.add(i);
    duels++;
    turns += state.turn;
    engine.destroy();
  }
}
const triggered = rolls
  .map((r, i) => i)
  .filter((i) =>
    !/"when"/.test(JSON.stringify(rolls[i].blocks)) ? false : true,
  );
const quiet = triggered
  .filter((i) => !acted.has(i))
  .map((i) => `[${rolls[i].template}] ${rolls[i].text}`);
console.log(
  `Triggered effects that acted: ${triggered.length - quiet.length} of ${triggered.length}` +
    (quiet.length ? `; never in these duels:\n  ${quiet.join("\n  ")}` : ""),
);
assert.ok(
  triggered.length - quiet.length >= triggered.length * 0.6,
  "too few triggered effects ever acted",
);
console.log(
  `Pure Chaos in the core: ${rolls.length} effects (${kinds.size} kinds), ${duels} CPU duels, ${turns} turns, no Lua errors; ok`,
);
