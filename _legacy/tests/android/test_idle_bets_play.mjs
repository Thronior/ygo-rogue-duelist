// Shadow Betting: Destiny Duels the player plays (idle-bets-play.js). Whole duels are played through nothing but what the
// prompt bar and the card buttons offer (random choices), on real decks: every prompt a player can meet must be answerable
// from the screen, the CPU must answer its own, and Skip must finish any duel. Skipped without the generated content.json.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "web");
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
if (!fs.existsSync(path.join(web, "content.json"))) {
  console.log("content.json missing: skipped the played Destiny Duel tests");
  process.exit(0);
}
const { MobileDuel } = await import(pathToFileURL(path.join(web, "duel.js")));
const P = await import(pathToFileURL(path.join(web, "idle-bets-play.js")));
const read = (n) => JSON.parse(fs.readFileSync(path.join(web, n), "utf8"));
const meta = read("content.json"),
  decks = meta.cpuWatchDecks,
  ids = Object.keys(decks).filter((id) => decks[id]?.[0]?.main?.length);
const engine = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
]).init([read("engine-data.json"), read("scripts.json")]);
let rnd = 7;
const random = () => {
  rnd = (rnd * 16807) % 2147483647;
  return rnd / 2147483647;
};
const pick = (a) => a[Math.floor(random() * a.length)];

// The player's move, chosen only from what the screen offers.
function playerMove(play, seen) {
  const ui = P.promptModel(play);
  seen.add(ui.kind + ":" + ui.title);
  if (ui.kind === "idle" || ui.kind === "battle") {
    const acts = play.usable().flatMap((c) => play.actionsFor(c));
    const all = [...acts, ...ui.buttons];
    assert.ok(all.length, "an idle/battle prompt always offers something");
    // End the turn now and then, else the duels last forever.
    return (random() < 0.25 && ui.buttons.length ? pick(ui.buttons) : pick(all))
      .response;
  }
  if (ui.kind === "select") {
    const auto = play.engine.auto(play.pending);
    // A cancelable selection may be cancelled (the newer CPU does that): the screen must then offer Cancel.
    if (auto.indicies == null) {
      assert.ok(
        ui.select.cancel,
        "a cancel is only chosen when the screen offers Cancel",
      );
      return play.cancelResponse();
    }
    const idx = auto.indicies;
    assert.ok(
      play.selectValid(idx),
      "the CPU pick is a valid screen selection",
    );
    assert.equal(
      play.selectValid([]),
      false,
      "an empty selection is never valid",
    );
    return play.selectResponse(idx);
  }
  assert.ok(ui.buttons.length, `"${ui.title}" offers buttons`);
  return pick(ui.buttons).response;
}

let finished = 0,
  skipped = 0;
const seen = new Set();
for (let n = 0; n < 16; n++) {
  const a = pick(ids),
    b = pick(ids.filter((x) => x !== a)),
    t = Math.floor(random() * decks[a].length);
  const play = new P.PlayDuel(engine, {
    decks: [decks[a][t] || decks[a][0], decks[b][0]],
    seed: 1000 + n,
  });
  let steps = 0;
  const skipAt = n % 4 === 3 ? 40 : Infinity;
  while (!play.done && steps < 6000) {
    steps++;
    if (steps >= skipAt) {
      const r = play.finishAuto();
      assert.ok([0, 1, 2].includes(r.winner));
      skipped++;
      break;
    }
    if (play.autoMine()) continue;
    if (play.cpuStep()) continue;
    assert.ok(play.mine, "someone always has to answer");
    try {
      play.respond(playerMove(play, seen));
    } catch (e) {
      if (!/rejected/.test(e.message)) throw e;
    }
  }
  if (play.done) finished++;
  engine.destroy();
}
assert.ok(finished >= 14, "played duels finish: " + finished);
assert.ok(skipped >= 3, "Skip finishes a duel");
assert.ok(
  [...seen].some((k) => k.startsWith("idle")) &&
    [...seen].some((k) => k.startsWith("battle")),
  "main and battle phases were played",
);
console.log(
  "played",
  finished,
  "duels; prompts met:",
  [...seen].sort().join(", "),
);
console.log("Shadow Betting played Destiny Duel tests passed");
