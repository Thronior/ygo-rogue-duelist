// Discord Dec 15 (Ago, #feedback): Stack Duplicate Cards "can it be enabled by default or saved in settings?"; the user:
// "it is saved in settings, yes i should probably turn it on by default". A player who never touched the switch now sees
// stacks; one who turned it off (settings.json false, or the old browser value '0') keeps every copy on its own tile.
//   runtime/ai/node.exe android/test_deck_stacks_default_dec15c.mjs
import assert from "node:assert/strict";
globalThis.localStorage = {
  store: {},
  getItem(k) {
    return this.store[k] ?? null;
  },
  setItem(k, v) {
    this.store[k] = String(v);
  },
  removeItem(k) {
    delete this.store[k];
  },
};
const { stacksOn, setStacks, bindStackSettings } =
  await import("./web/deck-stacks.js");
let settings = {},
  saves = 0;
bindStackSettings(
  () => settings,
  () => saves++,
);
assert.equal(stacksOn(), true, "on for a new player");
assert.equal(saves, 0, "the default is not written into settings.json");
assert.equal(settings.deckStacks, undefined);
setStacks(false);
assert.equal(settings.deckStacks, false);
assert.equal(stacksOn(), false, "switching it off is kept");
settings = {};
localStorage.store = { "ygo-deck-stacks": "0" };
assert.equal(
  stacksOn(),
  false,
  'the old browser value "off" is still honoured',
);
settings = { deckStacks: false };
localStorage.store = {};
assert.equal(stacksOn(), false, "settings.json off wins");
settings = {};
localStorage.store = { "ygo-deck-stacks": "1" };
saves = 0;
assert.equal(stacksOn(), true);
assert.equal(
  settings.deckStacks,
  true,
  'the old "on" is still copied over once',
);
assert.equal(saves, 1);
console.log("test_deck_stacks_default_dec15c: ok");
