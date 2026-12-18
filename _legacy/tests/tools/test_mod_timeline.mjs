// Run timelines from mods (timeline.json, run_timeline.py; user 2026-12-13: "allow players to edit the structure of runs
// with their mods ... how many duels it takes to finish, and which decks and duelists can be encountered in each duel").
// A timeline.json is merged into the game's real files (mod-merge.js) and the real campaign plays it (timeline_check.py);
// the client's run-shape.js answers the same questions for the screens.
//   runtime/ai/node.exe tools/tests/test_mod_timeline.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod, describeMod } from "../../android/web/mod-format.js";
import {
  runLength,
  isBossRound,
  isBossDuel,
  duelTier,
  duelName,
  shopOpen,
  nextBossRound,
} from "../../android/web/run-shape.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8")),
  enc = (v) =>
    new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

const timeline = {
  default: "gauntlet",
  timelines: [
    {
      id: "gauntlet",
      name: "Storm Gauntlet",
      description: "Five duels, two bosses.",
      endless: false,
      stops: [
        { type: "duel", name: "The Gate" },
        {
          type: "event",
          do: [{ text: "You rest by the road." }, { coins: 25 }],
        },
        {
          type: "duel",
          tier: 2,
          opponents: ["1", "2"],
          fill: false,
          shop: false,
          start: { enemy_lp: { add: 500 } },
        },
        { type: "menu", menu: "crossroads" },
        {
          type: "duel",
          tier: 1,
          boss: true,
          curses: 2,
          decks: { 1: "opponent-2-tier-3" },
        },
        { type: "duel", tier: 3, heal: 1000, reveal: true, count: 3 },
        {
          type: "duel",
          tier: 3,
          boss: true,
          name: "The Storm King",
          won: { coins: 100 },
        },
        { type: "event", do: [{ coins: 7 }] },
      ],
    },
    {
      id: "short",
      name: "Short",
      unlocks: false,
      stops: [{ type: "duel", tier: 3, boss: true }],
    },
    { id: "Bad Id", stops: [] },
  ],
};
const menus = {
  menus: {
    crossroads: {
      title: "Crossroads",
      items: [{ text: "Which way?" }, { button: "Left", do: [{ coins: 10 }] }],
    },
  },
};
const modes = {
  modes: [
    { id: "quick", name: "Quick", description: "One boss.", timeline: "short" },
  ],
};
const files = new Map([
  [
    "mod.json",
    enc({
      format: 1,
      id: "timeline-test",
      name: "Timeline Test",
      version: "1.0.0",
    }),
  ],
  ["timeline.json", enc(timeline)],
  ["menus.json", enc(menus)],
  ["modes.json", enc(modes)],
]);
// Screen by screen, with code (user 2026-12-13: "[Draft opening packs] - [Choose opponent] - [Duel] - [Choose Opponent] -
// [Duel] - [Shop] - [Boss opponent] - etc.", "also allow for using code in any of these moments"): a trusted mod.
const screens = {
  timelines: [
    {
      id: "screens",
      name: "Screens",
      stops: [
        { type: "packs", code: "opening" },
        { type: "choose" },
        { type: "duel" },
        { type: "duel", tier: 1, python: "timeline/duel.py" },
        { type: "shop", python: "timeline/gate.py", code: "market" },
        { type: "packs", packs: ["EN-LOB"] },
        { type: "duel", tier: 1, boss: true, lua: "timeline/boss.lua" },
        { type: "event", code: "the-end", python: "timeline/gate.py" },
      ],
    },
    { id: "bad-shop", stops: [{ type: "shop" }, { type: "duel" }] },
    {
      id: "bad-choose",
      stops: [
        { type: "choose" },
        { type: "event", do: [{ coins: 1 }] },
        { type: "duel" },
      ],
    },
    {
      id: "bad-packs",
      stops: [{ type: "duel" }, { type: "packs" }, { type: "duel" }],
    },
  ],
};
const codeFiles = new Map([
  [
    "mod.json",
    enc({
      format: 1,
      id: "timeline-code",
      name: "Timeline Code",
      version: "1.0.0",
    }),
  ],
  ["timeline.json", enc(screens)],
  [
    "modes.json",
    enc({
      modes: [
        {
          id: "screens",
          name: "Screens",
          description: "Screen by screen.",
          timeline: "screens",
        },
      ],
    }),
  ],
  [
    "timeline/gate.py",
    enc(
      "def apply(run, info):\n    run['gold'] = run.get('gold', 0) + 33\n    run['stop_info'] = [info['type'], info['stop'], info['duel'], info['code']]\n",
    ),
  ],
  ["timeline/duel.py", enc("def apply(run, info):\n    pass\n")],
  ["timeline/boss.lua", enc("-- boss rules\n")],
]);
const codeInfo = await inspectMod(codeFiles);
const info = await inspectMod(files);
assert.deepEqual(info.code, []);
assert.ok(
  describeMod(files).includes("3 run timelines (5 and 1 and 0 duels)"),
  describeMod(files).join(" | "),
);
const problems = [],
  campaign = patchCampaign(
    readJson(path.join(WEB, "campaign-files.json")),
    [
      { id: "timeline-test", manifest: info.manifest, trusted: false, files },
      {
        id: "timeline-code",
        manifest: codeInfo.manifest,
        trusted: true,
        files: codeFiles,
      },
    ],
    problems,
  );
assert.deepEqual(problems, []);
assert.ok(
  campaign["mods/timeline.json"],
  "mod-merge writes mods/timeline.json",
);
assert.ok(
  campaign["game/run_timeline.py"],
  "run_timeline.py ships with the campaign files (tools/build_android.py)",
);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-timeline-"));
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
      ["-B", path.join(ROOT, "tools/tests/timeline_check.py"), dir],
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

// Only the broken timelines are reported; the rest loads.
assert.equal(out.problems.length, 4, out.problems.join("\n"));
assert.match(out.problems[0], /a timeline needs an "id"/);
assert.match(out.problems[1], /stop 1: a shop comes after a duel/);
assert.match(
  out.problems[2],
  /stop 1: "choose" \(the opponent screen\) comes right before a duel/,
);
assert.match(out.problems[3], /stop 2 \(packs\) needs "packs"/);
// The shape: 5 duels, bosses at 3 and 5, the tiers it names (the first duel's default is the opening Tier 0).
const j = out.journey;
assert.equal(j.src, "timeline-test:gauntlet");
assert.equal(j.name, "Storm Gauntlet");
assert.equal(j.length, 5);
assert.deepEqual(j.bosses, [false, false, true, false, true]);
assert.deepEqual(j.tiers, [0, 2, 1, 3, 3]);
assert.deepEqual(
  j.stops,
  [[], [1], [3], [], []],
  "the event stop comes before Duel 2, the menu before Duel 3",
);
assert.deepEqual(j.end, [7]);
assert.equal(j.endless, false, '"endless": false');
assert.equal(j.no_progress, false);
for (const i of out.duel1.routes)
  assert.ok(
    out.duel1.tutorial.includes(i),
    "Duel 1 offers the opening opponents",
  );
assert.equal(out.duel1.plan, 2, "the next boss preview plans Duel 3");
assert.deepEqual(
  out.holds,
  { timeline: true, other: false },
  'the "timeline" rule condition',
);
// Duel 2: Tier 2 (game round 3), only Seto Kaiba and Joey, no shop, +500 LP for the opponent.
assert.deepEqual(out.duel2.routes, [1, 2]);
assert.equal(out.duel2.deck_round, 3);
assert.equal(out.duel2.shop_open, false);
assert.equal(out.duel2.reroll, "There is no shop before this duel.");
assert.equal(
  out.duel2.setup[1],
  6500,
  "the stop's \"start\" rule adds 500 to the opponent's LP",
);
assert.equal(out.duel2.lp, 6000, "Tier 2 LP");
// Stop rewards: once, only a reached event stop.
assert.equal(out.stop_reward, 25);
assert.equal(out.stop_again, "This reward was already taken.");
assert.equal(out.stop_menu, "This mod event does not exist.");
assert.equal(out.stop_end, "This mod event does not exist.");
assert.equal(out.stop_duel, "This mod event does not exist.");
// Duel 3: one boss, 2 curses, Seto Kaiba plays Joey's Tier 3 deck there.
assert.equal(out.duel3.routes.length, 1);
assert.equal(out.duel3.boss, true);
assert.deepEqual(out.duel3.curses, [2]);
assert.equal(out.duel3.kaiba_deck, true);
assert.equal(out.duel3.plain_kaiba_deck, false);
// Duel 4: heal 1000 before it, 3 opponents, all revealed; the preview plans Duel 5.
assert.equal(out.duel4_heal, 1000);
assert.equal(out.duel4.lp, 6000);
assert.equal(out.duel4.count, 3);
assert.equal(out.duel4.revealed, true);
assert.equal(out.duel4.plan, 4);
// Duel 5: its "won" rule; the end stop's reward once the run is won.
assert.equal(out.won_rule, 100);
assert.equal(out.last.routes, 1);
assert.equal(out.last.boss, true);
assert.equal(out.end_reward, 7);
// The mode's own timeline.
assert.deepEqual(out.quick, {
  src: "timeline-test:short",
  length: 1,
  boss: true,
  routes: 1,
  no_progress: true,
  deck_round: 8,
  endless: true,
});
// Screen by screen: the opening packs, a choice before Duel 1 only, no shop before Duel 2 (one opponent, no choice), a
// shop and a pack before the boss; Python at the shop stop runs once, the packs stop opens its pack, Lua for the boss.
const s = out.screens;
assert.equal(s.src, "timeline-code:screens");
assert.equal(s.length, 3);
assert.deepEqual(s.shop, [false, false, true]);
assert.deepEqual(s.choose, [true, false, false]);
assert.deepEqual(s.shop_stop, [null, null, 4]);
assert.deepEqual(s.stops, [[0, 1], [], [4, 5]]);
assert.deepEqual(s.end, [7]);
assert.equal(
  s.routes2,
  1,
  'no "choose" stop: the one opponent the duel brings',
);
assert.equal(s.shop2, false);
assert.equal(s.shop3, true);
assert.equal(s.python_gold, 33);
assert.deepEqual(s.stop_info, ["shop", 4, 3, "market"]);
assert.equal(s.python_again, 0, "once per run");
assert.equal(s.not_reached, "The run has not reached this stop.");
assert.ok(s.pack_cards > 0, "the packs stop opens its pack");
assert.equal(s.pack_again, "This reward was already taken.");
assert.deepEqual(s.rules, [
  ["duel_start", 2, null, "timeline/duel.py"],
  ["duel_start", 3, "timeline/boss.lua", null],
]);
assert.equal(s.lua_text, true);
// The game's own run without a timeline.
assert.deepEqual(
  out.slots,
  [5, null],
  "a save slot knows the timeline's length; a plain run leaves it out",
);
assert.equal(out.plain.length, 9);
assert.deepEqual(out.plain.bosses, [
  false,
  false,
  true,
  false,
  false,
  true,
  false,
  false,
  true,
]);
assert.deepEqual(out.plain.tier_rounds, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
assert.deepEqual(out.plain.next_boss, [2, 2, 2, 5, 5, 5, 8, 8, 8]);

// run-shape.js: the same answers for the screens.
const shaped = {
  round: 1,
  journey: {
    src: "timeline-test:gauntlet",
    duels: [
      { boss: false, tier: 0, stops: [] },
      { boss: false, tier: 2, shop: false, stops: [1] },
      { boss: true, tier: 1, stops: [3] },
      { boss: false, tier: 3, stops: [] },
      { boss: true, tier: 3, name: "The Storm King", stops: [] },
    ],
    end: [7],
  },
};
assert.equal(runLength(shaped), 5);
assert.equal(isBossRound(shaped), false);
assert.equal(isBossRound(shaped, 2), true);
assert.equal(isBossDuel(shaped, 5), true);
assert.equal(duelTier(shaped), 2);
assert.equal(duelTier({ ...shaped, loop: 1 }), 4);
assert.equal(duelName(shaped, 4), "The Storm King");
assert.equal(shopOpen(shaped), false);
assert.equal(shopOpen({ ...shaped, round: 2 }), true);
assert.equal(nextBossRound(shaped, 3), 4);
assert.equal(
  nextBossRound(
    {
      ...shaped,
      journey: { ...shaped.journey, duels: shaped.journey.duels.slice(0, 4) },
    },
    3,
  ),
  -1,
);
const game = { round: 4 };
assert.equal(runLength(game), 9);
assert.equal(isBossRound(game), false);
assert.equal(isBossRound(game, 5), true);
assert.equal(duelTier(game), 2);
assert.equal(duelTier({ round: 0 }), 0);
assert.equal(nextBossRound(game), 5);
assert.equal(shopOpen(game), true);
assert.equal(runLength({ length: 12 }), 12, "a history row keeps its length");
console.log("Run timelines: all checks pass");
