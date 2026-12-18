// Mods that give things (user 2026-12-09, Mod Maker batch 2 group B), from end to end: a mod in the Maker's format is
// checked (mod-format.js), merged into the game's real files (mod-merge.js), and the real campaign runs its rewards,
// shop and route moments, conditions, options, boss and Challenge Level curses and duel feats
// (mod_events_rewards_check.py); the duel engine runs its in-duel events and sends their cues.
//   runtime/ai/node.exe tools/tests/test_mod_events_rewards.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod, checkManifest } from "../../android/web/mod-format.js";
import { cleanOptions, optionValues } from "../../android/web/mod-options.js";
import { MobileDuel } from "../../android/web/duel.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const enc = (v) =>
  new TextEncoder().encode(
    typeof v === "string" ? v : JSON.stringify(v, null, 1),
  );

const MOD = "gift-sample";
const mod_json = {
  id: MOD,
  name: "Gift Sample",
  version: "1.0.0",
  author: "Test",
  description: "Rewards, moments, curses and feats.",
  options: [
    { id: "hard", label: "Hard shop", type: "bool", default: true },
    {
      id: "mode",
      label: "Mode",
      type: "choice",
      choices: ["calm", "wild"],
      default: "calm",
    },
    { id: "level", label: "Level", type: "number", min: 1, max: 5, default: 9 },
    { id: "Bad Id", label: "x", type: "bool" },
    { id: "odd", type: "colour" },
  ],
};
const files = new Map(
  Object.entries({
    "mod.json": mod_json,
    "run.json": {
      rules: [
        {
          when: "run_start",
          do: { relics: ["mage"], relic_choice: ["eye", "scarab"] },
        },
        {
          when: "shop_opened",
          if: { option: { id: "hard", is: true } },
          do: { coins: 7 },
        },
        { when: "item_bought", do: { count: "bought" } },
        { when: "pack_bought", do: { cards: [89631139] } },
        { when: "shop_left", do: { coins: 3, count: "left" } },
        { when: "opponent_chosen", do: { count: "chosen" } },
      ],
    },
    "bosses.json": {
      1: {
        intro: {
          line: "You will not leave this shop.",
          image: "assets/bosses/kaiba.png",
          sound: "assets/sfx/laugh.mp3",
        },
        curses: ["tax"],
      },
      5: { intro: {} },
    },
    "challenges.json": {
      levels: {
        2: { curses: { add: ["frailty"], forced: ["mercy"] } },
        4: { curses: { remove: ["hunger"] } },
      },
    },
    "events.json": {
      events: [
        { on: "shop", do: [{ toast: "Welcome", coins: 10 }] },
        { on: "shop", once: "run", do: [{ heal: 500 }] },
        { on: "shop", if: { coins: { min: 200 } }, do: [{ coins: 1 }] },
        { on: "shop", do: [{ curse: ["enemy_power"] }] },
        {
          on: "turn_start",
          whose: "you",
          if: { turn: 1 },
          do: [{ text: "Turn one!", lp: 500, atk: 100, draw: 1 }],
        },
        {
          on: "lp_below",
          whose: "opponent",
          below: 9500,
          do: [{ bubble: "Ouch", side: "opponent", lp: -100 }],
        },
        {
          on: "card_played",
          card: 76812113,
          do: [{ toast: "Played", def: 200, side: "opponent" }],
        },
        {
          on: "monster_destroyed",
          do: [{ blocks: [{ k: "damage", n: 100 }] }],
        },
        {
          on: "turn_start",
          whose: "opponent",
          do: [{ toast: "Your turn, boss", coins: 5 }],
        },
      ],
    },
    "menus.json": {
      menus: {
        gifts: {
          title: "Gifts",
          items: [
            { button: "Pack", do: [{ pack: "EN-LOB", cards: [89631139] }] },
            {
              button: "Pick",
              do: [{ relic_choice: ["dragon", "urn"], title: "Choose a gift" }],
            },
            {
              button: "Take",
              do: [{ remove_relic: "feather", remove_card: 89631139 }],
            },
          ],
        },
      },
    },
    "feats.json": {
      feats: [
        { label: "Mod Attacker", metric: "attacks", threshold: 2, coins: 15 },
        {
          label: "Mod Secret",
          metric: "card_played:76812113",
          threshold: 1,
          coins: 5,
          hidden: true,
        },
        { label: "Mod Bad", metric: "not_a_metric", threshold: 1, coins: 5 },
      ],
    },
  }).map(([k, v]) => [k, enc(v)]),
);

// Options: only well-formed ones are kept; values fall back to defaults.
const manifest = checkManifest(mod_json);
assert.deepEqual(
  manifest.options.map((o) => o.id),
  ["hard", "mode", "level"],
  "bad option ids and kinds are dropped",
);
assert.equal(
  manifest.options[2].default,
  5,
  "a number default is kept inside min/max",
);
assert.deepEqual(optionValues({ manifest }), {
  hard: true,
  mode: "calm",
  level: 5,
});
assert.deepEqual(
  optionValues({ manifest, options: { hard: false, mode: "nope", level: 3 } }),
  { hard: false, mode: "calm", level: 3 },
  "a stored value that no longer fits falls back",
);
assert.deepEqual(cleanOptions("x"), []);

const info = await inspectMod(files);
assert.deepEqual(info.code, []);
const run = (options) => {
  const problems = [],
    campaign = patchCampaign(
      readJson(path.join(WEB, "campaign-files.json")),
      [{ id: MOD, manifest: info.manifest, trusted: false, files, options }],
      problems,
    );
  assert.deepEqual(problems, []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-gifts-"));
  for (const [name, text] of Object.entries(campaign)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  try {
    return JSON.parse(
      execFileSync(
        path.join(ROOT, "python/python.exe"),
        [
          "-B",
          path.join(ROOT, "tools/tests/mod_events_rewards_check.py"),
          dir,
          MOD,
        ],
        { encoding: "utf8", maxBuffer: 1 << 26 },
      )
        .trim()
        .split("\n")
        .pop(),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const out = run(undefined);

// Problems: only the feat with a metric mods cannot count.
assert.deepEqual(
  out.problems.filter((p) => !/Mod Bad|duel feat 3/.test(p)),
  [],
  out.problems.join("\n"),
);
assert.equal(
  out.problems.filter((p) => /duel feat 3/.test(p)).length,
  1,
  "the bad feat metric is reported",
);

// Run start rewards: a relic and a relic choice.
assert.ok(out.run_start.relics, "run_start gives Mage");
assert.equal(
  out.picked.length,
  1,
  "the run_start relic choice gave one of its two relics",
);

// Shop moments.
assert.equal(
  out.shop_opened_gold,
  107,
  "shop_opened: +7 coins while the option is on",
);
assert.deepEqual(out.bought.counts, { bought: 1 });
assert.deepEqual(out.bought.added, [89631139], "pack_bought adds the card");

// Event and menu rewards.
assert.deepEqual(out.event_coins, { ok: {} });
assert.equal(out.event_gold, 60);
assert.ok(out.once_1.ok, "once: first time");
assert.match(out.once_2.error, /already taken/, "once: never twice");
assert.match(out.bad_ref.error, /does not exist/);
assert.ok(out.forged.ok, "extra keys from the client are ignored");
assert.equal(out.menu.added, 10, "menu button: a 9-card pack and one card");
assert.equal(out.menu.result.ok.pack, "EN-LOB");
assert.equal(out.menu.result.ok.cards.length, 10);
assert.deepEqual(out.choice, { ok: { relic_choice: true } });
assert.deepEqual(out.choice_offer, {
  options: ["dragon", "urn"],
  rerolls_left: 0,
  title: "Choose a gift",
});
assert.ok(out.after_choice, "the relic choice gives the picked relic");
assert.deepEqual(out.removed.feather, false, "remove_relic");
assert.match(
  out.condition_blocked.error,
  /not available/,
  "conditions are checked again by Python",
);
assert.ok(out.condition_ok.ok);

// Conditions.
assert.deepEqual(out.holds, {
  card_yes: true,
  card_no: false,
  coins: true,
  coins_no: false,
  deck: true,
  easy: true,
  counter: true,
  counter_no: false,
  option: true,
  option_mode: false,
  achievement: false,
});

// Route moments through the real prepare_duel, once per encounter.
assert.equal(out.prepare, "ok", String(out.prepare));
assert.deepEqual(out.route_moments, {
  gold: 3,
  counts: { bought: 1, left: 1, chosen: 1 },
});
assert.deepEqual(out.route_moments_again, { bought: 1, left: 1, chosen: 1 });

// Curses: forced from Level 2, the boss's own, the reward curse; the pool per level.
assert.ok(Array.isArray(out.boss_curses), String(out.boss_curses));
for (const k of ["mercy", "tax", "enemy_power"])
  assert.ok(
    out.boss_curses.includes(k),
    `boss duel has ${k}: ${out.boss_curses}`,
  );
assert.deepEqual(out.curse_block["0"], ["frailty"]);
assert.deepEqual(out.curse_block["2"], []);
assert.deepEqual(out.curse_block["4"], ["hunger"]);
assert.ok(
  !out.drawn_level0.includes("frailty"),
  "a curse added at Level 2 is never drawn at Level 0",
);

// Duel feats.
assert.deepEqual(out.feats, { "Mod Attacker": 15, "Mod Secret": 5 });
assert.deepEqual(out.feats_progress, { "Mod Attacker": 15, "Mod Secret": 5 });
assert.deepEqual(
  out.ui_before,
  ["Mod Attacker"],
  "a hidden feat is not listed before it is found",
);
assert.deepEqual(out.ui_after, ["Mod Attacker", "Mod Secret"]);
assert.deepEqual(
  out.ui.intros,
  {
    1: {
      image: "assets/bosses/kaiba.png",
      line: "You will not leave this shop.",
      sound: "assets/sfx/laugh.mp3",
    },
  },
  "an empty intro is left out",
);

// Options change what Python sees: the shop_opened rule stops when "hard" is off.
const off = run({ hard: false });
assert.equal(
  off.shop_opened_gold,
  100,
  "shop_opened rule off with the option off",
);
assert.equal(off.holds.option, false);

// In-duel events in a real duel: no Lua errors, and the cues of the events that happened.
assert.equal(out.duel_lua.length, 5, "five in-duel events");
const meta = readJson(path.join(WEB, "content.json"));
const engine = await new MobileDuel(meta.cards).init([
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
]);
const deck = Array(40).fill(76812113);
engine.start(deck, deck, 8000, 9000, 6, 5, [], [], out.script, 6);
assert.deepEqual(
  engine.errors.map(String).filter((e) => !/^\d+$/.test(e)),
  [],
  "the in-duel events run without Lua errors",
);
const cues = engine.visuals
  .filter((v) => v.kind === "mod-event")
  .map((v) => v.index);
assert.ok(
  cues.includes(4) || cues.includes(8),
  `a turn_start event sent its cue (cues: ${cues})`,
);
assert.ok(
  cues.every((i) => i >= 0 && i < 1000),
  "mod index 0, event indexes below 1000",
);
console.log(
  `PASS mod events rewards: options, rewards by reference, once, conditions, shop/route moments, boss and level curses, duel feats, boss intro, in-duel events (cues ${[...new Set(cues)]})`,
);
