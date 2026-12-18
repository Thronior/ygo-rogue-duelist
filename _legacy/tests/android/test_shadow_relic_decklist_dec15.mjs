// Shadow relic screen (user, Dec 15): "when players check their deck from the shadow relic screen just show the decklist
// don't open the deck editor".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./web/mobile.js", import.meta.url), "utf8");
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

const screen = src.match(/function renderCursedRelics\(\)\{[^\n]*/)[0];
ok(
  screen.includes("${deckListIconButton(state.run)}"),
  "the shadow relic screen uses the decklist button",
);
ok(!screen.includes("deckIconButton("), "and no longer the deck editor button");
ok(
  /const deckListIconButton=r=>deckButtonLabel\(r\)\?`<button[^`]*data-do="run-deck-list"/.test(
    src,
  ),
  "the button opens the decklist",
);
ok(
  !/data-do="run-deck-list"[^`]*data-do="draft"/.test(
    src.match(/const deckListIconButton=[^\n]*/)[0],
  ),
  "it never asks for the editor",
);
ok(
  /if\(a==='run-deck-list'\)\{showRunDeckList\(state\.run\);return\}/.test(src),
  "the click shows the decklist",
);
ok(
  /\$\{deckIconButton\(r\)\}<button class="shop-next"/.test(src),
  "other screens still open the deck editor",
);

// The decklist itself: the run's chosen cards, sorted, Extra Deck apart; read-only cards that can be inspected.
const body =
  src.match(
    /function showRunDeckList\(r\)\{[\s\S]*?\n \}?dialog\('Your deck'[^\n]*\n/,
  )?.[0] ||
  src.match(
    /function showRunDeckList\(r\)\{[\s\S]*?dialog\('Your deck'[^\n]*/,
  )[0];
const cards = {
  1: { id: 1, name: "B", extra: false },
  2: { id: 2, name: "A", extra: false },
  3: { id: 3, name: "Fusion", extra: true },
};
let shown = null;
const run = new Function(
  "card",
  "frameLevelName",
  "isExtraDeckCard",
  "cardButton",
  "dialog",
  body + ";return showRunDeckList",
)(
  (id) => cards[id],
  (a, b) => a.name.localeCompare(b.name),
  (c) => c.extra,
  (id, attrs) => `[${id} ${attrs}]`,
  (title, html) => {
    shown = { title, html };
  },
);
run({ pool: [1, 2, 3, 1, 99], selected: [0, 1, 2, 3] });
ok(shown?.title === "Your deck", 'a "Your deck" window');
const [main, extra] = shown.html.split("<h3>Extra Deck</h3>");
ok(
  main.indexOf("[2 ") < main.indexOf("[1 ") &&
    (main.match(/\[1 /g) || []).length === 2,
  "every selected copy, sorted",
);
ok(
  extra && extra.includes('[3 data-inspect="3"]') && !main.includes("[3 "),
  "Extra Deck cards listed apart",
);
ok(
  !shown.html.includes("[99"),
  "cards in the pool but not in the deck are left out",
);
ok(!/data-do=|<input|<select/.test(shown.html), "nothing to edit");
console.log(`PASS shadow relic screen shows the decklist (${checks} checks)`);
