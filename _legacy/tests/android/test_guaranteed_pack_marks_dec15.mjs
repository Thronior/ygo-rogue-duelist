// Guaranteed Pack marks on the opponent select screen (Colonelwheel, Discord Dec 14: "I would love to see the packs I mark
// be marked here so I can tell which battle I should take on at a glance"; user, Dec 15: "add the marks there").
// Each opponent's GUARANTEED PACK row shows how many of your ★ cards that pack holds, with the pack window's own ★ count
// look (.pack-star-count), in solo (encounter-reveal.js encounterCard) and Tag (tag-ui.js).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
// encounter-reveal.js imports modules that read the page when they load.
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.document ??= {
  documentElement: {
    classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
    style: { setProperty() {} },
    dataset: {},
  },
  addEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
};
globalThis.matchMedia ??= () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
});
const { encounterCard } = await import("./web/encounter-reveal.js");
const { packStarCount } = await import("./web/card-marks.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, "");
const content = JSON.parse(read("android/web/content.json"));
let checks = 0;
const ok = (v, msg) => {
  assert.ok(v, msg);
  checks++;
};
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};

const [a, b] = content.packs.filter((p) => p.common?.length && p.rare?.length);
const onlyA = a.common.find(
  (id) => !b.common.includes(id) && !b.rare.includes(id),
);
const marks = { [onlyA]: 1, [a.rare[0]]: 1, [b.common[0]]: -1 };
const expectA = new Set([onlyA, a.rare[0]]).size;
const opponent =
  Object.keys(content.characters)
    .map(Number)
    .find((i) => content.characters[i]?.sprite) || 0;
const run = (pack) => ({
  round: 0,
  routes: [opponent],
  route_rewards: {
    [opponent]: { key: "warrior", label: "Warrior cards", pack },
  },
  route_curses: {},
  card_marks: marks,
});
const card = (pack, r = run(pack)) =>
  encounterCard(content, r, opponent, {
    button: (l) => `<button>${l}</button>`,
    curseIcons: () => "",
  });

eq(
  packStarCount(content.packs, run(a.id), a.id),
  expectA,
  "the pack holds the ★ cards counted once each",
);
const html = card(a.id);
ok(html.includes("GUARANTEED PACK"), "the opponent shows its guaranteed pack");
const mark = html.match(
  /<span class="pack-star-count encounter-pack-stars"[^>]*><b>★<\/b> <span>(\d+)<\/span><\/span>/,
);
ok(
  mark,
  "the guaranteed pack shows the ★ count mark: " +
    html.slice(
      html.indexOf("GUARANTEED PACK"),
      html.indexOf("GUARANTEED PACK") + 400,
    ),
);
eq(Number(mark[1]), expectA, "with the number of your ★ cards in that pack");
ok(
  /\.opponent>\.encounter-pack small\{display:none\}/.test(
    read("android/web/mobile.css"),
  ) && !/^<small/.test(mark[0]),
  "not a <small>: narrow portrait screens hide the pack row's small lines",
);
ok(
  html.indexOf(mark[0]) > html.indexOf("GUARANTEED PACK") &&
    html.indexOf(mark[0]) < html.indexOf("View contents"),
  'beside the pack name, before "View contents"',
);
// No ★ cards (only a No mark) or no marks at all: no mark, as before.
const noYes = { ...run(b.id), card_marks: { [b.common[0]]: -1 } };
ok(
  !card(b.id, noYes).includes("encounter-pack-stars"),
  "a pack with none of your ★ cards has no mark",
);
ok(
  !card(a.id, { ...run(a.id), card_marks: undefined }).includes(
    "encounter-pack-stars",
  ),
  "a run without marks has no mark",
);
// A mark change counts again (the count is cached per set of marks).
const more = {
  ...run(a.id),
  card_marks: {
    ...marks,
    [a.common.find((id) => id !== onlyA && id !== a.rare[0])]: 1,
  },
};
eq(
  packStarCount(content.packs, more, a.id),
  expectA + 1,
  "a new ★ card is counted after the marks change",
);

// Tag's opponent screen draws its own rows: the same mark there.
const tag = read("android/web/tag-ui.js");
ok(
  /GUARANTEED PACK<br>\$\{esc\(pack\.name\)\}[^`]*\$\{packStarMark\(this\.content\.packs,r,pack\.id\)\}/.test(
    tag,
  ),
  "Tag's guaranteed pack shows the same mark",
);
ok(
  /import \{[^}]*packStarMark[^}]*\} from '\.\/card-marks\.js'/.test(tag),
  "tag-ui.js imports it",
);
// The look: the pack window's white ★ count, inline in the row (the row's <small> is otherwise a block line).
const css = read("android/web/mobile.css");
ok(
  /\.pack-star-count\{[^}]*color:#ffffff/.test(css),
  "the ★ count is white (no yellow UI)",
);
ok(
  /\.opponent \.reward \.pack-star-count\{[^}]*display:inline-flex/.test(css),
  "and sits inline beside the pack name",
);
console.log(`PASS guaranteed pack marks Dec 15: ${checks} checks`);
