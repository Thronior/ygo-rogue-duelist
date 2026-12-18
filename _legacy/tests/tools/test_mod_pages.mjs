// Full-screen pages and duels for code mods (android/web/mod-pages.js, user 2026-12-11): page registration and drawing
// (redraws keep the page's data, a failing page is reported), and api.duel's options checked into a Free Duel setup.
// The duel itself runs in the browser check (mobile.js startSandbox / finishSandbox).
//   runtime/ai/node.exe tools/tests/test_mod_pages.mjs
import assert from "node:assert/strict";
const P = await import("../../android/web/mod-pages.js");

// ---- Pages ----
assert.throws(
  () => P.registerPage("m", { id: "bad id!", render() {} }),
  /needs an id/,
);
assert.throws(() => P.registerPage("m", { id: "hub" }), /render/);
let draws = 0,
  seen = [];
P.registerPage("m", {
  id: "hub",
  title: "Locals Gauntlet",
  music: "draft",
  render(root, page) {
    draws++;
    seen.push(page.data?.table);
    root.textContent = `Table ${page.data.table}`;
    if (page.data.table < 3) {
      page.data = { table: page.data.table + 1 };
      page.redraw();
    }
  },
});
assert.throws(() => P.openPage("m", "nope"), /no page "nope"/);
assert.throws(
  () => P.openPage("other", "hub"),
  /no page/,
  "a page belongs to its mod",
);
P.openPage("m", "hub", { table: 1 });
assert.equal(P.currentPage().music, "draft");
const root = { textContent: "" },
  toasts = [];
let shells = [];
const app = { querySelector: () => root };
const shell = (title, body, tools, cls) => shells.push({ title, body, cls });
assert.equal(
  P.drawPage({
    app,
    shell,
    esc: (s) => String(s),
    toast: (t) => toasts.push(t),
  }),
  true,
);
assert.deepEqual(
  seen,
  [1, 2, 3],
  "page.data set inside render is kept for the redraw",
);
assert.equal(root.textContent, "Table 3");
assert.equal(shells[0].title, "Locals Gauntlet");
assert.match(shells[0].body, /data-mod-page="m:hub"/);
assert.equal(shells[0].cls, "mod-page-screen");
P.registerPage("m", {
  id: "broken",
  render() {
    throw Error("oops");
  },
});
P.openPage("m", "broken");
P.drawPage({ app, shell, esc: (s) => s, toast: (t) => toasts.push(t) });
assert.match(
  toasts[0],
  /This mod page failed \(oops\)/,
  "a failing page is reported, the game goes on",
);
// After a duel the page is shown again and the mod sets its data from the result: the same page object.
const before = P.openPage("m", "hub", { table: 9 });
let pageCtx;
P.registerPage("m", {
  id: "res",
  render(r, page) {
    pageCtx = page;
    r.textContent = String(page.data?.last);
  },
});
P.openPage("m", "res", { last: "none" });
P.drawPage({ app, shell, esc: (s) => s, toast: () => {} });
const old = pageCtx;
P.openPage("m", "res");
P.drawPage({ app, shell, esc: (s) => s, toast: () => {} });
assert.equal(
  root.textContent,
  "none",
  "no data given: the page keeps its data",
);
old.data = { last: "you" };
old.redraw();
assert.equal(
  root.textContent,
  "you",
  "a context from before the duel still reaches the page",
);
assert.equal(P.openPage("m", "hub").data.table, 9);
void before;
P.closePage();
assert.equal(
  P.drawPage({ app, shell, esc: (s) => s, toast: () => {} }),
  false,
  "no page: the game goes to the main menu",
);

// ---- Duels ----
const has = (id) => [89631139, 46986414, 5405694, 40737112].includes(id),
  ctx = { has, characters: 10 };
const deck = [89631139, 46986414, 5405694];
const s = P.duelSetup(
  {
    you: { deck, lp: 4000, character: 3, relics: ["k"] },
    opponent: { deck: [40737112], extra: [], draw: 0 },
    first: "opponent",
    lua: "-- x",
  },
  ctx,
);
assert.deepEqual(s, {
  characters: [3, 1],
  decks: [
    { main: deck, extra: [] },
    { main: [40737112], extra: [] },
  ],
  relics: [["k"], []],
  allowed: ["k"],
  first: 1,
  lp: [4000, 8000],
  draw: [5, 0],
  extraPassives: "-- x",
});
assert.equal(
  P.duelSetup({ you: { deck }, opponent: { deck } }, ctx).first,
  undefined,
  'no "first": the coin toss decides',
);
for (const [opts, error] of [
  [{ you: { deck } }, /opponent is missing/],
  [{ you: { deck: [] }, opponent: { deck } }, /you.deck is empty/],
  [{ you: { deck: [1, 2] }, opponent: { deck } }, /the game has no card 1, 2/],
  [{ you: { deck }, opponent: { deck, lp: 0 } }, /lp must be/],
  [
    { you: { deck, character: 10 }, opponent: { deck } },
    /duelist index \(0 to 9\)/,
  ],
  [
    { you: { deck: Array(201).fill(89631139) }, opponent: { deck } },
    /at most 200/,
  ],
  [{ you: { deck, draw: 21 }, opponent: { deck } }, /draw must be/],
  [
    { you: { deck }, opponent: { deck }, lua: "x".repeat(200001) },
    /lua is at most/,
  ],
])
  assert.throws(() => P.duelSetup(opts, ctx), error);
assert.deepEqual(P.duelResult(0, 7), { winner: "you", turns: 7, left: false });
assert.equal(P.duelResult(1, 3).winner, "opponent");
assert.equal(P.duelResult(2, 3).winner, "draw");
assert.deepEqual(P.duelResult(null, 0, { left: true }), {
  winner: null,
  turns: 0,
  left: true,
});
console.log(
  "PASS mod pages: pages register, draw in the game frame and keep their data across redraws; api.duel options checked (decks, LP, duelists, first, Lua) and results named",
);
