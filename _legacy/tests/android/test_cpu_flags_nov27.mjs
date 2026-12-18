// Behaviour flags of 2026-11-27 (builds 0.2.46-0.2.47). Replays the flagged duels up to the CPU's decision and checks what
// today's policy answers there. Skipped when the review folder is not on this machine.
// ee24a4d9: Dust Tornado targeted The Seal of Orichalcos, which once per turn cannot be destroyed by card effects, while
//           Negate Attack and Trap Hole were Set beside it. Once its count is spent, the Seal is a fair target again.
// a6206a7d: Raigeki was held through the Battle Phase (XZ-Tank Cannon and Shining Angel attacked into 4 monsters) and cast in
//           Main Phase 2; cast in Main Phase 1 it opened 3800 direct damage.
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M } from "./web/duel.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const folder = "D:/Codex Exports/Replay exports/2026-11-27-review-1/replays/";
if (!fs.existsSync(folder)) {
  console.log("SKIP cpu flags nov27: review folder not present");
  process.exit(0);
}
const meta = json("android/web/content.json"),
  cards = [...meta.cards, ...(meta.tokenCards || [])];
const duel = await new MobileDuel(cards).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
const file = (prefix) =>
  fs.readdirSync(folder).find((f) => f.startsWith(prefix));
// Plays the recorded answers up to `step`; returns the prompt there and today's CPU answer (check: runs at that point).
function answerAt(prefix, step, { cpu = true } = {}) {
  const rec = parse(
    gunzipSync(fs.readFileSync(folder + file(prefix))).toString(),
  );
  duel.start(...rec.start);
  for (let i = 0; i < rec.responses.length; i++) {
    const m = duel.pending,
      r = rec.responses[i];
    assert(m, `no prompt at ${i}`);
    if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN) continue;
    if (m.type === M.SELECT_CHAIN && r.type !== 8) {
      duel.respond({ type: 8, index: null });
      i--;
      continue;
    }
    if (i === step) {
      if (cpu) assert.equal(m.player, 1, "the CPU answers this prompt");
      return { prompt: m, answer: cpu ? duel.auto() : null };
    }
    duel.respond(r);
  }
  throw Error(`step ${step} not reached`);
}
const label = (c) =>
  c
    ? `${duel.name(c.code) || "Set card"}@${c.controller}/${c.location}/${c.sequence}`
    : "-";

// ee24a4d9 step 22: Dust Tornado's target among Negate Attack (Set), Trap Hole (Set) and the face-up Seal.
const tornado = answerAt("ee24a4d9", 22);
assert.equal(tornado.prompt.type, M.SELECT_CARD);
const seal = tornado.prompt.selects.findIndex(
  (c) => duel.name(c.code) === "The Seal of Orichalcos",
);
assert(seal >= 0, "the Seal is offered");
assert.equal(tornado.answer.indicies.length, 1);
assert.notEqual(
  tornado.answer.indicies[0],
  seal,
  `Dust Tornado skips the Seal while its count is unused (picked ${label(tornado.prompt.selects[tornado.answer.indicies[0]])})`,
);
// With the count already spent this turn, the face-up Seal is the best target again.
(duel.effectShieldUsed ??= new Map()).set("0:8:5", duel.turn);
assert.deepEqual(
  duel.auto().indicies,
  [seal],
  "a spent count leaves the Seal open to Dust Tornado",
);
duel.effectShieldUsed.delete("0:8:5");
// The recorded game went on: Dust Tornado resolved on the Seal, which stayed on its count. duel.js remembers it for the turn.
answerAt("ee24a4d9", 28, { cpu: false });
const sealZone = [...(duel.effectShieldUsed || new Map()).entries()].find(
  ([k]) => k === "0:8:5",
);
assert(
  sealZone && sealZone[1] === duel.turn,
  "the spent count is recorded for this turn",
);

// a6206a7d step 67: Main Phase 1, Raigeki in hand, XZ-Tank Cannon 2400 and Shining Angel 1400 against Red Gadget, Oni Tank
// T-34 and 2 Clone Tokens, no Set cards on their side.
const raigeki = answerAt("a6206a7d", 67),
  idle = raigeki.prompt,
  act = raigeki.answer;
assert.equal(idle.type, M.SELECT_IDLECMD);
assert(idle.to_bp, "the Battle Phase is open");
assert.equal(
  act.action,
  5,
  `Raigeki is activated before the Battle Phase (answer ${JSON.stringify(act)})`,
);
assert.equal(duel.name(idle.activates[act.index]?.code), "Raigeki");
// Main Phase 2 of the same turn (recorded line: the battles happened): Raigeki on what is left stays as before.
const later = answerAt("a6206a7d", 73);
assert.equal(later.answer.action, 5);
assert.equal(
  duel.name(later.prompt.activates[later.answer.index]?.code),
  "Raigeki",
  "Main Phase 2 still clears the rest",
);
console.log(
  "PASS cpu flags nov27: Dust Tornado skips the protected Seal and remembers its spent count, Raigeki goes before the Battle Phase when it opens direct damage",
);
