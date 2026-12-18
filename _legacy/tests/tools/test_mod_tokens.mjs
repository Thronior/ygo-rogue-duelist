// Mod cards whose block effects make a token the mod picked (Mod Maker token picker, user 2026-12-07): the generic
// "Special Summon 1 token" block with a mod Token card, and a fixed-token block (Wicked Token) told to make that token
// instead (randomizer.TOKEN_BLOCKS, R.Tk in randomizer.lua). The CPU plays the spells and the mod's token reaches the field.
//   runtime/ai/node.exe tools/tests/test_mod_tokens.mjs      (run tools/build_android.py --sync-only first)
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
} from "../../android/web/mod-merge.js";
import { inspectMod } from "../../android/web/mod-format.js";
import { MobileDuel, M, R, I } from "../../android/web/duel.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const TOKEN = 201000009,
  GENERIC = 201000010,
  FIXED = 201000011;
const bird = {
  tk: TOKEN,
  tk_atk: 600,
  tk_def: 400,
  tk_level: 2,
  tk_race: "Winged Beast",
  tk_attr: "WIND",
  tk_name: "Bird Token",
};
const cards = {
  add: [
    {
      id: TOKEN,
      name: "Bird Token",
      type: "Token",
      race: "Winged Beast",
      attribute: "WIND",
      level: 2,
      atk: 600,
      defense: 400,
    },
    {
      id: GENERIC,
      name: "Bird Call",
      type: "Spell Card",
      race: "Normal",
      effects: [
        {
          kind: "activated",
          acts: [
            {
              k: "token_ss",
              tcode: TOKEN,
              n: 600,
              def_n: 400,
              level: 2,
              race: "Winged Beast",
              attr: "WIND",
              position: "defense",
              filter:
                '"Bird Token" (Winged Beast/WIND/Level 2/ATK 600/DEF 400)',
            },
          ],
        },
      ],
    },
    {
      id: FIXED,
      name: "Wicked Birds",
      type: "Spell Card",
      race: "Normal",
      effects: [{ kind: "activated", acts: [{ k: "wicked_token", ...bird }] }],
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
        id: "token-test",
        name: "Token test",
        version: "1.0.0",
        author: "test",
      }),
    ),
  ],
  ["cards/cards.json", enc.encode(JSON.stringify(cards))],
]);
const info = await inspectMod(files);
const mod = {
  id: "token-test",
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-mod-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_hooks
print(json.dumps(dict(problems=mod_hooks.problems,desc={str(i):g.BY_ID[i]['desc'] for i in (${GENERIC},${FIXED})},scripts={k:v['script'] for k,v in mod_hooks.block_results.items()})))`;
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
assert.deepEqual(out.problems, []);
assert.equal(
  out.desc[GENERIC],
  'Special Summon 1 "Bird Token" (Winged Beast/WIND/Level 2/ATK 600/DEF 400) in Defense Position.',
);
assert.equal(
  out.desc[FIXED],
  'Special Summon 1 "Bird Token" (Winged Beast/WIND/Level 2/ATK 600/DEF 400).',
  "a fixed-token block names the picked token",
);

const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set([GENERIC, FIXED]),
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
const seen = { [GENERIC]: 0, [FIXED]: 0 };
for (const [card, seed] of [
  [GENERIC, 5],
  [FIXED, 9],
]) {
  const duel = await new MobileDuel([
    ...content.cards,
    ...content.tokenCards,
  ]).init([data, scripts]);
  const deck = Array(40).fill(card);
  let state = duel.start(deck, deck, 8000, 8000, 5, seed, [], [], "", 5),
    birds = 0;
  for (let i = 0; i < 1500 && !state.finished && duel.turn < 6; i++) {
    // Each player plays the spell when it can (the CPU does not pick an unknown spell on its own).
    const m = state.pending,
      act =
        m?.type === M.SELECT_IDLECMD
          ? (m.activates || []).findIndex((a) => a.code === card)
          : -1;
    state = duel.respond(
      act >= 0
        ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: act }
        : duel.auto(),
    );
    birds = Math.max(
      birds,
      ...(state.players || []).map(
        (p) => (p.monsters || []).filter((c) => c?.code === TOKEN).length,
      ),
    );
  }
  assert.deepEqual(
    duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
    [],
    `${card}: no Lua error`,
  );
  seen[card] = birds;
}
assert.ok(
  seen[GENERIC] >= 1,
  "the generic token block Special Summons the mod's token",
);
assert.ok(
  seen[FIXED] >= 1,
  "Wicked Token's block Special Summons the picked token instead",
);
console.log(
  `PASS mod tokens: picked tokens in block text and in duels (${seen[GENERIC]} and ${seen[FIXED]} Bird Tokens on a field)`,
);
