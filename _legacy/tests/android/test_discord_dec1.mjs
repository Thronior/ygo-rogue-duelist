// Discord reports, 2026-12-01 (after v0.2.51). Run from the repo root: runtime\ai\node.exe android\test_discord_dec1.mjs
// 1. Activatable/chainable cards lost their outline (yellow became transparent in v0.2.51): white rim + blue glow.
// 2. Main-menu card frames were transparent. 3. Collection-pane copy pips were invisible (their "off" ring).
// 4. Tag: the team's coins on an ordinary opponent pick. 5. Android native audio: voice cap, seek-then-start, silent mode.
// 6. Split deck editor: fold the Extra Deck pane (per device, Deck side 3+ columns). 7. Reckless Spear in deck stats.
// 8. Free Duels My decks: delete a saved deck. 9. itch.io app: boot scripts without top-level await.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8");
const store = new Map();
// Enough page for the modules' import-time listeners.
globalThis.document ??= {
  addEventListener() {},
  removeEventListener() {},
  hidden: false,
  querySelector: () => null,
  querySelectorAll: () => [],
  documentElement: {
    dataset: {},
    style: { getPropertyValue: () => "" },
    hasAttribute: () => false,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  },
};
globalThis.window ??= globalThis;
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const css = read("android/web/mobile.css").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = (sel) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].trim() === sel)
    .map((m) => m[2]);
const last = (sel) => {
  const r = rules(sel);
  assert.ok(r.length, "no rule " + sel);
  return r.at(-1);
};

// 1. Activation outline: every reaction-available rule has a visible border/outline and a glow.
for (const sel of [
  ".zone.reaction-available,.zone.pile.reaction-available,.reaction-orb.reaction-available",
  ".hand button.reaction-available",
  ".zone[data-fx-power].reaction-available",
  ":root[data-duel-theme] .duel .zone.reaction-available",
]) {
  const body = last(sel);
  assert.doesNotMatch(body, /transparent|box-shadow:none/, sel);
  assert.match(body, /var\(--ui-accent(-rgb)?\)/, sel);
}
// 2. Menu card frame.
assert.match(
  last(".menu-card").length
    ? rules(".menu-card").find((b) => b.includes("border:9px")) || ""
    : "",
  /border:9px solid #aa9b60/,
);
assert.match(last(".menu-card h3"), /border:2px ridge #ae9661/);
// 3. Off pips are drawn.
assert.doesNotMatch(last(".stack-pips i"), /transparent/);
// 4. Tag coins outside the boss pick.
assert.match(
  last(".page.tag-page:not(.boss) .tag-draft-controls .tag-boss-coins"),
  /display:inline/,
);
assert.match(
  read("android/web/tag-ui.js"),
  /const coinsLine=`<span class="tag-boss-coins">/,
);

// 5. Native audio was removed again (user, 2026-12-01: "sound is completely broken on mobile now, just revert it"): the
// app plays sound through the WebView like before v0.2.51, and Settings › Sound › Mute all sounds keeps other apps playing.
assert.ok(
  !fs.existsSync(root + "android/src/com/shadowrun/game/NativeAudio.java") &&
    !fs.existsSync(root + "android/web/native-audio.js"),
  "native audio removed",
);

// 6. Extra Deck fold.
const search = await import("./web/card-search.js");
assert.match(search.splitStyle(10), /data-split-deck="5"/);
assert.match(search.splitStyle(4), /data-split-deck="2"/);
const isExtra = (i) => i >= 100,
  markup = () =>
    search.splitDeckMarkup(
      [1, 2, 100],
      [3, 101],
      (i) => `<button>${i}</button>`,
      false,
      null,
      null,
      isExtra,
    );
assert.match(
  markup(),
  /data-extra-toggle aria-expanded="true" aria-label="Hide Extra Deck">Hide</,
);
assert.doesNotMatch(markup(), /extra-hidden/);
search.setExtraPaneHidden(true);
assert.equal(search.extraPaneHidden(), true);
assert.match(markup(), /deck-split-side extra-hidden/);
assert.match(markup(), /aria-label="Show Extra Deck">Show</);
search.setExtraPaneHidden(false);
assert.match(
  css,
  /\.deck-split\[data-split-deck="2"\] \.deck-extra-toggle\{display:none\}/,
);

// 7. Reckless Spear.
const { deckStats } = await import("./web/feedback-ui.js");
const meta = JSON.parse(read("android/web/content.json").replace(/^ï»¿/, ""));
const monster = meta.cards.find((c) => c.name === "Dark Magician");
const run = (artifacts) => ({
  artifacts,
  curses: [],
  pool: [monster.id],
  card_mods: {},
  challenge_level: 0,
  round: 0,
});
const [base] = deckStats(monster, run([]), 0, meta.artifactInfo),
  [spear] = deckStats(
    monster,
    run(["cursed_reckless_spear"]),
    0,
    meta.artifactInfo,
  );
assert.equal(base - spear, 700, "Reckless Spear: -700 ATK in the deck editor");

// 8. My decks delete.
// The editor module pulls in the sound modules, so its two storage functions are taken from the source and run here.
const editorSource = read("android/web/cpu-deck-editor.js"),
  grab = (name) =>
    editorSource
      .match(new RegExp("^export function " + name + ".*$", "m"))[0]
      .replace(/^export /, "");
const { deleteSavedCPUDeck, loadSavedCPUDecks } = new Function(
  "const KEY='cpu-deck-suggestions-v1';" +
    grab("loadSavedCPUDecks") +
    grab("deleteSavedCPUDeck") +
    "return {deleteSavedCPUDeck,loadSavedCPUDecks}",
)();
store.set(
  "cpu-deck-suggestions-v1",
  JSON.stringify({
    "custom:1": { title: "A", deck: { main: [1], extra: [] } },
    "custom:2": { title: "B", deck: { main: [], extra: [] } },
  }),
);
assert.equal(deleteSavedCPUDeck("custom:1"), true);
assert.deepEqual(Object.keys(loadSavedCPUDecks()), ["custom:2"]);
assert.equal(deleteSavedCPUDeck("custom:9"), false);
const viewer = read("android/web/cpu-viewer.js");
assert.match(viewer, /data-cpu="delete-own"/);
assert.match(viewer, /action==='delete-own'/);
assert.match(viewer, /Delete "\$\{o\.title\}"\? This can't be undone\./);

// 9. No top-level await in the web boot scripts: every await sits inside the async wrapper.
for (const p of ["tools/pwa/bundle-boot.js", "tools/pwa/web-boot.js"]) {
  const text = read(p).replace(/\r/g, ""),
    start = text.indexOf("(async()=>{");
  assert.ok(start > 0, p);
  const before = text
    .slice(0, start)
    .replace(/async function[\s\S]*?\n\}\n/g, "")
    .replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(
    before.replace(/=>\s*\{[\s\S]*?\}\)/g, ""),
    /(^|[^.\w])await\s/m,
    p + ": top-level await before the wrapper",
  );
  assert.match(text.trimEnd(), /\}\)\(\);$/, p);
}
console.log("test_discord_dec1: all passed");
