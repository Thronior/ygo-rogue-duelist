// flags Dec 12 (builds 0.2.58 / 0.2.59): the CPU froze in its Battle Phase. It declared an attack, found its target out
// of reach (Protect the Weak, Raregold Armor, Hieracosphinx, Seal of Orichalcos ...), cancelled the target prompt and
// declared the same attack again, forever. Since the hidden-information change (726c120f) auto() reads the board as the
// deciding side sees it, but respond() stored the "cancelled attack" and "repeated yes" keys from the full board, so they
// never matched. duel.js viewedBy() now reads those keys from the same view.
//   runtime/ai/node.exe android/test_cpu_battle_loop_dec12.mjs
// The replay checks run when the review folder D:/Codex Exports/Replays/flags-20261212b is on this machine (skipped otherwise).
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])];
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const duel = await new MobileDuel(allCards).init([data, scripts]);

// viewedBy reads as the given side and puts the deciding side and its query cache back afterwards.
{
  const queries = new Map();
  duel.decisionViewer = 0;
  duel.decisionQueries = queries;
  let seen;
  duel.viewedBy(1, () => {
    seen = [duel.decisionViewer, duel.decisionQueries];
  });
  ok(
    seen[0] === 1 && seen[1] === null,
    "viewedBy reads as the given side, without the decision cache",
  );
  ok(
    duel.decisionViewer === 0 && duel.decisionQueries === queries,
    "viewedBy restores the deciding side and its cache",
  );
  duel.decisionViewer = null;
  duel.decisionQueries = null;
}

const folder = "D:/Codex Exports/Replays/flags-20261212b/replays/";
if (fs.existsSync(folder)) {
  const files = fs.readdirSync(folder);
  const load = (prefix) =>
    parse(
      gunzipSync(
        fs.readFileSync(folder + files.find((f) => f.startsWith(prefix))),
      ).toString(),
    );
  const play = (rec) => {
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
      duel.respond(r);
    }
  };
  // Each flag: the CPU's turn must end within 40 answers (it looped "Attack · X" / cancel without end before).
  const flags = {
    "1eca0464": "Protect the Weak keeps Venus from Vorse Raider",
    "1a8f4f5d": "Protect the Weak keeps the weakest monster from Gil Garth",
    f6ce76f7: "Protect the Weak and Sacrifice the Weak together (Tag)",
    dc7117b6: "Raregold Armor on Blue-Eyes White Dragon",
    be2ec5ec: "Raregold Armor on Amazoness Swords Woman",
    c2331999: "Hieracosphinx guards the Set monster",
    bbe8f0e0: "Seal of Orichalcos: Spirit Reaper behind another monster",
    c5cc1b61: "Seal of Orichalcos (Tag)",
    "0e32c693": "a token it could not attack",
    "3aa2b486": "Zorc's turn",
    "9421356f": "Abyss Soldier (Tag)",
    a24fd648: "a face-down monster it could not attack",
  };
  for (const [id, why] of Object.entries(flags)) {
    play(load(id));
    const turn = duel.turn,
      cpu = duel.player;
    ok(
      duel.phase === 8 && cpu === 1,
      `${id}: the replay ends in the CPU's Battle Phase`,
    );
    let k = 0;
    for (; k < 40 && duel.pending && duel.turn === turn; k++)
      duel.respond(duel.auto());
    ok(
      duel.turn !== turn,
      `${id} (${why}): the CPU leaves its Battle Phase instead of repeating the attack`,
    );
  }
} else console.log("skipped the replay checks: no", folder);
console.log(`test_cpu_battle_loop_dec12: ${checks} checks passed`);
