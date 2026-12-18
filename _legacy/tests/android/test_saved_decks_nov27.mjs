// Saved decks within a run (user, 2026-11-27): deck-slots.js turns a deck into [pool index, card id] pairs and back,
// finding a moved card by its id, marks the slot that matches the deck, and the Tag deck screen saves to the host, asks
// before saving over a slot, and loads a slot (unlocking first when locked in).
import assert from "node:assert/strict";
Object.assign(globalThis, {
  window: globalThis,
  Audio: class {},
  addEventListener() {},
  innerHeight: 800,
  document: {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  },
  location: { search: "" },
  localStorage: {
    getItem() {
      return null;
    },
    setItem() {},
    removeItem() {},
  },
});
const {
  deckSlots,
  slotFromDeck,
  deckFromSlot,
  sameDeck,
  withSlot,
  deckSlotsMarkup,
  saveOverMarkup,
} = await import("./web/deck-slots.js");
const { TagUI } = await import("./web/tag-ui.js");

const pool = [10, 20, 20, 30, 40];
assert.deepEqual(slotFromDeck(pool, [0, 2, 4]), [
  [0, 10],
  [2, 20],
  [4, 40],
]);
assert.deepEqual(
  deckFromSlot(pool, [
    [0, 10],
    [2, 20],
    [4, 40],
  ]),
  [0, 2, 4],
  "the saved copies load",
);
assert.deepEqual(
  deckFromSlot(
    [20, 10, 20, 40],
    [
      [0, 10],
      [2, 20],
      [4, 40],
    ],
  ).sort(),
  [1, 2, 3],
  "moved cards are found by id (Tag trade renumbering)",
);
assert.deepEqual(
  deckFromSlot(pool, [
    [1, 20],
    [1, 20],
  ]),
  [1, 2],
  "two copies use two different indices",
);
assert.deepEqual(
  deckFromSlot(pool, [[0, 99]]),
  [],
  "a card no longer there is skipped",
);
assert.ok(
  sameDeck(
    pool,
    [
      [0, 10],
      [2, 20],
    ],
    [2, 0],
  ),
);
assert.ok(!sameDeck(pool, [[0, 10]], [0, 1]));
assert.ok(!sameDeck(pool, null, []));
assert.deepEqual(deckSlots({ deck_slots: [[[0, 10]], [], "x"] }), [
  [[0, 10]],
  null,
  null,
]);
assert.deepEqual(deckSlots({}), [null, null, null]);
assert.deepEqual(
  withSlot({ deck_slots: [null, [[0, 10]], null] }, 2, [[1, 20]]),
  [null, [[0, 10]], [[1, 20]]],
);

const lookup = (id) => ({ id, data: { type: id === 40 ? 64 : 1 } }),
  btn = (l, n, a = "") => `<button data-x="${n}" ${a}>${l}</button>`;
const html = deckSlotsMarkup({
  run: {
    pool,
    deck_slots: [
      [
        [0, 10],
        [4, 40],
      ],
      null,
      [[1, 20]],
    ],
  },
  pool,
  selected: [1],
  lookup,
  image: (id) => `${id}.jpg`,
  action: btn,
});
assert.match(
  html,
  /Deck 1<\/b><span class="deck-slot-counts"><span>1 main<\/span> · <span>1 Extra<\/span>/,
);
assert.match(html, /10\.jpg/, "the cover is the first Main Deck card");
assert.match(
  html,
  /Deck 3<\/b><span class="deck-slot-tag">Same as now<\/span>/,
);
assert.equal(
  (html.match(/deck-slot-load/g) || []).length,
  1,
  "no Load on empty slots or the one already in use",
);
assert.match(html, /Empty slot/);
assert.doesNotMatch(
  deckSlotsMarkup({
    run: { pool },
    pool,
    selected: [],
    lookup,
    image: String,
    action: btn,
  }),
  /data-x="deck-slot-save" data-slot="0" >/,
  "Save is off for an empty deck",
);
assert.match(
  saveOverMarkup(1, btn),
  /Deck 2 will be replaced.*data-x="deck-slot-overwrite" data-slot="1"/,
);

// Tag deck screen.
const sent = [],
  dialogs = [],
  toasts = [];
let edited = null,
  unlocked = false;
const root = {
  style: { setProperty() {} },
  addEventListener() {},
  querySelector() {
    return null;
  },
  querySelectorAll() {
    return [];
  },
};
TagUI.prototype.render = () => {};
const ui = new TagUI({
  root,
  content: { characters: [{ name: "Yugi" }] },
  profile: { unlocked: [0] },
  image: (id) => `${id}.jpg`,
  dialog: (t, h) => dialogs.push(t),
});
ui.error = () => {};
ui.toast = (t) => toasts.push(t);
ui.cardById = lookup;
ui.session = {
  connected: true,
  request: async (action, value) => {
    sent.push([action, value]);
    if (action === "unready") ui.view.ready[0] = false;
  },
};
ui.editDeck = (s) => {
  edited = s;
  ui.view.run.selected = s;
};
ui.unlockForEdit = async () => {
  unlocked = true;
  await ui.session.request("unready");
};
ui.view = {
  seat: 0,
  phase: "draft",
  ready: [true, false],
  run: { character: 0, pool, selected: [0, 1] },
};
const act = (a, slot) =>
  ui.action(a, { dataset: { slot: String(slot) }, closest: () => null });
await act("deck-slot-save", 0);
assert.deepEqual(sent.at(-1), [
  "deck-slots",
  [
    [
      [0, 10],
      [1, 20],
    ],
    null,
    null,
  ],
]);
assert.equal(toasts.at(-1), "Deck 1 saved.");
assert.deepEqual(ui.view.run.deck_slots[0], [
  [0, 10],
  [1, 20],
]);
const count = sent.length;
await act("deck-slot-save", 0);
assert.equal(sent.length, count, "a full slot asks first");
assert.equal(dialogs.at(-1), "Save over Deck 1?");
ui.view.run.selected = [3];
await act("deck-slot-overwrite", 0);
assert.deepEqual(sent.at(-1), ["deck-slots", [[[3, 30]], null, null]]);
ui.view.run.selected = [0];
await act("deck-slot-load", 0);
assert.deepEqual(edited, [3]);
assert.ok(unlocked, "locked in: unlocks before loading");
assert.equal(toasts.at(-1), "Deck 1 loaded.");
ui.view.phase = "duel";
edited = null;
await act("deck-slot-load", 0);
assert.equal(edited, null, "no loading during a duel");
console.log(
  "PASS saved decks: pairs and back, moved cards found by id, Same as now, window markup, Tag save / save over / load",
);
