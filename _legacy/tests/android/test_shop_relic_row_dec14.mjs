// Shop relics on phones (Discord, Dec 14: "if you get 3 extra relics offered in the shop, on mobile it
// becomes nearly impossible to select them"). With 6+ relic offers the portrait shop used to wrap them into
// two short rows whose lock and banish buttons covered the art. They now stay one full-height row that
// scrolls sideways by touch, wheel or controller focus. Up to 5 offers keep the old layout.
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs
  .readFileSync(new URL("./web/mobile.css", import.meta.url), "utf8")
  .replace(/\r\n/g, "\n");
const portraitStart = css.indexOf(
  "/* Extra inventory uses equal rows; it must not collapse the explicit first row. */",
);
assert.ok(portraitStart > 0, "the compact shop inventory block is still there");
const block = css.slice(portraitStart, css.indexOf("\n}\n", portraitStart) + 2);
assert.match(
  block,
  /@media\(orientation:portrait\)\{/,
  "the rule lives in the portrait block",
);

const row = block.match(
  /\.shop-compact \.shop-layout>aside>\.relics:has\(>\.shop-product:nth-child\(6\)\)\{([^}]*)\}/,
);
assert.ok(row, "6+ relic offers get their own rule");
const rule = row[1];
for (const part of [
  "grid-auto-flow:column",
  "grid-template-columns:none",
  "grid-template-rows:minmax(0,1fr)",
  "overflow-x:auto",
  "overflow-y:hidden",
  "touch-action:pan-x pan-y",
])
  assert.ok(rule.includes(part), `the relic row has ${part}`);
assert.match(
  rule,
  /grid-auto-columns:calc\(\(100% - 16px\)\/4\.4\)/,
  "about 4.4 tiles show, so the cut-off one hints at the swipe",
);
assert.ok(!/touch-action:none/.test(rule), "nothing blocks touch panning");
assert.match(
  block,
  /\.relics:has\(>\.shop-product:nth-child\(6\)\)>\.shop-product\{scroll-snap-align:start[;}]/,
  "tiles snap while swiping",
);

// The old 5-column rule still covers 4-5 offers, and comes first so the 6+ rule wins.
const five = block.indexOf(
  ".relics:has(>.shop-product:nth-child(4)){grid-template-columns:repeat(5,minmax(0,1fr))}",
);
assert.ok(
  five > 0 && five < block.indexOf("nth-child(6)){grid-auto-flow:column"),
  "4-5 offers keep the old row, before the 6+ rule",
);

console.log("PASS shop relic row on phones");
