// Run end screen "Add to saved decks" (user, Dec 14: "add an 'add to saved decks' button to the end screen of a run. If
// hit it gives a name entering prompt and save or cancel. Once saved the deck shows up in the custom decks in free duels
// and watch cpu duel"). The store is My decks (cpu-deck-editor.js); Watch CPU duel (cpu-viewer.js), Free Duels and its
// tournament own-deck picker (sandbox-setup.js) read it. A modded run's deck stays with its mods. Also the mobile.js
// wiring, the CSS and the 10 languages.
// Run from the repo root: runtime\ai\node.exe android\test_run_deck_save_dec14.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const el = () => ({
  style: {},
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  setAttribute() {},
  addEventListener() {},
  removeEventListener() {},
  appendChild() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  dataset: {},
});
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.document ??= {
  createElement: el,
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  body: el(),
  documentElement: el(),
};
globalThis.Audio ??= class {
  play() {
    return Promise.resolve();
  }
  pause() {}
};
globalThis.Image ??= class {};
globalThis.navigator ??= {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const store = new Map();
globalThis.localStorage ??= {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const E = await import("./web/cpu-deck-editor.js"),
  { CPUViewer } = await import("./web/cpu-viewer.js"),
  { SandboxSetup } = await import("./web/sandbox-setup.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(text(p));
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};
for (const name of [
  "addSavedCPUDeck",
  "savedRunDeck",
  "setSavedDeckScope",
  "savedDeckVisible",
])
  ok(typeof E[name] === "function", "cpu-deck-editor.js exports " + name);

const content = {
  characters: { 1: { name: "Duelist 1", sprite: "1.png" } },
  cpuDecks: { 1: [{ label: "Tier 1", main: [1] }] },
  cards: [
    { id: 5, data: { type: 1 } },
    { id: 6, data: { type: 2 } },
    { id: 7, data: { type: 65 } },
  ],
};
const viewer = Object.assign(Object.create(CPUViewer.prototype), {
  content,
  ids: [1],
});
const sandbox = Object.assign(Object.create(SandboxSetup.prototype), {
  content,
  ids: [1],
});
const deck = { main: [5, 6, 6], extra: [7] },
  run = "1765700000:4";

// --- Vanilla: the saved deck joins My decks in Watch CPU duel, Free Duels and the tournament picker ----------------------
E.setSavedDeckScope("");
ok(E.savedRunDeck(run, deck) === null, "nothing saved yet");
const key = E.addSavedCPUDeck("  Yugi   14 Dec 2026 ", deck, run);
ok(key.startsWith("custom:"), "saved as a custom deck");
const raw = JSON.parse(store.get("cpu-deck-suggestions-v1"));
ok(
  raw[key].title === "Yugi 14 Dec 2026" &&
    raw[key].run === run &&
    !("scope" in raw[key]),
  "title tidied, run kept, no scope in vanilla",
);
assert.deepEqual(raw[key].deck, deck);
checks++;
for (const [where, list] of [
  ["Watch CPU duel", viewer.ownDeckList()],
  ["Free Duels", sandbox.ownDeckList()],
  ["tournament picker", sandbox.tournamentOwnDecks()],
]) {
  const o = list.find((x) => x.key === key);
  ok(
    o &&
      o.title === "Yugi 14 Dec 2026" &&
      o.label === "Custom deck" &&
      o.character === null &&
      o.deck.main.length === 3,
    where + " lists the saved run deck",
  );
}
ok(
  sandbox.tournamentOwnDecks().find((x) => x.key === key).picture ===
    "cards/5.jpg",
  "the tournament picker pictures its first monster",
);
ok(
  E.savedRunDeck(run, deck) === key,
  "the same run deck counts as saved (the button shows Saved)",
);
ok(
  E.savedRunDeck(run, { main: [5, 6], extra: [7] }) === null,
  "a different deck from the same run (Endless) is not",
);
ok(E.savedRunDeck("other:1", deck) === null, "another run is not");
const second = E.addSavedCPUDeck("", deck, null);
ok(
  second !== key &&
    JSON.parse(store.get("cpu-deck-suggestions-v1"))[second].title ===
      "Custom deck",
  "an empty name falls back; keys never collide",
);
E.deleteSavedCPUDeck(second);

// --- Modded: the deck stays with its set of mods -------------------------------------------------------------------------
E.setSavedDeckScope("mods:alpha+beta");
const modded = E.addSavedCPUDeck(
  "Modded deck",
  { main: [900000001], extra: [] },
  "1:2",
);
ok(
  JSON.parse(store.get("cpu-deck-suggestions-v1"))[modded].scope ===
    "mods:alpha+beta",
  "a modded run deck is marked with its mods",
);
ok(
  viewer.ownDeckList().some((x) => x.key === modded) &&
    viewer.ownDeckList().some((x) => x.key === key),
  "with those mods on: the modded deck and the vanilla one",
);
E.setSavedDeckScope("");
ok(
  !viewer.ownDeckList().some((x) => x.key === modded) &&
    !sandbox.tournamentOwnDecks().some((x) => x.key === modded),
  "vanilla never lists it",
);
ok(
  E.savedRunDeck("1:2", { main: [900000001], extra: [] }) === null,
  "nor counts it as saved",
);
E.setSavedDeckScope("mods:other");
ok(
  !viewer.ownDeckList().some((x) => x.key === modded),
  "another set of mods does not list it",
);
// The deck editor keeps the mark when it saves the deck again, and still lists only visible custom decks.
E.setSavedDeckScope("mods:alpha+beta");
const editor = {
  saved: E.loadSavedCPUDecks(),
  row: { key: modded, title: "Renamed", original: { main: [], extra: [] } },
  deck: { main: [900000001, 900000001], extra: [] },
};
E.CPUDeckEditor.prototype.save.call(editor);
const after = JSON.parse(store.get("cpu-deck-suggestions-v1"))[modded];
ok(
  after.scope === "mods:alpha+beta" &&
    after.title === "Renamed" &&
    after.deck.main.length === 2,
  "an edit keeps the mods mark",
);
E.setSavedDeckScope("");
const editorSource = text("android/web/cpu-deck-editor.js");
ok(
  /key\.startsWith\('custom:'\)&&savedDeckVisible\(v\)\)this\.rows\.push/.test(
    editorSource,
  ),
  "the deck editor lists only visible custom decks",
);

// --- mobile.js: the button, the name window and the save ----------------------------------------------------------------
const mobile = text("android/web/mobile.js");
const ending = mobile.slice(
  mobile.indexOf("function renderEnding()"),
  mobile.indexOf("\n", mobile.indexOf("function renderEnding()")),
);
ok(
  ending.includes("runCardShare(runDeckSaveButton(r))"),
  "the run end screen (win or loss) has the button in its share row",
);
ok(
  /runCardShare=\(extra=''\)=>/.test(mobile) &&
    mobile.includes("${runCardDeckButton()}${extra}"),
  "the share row takes the extra button; past run cards do not get it",
);
ok(
  mobile.includes("if(a==='save-run-deck'){askRunDeckName();return}"),
  "the button opens the name window",
);
const helper = mobile.slice(
  mobile.indexOf("function runSavedDeck("),
  mobile.indexOf("\nfunction mountEndingCard("),
);
// 9f920c75 (Dec 15): one Extra Deck rule everywhere (isExtraDeckCard: Fusion, Synchro, Xyz and Link) instead of the Fusion type bit.
ok(
  helper.includes("!isRandomId(id)&&card(id)") &&
    helper.includes("isExtraDeckCard(card(id))"),
  "randomized and unknown cards stay out; Extra Deck monsters go to the Extra Deck",
);
ok(
  helper.includes('<form method="dialog">') &&
    helper.includes("data-no>Cancel</button>") &&
    helper.includes("data-yes>Save</button>"),
  "name window: Save and Cancel; Enter submits the form",
);
ok(
  helper.includes("d.showModal();input.focus();input.select()"),
  "focus moves into the name field (Escape closes a modal dialog)",
);
ok(
  helper.includes("character().name") && helper.includes("toLocaleDateString"),
  "the default name is the duelist and the date",
);
ok(
  helper.includes("if(!savedRunDeck(run,deck))addSavedCPUDeck(") &&
    helper.includes("b.disabled=true") &&
    helper.includes("'Saved'"),
  "saving twice is not possible: the button turns to Saved",
);
ok(
  helper.includes("'Saved to My decks.'") &&
    helper.includes("'Storage is full or unavailable.'"),
  "a short confirmation, and a message when storage fails",
);
ok(
  mobile.includes(
    ".run-card-copy:not(.run-save-deck)').forEach(b=>b.disabled=false)",
  ),
  "drawing the run card does not re-enable a Saved button",
);
ok(
  /setSavedDeckScope\(\(\(\)=>\{const info=modsInfo\(\);return info\.active\?'mods:'/.test(
    mobile,
  ),
  "the mod scope comes from the mods that are on",
);

// --- CSS: its own full row, no gold ------------------------------------------------------------------------------------
const css = text("android/web/mobile.css");
const rule = css.slice(
  css.indexOf(".run-card-share .run-card-copy.run-save-deck"),
  css.indexOf(
    "\n",
    css.indexOf(".run-card-share .run-card-copy.run-save-deck"),
  ),
);
ok(
  rule.includes("flex:1 1 100%") &&
    rule.includes("#bcdff6") &&
    !/#(ffd|ffe|f5c|d4a|c9a|gold)/i.test(rule),
  "its own row, pastel blue note text",
);

// --- Every language ----------------------------------------------------------------------------------------------------
const terms = [
  "Add to saved decks",
  "It joins My decks in Free Duels and Watch CPU duel.",
  "1 randomized card is left out.",
  "{0} randomized cards are left out.",
  "Saved to My decks.",
  "Deck name",
  "Saved",
  "Save",
  "Cancel",
  "Storage is full or unavailable.",
];
const catalog = new Set(json("data/i18n/catalog.json").map((r) => r.en));
for (const t of terms.slice(0, 5)) ok(catalog.has(t), "catalog: " + t);
for (const lang of [
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "ja",
  "ko",
  "zh",
  "zh-tw",
  "ar",
]) {
  const ui = json(`data/i18n/ui/${lang}.json`),
    bundle = text(`android/web/i18n/${lang}.json`);
  for (const t of terms) {
    ok(typeof ui[t] === "string" && ui[t] && ui[t] !== t, `${lang}: ${t}`);
    ok(bundle.includes(JSON.stringify(t)), `${lang} bundle: ${t}`);
  }
  ok(
    ui["{0} randomized cards are left out."].includes("{0}"),
    lang + ": the count stays in the pattern",
  );
}
console.log(`run deck save: ${checks} checks passed`);
