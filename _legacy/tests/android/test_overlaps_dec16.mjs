// Discord Dec 16 (after 0.2.63): three overlaps.
//  1. The ★ All menu in the split deck view was drawn under the card stars (sort row z-index 2, card marks 5).
//  2. The shop pack ★ count sat on top of the pack price (both top left).
//  3. On phones the 6+ relic shop row could not be swiped sideways: shop items only allowed vertical panning.
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs
  .readFileSync(new URL("./web/mobile.css", import.meta.url), "utf8")
  .replace(/\r/g, "");
const rule = (selector) => {
  const i = css.indexOf(selector + "{");
  assert.ok(i >= 0, "missing rule " + selector);
  return css.slice(i, css.indexOf("}", i));
};
const z = (body) => Number(/z-index:(\d+)/.exec(body)?.[1]);

const row = rule("#app .deck-rework .deck-sort-row.split"),
  mark = rule(".cardbtn .card-mark"),
  top = rule("#app .page.deck-rework>header");
assert.ok(z(row) > z(mark), "sort row (★ All menu) above the card stars");
assert.ok(z(row) < z(top), "top bar menus stay above the sort row");

const stars = rule(".shop-pack-stars");
assert.match(stars, /bottom:/, "pack ★ count at the bottom");
assert.doesNotMatch(stars, /top:4px;left:4px/, "not on the price corner");

const swipe = rule(
  " .shop-compact .shop-layout>aside>.relics:has(>.shop-product:nth-child(6))>.shop-product",
);
assert.match(
  swipe,
  /touch-action:pan-x pan-y/,
  "relic tiles in the swipe row allow sideways panning",
);
assert.match(
  rule("[data-shop-item]"),
  /touch-action:pan-y/,
  "other shop items keep vertical-only panning",
);

console.log("test_overlaps_dec16: all passed");
