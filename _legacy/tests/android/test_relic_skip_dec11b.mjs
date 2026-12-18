// Relic picks that can be left empty ask before Cancel picks nothing (flag Dec 11, f8b46453: a player pressed Cancel on
// Agents of Heaven's 0-3 Agents and lost the run; user: "Yes, add a check"). android/web/relic-skip.js decides when
// mobile.js shows the "Pick nothing?" question.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { MobileDuel, M } from "./web/duel.js";
import { parse } from "./web/replays.js";
import { relicSkipAsks } from "./web/relic-skip.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
// The rule on its own.
const pick = {
  player: 0,
  type: M.SELECT_CARD,
  relic: "agents_of_heaven",
  can_cancel: true,
  min: 0,
  max: 3,
  selects: [1, 2, 3, 4, 5],
};
ok(relicSkipAsks(pick, M), 'an "up to 3" relic pick asks');
ok(
  !relicSkipAsks({ ...pick, min: 1 }, M),
  "a pick that needs at least 1 card does not",
);
ok(
  !relicSkipAsks({ ...pick, relic: undefined }, M),
  "a card's own pick does not",
);
ok(!relicSkipAsks({ ...pick, player: 1 }, M), "the opponent's pick does not");
ok(
  !relicSkipAsks({ ...pick, can_cancel: false }, M),
  "a pick without Cancel does not",
);
ok(
  !relicSkipAsks({ ...pick, type: M.SELECT_TRIBUTE }, M),
  "a Tribute pick does not",
);
ok(!relicSkipAsks({ ...pick, selects: [] }, M), "an empty pick does not");
ok(!relicSkipAsks(null, M), "no prompt does not");
// The flag's real prompt.
const folder = "D:/Codex Exports/Replays/flags-20261211b/replays/";
if (
  fs.existsSync(folder) &&
  fs.readdirSync(folder).some((f) => f.startsWith("f8b46453"))
) {
  const meta = json("android/web/content.json"),
    duel = await new MobileDuel([
      ...meta.cards,
      ...(meta.tokenCards || []),
    ]).init([
      json("android/web/engine-data.json"),
      json("android/web/scripts.json"),
    ]);
  const rec = parse(
    gunzipSync(
      fs.readFileSync(
        folder + fs.readdirSync(folder).find((f) => f.startsWith("f8b46453")),
      ),
    ).toString(),
  );
  duel.start(...rec.start);
  let m = null;
  for (let i = 0; i < rec.responses.length; i++) {
    m = duel.pending;
    const r = rec.responses[i];
    if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN) continue;
    if (m.type === M.SELECT_CHAIN && r.type !== 8) {
      duel.respond({ type: 8, index: null });
      i--;
      continue;
    }
    if (i === 18) break;
    duel.respond(r);
  }
  ok(
    m?.relic === "agents_of_heaven" && relicSkipAsks(m, M),
    "f8b46453: Agents of Heaven's pick at step 18 asks before Cancel",
  );
} else console.log("  (flags-20261211b not present: replay check skipped)");
console.log(`PASS relic skip dec11b: ${checks} checks`);
