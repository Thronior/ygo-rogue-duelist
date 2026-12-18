// Fusion and Ritual mod cards as the Mod Maker makes them (user, Dec 10: "when fusion or ritual monster is selected (for
// custom cards) allow players to choose which materials or ritual spells have to be used to summon them"): a Fusion
// Monster with Fusion Materials and no effect, a Ritual Monster and the Ritual Spell that names it. The game builds
// their scripts (mod_hooks.summon_spec), writes their text, and in duels "Polymerization" Fusion Summons the Fusion and
// the Ritual Spell Ritual Summons its monster.
//   runtime/ai/node.exe tools/tests/test_mod_summon_cards.mjs      (run tools/build_android.py --sync-only first)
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
  patchScripts,
  blockCards,
} from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
import { MobileDuel, M, R, I } from "../../android/web/duel.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const POLY = 24094653,
  KOUMORI = 67724379,
  FUSION = 201000020,
  RITUAL = 201000021,
  RITE = 201000022,
  BROKEN = 201000023;
const cards = {
  add: [
    {
      id: FUSION,
      name: "Twin Bat Dragon",
      type: "Fusion Monster",
      race: "Dragon",
      attribute: "DARK",
      level: 6,
      atk: 2400,
      defense: 1800,
      materials: [
        { k: "code", v: KOUMORI },
        { k: "race", v: "Dragon" },
      ],
    },
    {
      id: RITUAL,
      name: "Bat Priest",
      type: "Ritual Monster",
      race: "Spellcaster",
      attribute: "DARK",
      level: 4,
      atk: 1900,
      defense: 1200,
    },
    {
      id: RITE,
      name: "Bat Rite",
      type: "Spell Card",
      race: "Ritual",
      ritual_for: RITUAL,
    },
    {
      id: BROKEN,
      name: "Lonely Fusion",
      type: "Fusion Monster",
      race: "Dragon",
      attribute: "DARK",
      level: 6,
      atk: 2400,
      defense: 1800,
      materials: [{ k: "code", v: KOUMORI }],
    },
  ],
};
const enc = new TextEncoder();
const files = new Map([
  [
    "mod.json",
    enc.encode(
      JSON.stringify({
        format: 1,
        id: "summon-test",
        name: "Summon test",
        version: "1.0.0",
        author: "test",
      }),
    ),
  ],
  ["cards/cards.json", enc.encode(JSON.stringify(cards))],
]);
const info = await inspectMod(files);
const mod = {
  id: "summon-test",
  manifest: info.manifest,
  trusted: false,
  files,
};
assert.deepEqual(
  blockCards([mod]).sort(),
  [FUSION, RITUAL, RITE, BROKEN].sort(),
  "Fusions with materials, Ritual Monsters and Ritual Spells are built",
);
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-mod-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_hooks
print(json.dumps(dict(problems=mod_hooks.problems,desc={str(i):g.BY_ID[i]['desc'] for i in (${FUSION},${RITE})},scripts={k:v['script'] for k,v in mod_hooks.block_results.items()})))`;
const out = JSON.parse(
  execFileSync(path.join(ROOT, "python/python.exe"), ["-B", "-c", PY, dir], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .trim()
    .split("\n")
    .pop(),
);
fs.rmSync(dir, { recursive: true, force: true });
assert.equal(
  out.problems.length,
  1,
  "only the one-material Fusion is reported",
);
assert.match(out.problems[0], /Lonely Fusion.*at least 2 Fusion Materials/);
assert.equal(out.desc[FUSION], '"Koumori Dragon" + 1 Dragon monster');
assert.equal(
  out.desc[RITE],
  'This card is used to Ritual Summon "Bat Priest". You must also Tribute monsters from your hand or field whose total Levels equal 4 or more.',
);
assert.match(
  out.scripts[FUSION],
  /frame="fusion".*mats=\{\{k="code",v=67724379\},\{k="race",v=8192\}\}/,
);
assert.match(out.scripts[RITE], /ritual_for=201000021,ritual_level=4/);
assert.match(out.scripts[RITUAL], /frame="ritual"/);

const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set(Object.keys(out.scripts).map(Number)),
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
const generated = Object.fromEntries(
  Object.entries(out.scripts).map(([id, s]) => [`c${id}.lua`, s]),
);
const scripts = patchScripts(
  readJson(path.join(WEB, "scripts.json")),
  [mod],
  generated,
);
scripts["randomizer.lua"] ??= fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);

// The decks are mixed by hand (this harness draws them in order). Each player plays the summoning Spell whenever it can; the rest (materials, Tributes) is answered automatically.
async function summons(spell, deck, extra, target) {
  const duel = await new MobileDuel([
    ...content.cards,
    ...content.tokenCards,
  ]).init([data, scripts]);
  let state = duel.start(deck, deck, 8000, 8000, 5, 7, extra, extra, "", 5),
    best = 0;
  for (let i = 0; i < 2000 && !state.finished && duel.turn < 8; i++) {
    const m = state.pending,
      act =
        m?.type === M.SELECT_IDLECMD
          ? (m.activates || []).findIndex((a) => a.code === spell)
          : -1;
    state = duel.respond(
      act >= 0
        ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: act }
        : duel.auto(),
    );
    best = Math.max(
      best,
      ...(state.players || []).map(
        (p) => (p.monsters || []).filter((c) => c?.code === target).length,
      ),
    );
  }
  assert.deepEqual(
    duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
    [],
    `${target}: no Lua error`,
  );
  return best;
}
const fused = await summons(
  POLY,
  Array.from({ length: 40 }, (_, i) => (i % 2 ? POLY : KOUMORI)),
  [FUSION, FUSION, FUSION],
  FUSION,
);
assert.ok(
  fused >= 1,
  '"Polymerization" Fusion Summons the mod\'s Fusion with the chosen materials',
);
const ritual = await summons(
  RITE,
  Array.from({ length: 42 }, (_, i) => [RITE, RITUAL, KOUMORI][i % 3]),
  [],
  RITUAL,
);
assert.ok(ritual >= 1, "the Ritual Spell Ritual Summons the monster it names");
console.log(
  `PASS mod Fusion/Ritual cards: materials and Ritual Spells build, read right and summon (${fused} Fusion, ${ritual} Ritual on a field)`,
);
