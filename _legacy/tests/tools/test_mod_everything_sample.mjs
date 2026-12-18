// The Mod Maker's full example (docs/modding/examples/everything-sample: one thing for every Maker page) loads with no
// problems: it goes through the real loader functions (mod-format.js, mod-merge.js, mod-cosmetics.js) and the real
// campaign (mod_hooks.py and the mod_*.py modules it loads), and each file's content arrives where the game reads it.
//   runtime/ai/node.exe tools/tests/test_mod_everything_sample.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  patchCampaign,
  patchContent,
  patchEngineData,
  patchLanguage,
} from "../../android/web/mod-merge.js";
import { inspectMod, describeMod } from "../../android/web/mod-format.js";
import {
  musicConfig,
  opponentLines,
  duelLooks,
} from "../../android/web/mod-cosmetics.js";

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

const files = readFolder(
  path.join(ROOT, "docs/modding/examples/everything-sample"),
);
const info = await inspectMod(files);
assert.deepEqual(info.code, [], "the full example has no code");
const described = describeMod(files);
if (process.env.DUMP) console.log(described);
const mod = {
  id: info.manifest.id,
  manifest: info.manifest,
  trusted: false,
  files,
};
const CHARGE = 201300001,
  SENTINEL = 201300002;

// ---- The interface's files (content.json, engine data, texts) and the cosmetics -------------------------------------------
const problems = [];
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set([CHARGE, SENTINEL]),
);
assert.ok(
  content.cards.some(
    (c) => Number(c.id) === SENTINEL && c.name === "Gale Sentinel",
  ),
  "new card in content.json",
);
assert.equal(
  content.cards.find((c) => Number(c.id) === 76812113).atk,
  1400,
  "changed card (Harpie Lady)",
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
assert.equal(
  data[String(SENTINEL)].attack,
  1600,
  "new card in the duel engine",
);
assert.equal(
  data[String(CHARGE)].cpu?.priority,
  7,
  "cpu.json hint on the card",
);
const music = musicConfig([mod], problems),
  lines = opponentLines([mod], problems),
  looks = duelLooks([mod], problems);
assert.ok(JSON.stringify(music).includes("ygo-tf3-08"), "music per opponent");
assert.ok(
  JSON.stringify(lines).includes("The storm answers only to me."),
  "opponent lines",
);
assert.ok(JSON.stringify(looks).includes("#bcdff6"), "Duel Look");
const fr = patchLanguage({ ui: {}, cards: {} }, "fr", [mod]);
assert.equal(
  fr.cards[String(SENTINEL)][0],
  "Sentinelle des Bourrasques",
  "French card text",
);
assert.equal(
  fr.ui["Storm Forecast"],
  "Prévisions orageuses",
  "French interface text",
);

// ---- The campaign files -----------------------------------------------------------------------------------------------------
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(
  problems,
  [],
  "mod-merge reports no problems:\n" + problems.join("\n"),
);
const sleeve = JSON.parse(campaign["data/card-sleeves.json"]).sleeves.find(
  (s) => s.id === "tempest",
);
assert.deepEqual(
  sleeve?.rule,
  { kind: "mod", key: "storms_weathered", min: 2 },
  "sleeve with its unlock rule",
);
assert.ok(campaign["data/decks/storm-warden.ydk"], "the opponent's deck");
assert.equal(
  JSON.parse(campaign["mods/randomizer.json"])[0].data.appearance.shop_chance,
  0.08,
  "randomizer settings",
);
assert.ok(
  JSON.parse(campaign["mods/deck-rules.json"])[0].data.banlists.tempest,
  "deck rules",
);

const PY = String.raw`
import json, os, random, sys
os.chdir(sys.argv[1]); sys.path.insert(0, sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, content, mod_hooks, mod_weights
ui = json.loads(mod_hooks.ui_content_json())
import randomizer, random_cards, mod_randomizer, mod_deck_rules, mod_unlocks, mod_feats, mod_modes
import approved_relics as ar
out = dict(problems=list(dict.fromkeys(mod_hooks.problems + mod_weights.problems + mod_randomizer.problems)))
out['characters'] = [c['name'] for c in content.CHARACTERS]
out['keys'] = sorted(mod_hooks.CHARACTER_KEYS)
out['pack'] = [p for p in content.PACKS if p.get('id') == 'MOD-TEMPEST'][:1]
out['curses'] = sorted(content.CURSES)
out['relic'] = 'tempest_feather' in ui['relicUi']['artifacts']
out['feats'] = [r.get('label') for r in ui['modCoinRules']]
out['modes'] = json.dumps(ui['modModes'])
out['intros'] = json.dumps(ui.get('modBossIntros'))
out['levels'] = sorted(ui['levelTexts'])
out['shop_chance'] = random_cards.SHOP_CHANCE
out['relic_open'] = mod_unlocks.available('relic', 'tempest_feather', {})
run = g.new_run(0, random.Random(3), 0, 0)
out['deck'] = {}
for rnd in (0, 6):
    run.update(round=rnd)
    out['deck'][rnd] = dict(minimum=ar.minimum(run), view=mod_deck_rules.client(run), raigeki=ar.card_limit(run, 12580477))
print(json.dumps(out, default=str))
`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-everything-"));
let out;
try {
  for (const [name, text] of Object.entries(campaign)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  out = JSON.parse(
    execFileSync(path.join(ROOT, "python/python.exe"), ["-B", "-c", PY, dir], {
      encoding: "utf8",
      maxBuffer: 1 << 26,
    })
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
if (process.env.DUMP) console.log(JSON.stringify(out, null, 1));

assert.deepEqual(
  out.problems,
  [],
  "mod_hooks reports no problems:\n" + out.problems.join("\n"),
);
assert.ok(
  out.characters.includes("Tempest Rider Lyra"),
  "new playable duelist",
);
assert.ok(
  out.keys.includes("storm_warden") && out.keys.includes("tempest_rider"),
  "duelist and opponent keys",
);
assert.equal(out.pack[0]?.name, "Tempest Pack", "new pack");
assert.ok(out.curses.includes("howling_gale"), "new curse");
assert.ok(out.relic, "new relic");
assert.equal(
  out.relic_open,
  false,
  "the relic is locked until its own achievement",
);
assert.ok(out.feats.includes("Gale Force"), "duel feat");
assert.ok(out.modes.includes("Tempest Trial"), "new mode");
assert.ok(out.intros.includes("Kaiba calls down the storm!"), "boss intro");
assert.ok(out.levels.includes("7"), "Challenge Level 7");
assert.equal(out.shop_chance, 0.08, "randomizer knob reaches random_cards");
assert.equal(
  out.deck[6].raigeki,
  1,
  "deck rules: from Duel 7 Raigeki is Limited",
);
assert.notEqual(out.deck[0].raigeki, 1, "deck rules: not before");
console.log("mod everything-sample OK");
