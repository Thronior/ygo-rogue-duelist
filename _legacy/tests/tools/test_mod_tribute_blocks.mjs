// The Tribute Summon blocks of the Mod Maker (user, Dec 12: "this card needs N tributes to be normal summoned", "You can
// normal summon this card by tributing N monsters", "if you normal summon with 1 monster tribute, the ATK becomes N",
// "The original ATK of this card becomes the sum of the ATK of every monster tributed for its summon"). Checks that a
// mod's cards made only of blocks:
//   1. "Requires 2 Tributes to Normal Summon/Set" (Level 4): never Summoned or Set with fewer, Summoned with 2;
//   2. "You can Normal Summon this card by Tributing 1 monster" (Level 7) + "If this card is Tribute Summoned by
//      Tributing 1 monster: this card's original ATK becomes 1800": Summoned with 1 Tribute at 1800 ATK; with its usual
//      2 Tributes it keeps 2700;
//   3. "If this card is Tribute Summoned: its original ATK becomes the combined original ATK of the monsters Tributed for
//      its Summon, and it gains 100 ATK for each of them": 1400 + 1200 + 2 x 100.
//   runtime/ai/node.exe tools/tests/test_mod_tribute_blocks.mjs      (run tools/build_android.py --sync-only first)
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
import { MobileDuel } from "../../android/web/duel.js";
import { M, R, I, L } from "../../android/web/engine.js";
import { testDuelSetup } from "../../android/web/mod-test-duel.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const CELTIC = 91152256,
  BEAVER = 32452818; // Celtic Guardian (1400 ATK) and Beaver Warrior (1200 ATK), Level 4 Normal Monsters
const FILL = Array(8).fill(CELTIC);
const NEEDS2 = 201000040,
  BEHEMOTH = 201000041,
  SUMMER = 201000042;
const monster = (id, name, level, atk, effects) => ({
  id,
  name,
  type: "Effect Monster",
  race: "Beast",
  attribute: "EARTH",
  level,
  atk,
  defense: 1000,
  effects,
});
const add = [
  monster(NEEDS2, "Test Two Tributes", 4, 2000, [
    { kind: "continuous", acts: [{ k: "requires_tributes", n: 2 }] },
  ]),
  monster(BEHEMOTH, "Test One Tribute King", 7, 2700, [
    { kind: "continuous", acts: [{ k: "tribute_summon_n", n: 1 }] },
    {
      kind: "activated",
      conds: [{ k: "tribute_summoned_n", n: 1, mandatory: true }],
      acts: [{ k: "self_base_atk_set", n: 1800 }],
    },
  ]),
  monster(SUMMER, "Test Sum Of Tributes", 7, 0, [
    {
      kind: "activated",
      conds: [{ k: "tribute_summoned" }],
      acts: [
        { k: "self_base_atk_tributes" },
        { k: "self_atk_per_summon_tribute", n: 100 },
      ],
    },
  ]),
];
const enc = new TextEncoder(),
  json = (v) => enc.encode(JSON.stringify(v));
const mod = {
  id: "tributes",
  manifest: { id: "tributes", name: "Tributes", version: "1" },
  trusted: false,
  files: new Map([
    ["mod.json", json({ id: "tributes", name: "Tributes", version: "1" })],
    ["cards/cards.json", json({ add })],
  ]),
};

// The game's Python, as at start-up: the cards' texts and scripts.
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-tributes-"));
for (const [name, text] of Object.entries(campaign)) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_hooks
print(json.dumps(dict(problems=mod_hooks.problems,desc={str(i):g.BY_ID[i]['desc'] for i in (${NEEDS2},${BEHEMOTH},${SUMMER})},scripts={k:v['script'] for k,v in mod_hooks.block_results.items()})))`;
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
console.log(out.desc);
assert.match(
  out.desc[NEEDS2],
  /^Requires 2 Tributes to Normal Summon\/Set\.?$/,
);
assert.match(
  out.desc[BEHEMOTH],
  /You can Normal Summon this card by Tributing 1 monster\./,
);
assert.match(
  out.desc[BEHEMOTH],
  /If this card is Tribute Summoned by Tributing 1 monster: This card's original ATK becomes 1800\./,
);
assert.match(
  out.desc[SUMMER],
  /original ATK becomes the combined original ATK of the monsters Tributed for its Summon/,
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
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);
const resources = [
  patchEngineData(readJson(path.join(WEB, "engine-data.json")), [mod]),
  scripts,
];

// The Maker's test duel (turn 3, Main Phase 1); the opponent never chains.
async function duel(you) {
  const s = testDuelSetup(
    {
      you: { deck_mode: "only", ...you, deck: FILL },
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
  for (
    let i = 0;
    i < 400 &&
    !st.finished &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    i++
  )
    st = e.respond(
      e.pending.type === M.SELECT_CHAIN && e.pending.player === 1
        ? { type: R.SELECT_CHAIN, index: null }
        : e.auto(),
    );
  return e;
}
const errorsOf = (e) => e.errors.map(String).filter((x) => !/^\d+$/.test(x));
const can = (e, list, id) =>
  (e.pending?.[list] || []).some((c) => c.code === id);
// Normal Summons `id`, answers the way to Summon it with `way` (an option index, when asked) and the Tributes with
// `tributes` (codes, in order). Returns the monster on the field and what it was asked.
function summon(e, id, tributes, way = null) {
  const i = e.pending.summons.findIndex((c) => c.code === id);
  assert.ok(i >= 0, `${id} can be Normal Summoned`);
  e.respond({ type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: i });
  const asked = [];
  for (
    let n = 0;
    n < 80 &&
    e.pending &&
    !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
    n++
  ) {
    const q = e.pending;
    if (
      q.player === 0 &&
      (q.type === M.SELECT_TRIBUTE || q.type === M.SELECT_CARD) &&
      q.selects?.some((c) => tributes.includes(c.code))
    ) {
      asked.push("tribute:" + q.min + "-" + q.max);
      const want = [...tributes],
        picks = [];
      q.selects.forEach((c, k) => {
        const at = want.indexOf(c.code);
        if (at >= 0 && picks.length < q.max) {
          want.splice(at, 1);
          picks.push(k);
        }
      });
      e.respond({
        type: q.type === M.SELECT_TRIBUTE ? R.SELECT_TRIBUTE : R.SELECT_CARD,
        indicies: picks,
      });
      continue;
    }
    if (
      q.player === 0 &&
      (q.type === M.SELECT_OPTION || q.type === M.SELECT_EFFECTYN) &&
      way !== null
    ) {
      asked.push("way");
      e.respond(
        q.type === M.SELECT_OPTION
          ? { type: R.SELECT_OPTION, index: way }
          : { type: R.SELECT_EFFECTYN, yes: !!way },
      );
      continue;
    }
    e.respond(
      q.type === M.SELECT_CHAIN && q.player === 1
        ? { type: R.SELECT_CHAIN, index: null }
        : e.auto(),
    );
  }
  assert.deepEqual(errorsOf(e), [], "no Lua error");
  return {
    card: e.query(0, L.MZONE).find((c) => c?.code === id),
    asked,
    grave: e
      .query(0, L.GRAVE)
      .filter(Boolean)
      .map((c) => c.code),
  };
}

// ---- 1. Requires 2 Tributes ------------------------------------------------------------------------------------------
{
  const e = await duel({ hand: [NEEDS2] });
  assert.ok(
    !can(e, "summons", NEEDS2) && !can(e, "monster_sets", NEEDS2),
    "no Tributes: it cannot be Normal Summoned or Set",
  );
}
{
  const e = await duel({ hand: [NEEDS2], monsters: [CELTIC] });
  assert.ok(
    !can(e, "summons", NEEDS2) && !can(e, "monster_sets", NEEDS2),
    "1 Tribute is not enough, even for a Level 4",
  );
}
{
  const e = await duel({ hand: [NEEDS2], monsters: [CELTIC, BEAVER] });
  assert.ok(can(e, "monster_sets", NEEDS2), "it can be Set with 2 Tributes");
  const r = summon(e, NEEDS2, [CELTIC, BEAVER]);
  assert.ok(r.card, "Summoned with 2 Tributes");
  assert.deepEqual(
    r.grave.sort(),
    [CELTIC, BEAVER].sort(),
    "both Tributes went to the GY",
  );
}

// ---- 2. Can be Normal Summoned with 1 Tribute; its ATK then becomes 1800 -----------------------------------------------
{
  const e = await duel({ hand: [BEHEMOTH] });
  assert.ok(!can(e, "summons", BEHEMOTH), "no monster to Tribute: no Summon");
}
{
  const e = await duel({ hand: [BEHEMOTH], monsters: [CELTIC] });
  const r = summon(e, BEHEMOTH, [CELTIC]);
  assert.ok(r.card, "a Level 7 Normal Summoned with 1 Tribute");
  assert.equal(
    r.card.attack,
    1800,
    "Tributing 1 monster: its original ATK becomes 1800",
  );
  assert.deepEqual(r.grave, [CELTIC]);
}
{
  let usual = null;
  for (const way of [0, 1]) {
    const e = await duel({ hand: [BEHEMOTH], monsters: [CELTIC, BEAVER] });
    const r = summon(e, BEHEMOTH, [CELTIC, BEAVER], way);
    if (r.grave.length === 2) {
      usual = r;
      break;
    }
  }
  assert.ok(
    usual,
    "with 2 monsters it can still be Tribute Summoned the usual way",
  );
  assert.equal(
    usual.card.attack,
    2700,
    "Tributing 2 monsters: the 1-Tribute effect does not apply",
  );
}

// ---- 3. The original ATK becomes the combined ATK of the Tributes, +100 per Tribute -------------------------------------
{
  const e = await duel({ hand: [SUMMER], monsters: [CELTIC, BEAVER] });
  const r = summon(e, SUMMER, [CELTIC, BEAVER]);
  assert.ok(r.card);
  assert.equal(r.card.attack, 1400 + 1200 + 2 * 100, "1400 + 1200 + 2 x 100");
}

console.log(
  "PASS Tribute Summon blocks: requires N Tributes, can be Summoned with N Tributes, timing by Tribute count, original ATK from a number or the Tributes, ATK per Tribute",
);
