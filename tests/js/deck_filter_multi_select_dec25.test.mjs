// Several values per deck builder filter row (user, Dec 25: "Tap to select, tap again to deselect. Tap none to reset"):
// values in a row combine with OR, rows with AND, All clears a row, and an old single value still loads as a list of one.
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/deck_filter_multi_select_dec25.test.mjs
import { beforeEach, expect, it } from "vitest";

// Just enough of a page for deck-bar.js: its document listeners, and the grid window it builds when a box is tapped.
const listeners = {};
let openDialog = null;
function fakeDialog() {
  const own = {},
    options = [];
  const dialog = {
    className: "",
    addEventListener: (type, fn) => (own[type] = fn),
    showModal() {
      openDialog = dialog;
    },
    close() {
      openDialog = null;
      own.close?.();
    },
    remove() {},
    querySelector: () => null,
    querySelectorAll: () => options,
    set innerHTML(html) {
      for (const [, value, pressed] of html.matchAll(
        /data-value="([^"]*)" aria-pressed="(true|false)"/g,
      ))
        options.push({
          dataset: { value },
          pressed,
          setAttribute(name, next) {
            if (name === "aria-pressed") this.pressed = next;
          },
        });
    },
    // A tap on the option holding `value`.
    tap(value) {
      const option = options.find((o) => o.dataset.value === value);
      own.click({ target: { closest: () => option } });
    },
    pressed: () =>
      options.filter((o) => o.pressed === "true").map((o) => o.dataset.value),
  };
  return dialog;
}
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.CSS ??= { escape: (s) => s };
globalThis.document = {
  addEventListener: (type, fn) => (listeners[type] = fn),
  createElement: fakeDialog,
  body: { append() {} },
  querySelector: () => null,
  querySelectorAll: () => [],
};

const { searches, matchesSearch } =
  await import("../../android/web/src/cards/card-search.js");
const { deckBarHost, deckBarBoxes, deckQuickTypes, deckBarFiltered } =
  await import("../../android/web/src/deck/deck-bar.js");
const { filterValues, soleFilter, matchesDeckFilters } =
  await import("../../android/web/src/deck/deck-filters.js");

const KEY = "test-deck";
let renders = 0,
  tab = "All";
deckBarHost(KEY, {
  cards: () => [],
  render: () => renders++,
  tab: () => tab,
  setTab: (next) => (tab = next),
});
// A tap (or right-click) on a [data-deck-bar] button.
function press(kind, extra = {}, type = "click") {
  const button = {
    dataset: { deckBar: kind, deckBarKey: KEY, ...extra },
  };
  listeners[type]({
    target: { closest: () => button },
    detail: 1,
    preventDefault() {},
  });
}
const monster = (name, race, attribute, level = 4) => ({
  id: name,
  name,
  race,
  attribute,
  level,
  data: { type: 0x21 },
});
const SPELL = { id: "Pot", name: "Pot of Greed", data: { type: 2 } };

beforeEach(() => {
  delete searches[KEY];
  renders = 0;
  tab = "All";
});

it("taps add and remove values in a grid that stays open, and All clears the row", () => {
  press("race");
  const grid = openDialog;
  grid.tap("Dragon");
  grid.tap("Spellcaster");
  expect(searches[KEY].race).toEqual(["Dragon", "Spellcaster"]);
  expect(openDialog).toBe(grid);
  expect(grid.pressed()).toEqual(["Dragon", "Spellcaster"]);
  grid.tap("Dragon");
  expect(searches[KEY].race).toEqual(["Spellcaster"]);
  expect(grid.pressed()).toEqual(["Spellcaster"]);
  // The editor behind redraws once when the grid closes, not on every tap.
  expect(renders).toBe(0);
  grid.tap("");
  expect(openDialog).toBeNull();
  expect(searches[KEY].race).toBeUndefined();
  expect(renders).toBe(1);
});

it("matches any value in a row and every row", () => {
  searches[KEY] = {
    effects: [],
    race: ["Dragon", "Spellcaster"],
    attribute: ["DARK"],
  };
  expect(matchesSearch(monster("A", "Dragon", "DARK"), KEY)).toBe(true);
  expect(matchesSearch(monster("B", "Spellcaster", "DARK"), KEY)).toBe(true);
  expect(matchesSearch(monster("C", "Spellcaster", "LIGHT"), KEY)).toBe(false);
  expect(matchesSearch(monster("D", "Warrior", "DARK"), KEY)).toBe(false);
  searches[KEY] = { effects: [], level: ["1-4", "7"] };
  expect(matchesSearch(monster("E", "Fiend", "DARK", 3), KEY)).toBe(true);
  expect(matchesSearch(monster("F", "Fiend", "DARK", 7), KEY)).toBe(true);
  expect(matchesSearch(monster("G", "Fiend", "DARK", 6), KEY)).toBe(false);
});

it("reads an old single value (a card link, an older state) as a list of one", () => {
  searches[KEY] = { effects: [], race: "Dragon", frame: "monster" };
  expect(matchesSearch(monster("A", "Dragon", "DARK"), KEY)).toBe(true);
  expect(matchesSearch(monster("B", "Fiend", "DARK"), KEY)).toBe(false);
  expect(filterValues("Dragon")).toEqual(["Dragon"]);
  expect(filterValues(undefined)).toEqual([]);
  expect(soleFilter("fusion")).toBe("fusion");
  expect(soleFilter(["fusion", "ritual"])).toBe("");
  // Tapping a second Type keeps the old one.
  press("race");
  openDialog.tap("Fiend");
  expect(searches[KEY].race).toEqual(["Dragon", "Fiend"]);
  openDialog.close();
});

it("toggles the quick Monster / Spell / Trap buttons, and All clears them", () => {
  press("quick-frame", { frame: "monster" });
  press("quick-frame", { frame: "spell" });
  expect(searches[KEY].frame).toEqual(["monster", "spell"]);
  expect(deckQuickTypes(KEY)).toContain(
    'data-frame="spell" aria-pressed="true"',
  );
  expect(deckQuickTypes(KEY)).toContain('data-frame="" aria-pressed="false"');
  expect(matchesDeckFilters(SPELL, searches[KEY])).toBe(true);
  press("quick-frame", { frame: "monster" });
  expect(searches[KEY].frame).toEqual(["spell"]);
  press("quick-frame", { frame: "" });
  expect(searches[KEY].frame).toBeUndefined();
  expect(deckBarFiltered(KEY)).toBe(false);
});

it("starts from the editor's older type tab, and clears it", () => {
  tab = "Monster";
  press("quick-frame", { frame: "trap" });
  expect(searches[KEY].frame).toEqual(["monster", "trap"]);
  expect(tab).toBe("All");
});

it("shows how many values a box holds, and a right-click resets that box only", () => {
  searches[KEY] = { effects: [], race: ["Dragon", "Zombie"], letter: ["B"] };
  expect(deckBarBoxes(KEY)).toContain("<small data-no-i18n>2</small>");
  press("race", {}, "contextmenu");
  expect(searches[KEY].race).toBeUndefined();
  expect(searches[KEY].letter).toEqual(["B"]);
  expect(renders).toBe(1);
});
