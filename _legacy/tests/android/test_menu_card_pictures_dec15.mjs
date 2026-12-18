// The title carousel uses the supplied Monster, Spell and Trap frames, with accessible labels in the effect boxes.
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (name) => fs.readFileSync(new URL(name, import.meta.url), "utf8");
const mobile = read("./web/mobile.js"),
  css = read("./web/mobile.css");
const start = mobile.indexOf("${menu.map((m,i)=>");
const end = mobile.indexOf('</div><div class="title-meta"', start);
assert.ok(start >= 0 && end > start, "found the main menu carousel");
const menu = [
  ["New Run", 71625222, "effect", "Old description", "characters"],
  ["Gallery", 75500286, "spell", "Old description", "gallery"],
  ["Continue", 30834988, "trap", "Old description", "continue"],
];
const translate = (label) =>
  ({ "New Run": "Nouvelle partie", Gallery: "Galerie", Continue: "Continuer" })[
    label
  ];
const render = new Function(
  "menu",
  "menuIndex",
  "esc",
  "tr",
  "return `" + mobile.slice(start, end) + "`",
);
const html = render(menu, 0, (s) => s, translate);
for (const [title, , type] of menu) {
  assert.match(html, new RegExp(`class="menu-card menu-frame ${type}"`));
  assert.ok(html.includes(`<h3>${translate(title)}</h3>`));
}
assert.ok(
  html.includes("assets/Meerkat.png") &&
    html.includes("assets/menu/30834988.jpg"),
);
assert.doesNotMatch(html, /<p>|Old description/);
assert.ok(
  html.includes('<span class="menu-frame-skin" aria-hidden="true"></span>'),
);
assert.match(css, /\.menu-frame-skin\s*\{[^}]*filter:drop-shadow\(/);
assert.match(
  css,
  /\.menu-frame-skin::before\s*\{[^}]*background:var\(--menu-frame\)[^}]*clip-path:inset\(/,
);
for (const frame of ["monster", "spell", "trap"]) {
  const image = fs.readFileSync(
    new URL(`../assets/menu/frame-${frame}.webp`, import.meta.url),
  );
  assert.equal(image.toString("ascii", 8, 12), "WEBP");
  assert.ok(css.includes(`assets/menu/frame-${frame}.webp`));
}
console.log("PASS translated menu titles, frame assets, art and blue glow");
