// The windows a relic opens right after it is bought (Memitim, Discord Dec 24: Set It Up "won't let me pick a card").
// The purchase is still running (busy) while mobile.js waits for the choice, so every button of these windows must be on
// the list of actions allowed while busy. Otherwise each tap is dropped, and the window has no close button.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const mobile = readFileSync(
  new URL("../../android/web/mobile.js", import.meta.url),
  "utf8",
);
const between = (start, end) => {
  const from = mobile.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  return mobile.slice(from, mobile.indexOf(end, from));
};

it("every button of a purchase's choice windows works while the purchase is busy", () => {
  const allowed = mobile.match(/busy &&\s*!\[([\s\S]*?)\]\.includes\(a\)/)[1];
  const windows = between(
    "async function offerGoldenCards()",
    "function inspectOwner()",
  );
  const actions = [
    ...windows.matchAll(/data-do="([\w-]+)"/g),
    ...windows.matchAll(/btn\([^,]+, "([\w-]+)"/g),
  ].map((match) => match[1]);
  expect(actions).toContain("relic-card-select");
  expect(actions).toContain("relic-card");
  expect(actions.filter((a) => !allowed.includes(`"${a}"`))).toEqual([]);
});
