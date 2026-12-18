// Shadow relics, fused relics, curses and game relics' own code from a mod (user 2026-12-07), through the real loader
// (mod-merge.js) and campaign: a new shadow relic is offered after bosses, a new fused relic fuses from its pieces, a
// new curse is drawn for bosses and runs its Lua, a replaced game relic's effect stops in the shop code too, and a relic's
// Python reacts to moments outside duels.
//   runtime/ai/node.exe tools/tests/test_mod_relic_kinds.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const enc = new TextEncoder();
const gain = { when: { k: "duel_start" }, do: [{ k: "gain_lp", n: 700 }] };
const relics = {
  add: [
    {
      key: "cursed_mod_shadow",
      name: "Mod Shadow",
      blocks: [
        {
          when: { k: "always" },
          do: [{ k: "boost_atk", monster: "any", n: 300 }],
        },
        {
          when: { k: "end_phase", whose: "you" },
          do: [{ k: "lose_lp", n: 100 }],
        },
      ],
    },
    {
      key: "mod_fused",
      name: "Mod Fused",
      fused_from: ["ember", "tide"],
      blocks: [gain],
    },
    { key: "mod_py", name: "Mod Python", price: 50, blocks: [gain] },
    { key: "bad_shadow", name: "Bad", shadow: true, blocks: [gain] },
  ],
  change: { bargain: { replace: true, blocks: [gain] } },
};
const curses = {
  add: [
    {
      key: "mod_curse",
      name: "Mod Curse",
      icon: "chains.png",
      blocks: [
        {
          when: { k: "always" },
          do: [{ k: "lower_atk", monster: "any", n: 400 }],
        },
      ],
    },
    {
      key: "bad_curse",
      name: "Bad",
      blocks: [{ when: { k: "duel_won" }, do: [{ k: "gain_coins", n: 5 }] }],
    },
  ],
  change: {
    tax: {
      name: "Shadow Toll+",
      icon: "reduce-life-points",
      blocks: [{ when: { k: "duel_start" }, do: [{ k: "damage", n: 123 }] }],
    },
  },
};
const py =
  'def on_shop_opened(run, info):\n    run["gold"] = run.get("gold", 0) + 7\n\ndef amount(run, kind):\n    return 11 if kind == "gold" else 0\n';
const files = new Map([
  ["relics.json", enc.encode(JSON.stringify(relics))],
  ["curses.json", enc.encode(JSON.stringify(curses))],
  ["relics/mod_py.py", enc.encode(py)],
  // Code alone changes a game relic or curse (no entry in "change").
  [
    "relics/urn.py",
    enc.encode(
      'def amount(run, kind):\n    return 5 if kind == "discount" else 0\n',
    ),
  ],
  ["curses/frailty.lua", enc.encode("Duel.Recover(1,456,REASON_EFFECT)\n")],
]);
const mod = {
  id: "kinds",
  manifest: { id: "kinds", name: "Kinds", version: "1" },
  trusted: true,
  files,
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
assert.ok(
  JSON.parse(campaign["mods/relics.json"])[0].python.mod_py,
  "trusted relic Python reaches the campaign",
);
assert.ok(
  JSON.parse(campaign["mods/curses.json"])[0].data.add.length === 2,
  "curses.json reaches the campaign",
);
assert.ok(
  !JSON.parse(
    patchCampaign(
      readJson(path.join(WEB, "campaign-files.json")),
      [{ ...mod, trusted: false }],
      [],
    )["mods/relics.json"],
  )[0].python.mod_py,
  "untrusted mods send no Python",
);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-kinds-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
fs.writeFileSync(
  path.join(dir, "mods/enabled.json"),
  JSON.stringify([
    { id: "kinds", name: "Kinds", package: "kinds", trusted: true },
  ]),
);
let out;
try {
  out = JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", path.join(ROOT, "tools/tests/mod_relic_kinds_check.py"), dir],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

assert.equal(
  out.problems.length,
  2,
  "only the two broken entries are problems: " + out.problems.join(" | "),
);
assert.ok(
  out.problems.some((p) => /bad_shadow/.test(p) && /cursed_/.test(p)),
  "a shadow relic key needs cursed_",
);
assert.ok(
  out.problems.some((p) => /one duel/.test(p)),
  "a curse takes no after-duel blocks",
);
assert.ok(out.shadow_offered, "the new shadow relic is a shadow relic choice");
assert.ok(
  !out.shadow_in_shop && !out.fused_in_shop,
  "neither is sold in shops",
);
assert.deepEqual(
  out.fused,
  { made: ["mod_fused"], artifacts_has: true, pieces_gone: true },
  "the fused relic fuses from its pieces",
);
assert.equal(
  out.fused_price,
  out.pieces_price,
  "a fused relic with no price costs its pieces",
);
assert.ok(out.curse_in_pool, "the new curse can be drawn for bosses");
assert.match(
  out.curse_lua,
  /EFFECT_UPDATE_ATTACK/,
  "the curse runs in the cursed duel",
);
assert.match(
  out.curse_lua,
  /Duel\.Damage\(1,123/,
  "a changed game curse runs its blocks beside its own effect",
);
assert.match(out.curse_lua, /Duel\.Damage\(0,/, "and keeps its own effect");
assert.equal(out.curse_name, "Shadow Toll+");
assert.equal(
  out.replaced.has,
  false,
  "a replaced relic no longer counts for the game code",
);
assert.equal(out.replaced.discount, 0, "its shop discount stops");
assert.match(
  out.replaced.lua,
  /Recover\(0,700/,
  "and the mod blocks run instead",
);
assert.equal(out.py.gold, 7, "on_shop_opened from relics/mod_py.py");
assert.equal(out.py.amount, 11, "amount() adds to the run-wide totals");
assert.ok(
  out.ui.fusions.mod_fused && out.ui.curses.mod_curse,
  "the interface gets the fusion and the curse",
);
assert.deepEqual(
  out.ui.curseIcons,
  { mod_curse: "chains.png", tax: "reduce-life-points" },
  "curse icons: a mod picture and a game icon name",
);
assert.equal(
  out.code_only.discount,
  5,
  "relics/urn.py alone changes Merchant Urn",
);
assert.match(
  out.code_only.curse,
  /Recover\(1,456/,
  "curses/frailty.lua alone adds to Cracked Blade",
);
console.log("mod relic kinds: ok");
