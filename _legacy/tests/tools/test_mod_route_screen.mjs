// The "choose your next opponent" screen from a mod (user, Dec 12: "always revealing, changing the number of opponents
// ... deciding exactly who can show during which duel ... tie that to an event ... if a player used blue eyes to deal
// the final blow, the next opponent is kisara guaranteed", and fixed categories, packs and relics per opponent).
// A run.json is merged into the game's real files (mod-merge.js) and the real campaign makes the screens
// (route_screen_check.py); a duel records the card that dealt the final blow (duel.js finalBlow).
//   runtime/ai/node.exe tools/tests/test_mod_route_screen.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { MobileDuel } from "../../android/web/duel.js";
import {
  setRouteScreenHost,
  startRouteScreenMods,
  routeChooseAllowed,
  hasRouteAddons,
  hasRouteChooseHooks,
} from "../../android/web/mod-opponent-select.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8")),
  enc = (t) => new TextEncoder().encode(t);
const runJson = {
  rules: [
    {
      when: "duel_won",
      if: { final_blow: { card: "Blue-Eyes White Dragon", battle: true } },
      do: { next_opponent: { opponents: ["78"], only: true } },
    },
  ],
  duels: {
    all: { reveal: true },
    2: { count: 7 },
    4: {
      opponents: ["1", "2"],
      fill: false,
      rewards: {
        2: { category: "Dragon", pack: "EN-LOB", relic: "chalice" },
        1: { relic: "none" },
      },
    },
  },
};
const files = new Map([
  [
    "mod.json",
    enc(
      JSON.stringify({
        format: 1,
        id: "route-screen",
        name: "Route Screen",
        version: "1.0.0",
      }),
    ),
  ],
  ["run.json", enc(JSON.stringify(runJson))],
]);
const problems = [],
  campaign = patchCampaign(
    readJson(path.join(WEB, "campaign-files.json")),
    [
      {
        id: "route-screen",
        manifest: { id: "route-screen", name: "Route Screen" },
        trusted: false,
        files,
      },
    ],
    problems,
  );
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-routes-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const out = JSON.parse(
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    ["-B", path.join(ROOT, "tools/tests/route_screen_check.py"), dir],
    { encoding: "utf8", maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .pop(),
);
fs.rmSync(dir, { recursive: true, force: true });

assert.deepEqual(out.problems, []);
assert.equal(out.duel2.routes.length, 7, "Duel 2 offers 7 opponents");
assert.deepEqual(
  out.duel2.revealed,
  out.duel2.routes,
  "every opponent is revealed",
);
assert.deepEqual(
  [...out.duel4.routes].sort(),
  [1, 2],
  "Duel 4: only Seto Kaiba and Joey",
);
assert.deepEqual(
  out.duel4.rewards["2"],
  { key: "Dragon", label: "Dragon cards", pack: "EN-LOB", relic: "chalice" },
  "Joey: fixed category, pack and relic",
);
assert.equal(
  out.duel4.rewards["1"].relic,
  undefined,
  "Seto Kaiba: no guaranteed relic",
);
assert.equal(
  out.dark_magician_next,
  null,
  "another final blow puts no one on the next screen",
);
assert.deepEqual(out.blue_eyes_next, { opponents: [78], only: true });
assert.deepEqual(out.duel5.routes, [78], "Duel 5: Kisara alone");
assert.equal(out.left_after, null, "used once");
assert.equal(
  out.effect_next,
  null,
  "a Blue-Eyes effect is no battle final blow",
);
assert.deepEqual(
  out.duel6.routes,
  [78],
  "a forced opponent replaces the planned boss",
);

// The duel records the card that dealt the final blow: Blue-Eyes attacking directly.
{
  const duel = new MobileDuel([]);
  duel.lp = [8000, 3000];
  duel.events = [];
  duel.visuals = [];
  duel.inDamageStep = true;
  duel.chainedSinceAttack = false;
  duel.effect = null;
  duel.attackCard = { controller: 0, location: 4, sequence: 2 };
  duel.attackTarget = null;
  duel.query = (p, l) => {
    const rows = [];
    rows[2] = { code: 89631139 };
    return rows;
  };
  assert.deepEqual(duel.finalBlow(), {
    kind: "final_blow",
    card: 89631139,
    battle: true,
  });
  duel.inDamageStep = false;
  duel.attackCard = null;
  duel.resolvingChain = 55144522;
  assert.deepEqual(
    duel.finalBlow(),
    { kind: "final_blow", card: 55144522, battle: false },
    "an effect: the resolving card",
  );
}
// code/opponent-select.js: onChoose keeps the player on the screen for a boss; a broken file is one problem.
{
  assert.equal(hasRouteAddons(), false, "nothing runs without mods");
  const code = `export default function (screen) {
  screen.onChoose({id:'no-boss',choose:(o,ctx)=>{ctx.toast('No boss for '+ctx.mod.name);return !o.boss}});
  screen.addButton({id:'random',label:'Random',onClick:ctx=>ctx.choose(ctx.opponents()[0].id)});
 }`;
  const url =
      "data:text/javascript;base64," + Buffer.from(code).toString("base64"),
    bad =
      "data:text/javascript;base64," +
      Buffer.from("export const x=1").toString("base64");
  const problems = await startRouteScreenMods([
    { mod: { id: "a", manifest: { name: "A" } }, url },
    { mod: { id: "b", manifest: { name: "B" } }, url: bad },
  ]);
  assert.deepEqual(problems, [
    "B: its opponent screen code failed (code/opponent-select.js must export a default function).",
  ]);
  const toasts = [],
    started = [];
  setRouteScreenHost({
    opponents: () => [
      { id: 1, name: "Seto Kaiba", boss: true },
      { id: 2, name: "Joey", boss: false },
    ],
    info: () => ({}),
    start: (id) => started.push(id),
    reveal: async () => true,
    command: async () => null,
    toast: (t) => toasts.push(t),
    redraw: () => {},
  });
  assert.ok(hasRouteAddons() && hasRouteChooseHooks());
  assert.equal(await routeChooseAllowed(1), false, "the boss is refused");
  assert.equal(await routeChooseAllowed(2), true);
  assert.deepEqual(toasts, ["No boss for A", "No boss for A"]);
}
console.log("PASS route screen mods");
