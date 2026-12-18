// Discord Dec 15 (Riku): "the 3 times isnt working for me tho ... i just spammed R and nothin, holding works tho"; the user:
// "weird will fix". Pressing R three times in a row (decided Nov 28) was never wired up; only the 3-second hold was.
//   runtime/ai/node.exe android/test_restart_presses_dec15c.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
const { restartPress, RESTART_GAP } = await import("./web/restart-presses.js");
let t = [],
  r;
r = restartPress(t, 1000);
assert.equal(r.fire, false);
t = r.times;
r = restartPress(t, 1300);
assert.equal(r.fire, false);
t = r.times;
r = restartPress(t, 1600);
assert.equal(r.fire, true, "three quick presses restart");
assert.deepEqual(r.times, []);
// A slow press starts a new row.
t = [];
for (const at of [0, 300, 300 + RESTART_GAP + 1]) {
  r = restartPress(t, at);
  t = r.times;
}
assert.equal(r.fire, false);
assert.deepEqual(t, [300 + RESTART_GAP + 1]);
r = restartPress(t, 1500);
t = r.times;
r = restartPress(t, 1800);
assert.equal(r.fire, true, "the new row of three fires");
// mobile.js counts plain R presses (not key repeats) beside the hold, under the same guard.
const src = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
assert.match(src, /import \{restartPress\} from '\.\/restart-presses\.js';/);
const handler = src.match(
  /document\.addEventListener\('keydown',e=>\{if\(!hotkeys\.matches\('run\.restart',e\)[\s\S]*?\},3000\)\}\);/,
)?.[0];
assert.ok(handler, "the restart key handler");
assert.match(handler, /e\.repeat/, "a held key's repeats are not presses");
assert.match(
  handler,
  /canRestartRun\(\)\)return;[\s\S]*restartPress\(restartTimes,performance\.now\(\)\)[\s\S]*if\(press\.fire\)\{void restartRun\(\)/,
);
assert.match(handler, /restartHold=setTimeout\(/, "holding still works");
console.log("test_restart_presses_dec15c: ok");
