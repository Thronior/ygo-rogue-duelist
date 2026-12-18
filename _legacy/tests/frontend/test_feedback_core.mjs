import fs from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "../../android/web/duel.js";
import {
  frameLevelName,
  deckStats,
  deckCardMarkup,
} from "../../android/web/feedback-ui.js";
import { chainWindowAllowed } from "../../android/web/duel-presentation.js";
const root = fileURLToPath(new URL("../../", import.meta.url)),
  read = (n) =>
    JSON.parse(fs.readFileSync(root + "android/web/" + n + ".json", "utf8")),
  meta = read("content"),
  ox = meta.cards.find((c) => c.name === "Battle Ox");
assert.deepEqual(
  deckStats(
    ox,
    {
      artifacts: ["dna_rewrite", "divine_might"],
      monster_type: "Divine-Beast",
    },
    0,
    meta.artifactInfo,
  ),
  [ox.atk + 1000, ox.defense],
);
assert(
  deckCardMarkup(
    "<button></button>",
    ox,
    { pool: [ox.id], artifacts: [], new_cards_from: 0 },
    0,
    meta.artifactInfo,
  ).includes("NEW"),
);
const sort = [
  { id: 1, name: "B", level: 4, data: { type: 17 } },
  { id: 2, name: "A", level: 4, data: { type: 17 } },
  { id: 3, name: "Z", level: 8, data: { type: 65 } },
  { id: 4, name: "Z", level: 6, data: { type: 17 } },
].sort(frameLevelName);
assert.deepEqual(
  sort.map((c) => c.id),
  [4, 2, 1, 3],
);
assert(
  chainWindowAllowed({ player: 0, selects: [{ code: 1 }] }, "sometimes", [], {
    card: () => ({ desc: "During the Damage Step: Double the ATK." }),
  }),
);
assert(
  !chainWindowAllowed({ player: 0, selects: [{ code: 1 }] }, "sometimes", [], {
    card: () => ({ desc: "Destroy 1 Spell/Trap on the field." }),
  }),
);
const choice = { player: 0, selects: [{ code: 1 }] };
assert(
  !chainWindowAllowed(choice, "sometimes", [], {
    phase: 4,
    card: () => ({
      data: { type: 0x20004 },
      desc: "During your Standby Phase: Gain 500 LP.",
    }),
  }),
  "Continuous Trap setup must not prompt at every window",
);
assert(
  chainWindowAllowed(choice, "sometimes", [], {
    phase: 512,
    turnPlayer: 1,
    card: () => ({
      data: { type: 0x20004 },
      desc: "During your Standby Phase: Gain 500 LP.",
    }),
  }),
  "Keep existing opponent End Phase setup window",
);
for (const phase of [
  "Draw Phase",
  "Standby Phase",
  "Main Phase 1",
  "Battle Phase",
  "Main Phase 2",
  "End Phase",
])
  assert(
    chainWindowAllowed(choice, "sometimes", [], {
      card: () => ({
        data: { type: 4 },
        desc: "Activate only during your " + phase + ". Draw 1 card.",
      }),
    }),
    phase,
  );
assert(
  !chainWindowAllowed(choice, "never", [], {
    card: () => ({ desc: "Activate only during your End Phase." }),
  }),
);
const altered = {
  artifacts: ["dna_rewrite", "divine_might"],
  monster_type: "Divine-Beast",
  card_mods: { 0: [400, 0] },
};
assert.equal(deckStats(ox, altered, 0, meta.artifactInfo)[0], ox.atk + 1400);
const e = await new MobileDuel(meta.cards).init([
  read("engine-data"),
  read("scripts"),
]);
try {
  for (const scenario of ["type", "misprint", "opponent"]) {
    const run = {
      character: 0,
      artifacts: scenario === "type" ? ["dna_rewrite", "divine_might"] : [],
      monster_type: "Divine-Beast",
      curses: [],
      challenge_level: scenario === "opponent" ? 6 : 0,
      opponent: 0,
      opponent_relic: "sword",
      duel_modifications:
        scenario === "misprint"
          ? [
              {
                location: "DECK",
                sequence: 0,
                atk: 4000,
                defense: 1000,
                race: 8192,
                attribute: 32,
              },
            ]
          : [],
    };
    const gen = spawnSync(
      root + "python/python.exe",
      [
        "-B",
        "-c",
        `import sys;sys.path.insert(0,'game');import passives,json;print(passives.script(json.loads(${JSON.stringify(JSON.stringify(run))})))`,
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(gen.status, 0, gen.stderr);
    const summon = `local c=Duel.GetFieldCard(${scenario === "opponent" ? 1 : 0},LOCATION_DECK,0) local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_MAIN1) e:SetOperation(function(e) e:Reset() Duel.SpecialSummon(c,0,${scenario === "opponent" ? 1 : 0},${scenario === "opponent" ? 1 : 0},true,true,POS_FACEUP_ATTACK) end) Duel.RegisterEffect(e,0)`;
    e.start(
      Array(10).fill(ox.id),
      Array(10).fill(ox.id),
      8000,
      8000,
      0,
      123,
      [],
      [],
      gen.stdout + "\n" + summon,
    );
    for (let n = 0; n < 100 && e.pending?.type !== M.SELECT_IDLECMD; n++)
      e.respond(e.auto());
    assert.deepEqual(e.errors, []);
    const c = e.query(scenario === "opponent" ? 1 : 0, L.MZONE).find(Boolean);
    assert(c, scenario);
    if (scenario === "type") {
      assert.equal(Number(c.race), 2097152);
      assert.equal(c.attack, ox.atk + 1000);
    }
    if (scenario === "misprint") {
      assert.equal(Number(c.race), 8192);
      assert.equal(c.attribute, 32);
      assert.equal(c.attack, 4000);
    }
    if (scenario === "opponent")
      assert.equal(c.attack, ox.atk + meta.artifactInfo.sword.amount);
    console.log("PASS core", scenario);
    e.destroy();
  }
} finally {
  e.destroy();
}
console.log("PASS sorting, overlays, restricted chain timing");
