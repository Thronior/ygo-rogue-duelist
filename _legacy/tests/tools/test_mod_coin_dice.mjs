// Coin tosses and die rolls that run their own effect blocks (user 2026-12-08: "blocks for dice rolls and coin tosses
// that then trigger a new effect block"). A mod card's "others" holds the game's wrap piece: a coin's Tails actions
// (tails_acts), a called coin's wrong-call actions, a die's ranges of results (bands) with their own actions. The game
// writes their text (randomizer._wrap_text / _dice_text), mod_hooks checks them and randomizer.lua runs them.
//   runtime/ai/node.exe tools/tests/test_mod_coin_dice.mjs      (run tools/build_android.py --sync-only first)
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
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const spell = (id, name, effect) => ({
  id,
  name,
  type: "Spell Card",
  race: "Normal",
  effects: [{ kind: "activated", ...effect }],
});
const COIN = 201000031,
  CALL = 201000032,
  DIE = 201000033,
  MULT = 201000034,
  BAD = 201000035,
  TOLL = 201000036,
  BADCOST = 201000037;
const cards = {
  add: [
    spell(COIN, "Lucky Coin", {
      acts: [{ k: "draw", n: 2 }],
      others: [{ k: "coin", tails_acts: [{ k: "damage_self", n: 500 }] }],
    }),
    spell(CALL, "Called Shot", {
      acts: [{ k: "draw", n: 1 }],
      others: [{ k: "call", tails_acts: [{ k: "damage_self", n: 300 }] }],
    }),
    // A die with ranges and no actions of its own (mod_hooks.band_acts gives it the ranges' actions).
    spell(DIE, "Fate Die", {
      others: [
        {
          k: "dice_branch",
          bands: [
            { lo: 1, hi: 2, acts: [{ k: "damage_self", n: 700 }] },
            { lo: 3, hi: 6, acts: [{ k: "draw", n: 1 }] },
          ],
        },
      ],
    }),
    spell(MULT, "Loaded Die", {
      acts: [{ k: "damage", n: 100 }],
      others: [{ k: "dice_mult" }],
    }),
    // Two ranges sharing a result: the card is left without an effect and the mod gets a problem line.
    spell(BAD, "Broken Die", {
      others: [
        {
          k: "dice_branch",
          bands: [
            { lo: 1, hi: 4, acts: [{ k: "draw", n: 1 }] },
            { lo: 4, hi: 6, acts: [{ k: "draw", n: 2 }] },
          ],
        },
      ],
    }),
    // A die result's own costs and limits (user 2026-12-08: "allow for additional limits and costs to each dice roll result").
    spell(TOLL, "Toll Die", {
      others: [
        {
          k: "dice_branch",
          bands: [
            {
              lo: 1,
              hi: 6,
              acts: [{ k: "draw", n: 1 }],
              costs: [{ k: "lp", n: 500 }],
              limits: [{ k: "opt" }, { k: "no_bp" }],
            },
          ],
        },
      ],
    }),
    // How long an ATK/DEF change lasts is the block's "duration" (user 2026-12-08: "make it a modifiable variable").
    ...["end_phase", "opp_turn", "battle_phase", "permanent"].map(
      (duration, i) =>
        spell(201000040 + i, "Rally " + duration, {
          others: [
            {
              k: "dice_branch",
              bands: [
                {
                  lo: 1,
                  hi: 6,
                  acts: [
                    {
                      k: "stat_mod_all",
                      side: "you",
                      zone: "mzone",
                      kind: "monster",
                      faceup: true,
                      n: 500,
                      sign: "plus",
                      stats: ["ATK"],
                      filter: "all face-up monsters you control",
                      duration,
                    },
                  ],
                },
              ],
            },
          ],
        }),
    ),
    spell(BADCOST, "Self Toll Die", {
      others: [
        {
          k: "dice_branch",
          bands: [
            {
              lo: 1,
              hi: 6,
              acts: [{ k: "draw", n: 1 }],
              costs: [{ k: "tribute_self" }],
            },
          ],
        },
      ],
    }),
  ],
};
const enc = new TextEncoder();
const files = new Map([
  [
    "mod.json",
    enc.encode(
      JSON.stringify({
        format: 1,
        id: "dice",
        name: "dice",
        version: "1.0.0",
        author: "t",
      }),
    ),
  ],
  ["cards/cards.json", enc.encode(JSON.stringify(cards))],
]);
const info = await inspectMod(files);
const mod = { id: "dice", manifest: info.manifest, trusted: false, files };
const problems = [];
const campaign = patchCampaign(
  readJson(path.join(WEB, "campaign-files.json")),
  [mod],
  problems,
);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-mod-"));
for (const [n, t] of Object.entries(campaign)) {
  const p = path.join(dir, n);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, t);
}
const RALLY = [201000040, 201000041, 201000042, 201000043],
  IDS = [COIN, CALL, DIE, MULT, BAD, TOLL, BADCOST, ...RALLY];
const PY = `import json,os,sys
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_hooks
print(json.dumps(dict(problems=mod_hooks.problems,desc={i:g.BY_ID[i]['desc'] for i in ${JSON.stringify(IDS)}},scripts={k:v['script'] for k,v in mod_hooks.block_results.items()})))`;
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
assert.deepEqual(problems, []);
assert.equal(
  out.desc[COIN],
  "Toss a coin. Heads: Draw 2 cards. Tails: You take 500 damage.",
);
assert.equal(
  out.desc[CALL],
  "Toss a coin and call it. If you call it right, draw 1 card. If you call it wrong, you take 300 damage.",
);
assert.equal(
  out.desc[DIE],
  "Roll a six-sided die. 1-2: You take 700 damage. 3-6: Draw 1 card.",
);
assert.match(
  out.desc[MULT],
  /^Roll a six-sided die and inflict 100 × the result damage to your opponent\.$/,
);
assert.equal(
  out.desc[TOLL],
  "Roll a six-sided die. 1-6 (once per turn): Pay 500 LP, and if you do, draw 1 card, and you cannot conduct your Battle Phase this turn.",
);
assert.deepEqual(
  RALLY.map((i) =>
    out.desc[i].replace(
      /^Roll a six-sided die\. 1-6: Increase the ATK of all face-up monsters you control by 500/,
      "",
    ),
  ),
  [
    " until the End Phase.",
    " until the end of your opponent's turn.",
    " until the end of the Battle Phase.",
    ".",
  ],
);
assert.equal(out.problems.length, 2, out.problems.join("\n"));
assert.match(
  out.problems[0],
  /Broken Die .*two ranges of the die share a result/,
);
assert.match(
  out.problems[1],
  /Self Toll Die .*cost 'tribute_self', which a die result cannot pay/,
);
assert.ok(
  !out.scripts[BADCOST],
  "a die result with a cost it cannot pay gets no script",
);
assert.ok(!out.scripts[BAD], "the broken die gets no script");

const content = patchContent(
  readJson(path.join(WEB, "content.json")),
  [mod],
  problems,
  new Set(IDS),
);
const data = patchEngineData(readJson(path.join(WEB, "engine-data.json")), [
  mod,
]);
const scripts = patchScripts(
  readJson(path.join(WEB, "scripts.json")),
  [mod],
  Object.fromEntries(
    Object.entries(out.scripts).map(([i, s]) => [`c${i}.lua`, s]),
  ),
);
scripts["randomizer.lua"] ??= fs.readFileSync(
  path.join(ROOT, "data/randomizer/randomizer.lua"),
  "utf8",
);
// Each card in its own duels: player 0 activates every copy it can; the coin, call and die results are the engine's.
for (const [id, name, check] of [
  [COIN, "coin", (d, lp) => d.drawn > 0 || lp < 8000],
  [CALL, "call", (d, lp) => d.drawn > 0 || lp < 8000],
  [DIE, "die", (d, lp) => d.drawn > 0 || lp < 8000],
  [
    MULT,
    "multiplied die",
    (d, lp, opp) => opp < 8000 && (8000 - opp) % 100 === 0,
  ],
]) {
  let seen = { drawn: 0, activated: 0 },
    lp = 8000,
    opp = 8000;
  for (let game = 0; game < 4; game++) {
    const duel = await new MobileDuel([
      ...content.cards,
      ...content.tokenCards,
    ]).init([data, scripts]);
    const deck = Array(40).fill(id),
      other = Array(40).fill(89631139); // Blue-Eyes White Dragon: the opponent does nothing
    let state = duel.start(deck, other, 8000, 8000, 5, 7, [], [], "", 5 + game);
    for (let i = 0; i < 400 && !state.finished && duel.turn < 4; i++) {
      const m = state.pending;
      let r = duel.auto();
      if (
        m?.type === M.SELECT_IDLECMD &&
        m.player === 0 &&
        m.activates?.length
      ) {
        const k = m.activates.findIndex((c) => c.code === id);
        if (k >= 0) {
          r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k };
          seen.activated++;
        }
      }
      const before = state.players?.[0]?.hand?.length || 0;
      state = duel.respond(r);
      const after = state.players?.[0]?.hand?.length || 0;
      if (m?.type !== M.SELECT_IDLECMD && after > before && duel.phase !== 1)
        seen.drawn += after - before;
    }
    assert.deepEqual(
      duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
      [],
      `no Lua error (${name})`,
    );
    lp = Math.min(lp, duel.lp[0]);
    opp = Math.min(opp, duel.lp[1]);
  }
  assert.ok(
    seen.activated >= 4,
    `the ${name} card was activated (${seen.activated})`,
  );
  assert.ok(
    check(seen, lp, opp),
    `the ${name} card did something (drawn ${seen.drawn}, LP ${lp}, opponent ${opp})`,
  );
}
// The toll: every copy is activated, but only the first one each turn pays 500 LP and draws; then no Battle Phase.
{
  const duel = await new MobileDuel([
    ...content.cards,
    ...content.tokenCards,
  ]).init([data, scripts]);
  let state = duel.start(
      Array(40).fill(TOLL),
      Array(40).fill(89631139),
      8000,
      8000,
      5,
      7,
      [],
      [],
      "",
      5,
    ),
    activated = {},
    paid = null,
    bpAfter = 0;
  for (let i = 0; i < 400 && !state.finished && duel.turn < 4; i++) {
    const m = state.pending;
    let r = duel.auto();
    if (m?.type === M.SELECT_IDLECMD && m.player === 0) {
      if (paid !== null && duel.turn === paid && m.to_bp) bpAfter++;
      const k = (m.activates || []).findIndex((c) => c.code === TOLL);
      if (k >= 0) {
        r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k };
        activated[duel.turn] = (activated[duel.turn] || 0) + 1;
        if (duel.turn === 3) paid = 3;
      }
    }
    state = duel.respond(r);
  }
  assert.deepEqual(
    duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
    [],
    "no Lua error (toll)",
  );
  assert.ok(
    activated[1] >= 2 && activated[3] >= 2,
    `several tolls activated each turn (${JSON.stringify(activated)})`,
  );
  assert.equal(duel.lp[0], 7000, "500 LP paid once on each of turns 1 and 3");
  assert.equal(bpAfter, 0, "no Battle Phase after the toll");
}
// Each duration in a duel: Celtic Guardian (1400 ATK) is summoned, the rallies resolve on turn 3, and its ATK is read
// when turns 4 (the opponent's) and 5 begin. Boosted = above 1400.
const boosted = {};
for (const [n, id] of RALLY.entries()) {
  const duel = await new MobileDuel([
    ...content.cards,
    ...content.tokenCards,
  ]).init([data, scripts]);
  const deck = [];
  for (let j = 0; j < 20; j++) deck.push(id, 91152256);
  let state = duel.start(
      deck,
      Array(40).fill(89631139),
      8000,
      8000,
      5,
      7,
      [],
      [],
      "",
      5,
    ),
    act = 0;
  const at = {};
  const guardian = () =>
    Math.max(
      0,
      ...duel
        .query(0, 4)
        .filter((c) => c?.code === 91152256)
        .map((c) => c.attack),
    );
  for (let i = 0; i < 400 && !state.finished && duel.turn < 6; i++) {
    if (!(duel.turn in at)) at[duel.turn] = guardian();
    const m = state.pending;
    let r = duel.auto();
    if (m?.type === M.SELECT_IDLECMD && m.player === 0 && duel.turn === 3) {
      const k = (m.activates || []).findIndex((c) => c.code === id);
      if (k >= 0) {
        r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: k };
        act++;
      }
    }
    state = duel.respond(r);
  }
  assert.deepEqual(
    duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
    [],
    `no Lua error (rally ${id})`,
  );
  assert.ok(
    act >= 1 && at[4] > 0,
    `rally ${id} activated with a Guardian out (${act}, ${JSON.stringify(at)})`,
  );
  boosted[["end_phase", "opp_turn", "battle_phase", "permanent"][n]] = [
    at[4] > 1400,
    at[5] > 1400,
  ];
}
assert.deepEqual(
  boosted,
  {
    end_phase: [false, false],
    opp_turn: [true, false],
    battle_phase: [false, false],
    permanent: [true, true],
  },
  JSON.stringify(boosted),
);
console.log(
  "PASS mod coin/die blocks: text, checks, and Heads/Tails/call/ranges/multiply run in duels",
);
