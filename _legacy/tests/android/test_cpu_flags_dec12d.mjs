// Behaviour flags Dec 12 evening (build 0.2.59, after 20:06 UTC).
// - 14 "CPU stuck in its Battle Phase" flags (Asura Priest + Draining Shield, Solar Flare Dragon, Raregold Armor, Protect the
//   Weak, Ring of Magnetism, The Unhappy Girl ...): the loop fixed by fc439b9b (duel.js viewedBy). Each turn must now end.
// - 5debd643: a Thousand-Eyes Restrict from Magical Scientist never took a monster (a Royal Magical Library stood across)
//   because the Dandylion rule waits for a face-up target with ATK; it goes back to the Extra Deck at the End Phase, so
//   there is nothing to wait for.
// - 14946b15 (watched duel): with an empty hand the CPU flipped its Cyber Jar right after summoning a 21100 ATK Ra, with
//   a lethal attack open, and wiped Ra. A board of ours worth clearly more than theirs now keeps the Jar Set.
//   runtime/ai/node.exe android/test_cpu_flags_dec12d.mjs
// The replay checks need the review folder D:/Codex Exports/Replays/flags-20261212d (skipped otherwise).
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M } from "./web/duel.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const folder = "D:/Codex Exports/Replays/flags-20261212d/replays/";
if (fs.existsSync(folder)) {
  const duel = await new MobileDuel([
    ...meta.cards,
    ...(meta.tokenCards || []),
  ]).init([data, scripts]);
  const files = fs.readdirSync(folder);
  const load = (prefix) =>
    parse(
      gunzipSync(
        fs.readFileSync(folder + files.find((f) => f.startsWith(prefix))),
      ).toString(),
    );
  const label = (m, r) =>
    duel
      .choices(m)
      .find((c) => JSON.stringify(c.response) === JSON.stringify(r))?.label ||
    "";
  // Plays the record; stop(m,r) may end it early at a recorded answer (returns true).
  const play = (rec, stop = () => false) => {
    duel.start(...rec.start);
    for (let i = 0; i < rec.responses.length; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      assert(m, `no prompt at ${i}`);
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      if (stop(m, r)) return true;
      duel.respond(r);
    }
  };
  const flags = {
    "0de5652e": "Draining Shield and Asura Priest",
    "31c70bac": "Solar Flare Dragon behind another Pyro",
    "5cab18f9": "Beta The Magnet Warrior",
    "62fb1dd5": "Destroyer Golem (Tag)",
    "6f3fcd46": "the relic that keeps weaker monsters safe",
    "7c8a0503": "Ring of Magnetism",
    "80e5c9cb": "Asura Priest and Big Shield Gardna",
    85927620: "The Fiend Megacyber",
    a1f4e248: "Protect the Weak",
    cc292ec1: "Raregold Armor on Blue-Eyes White Dragon",
    d3700a3c: "Raregold Armor",
    e1293d4d: "Root Water",
    eb5aa515: "a frozen turn",
    fd8044b3: "The Unhappy Girl",
  };
  for (const [id, why] of Object.entries(flags)) {
    play(load(id));
    const turn = duel.turn;
    ok(
      duel.phase === 8 && duel.player === 1,
      `${id}: the replay ends in the CPU's Battle Phase`,
    );
    let k = 0;
    for (; k < 40 && duel.pending && duel.turn === turn; k++)
      duel.respond(duel.auto());
    ok(duel.turn !== turn, `${id} (${why}): the CPU leaves its Battle Phase`);
  }
  // 5debd643: stop where the CPU went to its Battle Phase with Thousand-Eyes Restrict's effect on offer.
  ok(
    play(
      load("5debd643"),
      (m, r) =>
        duel.turn === 4 &&
        m.player === 1 &&
        m.type === M.SELECT_IDLECMD &&
        label(m, r).startsWith("Enter battle"),
    ),
    "5debd643: the CPU idle prompt is reached",
  );
  const m = duel.pending;
  ok(
    duel
      .choices(m)
      .some((c) => c.label.startsWith("Activate · Thousand-Eyes Restrict")),
    "its equip effect is offered",
  );
  ok(
    duel.returnsAtEnd(
      duel
        .query(1, 4)
        .find((c) => c && duel.name(c.code) === "Thousand-Eyes Restrict"),
    ),
    "that Thousand-Eyes Restrict came from Magical Scientist",
  );
  ok(
    label(m, duel.auto()).startsWith("Activate · Thousand-Eyes Restrict"),
    "the CPU now takes a monster with it",
  );

  // 14946b15: stop where the CPU flipped Cyber Jar in Main Phase 1 beside its Ra.
  ok(
    play(
      load("14946b15"),
      (m, r) =>
        duel.turn === 24 &&
        m.player === 1 &&
        m.type === M.SELECT_IDLECMD &&
        label(m, r) === "Change position · Cyber Jar",
    ),
    "14946b15: the Cyber Jar flip is reached",
  );
  const jar = duel.pending;
  ok(
    duel.phase === 4 &&
      duel
        .query(1, 4)
        .some((c) => c && duel.name(c.code) === "The Winged Dragon of Ra"),
    "Ra is on the CPU's field in Main Phase 1",
  );
  ok(
    label(jar, duel.auto()) === "Enter battle phase →",
    "the CPU keeps the Jar Set and goes to battle with Ra",
  );
} else console.log("skipped the replay checks: no", folder);
console.log(`test_cpu_flags_dec12d: ${checks} checks passed`);
