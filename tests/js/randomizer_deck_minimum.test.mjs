// The deck editor's minimum for Copycat's Randomizer loadout (Qetali, Discord Dec 25: "The deck builder shows 20/20, but
// I can't enter the next duel because it wants me to have 30 cards"). The Randomizer builds its own deck, so its minimum
// grows like everyone else's; mobile.js must ask with character(), which knows the loadout, not with the plain Copycat
// record, whose borrowed deck always has the smallest minimum.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deckMinimum } from "../../android/web/src/deck/deck-minimum.js";

const read = (path) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const mobile = read("android/web/mobile.js");
const { characters } = JSON.parse(read("android/web/public/content.json"));
const copycat = characters.findIndex((duelist) => duelist.copycat);

// mobile.js's own character(), run on a made-up state.
const source = mobile.match(/const character = \(\) => \{[\s\S]*?\n\};/)[0];
const characterOf = (run) =>
  new Function("content", "state", `${source} return character();`)(
    { characters },
    { run },
  );
// The minimum the deck editor shows: each deckMinimum(run, ...) call in mobile.js with the duelist it really passes.
function shownMinimums(run) {
  const calls = [...mobile.matchAll(/deckMinimum\((r|run), ([^\n]*?)\)[,}]/g)];
  expect(calls.length).toBeGreaterThan(0);
  return calls.map(([, , duelist]) =>
    deckMinimum(
      run,
      duelist.startsWith("content.characters")
        ? characters[run.character]
        : characterOf(run),
    ),
  );
}
const randomizerRun = (round, artifacts = []) => ({
  character: copycat,
  variant: 1,
  round,
  loop: 0,
  artifacts,
});

describe("the deck editor's minimum for the Randomizer", () => {
  it("is 30 after the first boss", () => {
    expect(new Set(shownMinimums(randomizerRun(3)))).toEqual(new Set([30]));
  });
  it("is 30 after the second boss with Deck Thinning (the report)", () => {
    expect(new Set(shownMinimums(randomizerRun(6, ["deck_thinning"])))).toEqual(
      new Set([30]),
    );
  });
  it("stays 20 for the Copycat who borrows the opponent's deck", () => {
    const run = { ...randomizerRun(6), variant: 0 };
    expect(new Set(shownMinimums(run))).toEqual(new Set([20]));
  });
});
