// Starting packs on the duelist and starter decks (user, 2026-12-09: "make it possible to edit character packs of
// existing characters and loadouts. Also make it possible to add starter decks"; "you can only edit which packs
// characters start with in the duelist screen"). Checks, in the real campaign:
//   1. a game duelist's new character pack takes the old one's places in every loadout's starting packs;
//   2. "character" in a starting-pack list is the duelist's own pack, for game and new duelists and their loadouts;
//   3. starter-decks.json adds, changes and removes the shop's decks on both sides (Python's preconstructed.json and
//      content.json's preconstructedDecks), and refuses a deck under 40 cards.
//   runtime/ai/node.exe tools/tests/test_mod_starting_packs.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign, patchContent } from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web"),
  PY = path.join(ROOT, "python/python.exe");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const json = (v) => new TextEncoder().encode(JSON.stringify(v));
const pre = readJson(path.join(ROOT, "data/preconstructed.json")).decks,
  sdk = pre.find((d) => d.id === "SDK");
const deck = [...sdk.cards];
const mod = {
  id: "packs-test",
  manifest: { id: "packs-test", name: "Packs Test" },
  trusted: false,
  files: new Map([
    [
      "mod.json",
      json({ id: "packs-test", name: "Packs Test", version: "1.0.0" }),
    ],
    [
      "characters.json",
      json({
        add: [
          {
            key: "tester",
            name: "Tester",
            sprite: "characters/t.png",
            pack: "EN-MRD",
            starting_packs: ["character", "character", "EN-LOB"],
            loadouts: [
              { name: "Second", starting_packs: ["EN-LOB", "character"] },
            ],
          },
        ],
        change: {
          // Kaiba: a new character pack, nothing else; Joey: his first loadout's list names his own pack.
          1: { pack: "EN-MRL" },
          2: {
            loadouts: {
              0: {
                starting_packs: ["character", "EN-LOB", "character", "EN-PSV"],
              },
            },
          },
        },
      }),
    ],
    [
      "starter-decks.json",
      json({
        add: [
          { id: "MOD-SD-TEST", name: "Starter Deck: Test", cards: deck },
          { id: "MOD-SD-SMALL", name: "Too Small", cards: deck.slice(0, 20) },
        ],
        change: { SDY: { name: "Starter Deck: Yugi (Mod)" } },
        remove: ["SDJ"],
      }),
    ],
  ]),
};

// ---- 3a. Screens: content.json -----------------------------------------------------------------------------------------
const problems = [];
const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
);
const ids = content.preconstructedDecks.map((d) => d.id);
assert.ok(ids.includes("MOD-SD-TEST"), "the new deck is in content.json");
assert.ok(!ids.includes("MOD-SD-SMALL"), "a deck under 40 cards is left out");
assert.ok(!ids.includes("SDJ"), "a removed game deck is gone");
assert.equal(
  content.preconstructedDecks.find((d) => d.id === "SDY").name,
  "Starter Deck: Yugi (Mod)",
  "a changed game deck",
);
assert.equal(
  content.preconstructedDecks.find((d) => d.id === "MOD-SD-TEST").art,
  "MOD-SD-TEST",
  "its box picture is assets/decks/<id>.jpg",
);

// ---- Campaign (Python) -----------------------------------------------------------------------------------------------------
const campaignProblems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  campaignProblems,
);
assert.deepEqual(
  campaignProblems,
  [
    "Packs Test: the starter deck Too Small has 20 cards; it needs at least 40.",
  ],
  "the small deck is named",
);
const PYRUN = String.raw`
import json, os, random, sys
os.chdir(sys.argv[1]); sys.path.insert(0, sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, content, mod_hooks
C = content.CHARACTERS
tester = next(i for i, c in enumerate(C) if c.get('mod_key') == 'tester')
pre = json.loads((g.ROOT / 'data/preconstructed.json').read_text(encoding='utf8'))
out = dict(problems=list(mod_hooks.problems),
           kaiba=dict(pack=C[1]['pack'], main=C[1]['starting_packs'], alt=(C[1].get('alternate') or {}).get('starting_packs')),
           joey=dict(pack=C[2]['pack'], main=C[2]['starting_packs']),
           tester=dict(main=C[tester]['starting_packs'], extra=[l['starting_packs'] for l in C[tester].get('extra_loadouts') or []]),
           decks=[d['id'] for d in pre['decks']])
print(json.dumps(out))
`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-starting-packs-"));
let out;
try {
  for (const [name, text] of Object.entries(campaign)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  out = JSON.parse(
    execFileSync(PY, ["-B", "-c", PYRUN, dir], {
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
const game = readJson(path.join(ROOT, "data/character-drafts.json"));
assert.deepEqual(
  out.problems,
  [],
  "mod_hooks reports no problems:\n" + out.problems.join("\n"),
);
// 1. Kaiba's new pack replaces DRAFT-SETO-KAIBA everywhere it was.
assert.equal(out.kaiba.pack, "EN-MRL");
assert.deepEqual(
  out.kaiba.main,
  game["1"].map((p) => (p === game["1"][0] ? "EN-MRL" : p)),
  "Kaiba's main loadout follows his new pack",
);
if (out.kaiba.alt)
  assert.ok(
    !out.kaiba.alt.includes(game["1"][0]) && out.kaiba.alt.includes("EN-MRL"),
    "and so does his second loadout",
  );
// 2. "character" is the duelist's own pack.
assert.deepEqual(
  out.joey.main,
  [out.joey.pack, "EN-LOB", out.joey.pack, "EN-PSV"],
  "Joey's list names his own pack",
);
assert.deepEqual(
  out.tester.main,
  ["EN-MRD", "EN-MRD", "EN-LOB"],
  "a new duelist's list",
);
assert.deepEqual(
  out.tester.extra,
  [["EN-LOB", "EN-MRD", "EN-MRD", "EN-MRD"]],
  "a new loadout's list (filled to 4 with the character pack)",
);
// 3b. The shop's decks (campaign_expansion reads data/preconstructed.json).
assert.ok(
  out.decks.includes("MOD-SD-TEST") &&
    !out.decks.includes("SDJ") &&
    !out.decks.includes("MOD-SD-SMALL"),
  "the shop's deck list",
);
console.log(
  'PASS starting packs follow a new character pack and "character"; starter decks are added, changed and removed on both sides',
);
