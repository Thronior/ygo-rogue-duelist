// EDOPro cards' Fusion Materials and Ritual Summons in a mod, and Fusion Materials by archetype, "a card, or a Fusion
// Monster that mentions it" and "Effect Monster" (itch.io, Dec 11: imported Elemental HERO Fusions "need manual fixing";
// "Elemental HERO Nova Master" ("1 'Elemental HERO' monster + 1 FIRE monster") and "Elemental HERO Neos (or 1 Fusion
// Monster that mentions it) + 1 Effect Monster" could not be made). Checks that:
//   1. an imported real card with no effect blocks keeps its official script, even with materials picked by hand before
//      (they made a script with the materials only) and as a Ritual Monster (every one lost its effects): "Polymerization"
//      Fusion Summons "Elemental HERO Flame Wingman" with its official materials;
//   2. the official "Elemental HERO Ocean" offers HERO monsters in the GY as well as on the field;
//   3. Maker-made Fusions with the new material kinds build (mod_hooks.summon_spec), read right, and are Fusion Summoned
//      with the right monsters only.
//   runtime/ai/node.exe tools/tests/test_mod_edopro_summons.mjs      (run tools/build_android.py --sync-only first)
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
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const rows = new Map(
  readJson(path.join(ROOT, "mod-maker/data/edopro-cards.json")).map((r) => [
    r[0],
    r,
  ]),
);
// mod-maker/edopro.js's edoproCard (that module needs a browser), copied:
const RACES = {
  Warrior: 0x1,
  Spellcaster: 0x2,
  Fairy: 0x4,
  Fiend: 0x8,
  Zombie: 0x10,
  Machine: 0x20,
  Aqua: 0x40,
  Pyro: 0x80,
  Rock: 0x100,
  "Winged Beast": 0x200,
  Plant: 0x400,
  Insect: 0x800,
  Thunder: 0x1000,
  Dragon: 0x2000,
  Beast: 0x4000,
  "Beast-Warrior": 0x8000,
  Dinosaur: 0x10000,
  Fish: 0x20000,
  "Sea Serpent": 0x40000,
  Reptile: 0x80000,
  Psychic: 0x100000,
  "Divine-Beast": 0x200000,
  "Creator God": 0x400000,
  Wyrm: 0x800000,
  Cyberse: 0x1000000,
  Illusion: 0x2000000,
};
const ATTRIBUTES = {
  EARTH: 0x1,
  WATER: 0x2,
  FIRE: 0x4,
  WIND: 0x8,
  LIGHT: 0x10,
  DARK: 0x20,
  DIVINE: 0x40,
};
const MONSTER_TYPES = {
  Token: 0x4011,
  "Normal Monster": 0x11,
  "Effect Monster": 0x21,
  "Flip Effect Monster": 0x200021,
  "Fusion Monster": 0x41,
  "Ritual Monster": 0x81,
  "Ritual Effect Monster": 0xa1,
  "Spirit Monster": 0x221,
  "Toon Monster": 0x400021,
  "Union Effect Monster": 0x421,
  "Gemini Monster": 0x821,
};
const SPELL_KINDS = {
  Normal: 0,
  "Quick-Play": 0x10000,
  Continuous: 0x20000,
  Equip: 0x40000,
  Field: 0x80000,
  Ritual: 0x80,
};
const TRAP_KINDS = { Normal: 0, Continuous: 0x20000, Counter: 0x100000 };
const nameOf = (table, bits) =>
  Object.keys(table).find((k) => table[k] === bits) || "";
function typeName(t) {
  if (t & 0x2) return "Spell Card";
  if (t & 0x4) return "Trap Card";
  if (t & 0x40) return "Fusion Monster";
  if (t & 0x80) return t & 0x20 ? "Ritual Effect Monster" : "Ritual Monster";
  if (t & 0x200) return "Spirit Monster";
  if (t & 0x400000) return "Toon Monster";
  if (t & 0x400) return "Union Effect Monster";
  if (t & 0x800) return "Gemini Monster";
  if (t & 0x200000) return "Flip Effect Monster";
  if (t & 0x20) return "Effect Monster";
  return "Normal Monster";
}
function kindName(t) {
  const table = t & 0x2 ? SPELL_KINDS : TRAP_KINDS;
  return Object.keys(table).find((k) => table[k] && t & table[k]) || "Normal";
}
function edoproCard(e) {
  const type = typeName(e.type),
    monster = !(e.type & 0x6);
  return {
    id: e.id,
    name: e.name,
    type,
    race: monster ? nameOf(RACES, e.race) : kindName(e.type),
    attribute: monster ? nameOf(ATTRIBUTES, e.attribute) : "",
    level: monster ? e.level & 0xff : 0,
    atk: monster ? e.atk : 0,
    defense: monster ? e.def : 0,
    desc: e.desc,
    ...(e.strings?.length ? { strings: e.strings } : {}),
    data: {
      type: e.type,
      race: String(e.race),
      attribute: e.attribute,
      setcodes: e.setcodes || [],
      ...(e.alias ? { alias: e.alias } : {}),
    },
  };
}

const H = {
  avian: 21844576,
  burst: 58932615,
  flame: 35809262,
  ocean: 37195861,
  heat: 98266377,
  sparkman: 20721928,
  clayman: 84327329,
  neos: 89943723,
  airNeos: 11502550,
  idaten: 3629090,
};
const POLY = 24094653,
  CELTIC = 91152256,
  FILL = Array(8).fill(CELTIC); // Celtic Guardian: a Deck to draw from (and not a HERO)
const NOVA = 201000030,
  NEOS_FUSION = 201000031;
const edo = (id) => {
  const r = rows.get(id);
  assert.ok(r, "EDOPro has " + id);
  return edoproCard({
    id: r[0],
    name: r[1],
    desc: r[2],
    type: r[3],
    race: r[4],
    attribute: r[5],
    level: r[6],
    atk: r[7],
    def: r[8],
    setcodes: r[9],
    alias: r[10],
    strings: r[13],
  });
};
const add = Object.values(H).map(edo);
// Materials picked by hand before this fix, on an official Fusion and an official Ritual Monster.
add.find((c) => c.id === H.flame).materials = [
  { k: "code", v: H.avian },
  { k: "code", v: H.burst },
];
add.push(
  {
    id: NOVA,
    name: "Blazing Hero",
    type: "Fusion Monster",
    race: "Warrior",
    attribute: "FIRE",
    level: 8,
    atk: 2600,
    defense: 2100,
    materials: [
      { k: "arch", v: "Elemental HERO" },
      { k: "attr", v: "FIRE" },
    ],
  },
  {
    id: NEOS_FUSION,
    name: "Brave Partner",
    type: "Fusion Monster",
    race: "Warrior",
    attribute: "LIGHT",
    level: 7,
    atk: 2500,
    defense: 2000,
    materials: [{ k: "mentions", v: H.neos }, { k: "effect" }],
  },
);
const enc = new TextEncoder(),
  json = (v) => enc.encode(JSON.stringify(v));
const mod = {
  id: "heroes",
  manifest: { id: "heroes", name: "Heroes", version: "1" },
  trusted: false,
  files: new Map([
    ["mod.json", json({ id: "heroes", name: "Heroes", version: "1" })],
    ["cards/cards.json", json({ add })],
  ]),
};

// ---- 1. Official cards keep their script --------------------------------------------------------------------------------
assert.deepEqual(
  blockCards([mod]).sort(),
  [NOVA, NEOS_FUSION].sort(),
  "only the Maker-made Fusions are built from blocks",
);

// ---- 3. The Maker-made Fusions build and read right (the game's Python, as at start-up) ---------------------------------
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-edo-summons-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_hooks
print(json.dumps(dict(problems=mod_hooks.problems,desc={str(i):g.BY_ID[i]['desc'] for i in (${NOVA},${NEOS_FUSION})},scripts={k:v['script'] for k,v in mod_hooks.block_results.items()})))`;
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
assert.equal(out.desc[NOVA], '1 "Elemental HERO" monster + 1 FIRE monster');
assert.equal(
  out.desc[NEOS_FUSION],
  '"Elemental HERO Neos" (or 1 Fusion Monster that mentions it) + 1 Effect Monster',
);
assert.match(
  out.scripts[NOVA],
  /mats=\{\{k="arch",v=12296\},\{k="attr",v=4\}\}/,
  "Elemental HERO is set code 0x3008",
);
assert.match(
  out.scripts[NEOS_FUSION],
  /mats=\{\{k="mentions",v=89943723\},\{k="effect"\}\}/,
);

const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set(),
);
const cards = [...content.cards, ...(content.tokenCards || [])];
const generated = Object.fromEntries(
  Object.entries(out.scripts).map(([id, s]) => [`c${id}.lua`, s]),
);
const scripts = patchScripts(
  readJson(path.join(WEB, "scripts.json")),
  [mod],
  generated,
);
assert.ok(
  !/Randomizer/.test(scripts[`c${H.flame}.lua`]) &&
    /Fusion\.AddProcMix/.test(scripts[`c${H.flame}.lua`]),
  "Flame Wingman runs its official script",
);
assert.ok(
  !/Randomizer/.test(scripts[`c${H.idaten}.lua`]),
  "an imported Ritual Monster runs its official script",
);
const resources = [
  patchEngineData(readJson(path.join(WEB, "engine-data.json")), [mod]),
  scripts,
];

// The Maker's test duel (turn 3, Main Phase 1); the opponent never chains.
async function duel(you) {
  const s = testDuelSetup(
    {
      you: { deck_mode: "only", ...you, deck: [...(you.deck || []), ...FILL] },
      opponent: { deck_mode: "only", deck: FILL },
    },
    cards,
    3,
  );
  const e = await new MobileDuel(cards).init(resources);
  let st = e.start(
    s.you.deck.main,
    s.opponent.deck.main,
    8000,
    8000,
    0,
    3,
    s.you.deck.extra,
    s.opponent.deck.extra,
    s.lua,
    0,
  );
  e.replayRecord = null;
  const offered = [];
  for (
    let i = 0;
    i < 400 &&
    !st.finished &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    i++
  ) {
    const q = e.pending;
    if (q.player === 0 && q.type === M.SELECT_CARD)
      offered.push(q.selects.map((c) => [c.code, c.location]));
    st = e.respond(
      q.type === M.SELECT_CHAIN && q.player === 1
        ? { type: R.SELECT_CHAIN, index: null }
        : e.auto(),
    );
  }
  return { e, offered };
}
const codes = (e, loc) =>
  e
    .query(0, loc)
    .filter(Boolean)
    .map((c) => c.code);
// Activates "Polymerization" and answers its card choices with `want` (in order): the Fusion first, then materials.
// Returns the Fusions it offered.
function fuse(e, want) {
  const p = e.pending,
    i = p.activates.findIndex((c) => c.code === POLY);
  if (i < 0) return [];
  e.respond({ type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: i });
  let first = null;
  for (
    let n = 0;
    n < 60 &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    n++
  ) {
    const q = e.pending;
    if (q.type === M.SELECT_CARD && q.player === 0) {
      first ??= q.selects.map((c) => c.code);
      const k = q.selects.findIndex((c) => want.includes(c.code));
      if (k >= 0) {
        want.splice(want.indexOf(q.selects[k].code), 1);
        e.respond({ type: R.SELECT_CARD, indicies: [k] });
        continue;
      }
    }
    e.respond(
      q.type === M.SELECT_CHAIN && q.player === 1
        ? { type: R.SELECT_CHAIN, index: null }
        : e.auto(),
    );
  }
  assert.deepEqual(
    e.errors.map(String).filter((x) => !/^\d+$/.test(x)),
    [],
    "no Lua error",
  );
  return first || [];
}
const errorsOf = (e) => e.errors.map(String).filter((x) => !/^\d+$/.test(x));

{
  const { e } = await duel({ hand: [POLY, H.avian, H.burst], deck: [H.flame] });
  fuse(e, [H.flame, H.avian, H.burst]);
  assert.deepEqual(
    codes(e, L.MZONE),
    [H.flame],
    '"Polymerization" Fusion Summons the imported Flame Wingman',
  );
}

// ---- 2. Elemental HERO Ocean's official effect reaches the GY -------------------------------------------------------
{
  const { e, offered } = await duel({
    monsters: [H.ocean, H.sparkman],
    gy: [H.avian, H.clayman],
  });
  const pick = offered.find((o) => o.some(([c]) => c === H.ocean));
  assert.ok(pick, "Ocean asks for a target in the Standby Phase");
  assert.deepEqual(
    pick
      .filter(([, l]) => l === L.GRAVE)
      .map(([c]) => c)
      .sort(),
    [H.avian, H.clayman].sort(),
    "HEROs in the GY can be picked",
  );
  assert.equal(
    codes(e, L.HAND).filter((c) => c !== CELTIC).length,
    1,
    "one HERO went back to the hand",
  );
  assert.deepEqual(errorsOf(e), []);
}

// ---- 3. The new material kinds in duels ------------------------------------------------------------------------------
{
  // An Elemental HERO and a FIRE monster: "Elemental HERO Avian" (WIND) + "Elemental HERO Heat" (FIRE).
  const { e } = await duel({ hand: [POLY, H.avian, H.heat], deck: [NOVA] });
  fuse(e, [NOVA, H.avian, H.heat]);
  assert.deepEqual(
    codes(e, L.MZONE),
    [NOVA],
    'Blazing Hero: 1 "Elemental HERO" monster + 1 FIRE monster',
  );
}
{
  // Two non-HERO, non-FIRE monsters: the Fusion is not offered.
  const { e } = await duel({ hand: [POLY, CELTIC, H.avian], deck: [NOVA] });
  assert.ok(
    !fuse(e, []).includes(NOVA),
    "not with a WIND HERO and a non-HERO only",
  );
}
{
  // "Elemental HERO Air Neos" (a Fusion that mentions Neos) on the field + an Effect Monster.
  const { e } = await duel({
    monsters: [H.airNeos],
    hand: [POLY, H.heat],
    deck: [NEOS_FUSION],
  });
  fuse(e, [NEOS_FUSION, H.airNeos, H.heat]);
  assert.deepEqual(
    codes(e, L.MZONE),
    [NEOS_FUSION],
    "Brave Partner: a Fusion that mentions Neos + an Effect Monster",
  );
}
{
  // "Elemental HERO Neos" itself + an Effect Monster.
  const { e } = await duel({
    hand: [POLY, H.neos, H.heat],
    deck: [NEOS_FUSION],
  });
  fuse(e, [NEOS_FUSION, H.neos, H.heat]);
  assert.deepEqual(
    codes(e, L.MZONE),
    [NEOS_FUSION],
    "Brave Partner: Neos + an Effect Monster",
  );
}
{
  // Neos + a Normal Monster (no Effect Monster): not offered.
  const { e } = await duel({
    hand: [POLY, H.neos, CELTIC],
    deck: [NEOS_FUSION],
  });
  assert.ok(
    !fuse(e, []).includes(NEOS_FUSION),
    "not without an Effect Monster",
  );
}
console.log(
  "PASS EDOPro summons: imported Fusions and Ritual Monsters keep their official scripts (Flame Wingman Fusion Summoned), Ocean reaches the GY, archetype / mentions / Effect Monster materials build, read right and summon",
);
