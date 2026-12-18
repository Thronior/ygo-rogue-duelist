// A run-rules mod from end to end (docs/modding/DESIGN.md step 5): docs/modding/examples/rules-sample is merged into the
// game's real files (android/web/mod-merge.js) and the real campaign checks run and duel rules, routes, decks, boss
// rules, a Challenge Level change and an achievement (mod_rules_check.py); the duel engine runs the duel's script.
//   runtime/ai/node.exe tools/tests/test_mod_rules.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { inspectMod, describeMod } from "../../android/web/mod-format.js";
import { MobileDuel } from "../../android/web/duel.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
function readFolder(dir) {
  const files = new Map();
  const walk = (d, prefix = "") => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name),
        rel = prefix + e.name;
      if (e.isDirectory()) walk(p, rel + "/");
      else files.set(rel, new Uint8Array(fs.readFileSync(p)));
    }
  };
  walk(dir);
  return files;
}

const files = readFolder(path.join(ROOT, "docs/modding/examples/rules-sample"));
const info = await inspectMod(files);
assert.deepEqual(info.code, []);
assert.deepEqual(describeMod(files), [
  "6 run rules, 2 duel setups",
  "1 boss rule",
  "1 Challenge Level change",
  "1 new achievement",
]);
const mod = {
  id: info.manifest.id,
  manifest: info.manifest,
  trusted: false,
  files,
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-rules-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const check = (dir) =>
  JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", path.join(ROOT, "tools/tests/mod_rules_check.py"), dir],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
const out = check(dir);
fs.rmSync(dir, { recursive: true, force: true });

// A rule's own Python (do.python, user 2026-12-07): runs at its trigger in a trusted mod, is ignored otherwise.
{
  const run = JSON.parse(new TextDecoder().decode(files.get("run.json")));
  run.rules.push(
    { when: "run_start", do: { python: "rules/bonus.py" } },
    { when: "duel_start", if: { duel: 1 }, do: { python: "rules/first.py" } },
    { when: "run_won", do: { python: "rules/won.py" } },
  );
  const enc = (t) => new TextEncoder().encode(t),
    coded = new Map(files);
  coded.set("run.json", enc(JSON.stringify(run)));
  coded.set(
    "rules/bonus.py",
    enc(
      "def apply(run, info):\n    assert info['when'] == 'run_start'\n    run['gold'] += 7\n",
    ),
  );
  coded.set(
    "rules/first.py",
    enc("def apply(run, info):\n    info['enemy_lp'] -= 1000\n"),
  );
  coded.set(
    "rules/won.py",
    enc("def apply(run, info):\n    info['profile']['mod:py_won'] = 1\n"),
  );
  for (const trusted of [true, false]) {
    const problems = [],
      merged = patchCampaign(
        readJson(path.join(WEB, "campaign-files.json")),
        [{ ...mod, trusted, files: coded }],
        problems,
      );
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-rules-py-"));
    for (const [name, text] of Object.entries(merged)) {
      const p = path.join(dir2, name);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, text);
    }
    const res = check(dir2);
    fs.rmSync(dir2, { recursive: true, force: true });
    if (trusted) {
      assert.deepEqual(res.problems, []);
      assert.equal(
        res.coins.yugi - out.coins.yugi,
        7,
        "run_start Python adds 7 coins",
      );
      assert.deepEqual(
        res.duel1,
        [8000, 3000, 6, 5],
        "duel_start Python lowers the opponent LP",
      );
      assert.equal(
        res.profile_counters["mod:py_won"],
        1,
        "run_won Python writes the profile",
      );
    } else {
      assert.equal(
        res.problems.filter((p) => /rule Python .* not trusted/.test(p)).length,
        3,
        "untrusted: each Python rule is reported",
      );
      assert.equal(res.coins.yugi, out.coins.yugi);
      assert.deepEqual(res.duel1, out.duel1);
    }
  }
}

// Challenge Level 7 (past the game's 6) with the player's shop blocks: a 20% discount from Level 7 on, 3 coins per shop visit.
{
  const challenges = {
    levels: {
      ...JSON.parse(new TextDecoder().decode(files.get("challenges.json")))
        .levels,
      7: {
        description: "Cheaper shops",
        blocks: [
          { when: { k: "always" }, do: [{ k: "shop_discount", n: 20 }] },
          { when: { k: "shop_opened" }, do: [{ k: "gain_coins", n: 3 }] },
        ],
      },
    },
  };
  const leveled = new Map(files);
  leveled.set(
    "challenges.json",
    new TextEncoder().encode(JSON.stringify(challenges)),
  );
  const problems = [],
    merged = patchCampaign(
      readJson(path.join(WEB, "campaign-files.json")),
      [{ ...mod, files: leveled }],
      problems,
    );
  assert.deepEqual(problems, []);
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-rules-lv-"));
  for (const [name, text] of Object.entries(merged)) {
    const p = path.join(dir3, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  const res = check(dir3);
  fs.rmSync(dir3, { recursive: true, force: true });
  assert.deepEqual(res.problems, []);
  assert.equal(res.level7.descriptions, 8, "Level 7 is added after Levels 0-6");
  assert.ok(
    res.level7.discount >= 20,
    "Level 7 shop discount counts without any mod relic",
  );
  assert.equal(
    res.level6_discount + 20,
    res.level7.discount,
    "the discount only applies from Level 7",
  );
  assert.equal(res.level7.gold, 103, "3 coins when the shop opens");
}

assert.deepEqual(out.problems, []);
assert.equal(
  out.coins.joey - out.coins.yugi,
  60,
  "Joey starts with 60 more coins",
);
assert.deepEqual(
  out.duel1,
  [8000, 4000, 6, 5],
  "Duel 1: one more opening card",
);
assert.deepEqual(
  out.duel3,
  [8000, 9000, 6, 6],
  "Duel 3 boss: +1000 enemy LP, Kaiba draws one more, the early-duel hand rule",
);
assert.equal(
  (
    out.duel3_script.match(
      /EFFECT_UPDATE_ATTACK\) e:SetTargetRange\(0,LOCATION_MZONE\) e:SetValue\((200|300)\)/g,
    ) || []
  ).length,
  2,
  "boss +200 ATK and Level 2 +300 ATK",
);
assert.ok(!out.duel1_routes.includes(4), "Bandit Keith never comes in Duel 1");
assert.ok(out.duel1_routes.length >= 5);
assert.deepEqual(
  out.duel3_joey_deck,
  out.joey_t3,
  "Joey uses his Tier 3 deck in Duel 3",
);
assert.deepEqual(out.after_bosses.counts, { bosses_beaten: 3 });
assert.equal(
  out.after_bosses.gold,
  100 + 3 * 25 + 3 * 50,
  "boss rewards: 25 each, Kaiba 50 more",
);
assert.deepEqual(out.profile_counters, {
  "mod:bosses_beaten": 3,
  "mod:runs_won": 1,
});
assert.deepEqual(
  out.live_counters,
  {},
  "no run_won / run_lost while the run is still going",
);
assert.equal(out.achievement.length, 1);
assert.ok(
  out.achievement[0].done &&
    out.achievement[0].value === 3 &&
    out.achievement[0].name === "Boss Hunter",
);
assert.equal(out.level2, "Amplified Boss Curses; bosses gain 300 ATK");
assert.deepEqual(out.ui_levels, {
  2: "Amplified Boss Curses; bosses gain 300 ATK",
});
assert.equal(out.rule9, 2, "Duel 9 uses Master Rule 2");
assert.equal(out.rule5, null, "other duels keep Master Rule 1");

// The duel's script in a real duel.
const meta = readJson(path.join(WEB, "content.json"));
const engine = await new MobileDuel(meta.cards).init([
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
]);
const deck = Array(40).fill(76812113);
engine.start(deck, deck, 8000, 9000, 6, 5, [], [], out.duel3_script, 6);
assert.deepEqual(
  engine.errors.map(String).filter((e) => !/^\d+$/.test(e)),
  [],
  "the duel script runs without Lua errors",
);
console.log(
  "PASS mod rules: run start, duel setup and Lua, routes, decks, boss rules, rewards, counters, achievement, level text",
);
