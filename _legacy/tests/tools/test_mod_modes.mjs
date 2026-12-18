// Modes (modes.json, mod_modes.py, user 2026-12-09): Easy and Endless tuning and a new mode, merged into the game's real
// files (android/web/mod-merge.js) and checked on the real campaign (test_mod_modes.py), plus the interface helpers.
//   runtime/ai/node.exe tools/tests/test_mod_modes.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod, describeMod } from "../../android/web/mod-format.js";
import {
  easyRowMarkup,
  modeRowsMarkup,
  canSkipShadow,
  endlessAllowed,
  endlessLoopText,
  tagModeOptions,
  runModeName,
} from "../../android/web/mod-modes-ui.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const enc = (v) =>
  new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

const modes = {
  easy: {
    heal: 3000,
    coin_bonus: 50,
    removal: ["Mystical Space Typhoon", "Fissure"],
    skip_shadow: true,
  },
  endless: {
    final_loop: 5,
    attack: 200,
    defense: 150,
    lp: 3000,
    curses_per_loop: 1,
  },
  modes: [
    {
      id: "gauntlet",
      name: "Gauntlet",
      description: "Level 2, 6,000 LP, no unlocks.",
      challenge_level: 2,
      lp: 6000,
      coins: 100,
      relics: ["urn"],
      cards: ["Fissure"],
      heal: 500,
      coin_bonus: 10,
      curses: [0, 1, 2],
      skip_shadow: true,
      unlocks: false,
      endless: false,
      rules: [
        { when: "duel_start", do: { enemy_lp: { add: 500 } } },
        { when: "run_start", do: { coins: 5 } },
      ],
      blocks: [{ when: { k: "always" }, do: [{ k: "shop_discount", n: 10 }] }],
      opponent_blocks: [
        { when: { k: "duel_start" }, do: [{ k: "gain_lp", n: 700 }] },
      ],
      achievements: [
        {
          id: "gauntlet-1",
          name: "Gauntlet runner",
          description: "Finish a Gauntlet run.",
          metric: "mod:mode_gauntlet_runs",
          target: 1,
        },
      ],
    },
    { id: "Bad Id", name: "Broken" },
  ],
};
const files = new Map([
  [
    "mod.json",
    enc({ format: 1, id: "modes-test", name: "Modes Test", version: "1.0.0" }),
  ],
  ["modes.json", enc(modes)],
  [
    "run.json",
    enc({
      rules: [{ when: "run_start", if: { mode: "easy" }, do: { coins: 7 } }],
    }),
  ],
]);
const info = await inspectMod(files);
assert.deepEqual(info.code, []);
assert.ok(
  describeMod(files).includes(
    "2 new modes, Easy mode changes, Endless Mode changes",
  ),
  describeMod(files).join(" | "),
);
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [{ id: info.manifest.id, manifest: info.manifest, trusted: false, files }],
  problems,
);
assert.deepEqual(problems, []);
assert.ok(campaign["mods/modes.json"], "mod-merge writes mods/modes.json");
assert.ok(
  campaign["game/mod_modes.py"],
  "mod_modes.py ships with the campaign files (tools/build_android.py)",
);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-modes-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
let out;
try {
  out = JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", path.join(ROOT, "tools/tests/test_mod_modes.py"), dir],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

if (process.env.DUMP) console.log(JSON.stringify(out, null, 1));
// The broken mode is reported; the rest loads.
assert.equal(
  out.problems.filter((p) => /a mode needs an "id"/.test(p)).length,
  1,
  out.problems.join("\n"),
);
assert.equal(out.problems.length, 1, out.problems.join("\n"));
// Easy tuning.
assert.deepEqual(out.easy.removal, ["Mystical Space Typhoon", "Fissure"]);
assert.equal(out.easy.heal, 3000);
assert.equal(out.easy.coin_bonus, 50);
assert.match(out.easy.description, /Heal 3,000 LP after every duel/);
assert.match(out.easy.description, /50% more coins/);
assert.match(out.easy.description, /Starts with 2 removal cards/);
assert.equal(
  out.easy_run.removal_in_pool,
  2,
  "Easy adds the two tuned removal cards",
);
assert.equal(
  out.easy_run.gold,
  out.easy_run.plain_gold + 7,
  'run_start rule with {"mode": "easy"}',
);
assert.equal(out.easy_run.heal, 3000);
assert.equal(out.easy_run.boss_heal, 3000);
assert.equal(out.easy_run.mode, "easy");
assert.equal(out.easy_run.curses, 0, "Easy bosses still bring no curses");
assert.equal(out.easy_run.skip, true);
assert.equal(
  out.easy_coins.line,
  Math.floor((out.easy_coins.plain * 50) / 100),
  "Easy coin bonus +50%",
);
// Endless tuning.
assert.deepEqual(out.endless, {
  final_loop: 5,
  loop: { attack: 200, defense: 150, lp: 3000 },
  curses_per_loop: 1,
});
// The new mode.
const m = out.gauntlet;
assert.equal(m.mode, "gauntlet");
assert.equal(m.level, 2, "the mode fixes Challenge Level 2 (not unlocked yet)");
assert.equal(m.lp, 6000);
assert.equal(m.gold, 105, "100 coins, then its run_start rule adds 5");
assert.ok(m.urn && m.fissure);
assert.equal(m.no_progress, true);
assert.equal(m.skip, true);
assert.equal(m.heal, 500);
assert.equal(m.boss_heal, 2000);
assert.deepEqual(m.curses, [0, 1, 2], "curses per boss");
assert.equal(m.loop_curses, 2, "a loop adds curses_per_loop");
assert.equal(m.preview_curses, 2);
assert.match(out.missing_mode, /not available/);
assert.deepEqual(
  out.duel_setup,
  [8000, 4500, 5, 5],
  "duel_start rule of the mode",
);
assert.deepEqual(out.plain_setup, [8000, 4000, 5, 5], "not for a normal run");
assert.match(out.lua, /mod mode gauntlet \(Modes Test\), player/);
assert.match(out.lua, /mod mode gauntlet \(Modes Test\), opponent/);
assert.equal(
  out.discount.mode - out.discount.plain,
  10,
  "the mode's shop block",
);
for (const c of out.order.choices)
  assert.deepEqual(
    c,
    [out.order.pick],
    "duel 2 offers only the ordered opponent",
  );
assert.ok(out.order.normal >= 2, "a normal run still gets several opponents");
assert.ok(out.mode_coins.line > 0, "the mode's +10% coin line");
assert.deepEqual(out.modifiers, [
  {
    kind: "mode",
    key: "gauntlet",
    name: "Gauntlet",
    description: "Level 2, 6,000 LP, no unlocks.",
  },
]);
assert.equal(out.endless_off, "This mode has no Endless Mode.");
assert.deepEqual(
  out.counters,
  { "mod:mode_gauntlet_runs": 1, "mod:mode_gauntlet_wins": 1 },
  "counters count without unlocks",
);
assert.deepEqual(out.achievement, [
  { id: "mod:Modes Test:gauntlet-1", done: true },
]);
assert.deepEqual(out.tag.modes, ["gauntlet", "gauntlet"]);
assert.deepEqual(out.tag.levels, [2, 2]);
assert.equal(
  out.tag.gold,
  155,
  "105 coins of the host, +50 for the doubled Merchant Urn (Tag trades duplicate relics for coins)",
);
// Interface data and helpers.
const content = { modModes: out.ui };
assert.equal(out.ui.endless.final_loop, 5);
assert.equal(out.ui.modes.length, 1);
assert.match(
  modeRowsMarkup(content),
  /data-mode="gauntlet"[^>]*>Gauntlet<\/button>.*Challenge Level 2 · no unlocks/,
);
assert.match(easyRowMarkup(content), />Easy mode<\/button>/);
assert.equal(
  easyRowMarkup({
    modModes: { ...out.ui, easy: { ...out.ui.easy, hidden: true } },
  }),
  "",
);
assert.equal(
  easyRowMarkup({}),
  '<div class="difficulty-easy-row"><button class="difficulty-easy" data-do="difficulty-easy">Easy mode</button><small class="difficulty-warn">Disables all unlocks and achievements</small></div>',
  "the game's own markup without mods",
);
assert.equal(canSkipShadow({ mode: "gauntlet" }, content), true);
assert.equal(canSkipShadow({}, content), false);
assert.equal(canSkipShadow({ easy: true }, {}), true);
assert.equal(endlessAllowed({ mode: "gauntlet" }, content), false);
assert.equal(endlessAllowed({}, content), true);
assert.equal(
  endlessLoopText({}),
  "Each loop adds 100 enemy ATK/DEF and 2,000 enemy LP.",
);
assert.equal(
  endlessLoopText(content),
  "Each loop adds 200 enemy ATK, 150 enemy DEF and 3,000 enemy LP.",
);
assert.match(
  tagModeOptions(content, "gauntlet"),
  /<option value="mode:gauntlet" selected>Gauntlet<\/option>/,
);
assert.equal(runModeName({ mode: "gauntlet" }, content), "Gauntlet");
console.log("mod modes: ok");
