// User, Dec 15: "remove the inspect button from cards on the field or hand in the dueling UI since holding or right
// clicking already opens that window". A duel card's action menu has no Inspect button (a card with nothing to do opens
// no menu); a real mouse right-click on a card you can see opens its window, while the controller's scripted B and the
// held "No chain" right button do not; the Deck and Graveyard menus keep their Inspect (it is the only way into them).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  rightClickCard,
  RIGHT_HOLD_MS,
  readableCard,
} from "./web/hold-to-read.js";

const src = readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
).replace(/\r\n/g, "\n");
const fnSource = (name) => {
  const i = src.indexOf(`function ${name}(`);
  assert.ok(i >= 0, name);
  return src.slice(i, src.indexOf("\n}\n", i) + 2);
};

// --- right-click helper ---
const modal = { open: false, contains: () => false };
const card = { dataset: { preview: "46986414" } };
const target = {
  closest: (sel) => (sel === ".duel [data-preview]" ? card : null),
};
const click = (o = {}) => ({
  isTrusted: true,
  button: 2,
  pointerType: "mouse",
  target,
  ...o,
});
assert.equal(readableCard(target, modal), card);
assert.equal(
  rightClickCard(click(), modal, 40),
  card,
  "a quick real right-click reads the card",
);
assert.equal(
  rightClickCard(click({ pointerType: "" }), modal, 0),
  card,
  "a contextmenu without a pointer type (older browsers) counts",
);
assert.equal(
  rightClickCard(click({ isTrusted: false }), modal, 0),
  null,
  "the controller's scripted B still presses Cancel",
);
assert.equal(
  rightClickCard(click({ pointerType: "touch" }), modal, 0),
  null,
  "touch has Hold to Read instead",
);
assert.equal(rightClickCard(click({ button: 0 }), modal, 0), null);
assert.equal(
  rightClickCard(click(), modal, RIGHT_HOLD_MS),
  null,
  "holding the right button is the No chain hold",
);
assert.equal(
  rightClickCard(click(), { open: true, contains: () => false }, 0),
  null,
  "not while a window is open",
);
assert.equal(
  rightClickCard(click({ target: { closest: () => null } }), modal, 0),
  null,
  "a face-down opponent card (no data-preview) stays hidden",
);

// --- showCardActions on a stand-in DOM ---
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.className = "";
  }
  append(...xs) {
    for (const x of xs) {
      x.parent = this;
      this.children.push(x);
    }
  }
  prepend(x) {
    x.parent = this;
    this.children.unshift(x);
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
  get offsetWidth() {
    return 120;
  }
  get offsetHeight() {
    return 60;
  }
}
const body = new El("body"),
  document = {
    createElement: (t) => new El(t),
    body,
    querySelector: () => null,
  };
const make = (choices, reasons = {}) =>
  new Function(
    "document",
    "legalCardActions",
    "busy",
    "state",
    "card",
    "engine",
    "I",
    "R",
    "isActivationChoice",
    "activationReason",
    "attackReason",
    "greyedActivate",
    "setPreview",
    "removeActions",
    "inspect",
    "stageChoice",
    "openEffectChooser",
    "pageRect",
    "pageWidth",
    "lesson",
    `${fnSource("showCardActions")}\nreturn showCardActions;`,
  )(
    document,
    () => choices.map((x) => ({ ...x })),
    false,
    { settings: {} },
    () => ({ data: { type: 1 } }),
    null,
    { SELECT_ACTIVATE: 5, SELECT_SPECIAL_SUMMON: 1 },
    { SELECT_IDLECMD: 11 },
    () => false,
    () => reasons.activate || "",
    () => reasons.attack || "",
    (pop, why, el, label = "Activate") => {
      const b = new El("button");
      b.textContent = label;
      b.className = "greyed";
      return b;
    },
    () => {},
    () => {
      body.children.length = 0;
    },
    () => {
      throw new Error("no Inspect");
    },
    () => {},
    () => {},
    () => ({ left: 10, top: 200, width: 60, height: 80 }),
    () => 900,
    null,
  );
const pops = () => body.children.filter((c) => c.className === "action-pop");
make([])(new El("div"), 1, 4, 0, 46986414);
assert.equal(
  pops().length,
  0,
  "an opponent's card with nothing to do opens no menu",
);
make([
  { label: "Normal Summon", response: { type: 11, action: 0, index: 0 } },
  { label: "Set", response: { type: 11, action: 3, index: 0 } },
])(new El("div"), 0, 2, 0, 46986414);
assert.equal(pops().length, 1);
const labels = pops()[0].children.map((b) => b.textContent);
assert.deepEqual(
  labels,
  ["Normal Summon", "Set"],
  "only the card's actions: " + labels.join(" | "),
);
make([], { activate: "Its condition is not met" })(
  new El("div"),
  0,
  2,
  0,
  46986414,
);
assert.equal(pops().length, 1, "a greyed Activate with its reason still shows");
assert.ok(!pops()[0].children.some((b) => b.textContent === "Inspect"));

// --- wiring in mobile.js ---
assert.doesNotMatch(
  fnSource("showCardActions"),
  /'Inspect'/,
  "no Inspect button in the card menu",
);
assert.match(
  fnSource("showDeckActions"),
  /add\('Inspect',showDeckList\)/,
  "the Deck keeps Inspect",
);
assert.match(
  fnSource("showGraveActions"),
  /textContent='Inspect'/,
  "the Graveyard keeps Inspect",
);
const duelContext = src.slice(
  src.indexOf(
    "const read=performance.now()-lastTouchAt>=2500&&rightClickCard(e,modal,performance.now()-rightClickDownAt);",
  ),
);
assert.ok(duelContext.length > 0, "the duel's right-click reads cards");
assert.ok(
  duelContext.indexOf("inspectElement(read)") <
    duelContext.indexOf("if(busy)return;"),
  "reading works while the duel is busy",
);
assert.match(
  src,
  /rightClickPointer=e\.pointerId;rightClickDownAt=performance\.now\(\);/,
  "the press time is kept for the No chain hold",
);
assert.match(
  fnSource("inspectHovered"),
  /document\.activeElement\?\.closest\?\.\('\.duel'\)/,
  "the Inspect hotkey falls back to the focused duel card",
);
console.log(
  "PASS no Inspect button on duel cards: hold, right-click, double tap, X and the hotkey open the window; Deck and Graveyard keep theirs",
);
