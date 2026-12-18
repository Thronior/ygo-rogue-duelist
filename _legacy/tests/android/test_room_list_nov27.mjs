// Room list (user, 2026-11-27): a 3×3 grid with pages of 9, sorted by the ping each room had when this search first saw
// it, and signal bars instead of numbers: 3 green up to 60 ms, 2 yellow up to 150 ms, 1 red above, empty when unknown.
import assert from "node:assert/strict";
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const { RoomBrowser, signalLevel, signalBars, PAGE_SIZE } =
  await import("./web/room-list.js");
assert.equal(PAGE_SIZE, 9);
assert.deepEqual(
  [0, 60, 61, 150, 151, 400].map(signalLevel),
  [3, 3, 2, 2, 1, 1],
);
assert.equal(signalLevel(null), 0);
assert.equal(signalLevel(undefined), 0);
assert.match(signalBars(40), /room-signal-3/);
assert.equal((signalBars(100).match(/class="on"/g) || []).length, 2);
assert.equal((signalBars(null).match(/class="on"/g) || []).length, 0);
assert(!/\d+\s*ms/.test(signalBars(40)), "no ping number is shown");
const content = { characters: { 1: { name: "Seto Kaiba", sprite: "s.png" } } };
const rooms = Array.from({ length: 20 }, (_, i) => ({
  code: "R" + String(i).padStart(4, "A"),
  name: "Room " + i,
  character: 1,
  level: 0,
  ping: i === 5 ? null : 200 - i * 10,
}));
const b = new RoomBrowser();
assert.match(b.markup(content, "data-tag"), /Loading open rooms/);
b.update(rooms);
assert.deepEqual(
  b.rooms.slice(0, 3).map((r) => r.name),
  ["Room 19", "Room 18", "Room 17"],
  "lowest ping first",
);
assert.equal(b.rooms.at(-1).name, "Room 5", "unknown ping last");
let html = b.markup(content, "data-tag");
assert.equal(
  (html.match(/data-tag="join-listed"/g) || []).length,
  9,
  "nine rooms per page",
);
assert.match(html, /1 \/ 3/);
assert.match(html, /aria-label="Previous page" disabled/);
b.setPage(2);
html = b.markup(content, "data-tag");
assert.equal((html.match(/join-listed/g) || []).length, 2);
assert.match(html, /3 \/ 3/);
assert.match(html, /aria-label="Next page" disabled/);
b.setPage(9);
assert.equal(b.page, 2, "pages are clamped");
// A later refresh sends new estimates: the order keeps each room's first ping, and new rooms get theirs once.
b.update(
  rooms
    .map((r) => ({ ...r, ping: r.name === "Room 0" ? 1 : r.ping }))
    .concat({ code: "NEWRM", name: "New", character: 1, ping: 65 }),
);
assert.notEqual(
  b.rooms[0].name,
  "Room 0",
  "a room keeps the ping it was first seen with",
);
assert(b.rooms.some((r) => r.code === "NEWRM"));
b.update(rooms.slice(0, 4));
assert.equal(b.page, 0, "the page follows a shrinking list");
assert.doesNotMatch(
  b.markup(content, "data-tag"),
  /room-pages/,
  "one page has no pager",
);
b.reset();
b.update([]);
assert.match(b.markup(content, "data-tag"), /No open rooms right now/);
b.update(Error("down"));
assert.match(b.markup(content, "data-tag"), /not available right now/);
console.log("PASS room list: 3x3 pages, first-ping order, signal bars");
