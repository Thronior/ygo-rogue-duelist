// Illusionary Tribute in Tag duels (mexicanmagikarp, #general, Dec 13: "it doesn't let me and my friend tribute our
// backrow"). The relic gives its extra-Tribute effect (EFFECT_ADD_EXTRA_TRIBUTE) to the monsters in hand and Deck at
// EVENT_STARTUP, which runs once with the team's first duelist active: the partner's Deck and opening hand never got it,
// so the partner could Tribute Spells/Traps only with a monster drawn later. It now goes to every team member's cards
// (Duel.TagSwap, as the starting-hand relics since flag a57afe9d0b, Dec 7).
//   runtime/ai/node.exe android/test_illusionary_tribute_tag_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, L } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json"),
  id = (n) => meta.cards.find((c) => c.name === n).id;
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const relic = (a) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.multiplayer_script(json.loads(sys.argv[1]),0))",
      JSON.stringify({ curses: [], artifacts: a, challenge_level: 0 }),
    ],
    { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } },
  ).trim();
const W = id("Waboku"),
  SKULL = id("Summoned Skull");
let checks = 0;
// Team 0: the first duelist holds only Waboku, the partner only Summoned Skull (Level 6: 1 Tribute). 3 Set Traps on the
// team's field from the first Draw Phase. Returns, at the partner's first Main Phase, how many Skulls are in hand and how
// many of them may be Tribute Summoned.
async function partnerTurn(artifacts, { summon = false } = {}) {
  const setup = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetOperation(function(e) e:Reset() for i=1,3 do Duel.SSet(0,Duel.CreateToken(0,${W})) end end) Duel.RegisterEffect(e,0) end`;
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  const teams = [
    [
      { main: Array(40).fill(W), extra: [] },
      { main: Array(40).fill(SKULL), extra: [] },
    ],
    [{ main: Array(40).fill(W), extra: [] }],
  ];
  let s = e.start(
      teams[0][0].main,
      teams[1][0].main,
      8000,
      8000,
      5,
      11,
      [],
      [],
      relic(artifacts) + "\n" + setup,
      5,
      teams,
    ),
    out = null;
  for (let i = 0; i < 600 && !s.finished && !out; i++) {
    const m = e.pending;
    if (!m) break;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const hand = e.query(0, L.HAND).filter((c) => c?.code === SKULL).length;
      if (!hand) {
        s = e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
        continue;
      }
      out = {
        hand,
        summonable: m.summons.filter((c) => c.code === SKULL).length,
        backrow: e.query(0, L.SZONE).filter((c) => c && c.code === W).length,
      };
      if (summon) {
        const at = m.summons.findIndex((c) => c.code === SKULL);
        s = e.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_SUMMON,
          index: at,
        });
        for (
          let j = 0;
          j < 40 &&
          e.pending &&
          !(e.pending.player === 0 && e.pending.type === M.SELECT_IDLECMD);
          j++
        ) {
          const p = e.pending;
          if (p.player === 0 && p.type === M.SELECT_TRIBUTE) {
            s = e.respond({
              type: R.SELECT_TRIBUTE,
              indicies: [p.selects.findIndex((c) => c.location === L.SZONE)],
            });
            continue;
          }
          s = e.respond(e.auto());
        }
        out.summoned = e.query(0, L.MZONE).some((c) => c?.code === SKULL);
        out.backrowAfter = e
          .query(0, L.SZONE)
          .filter((c) => c && c.code === W).length;
      }
      break;
    }
    s = e.respond(e.auto());
  }
  assert.deepEqual(e.errors || [], []);
  e.destroy();
  return out;
}
const without = await partnerTurn([]);
assert.ok(
  without && without.hand >= 5 && without.backrow === 3,
  "the partner reaches a Main Phase with Skulls and 3 Set Traps: " +
    JSON.stringify(without),
);
assert.equal(
  without.summonable,
  0,
  "without the relic a Skull cannot Tribute the backrow",
);
checks++;
const withRelic = await partnerTurn(["illusionary_tribute"]);
assert.equal(
  withRelic.summonable,
  withRelic.hand,
  `every Skull in the partner's hand, the opening hand too, may Tribute a Set Trap: ${JSON.stringify(withRelic)}`,
);
checks++;
const summoned = await partnerTurn(["illusionary_tribute"], { summon: true });
assert.ok(
  summoned.summoned && summoned.backrowAfter === 2,
  "the partner Tribute Summons a Skull with a Set Trap: " +
    JSON.stringify(summoned),
);
checks++;
console.log(
  `PASS Illusionary Tribute works for both Tag duelists (${checks} checks)`,
);
