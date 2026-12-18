// Lua relics from the Mod Maker (Discord, Dec 12: a player's Lua relic added its card "with no trigger animations", its
// Standby Phase twin "does not work", and the relic icon was missing in the test duel). The guide's two relic examples
// ("Writing Lua relic scripts" in docs/modding/MODDING.md) and the Maker's new-relic template go through the real mod
// loader (mod-merge.js), the campaign's Free Duel setup (sandbox.duel_setup, as the Maker's "Test in a duel") and the
// duel engine, set up like the test duel (turn 3, Main Phase 1):
//   - each relic's Lua runs in its own do ... end with Relic.Show() / Relic.Flash() for that relic (mod_hooks.relic_block);
//   - the card is added at the start of the duel / in the Standby Phase, once, and the client gets the relic's cues;
//   - a card-name relic picture is a card ID (mod-loader.js crops its art in the browser: relicCardArt).
//   runtime/ai/node.exe tools/tests/test_mod_relic_lua.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";
import { MobileDuel } from "../../android/web/duel.js";
import { M, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const enc = new TextEncoder();
const DM = 46986414;

const guide = fs
  .readFileSync(path.join(ROOT, "docs/modding/MODDING.md"), "utf8")
  .replace(/\r\n/g, "\n");
const blocks = [...guide.matchAll(/```lua\n([\s\S]*?)```/g)].map((m) => m[1]);
const lua = (first) => {
  const b = blocks.find((b) => b.startsWith(first));
  assert.ok(b, `the guide has the "${first}" relic script`);
  return b;
};
const start = lua('-- At the start of the duel: add 1 "Dark Magician"'),
  standby = lua("-- Once per duel, during your Standby Phase");
// The Maker's template for a new relic's Lua (schemas.js RELIC_LUA), as the code box shows it.
const schemas = fs.readFileSync(
  path.join(ROOT, "mod-maker/schemas.js"),
  "utf8",
);
const template = /const RELIC_LUA=key=>`([\s\S]*?)`;/
  .exec(schemas)[1]
  .replace(/\$\{key\}/g, "tmpl")
  .replace(/\\n/g, "\n")
  .replace(/\\t/g, "\t");
assert.match(
  template,
  /EVENT_STARTUP[\s\S]*Relic\.Show\(\)/,
  "the template is the start-of-duel example",
);

const RELICS = {
  start: start,
  standby: standby,
  tmpl: template,
  // Two relics with the same local names and Relic.key: each keeps its own.
  own: 'local used=false\nlocal e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)\ne:SetOperation(function(e) e:Reset() if not used and Relic.key=="own" then used=true Relic.Flash() Duel.Recover(0,100,REASON_EFFECT) end end)\nDuel.RegisterEffect(e,0)\n',
};
const relics = {
  add: Object.keys(RELICS).map((key) => ({
    key,
    name: "Relic " + key,
    description:
      key === "standby"
        ? 'Once per duel, during your Standby Phase: add 1 "Dark Magician" from your Deck to your hand.'
        : "A test relic.",
    tag: "other",
    ...(key === "start" ? { art: "Dark Magician" } : {}),
  })),
};
const mod = {
  id: "lua-relics",
  manifest: { id: "lua-relics", name: "Lua relics", version: "1" },
  trusted: true,
  files: new Map([
    ["relics.json", enc.encode(JSON.stringify(relics))],
    ...Object.entries(RELICS).map(([k, v]) => [
      `relics/${k}.lua`,
      enc.encode(v),
    ]),
  ]),
};
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-lua-relic-"));
for (const [n, t] of Object.entries(campaign)) {
  const p = path.join(dir, n);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, t);
}
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import content,mod_hooks,sandbox
req=json.loads(sys.argv[2])
print(json.dumps(dict(problems=mod_hooks.problems,setup=sandbox.duel_setup(req),ui=json.loads(mod_hooks.ui_content_json())['relicUi'],
 index={k:list(content.ART_INFO).index(k) for k in content.ART_INFO if k in req['allowed']})))`;
const content = readJson(path.join(WEB, "content.json")),
  cards = [...content.cards, ...(content.tokenCards || [])];
const resources = [
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
];

// The Maker's test duel with these relics and Deck cards; plays until our turn 3 Main Phase 1.
async function duel(keys, deck) {
  const s = testDuelSetup(
    { you: { relics: keys, deck }, opponent: {} },
    cards,
    7,
  );
  const req = {
    relics: [s.you.relics, []],
    characters: [0, 1],
    decks: [s.you.deck, s.opponent.deck],
    seed: 7,
    first: 0,
    allowed: keys,
  };
  const py = JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", "-c", PY, dir, JSON.stringify(req)],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
  assert.deepEqual(py.problems, []);
  const e = await new MobileDuel(cards).init(resources);
  let st = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    7,
    s.you.deck.extra,
    s.opponent.deck.extra,
    py.setup.passives + "\n" + s.lua,
    0,
  );
  e.replayRecord = null;
  const prompts = [];
  for (
    let i = 0;
    i < 400 &&
    !st.finished &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    i++
  ) {
    if (e.pending.player === 0) prompts.push(e.pending.type);
    st = e.respond(e.auto());
  }
  const cues = new Set(
    (e.visuals || [])
      .filter((v) => /^relic/.test(v.kind))
      .map((v) => `${v.kind}:${v.relic}`),
  );
  const out = {
    turn: e.turn ?? st.turn,
    hand: e.query(0, L.HAND).filter((c) => c?.code === DM).length,
    deck: e.query(0, L.DECK).filter((c) => c?.code === DM).length,
    lp: e.lp?.[0],
    cues,
    prompts,
    passives: py.setup.passives,
    ui: py.ui,
    errors: e.errors.map(String).filter((x) => !/^\d+$/.test(x)),
  };
  e.destroy();
  return out;
}

// At the start of the duel (the guide's example): Dark Magician is in the hand, its picture was shown (Relic.Show:
// relic-ask) and the relic flashed with the card going to the hand (passives.feedback).
const a = await duel(["start"], [DM, DM]);
assert.deepEqual(a.errors, []);
assert.equal(a.hand, 1, "the start-of-duel relic added 1 Dark Magician");
assert.equal(a.deck, 1);
assert.ok(
  a.cues.has("relic-ask:start") && a.cues.has("relic:start"),
  `the relic's cues reach the client (${[...a.cues]})`,
);
assert.match(
  a.passives,
  /do (?:local Effect=ShadowRelicEffect\("start"\) )?local Relic=\{key="start",Flash=function\(\) Duel\.Hint\(HINT_MESSAGE,0,18\d{8}\) end/,
);
assert.equal(
  a.ui.artifactInfo.start.art,
  DM,
  "a card name as its picture becomes the card ID (mod-loader.js crops its art)",
);
// The Maker's template does the same.
const t = await duel(["tmpl"], [DM]);
assert.deepEqual(t.errors, []);
assert.equal(t.hand, 1, "the template relic added Dark Magician");
assert.ok(t.cues.has("relic-ask:tmpl"));
// Once per duel, in your Standby Phase (turn 3 in the test duel): you choose the card; only once with 2 in the Deck.
const b = await duel(["standby"], [DM, DM]);
assert.deepEqual(b.errors, []);
assert.equal(b.hand, 1, "the Standby Phase relic added 1 Dark Magician, once");
assert.equal(b.deck, 1);
assert.ok(
  b.cues.has("relic-ask:standby") && b.cues.has("relic:standby"),
  `the relic's cues reach the client (${[...b.cues]})`,
);
// Without a Dark Magician in the Deck it does not act at all (no cue, not marked used by a flash).
const none = await duel(["standby"], []);
assert.deepEqual(none.errors, []);
assert.equal(none.hand, 0);
assert.equal([...none.cues].length, 0, "nothing to add: no cue");
// Two relics with the same local names: each runs, and Relic.key is its own.
const both = await duel(["own", "start"], [DM]);
assert.deepEqual(both.errors, []);
assert.equal(both.hand, 1);
assert.equal(both.lp, 8100, '"own" ran its own effect');
assert.ok(both.cues.has("relic:own") && both.cues.has("relic-ask:start"));
fs.rmSync(dir, { recursive: true, force: true });
console.log(
  "PASS Lua relics: Relic.Show / Relic.Flash per relic, the guide's start-of-duel and Standby Phase examples and the Maker template in test duels, card-name pictures as card IDs",
);
