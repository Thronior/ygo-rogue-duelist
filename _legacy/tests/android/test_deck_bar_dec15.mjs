// Deck builder rework (user, 2026-12-15): the frame, subtype and first-letter filters of the new top row, the bar's
// markup, and the wiring that puts it in every deck editor and adds the Paper & Ink Duel Look.
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
Object.assign(globalThis, {
  window: globalThis,
  Audio: class {},
  addEventListener() {},
  innerHeight: 800,
  document: {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    documentElement: { dataset: {} },
  },
  location: { search: "" },
  localStorage: {
    getItem() {
      return null;
    },
    setItem() {},
    removeItem() {},
  },
});
const F = await import("./web/deck-filters.js");
const { searches, matchesSearch } = await import("./web/card-search.js");
const bar = await import("./web/deck-bar.js");

const MON = 1,
  SPELL = 2,
  TRAP = 4,
  NORMAL = 0x10,
  EFFECT = 0x20,
  FUSION = 0x40,
  RITUAL = 0x80,
  SPIRIT = 0x200,
  UNION = 0x400,
  QUICK = 0x10000,
  CONT = 0x20000,
  EQUIP = 0x40000,
  FIELD = 0x80000,
  COUNTER = 0x100000,
  FLIP = 0x200000,
  TOON = 0x400000,
  SYNCHRO = 0x2000;
const card = (name, type, extra = {}) => ({
  id: name,
  name,
  desc: "",
  data: {
    type,
    attribute: 0,
    race: 0,
    level: 4,
    attack: 0,
    defense: 0,
    ...extra,
  },
});
const cards = {
  normal: card("Dark Magician", MON | NORMAL),
  effect: card("Kuriboh", MON | EFFECT),
  flip: card("Man-Eater Bug", MON | EFFECT | FLIP),
  toon: card("Toon Mermaid", MON | EFFECT | TOON),
  spirit: card("Yata-Garasu", MON | EFFECT | SPIRIT),
  union: card("Z-Metal Tank", MON | EFFECT | UNION),
  ritual: card("Relinquished", MON | EFFECT | RITUAL),
  fusion: card("Flame Swordsman", MON | FUSION),
  fusionEffect: card("Thousand-Eyes Restrict", MON | FUSION | EFFECT),
  spell: card("Pot of Greed", SPELL),
  quick: card("Mystical Space Typhoon", SPELL | QUICK),
  contSpell: card("Messenger of Peace", SPELL | CONT),
  equip: card("Axe of Despair", SPELL | EQUIP),
  field: card("Yami", SPELL | FIELD),
  ritualSpell: card("Black Illusion Ritual", SPELL | RITUAL),
  trap: card("Trap Hole", TRAP),
  contTrap: card("Call of the Haunted", TRAP | CONT),
  counter: card("Seven Tools of the Bandit", TRAP | COUNTER),
  digit: card("7 Completed", SPELL | EQUIP),
  quote: card('"A" Cell Scatter Burst', SPELL),
  accent: card("Élan Vital", SPELL),
};
const all = Object.values(cards),
  ids = (frame, list = all) =>
    list.filter((c) => F.isCardFrame(c, frame)).map((c) => c.name);

// Frames: each card has one frame colour; "monster" is every monster.
assert.deepEqual(ids("normal"), ["Dark Magician"]);
assert.deepEqual(
  ids("effect"),
  ["Kuriboh", "Man-Eater Bug", "Toon Mermaid", "Yata-Garasu", "Z-Metal Tank"],
  "Ritual and Fusion monsters with effects keep their own frame",
);
assert.deepEqual(ids("ritual"), ["Relinquished"]);
assert.deepEqual(ids("fusion"), ["Flame Swordsman", "Thousand-Eyes Restrict"]);
assert.equal(ids("monster").length, 9);
assert.equal(ids("spell").length, 9);
assert.equal(ids("trap").length, 3);
assert.equal(F.isCardFrame(cards.normal, "no-such-frame"), false);

// Subtypes.
const sub = (id) =>
  all.filter((c) => F.isCardSubtype(c, id)).map((c) => c.name);
assert.deepEqual(sub("flip"), ["Man-Eater Bug"]);
assert.deepEqual(sub("toon"), ["Toon Mermaid"]);
assert.deepEqual(sub("spirit"), ["Yata-Garasu"]);
assert.deepEqual(sub("union"), ["Z-Metal Tank"]);
assert.deepEqual(
  sub("normal-spell"),
  ["Pot of Greed", '"A" Cell Scatter Burst', "Élan Vital"],
  "a Ritual Spell is not a Normal Spell",
);
assert.deepEqual(sub("quick-play"), ["Mystical Space Typhoon"]);
assert.deepEqual(sub("continuous-spell"), ["Messenger of Peace"]);
assert.deepEqual(sub("equip"), ["Axe of Despair", "7 Completed"]);
assert.deepEqual(sub("field"), ["Yami"]);
assert.deepEqual(sub("ritual-spell"), ["Black Illusion Ritual"]);
assert.deepEqual(sub("normal-trap"), ["Trap Hole"]);
assert.deepEqual(sub("continuous-trap"), ["Call of the Haunted"]);
assert.deepEqual(sub("counter"), ["Seven Tools of the Bandit"]);

// The choices offered: the standard frames always, the optional ones (Synchro, Xyz, Link, Gemini, Tuner) only when a card has them.
assert.deepEqual(
  F.frameChoices(all).map((r) => r[0]),
  ["monster", "normal", "effect", "ritual", "fusion", "spell", "trap"],
);
assert.ok(
  F.frameChoices([...all, card("Junk Warrior", MON | SYNCHRO | EFFECT)]).some(
    (r) => r[0] === "synchro",
  ),
  "a mod card adds its frame",
);
assert.ok(
  !F.subtypeChoices(all).some((r) => r[0] === "gemini" || r[0] === "tuner"),
);

// First letters: accents fold, quotes are skipped, digits and symbols are "#".
assert.equal(F.nameInitial("Dark Magician"), "D");
assert.equal(F.nameInitial('"A" Cell Scatter Burst'), "A");
assert.equal(F.nameInitial("Élan Vital"), "E");
assert.equal(F.nameInitial("7 Completed"), "#");
assert.equal(F.nameInitial(""), "#");
assert.equal(F.LETTERS.length, 27);
assert.ok(F.hasInitial(cards.digit, "#") && !F.hasInitial(cards.digit, "C"));

// The three filters combine, and count for the "filters on" marks.
assert.ok(
  F.matchesDeckFilters(cards.equip, {
    frame: "spell",
    subtype: "equip",
    letter: "A",
  }),
);
assert.ok(
  !F.matchesDeckFilters(cards.equip, {
    frame: "spell",
    subtype: "equip",
    letter: "B",
  }),
);
assert.ok(!F.matchesDeckFilters(cards.equip, { frame: "trap" }));
assert.ok(F.matchesDeckFilters(cards.equip, {}));
assert.equal(F.deckFilterCount({ frame: "spell", letter: "A" }), 2);
assert.equal(F.deckFilterCount(null), 0);

// The card search every editor uses applies them with its own filters.
searches["bar-test"] = { frame: "monster", subtype: "flip" };
assert.deepEqual(
  all.filter((c) => matchesSearch(c, "bar-test")).map((c) => c.name),
  ["Man-Eater Bug"],
);
searches["bar-test"] = { letter: "T" };
assert.deepEqual(
  all.filter((c) => matchesSearch(c, "bar-test")).map((c) => c.name),
  ["Toon Mermaid", "Thousand-Eyes Restrict", "Trap Hole"],
);
searches["bar-test"] = { q: "tool" };
assert.deepEqual(
  all.filter((c) => matchesSearch(c, "bar-test")).map((c) => c.name),
  ["Seven Tools of the Bandit"],
  "the search box text",
);
delete searches["bar-test"];
assert.equal(
  all.filter((c) => matchesSearch(c, "bar-test")).length,
  all.length,
);

// The bar: seven boxes in the mockup's order, the two clear buttons and the live search box.
const boxes = bar.deckBarBoxes("bar-test");
assert.deepEqual(
  [...boxes.matchAll(/data-deck-bar="([a-z-]+)"/g)].map((m) => m[1]),
  ["frame", "subtype", "attribute", "race", "level", "letter"],
);
assert.match(
  boxes,
  /data-effect-search/,
  "the effect box opens the existing effect filters",
);
assert.equal((boxes.match(/<button/g) || []).length, 7);
assert.match(
  boxes,
  /data-deck-bar="attribute"[^]*?<img class="deck-bar-icon off"/,
  "the Attribute picture is greyed out while no filter is picked",
);
searches["bar-test"] = { frame: "spell", letter: "K" };
const picked = bar.deckBarBoxes("bar-test");
assert.match(
  picked,
  /class="deck-bar-box on"[^>]*data-deck-bar="frame"|data-deck-bar="frame"[^>]*class="deck-bar-box on"/,
);
assert.match(picked, />K</, "the letter box shows the picked letter");
delete searches["bar-test"];
const clear = bar.deckBarClear("bar-test");
assert.match(clear, /data-deck-bar="clear-q"/);
assert.match(
  clear,
  /data-effect-search-clear="bar-test"[^>]*><b data-no-i18n>CA</,
  "CA goes through each editor's own reset",
);
assert.match(
  bar.deckBarSearch("bar-test"),
  /<input[^>]*data-deck-bar-search="bar-test"/,
);
assert.match(bar.deckPaneClear, /data-deck-bar="clear-deck"/);

// Wiring: every deck editor draws the bar, the type tabs feed the frame box, and the Look exists everywhere it is listed.
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const mobile = read("./web/mobile.js"),
  view = read("./web/deck-editor-view.js"),
  cde = read("./web/cpu-deck-editor.js"),
  css = read("./web/mobile.css");
assert.match(mobile, /deckBarHost\('draft'/);
assert.match(mobile, /shell\('Build your deck',[^\n]*'deck-rework'\)/);
assert.match(view, /deckBarRow\(searchKey/);
assert.match(
  cde,
  /deckBarBoxes\('cpu-editor'\)\}\$\{deckBarClear\('cpu-editor'\)\}\$\{deckBarSearch\('cpu-editor'\)/,
);
assert.match(cde, /matchesSearch\(c,'cpu-editor'\)/);
assert.doesNotMatch(
  read("./web/draft-ui.js") + read("./web/tag-ui.js"),
  /'Maximum three copies\.'|· Maximum three copies\./,
  "the default copy limit is not stated in the editors (user, Dec 15)",
);
assert.match(read("./web/display-options.js"), /\['paper','Paper & Ink'\]/);
assert.match(read("./web/mod-cosmetics.js"), /\['paper','Paper & Ink'\]/);
assert.ok(has(read("../game/storage.py"), "'paper'"));
assert.match(
  css,
  /:root\[data-duel-theme="paper"\]\{[^}]*--paper:[^;}]*assets\/ui\/paper\/paper\.webp/,
);
assert.match(css, /--board:[^;}]*assets\/ui\/paper\/board\.webp/);
assert.match(
  read("./web/vector-backgrounds.js"),
  /dataset\.duelTheme==='paper'\?null:'duel-aurora'/,
  "deck editors show the polar lights, the Paper Look its blackboard",
);
for (const f of [
  "paper/board.webp",
  "paper/paper.webp",
  "duel-looks/paper.webp",
]) {
  const size = fs.statSync(new URL("../assets/ui/" + f, import.meta.url)).size;
  assert.ok(size > 500 && size < 20000, `${f} stays small (${size} bytes)`);
}
// The Next duel arrow is never pinned (user, Dec 15): it moves up with the cards, cut off at its own top edge, and comes
// back with them. In the split view it follows the Collection.
{
  const arrow = { offsetHeight: 58, dataset: {}, style: {} },
    list = {
      scrollTop: 20,
      matches: (s) =>
        s.split(",").length === 2 &&
        s.includes(".collection-pane>.deck-split-scroll"),
      closest: () => ({ querySelector: () => arrow }),
    };
  bar.scrollDeckArrow(list);
  assert.equal(arrow.style.transform, "translateY(-20px)");
  assert.match(arrow.style.clipPath, /^inset\(20px /);
  assert.equal(arrow.style.visibility, "");
  list.scrollTop = 900;
  bar.scrollDeckArrow(list);
  assert.equal(
    arrow.style.visibility,
    "hidden",
    "gone once its height has scrolled by",
  );
  list.scrollTop = 0;
  bar.scrollDeckArrow(list);
  assert.deepEqual(
    [arrow.style.transform, arrow.style.clipPath, arrow.style.visibility],
    ["", "", ""],
    "back at the top",
  );
  bar.scrollDeckArrow({ scrollTop: 40, matches: () => false });
  assert.equal(arrow.style.transform, "", "other lists leave it alone");
}
assert.match(
  read("./web/card-search.js"),
  /kind==='deck-pane'&&page\?\.deckTools/,
  "only the Deck pane has the clear deck button",
);
const tagUi = read("./web/tag-ui.js");
assert.match(
  tagUi,
  /<\/div>\$\{ready\}<\/div>\$\{bountyBanner\(r\)\}\$\{deckToolbar/,
  "Tag's arrow is in the editor, not on the page",
);
// New player text is in all ten UI languages.
for (const lang of [
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "ja",
  "ko",
  "zh",
  "zh-tw",
  "ar",
]) {
  const ui = JSON.parse(read(`../data/i18n/ui/${lang}.json`).replace(/^﻿/, ""));
  for (const term of [
    "Card subtype",
    "First letter",
    "Card filters",
    "Clear search",
    "Clear all filters",
    "Paper & Ink",
  ])
    assert.ok(ui[term], `${lang}: ${term}`);
}
console.log("deck bar dec15: ok");
