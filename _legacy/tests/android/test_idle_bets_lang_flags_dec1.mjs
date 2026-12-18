// Shadow Betting language picker (user, 2026-12-01): flags only, on one line; names stay as hover title and aria-label.
import fs from "node:fs";
import assert from "node:assert/strict";
const js = fs.readFileSync(
    new URL("./web/idle-bets.js", import.meta.url),
    "utf8",
  ),
  css = fs.readFileSync(
    new URL("./web/idle-bets.css", import.meta.url),
    "utf8",
  );
assert.match(
  js,
  /class="db-link db-flag\$\{c===this\.languages\.current\(\)\?' on':''\}" data-lang="\$\{esc\(c\)\}" title="\$\{esc\(n\)\}" aria-label="\$\{esc\(n\)\}"><img src="assets\/i18n\/flags\/\$\{esc\(c\)\}\.svg"/,
  "a flag button per language, named for hover and screen readers",
);
assert.match(css, /\.db-links\.db-langs\{flex-wrap:nowrap;/, "one line");
assert.match(
  css,
  /\.db-langs \.db-link\.db-flag\{flex:1 1 0;min-width:0;/,
  "flags shrink to fit narrow screens instead of wrapping",
);
for (const c of ["en", "de", "es", "fr", "it", "pt", "ja", "ko", "zh"])
  assert(
    fs.existsSync(new URL(`./web/assets/i18n/flags/${c}.svg`, import.meta.url)),
    c + " flag",
  );
console.log(
  "PASS Shadow Betting language picker: one line of flags, names on hover, fits phones",
);
