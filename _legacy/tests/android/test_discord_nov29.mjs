// Discord fixes, 2026-11-29: Stack Duplicate Cards is saved in settings.json (it kept switching itself off after
// reloads on phones), and the end of a duel no longer waits up to 8 s for the finisher banner (GH-500).
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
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

// Before the setting exists, the old browser value is read and copied over once.
localStorage.setItem("ygo-deck-stacks", "1");
const settings = {};
let saves = 0;
bindStackSettings(
  () => settings,
  () => saves++,
);
assert.equal(stacksOn(), true, "the old browser value still counts");
assert.equal(settings.deckStacks, true, "and is copied into the settings");
assert.equal(saves, 1, "which are saved once");
// Browser storage cleared (what phones do): the saved setting keeps it on.
localStorage.removeItem("ygo-deck-stacks");
assert.equal(stacksOn(), true, "survives cleared browser storage");
setStacks(false);
assert.equal(settings.deckStacks, false, "switching it off is saved");
assert.equal(stacksOn(), false);

const storage = fs.readFileSync(
  new URL("../game/storage.py", import.meta.url),
  "utf8",
);
assert.ok(
  has(
    storage,
    "deckStacks=(p.get('deckStacks') if isinstance(p.get('deckStacks'),bool) else None)",
  ),
  "settings.json keeps it",
);
const mobile = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
assert.match(
  mobile,
  /bindStackSettings\(\(\)=>state\?\.settings,/,
  "the game binds it to its settings",
);
assert.match(
  mobile,
  /await capWait\(juice\.finisherDone\(\),4000\);/,
  "the finisher wait is capped at 4 s",
);
assert.doesNotMatch(mobile, /__endT/, "no timing probes left behind");
console.log(
  "PASS Discord Nov 29: stacks setting saved in settings.json, 4 s finisher cap",
);
