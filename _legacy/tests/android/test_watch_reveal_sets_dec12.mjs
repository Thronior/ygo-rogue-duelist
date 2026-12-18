// Discord Dec 12 (Nori): in a Watch CPU duel tournament the opponent's face-down cards stayed hidden although "Reveal
// hands / sets" was on. watch-duel.js watchSnapshot now marks both sides' Set cards watchRevealed (with the real code)
// when revealing, and the duel screen (mobile.js zone) draws those face up with a SET badge. Hidden stays hidden.
//   runtime/ai/node.exe android/test_watch_reveal_sets_dec12.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "./web/duel.js";
import { watchSnapshot } from "./web/watch-duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8"),
  json = (p) => JSON.parse(text(p).replace(/^\uFEFF/, ""));
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const ids = Object.keys(meta.cpuDecks)
    .filter((id) => meta.cpuDecks[id]?.[0]?.main?.length)
    .slice(0, 2),
  decks = ids.map((id) => meta.cpuDecks[id][0]);
const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
  data,
  json("android/web/scripts.json"),
]);
let state = e.start(
  decks[0].main,
  decks[1].main,
  8000,
  8000,
  5,
  4242,
  decks[0].extra || [],
  decks[1].extra || [],
  "",
);
let sets = 0;
for (let steps = 0; steps < 400 && !state.finished && e.pending; steps++) {
  state = e.respond(e.auto(e.pending));
  const shut = watchSnapshot(e, state, { reveal: false }),
    open = watchSnapshot(e, state, { reveal: true });
  for (const zone of ["monsters", "spells"]) {
    const location = zone === "monsters" ? L.MZONE : L.SZONE,
      real = e.query(1, location);
    for (const c of open.players[1][zone])
      if (c && !(c.position & 5)) {
        sets++;
        assert.ok(
          c.watchRevealed && c.code === real[c.sequence]?.code,
          "revealed: the Set card shows its real card",
        );
      }
    for (const c of shut.players[1][zone])
      if (c)
        assert.ok(
          !c.watchRevealed,
          "not revealed: no Set card is drawn face up",
        );
    for (const c of open.players[1][zone])
      if (c && c.position & 5)
        assert.ok(!c.watchRevealed, "face-up cards are drawn as before");
    for (const c of open.players[0][zone])
      if (c && !(c.position & 5))
        assert.ok(
          c.watchRevealed,
          "the left side's Set cards are revealed too",
        );
    for (const c of shut.players[0][zone])
      if (c) assert.ok(!c.watchRevealed, "and stay backs without Reveal");
  }
}
ok(sets > 0, "the duel had opponent Set cards to reveal");
ok(
  true,
  "every revealed Set card had its real code, and none was face up without Reveal",
);
const mobile = text("android/web/mobile.js");
ok(
  /\$\{hidden&&!c\.watchRevealed\?fieldBack\(c,player,loc,seq\):image\(c\.code\)\}/.test(
    mobile,
  ),
  "the duel screen draws a watchRevealed Set card face up",
);
ok(
  /\$\{hidden&&c\.watchRevealed\?'<span class="cpu-set-badge">SET<\/span>':''\}/.test(
    mobile,
  ),
  "with a SET badge",
);
e.destroy?.();
console.log(
  `test_watch_reveal_sets_dec12: ${checks} checks passed (${sets} revealed Set card sightings)`,
);
process.exit(0);
