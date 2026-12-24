// Previous / Next on the cards of an opened pack (ItsCastle, itch Dec 24): card-nav.js steps through the pulls.
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/pack_pull_arrows_dec24.test.mjs
import { expect, it } from "vitest";

globalThis.document ??= { addEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { installCardNav, buildSequence } =
  await import("../../android/web/src/cards/card-nav.js");

installCardNav({
  modal: { addEventListener() {} },
  hasCard: () => true,
  image: (id) => `${id}.jpg`,
});

// `count` revealed cards inside a list with this class, as pack-opening.js draws them.
function pulls(listClass, count) {
  const list = {
    querySelectorAll: () => tiles,
  };
  const tiles = Array.from({ length: count }, (_, i) => ({
    dataset: { inspect: String(100 + i) },
    matches: (selector) => selector === "[data-inspect]",
    closest: (selector) =>
      selector.split(",").includes(listClass) ? list : null,
  }));
  return tiles;
}

it.each([".pack-pulls", ".pack-summary"])("steps through %s", (listClass) => {
  const tiles = pulls(listClass, 9);
  const { seq, index } = buildSequence(tiles[3]);
  expect(seq.map((item) => item.el)).toEqual(tiles);
  expect(index).toBe(3);
});

it("shows no arrows for a card outside a list, or alone in it", () => {
  expect(buildSequence(pulls(".somewhere-else", 9)[3])).toBeNull();
  expect(buildSequence(pulls(".pack-pulls", 1)[0])).toBeNull();
});
