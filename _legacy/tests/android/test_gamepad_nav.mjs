// Controller D-pad rules (2026-12-10): which control a direction leads to. Pure geometry, no page needed.
import assert from "node:assert/strict";
import { nearest, rowWrap, hiddenBy, outermost } from "./web/gamepad.js";
const rect = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
  x: left,
  y: top,
});
const item = (el, ...box) => ({ el, r: rect(...box) });

// A small Close button top right, a full-width drop-down under it, and Skip further down below Close.
// Down goes to the drop-down: it is straight below even though its centre is far to the left.
{
  const close = rect(807, 279, 68, 36),
    list = [
      item("select", 150, 390, 725, 40),
      item("skip", 757, 463, 60, 36),
      item("next", 823, 463, 60, 36),
    ];
  assert.equal(nearest(close, list, 0, 1), "select");
  assert.equal(
    nearest(list[0].r, list, 0, 1),
    "skip",
    "from the wide row, Down takes the nearest button under it",
  );
  assert.equal(
    nearest(list[1].r, [item("close", 807, 279, 68, 36), list[0]], 0, -1),
    "select",
  );
}
// A 4-wide card grid with a corner button far above its right edge.
{
  const cards = [];
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 4; col++)
      cards.push(
        item(`c${row}${col}`, 530 + col * 116, 240 + row * 166, 104, 151),
      );
  const menu = item("menu", 964, 12, 44, 44),
    all = [...cards, menu],
    at = (name) => all.find((x) => x.el === name).r,
    without = (name) => all.filter((x) => x.el !== name);
  assert.equal(nearest(at("c00"), without("c00"), 1, 0), "c01");
  assert.equal(nearest(at("c11"), without("c11"), 0, 1), "c21");
  assert.equal(nearest(at("c11"), without("c11"), 0, -1), "c01");
  assert.equal(nearest(at("c11"), without("c11"), -1, 0), "c10");
  // At the end of a row nothing lies to the right: no leap to the corner button far above.
  assert.equal(nearest(at("c03"), without("c03"), 1, 0), null);
  assert.equal(nearest(at("c13"), without("c13"), 1, 0), null);
  // Without the cone (the last resort, when nothing else is left) the corner button is found, so it is never out of reach.
  assert.equal(nearest(at("c03"), without("c03"), 1, 0, Infinity), "menu");
  assert.equal(
    nearest(at("c03"), without("c03"), 0, 1, Infinity),
    "c13",
    "even then only what lies in that direction",
  );
  // Up from the top row still reaches the corner button when it is above (within 45 degrees).
  assert.equal(nearest(at("c03"), without("c03"), 0, -1), "menu");
  assert.equal(
    nearest(at("c00"), without("c00"), 0, -1),
    null,
    "the corner button is far to the side of the first column",
  );
}
// Targets off to the side count only inside a 45 degree cone; ones that overlap the selection across the direction always count.
{
  const from = rect(100, 100, 40, 40);
  assert.equal(nearest(from, [item("diag", 200, 190, 40, 40)], 1, 0), "diag");
  assert.equal(nearest(from, [item("steep", 160, 300, 40, 40)], 1, 0), null);
  assert.equal(nearest(from, [item("behind", 20, 100, 40, 40)], 1, 0), null);
  assert.equal(
    nearest(
      from,
      [item("far", 600, 110, 40, 40), item("near", 200, 120, 40, 40)],
      1,
      0,
    ),
    "near",
  );
  // Of two targets in line, the closer one wins even if the further one is better centred.
  assert.equal(
    nearest(
      from,
      [item("centred", 400, 100, 40, 40), item("offset", 180, 125, 40, 40)],
      1,
      0,
    ),
    "offset",
  );
}
// Three starting packs fanned out, each mostly covering the one before: siblings are stepped through one by one.
{
  const packs = [
      item("p1", 693, 352, 90, 128),
      item("p2", 716, 354, 84, 126),
      item("p3", 740, 355, 78, 123),
    ],
    kin = packs.map((p) => ({ ...p, kin: true }));
  assert.equal(
    nearest(packs[0].r, packs.slice(1), 1, 0),
    null,
    "strangers lying over the selection are not next to it",
  );
  assert.equal(nearest(kin[0].r, kin.slice(1), 1, 0), "p2");
  assert.equal(nearest(kin[1].r, [kin[0], kin[2]], 1, 0), "p3");
  assert.equal(nearest(kin[2].r, kin.slice(0, 2), -1, 0), "p2");
}
// Reading order carries on between rows of siblings.
{
  const parent = {},
    other = {},
    row = ["a", "b", "c", "d"].map((name) => ({ name, parentElement: parent })),
    stray = { name: "x", parentElement: other };
  const list = [row[0], row[1], stray, row[2], row[3]];
  assert.equal(rowWrap(row[1], list, 1), row[2]);
  assert.equal(rowWrap(row[2], list, -1), row[1]);
  assert.equal(rowWrap(row[3], list, 1), null);
  assert.equal(rowWrap(row[0], list, -1), null);
  assert.equal(rowWrap(row[1], list, 0), null, "only Left and Right wrap");
  assert.equal(rowWrap(stray, list, 1), null);
}
// A card scrolled out of its list is hidden by that list; one that still shows a sliver is not.
{
  globalThis.document = { body: {}, documentElement: {} };
  globalThis.getComputedStyle = (el) => el.style;
  const page = {
    parentElement: document.body,
    style: { overflowX: "visible", overflowY: "visible" },
    box: rect(0, 0, 1024, 768),
  };
  const scroller = {
    parentElement: page,
    style: { overflowX: "hidden", overflowY: "auto" },
    box: rect(520, 230, 480, 480),
  };
  const grid = {
    parentElement: scroller,
    style: { overflowX: "visible", overflowY: "visible" },
  };
  const card = { parentElement: grid },
    loose = { parentElement: page },
    rectOf = (c) => c.box;
  assert.equal(
    hiddenBy(card, rect(530, 902, 104, 151), new Map(), rectOf),
    scroller,
  );
  assert.equal(
    hiddenBy(card, rect(530, 240, 104, 151), new Map(), rectOf),
    null,
  );
  assert.equal(
    hiddenBy(card, rect(530, 700, 104, 151), new Map(), rectOf),
    null,
    "a sliver still shows",
  );
  assert.equal(
    hiddenBy(card, rect(530, 709, 104, 151), new Map(), rectOf),
    scroller,
    "two pixels are not a sliver",
  );
  assert.equal(
    hiddenBy(loose, rect(10, 2000, 50, 50), new Map(), rectOf),
    null,
    "the page itself scrolls into view",
  );
}
// A relic inside an opponent's SHOP BOOST row is its own stop: Right from the row reaches it, Left returns, and the
// rows above and below still lead to the row first (player report, 2026-12-10: the relic could no longer be opened).
{
  const fake = (cls, parent = null) => ({
    cls,
    parentElement: parent,
    matches: (sel) => sel.split(",").some((s) => s.trim() === "." + cls),
  });
  const scope = fake("page"),
    row = fake("reward", scope),
    chip = fake("route-relic-chip", row),
    art = fake("product-art", scope),
    lock = fake("relic-lock", art);
  assert.deepEqual(
    outermost([row, chip, art, lock], scope).map((el) => el.cls),
    ["reward", "route-relic-chip", "product-art"],
    "the relic chip stays, a shop item is still one stop",
  );
  const boost = item("boost", 317, 404, 390, 50),
    relic = item("relic", 657, 404, 50, 50),
    pack = item("pack", 317, 460, 390, 50),
    start = item("start", 317, 578, 390, 40);
  const inside = (x) => ({ ...x, kin: true });
  assert.equal(
    nearest(boost.r, [inside(relic), pack, start], 1, 0),
    "relic",
    "Right from the row",
  );
  assert.equal(
    nearest(relic.r, [inside(boost), pack, start], -1, 0),
    "boost",
    "Left from the relic",
  );
  assert.equal(
    nearest(pack.r, [boost, relic, start], 0, -1),
    "boost",
    "Up from the row below goes to the row, not the relic",
  );
  assert.equal(
    nearest(boost.r, [inside(relic), pack, start], 0, 1),
    "pack",
    "Down from the row",
  );
  assert.equal(
    nearest(relic.r, [inside(boost), pack, start], 0, 1),
    "pack",
    "Down from the relic",
  );
}
console.log(
  "PASS controller D-pad: straight lines, wide rows, row ends, reading order, scrolled-out targets, a stop inside another",
);
