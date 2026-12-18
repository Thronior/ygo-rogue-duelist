// "Start modded" or "Start vanilla" at a start with mods on (mod-loader.js askStart; user, 2026-12-12).
//   runtime/ai/node.exe tools/tests/test_mod_start_choice.mjs
// A small stand-in for the page: the window is added to the body, Enter / Escape / a click / a controller choose.
import assert from "node:assert/strict";

const listeners = new Map(),
  frames = [];
const on = (map, type, fn) => {
  (map.get(type) || map.set(type, []).get(type)).push(fn);
};
function element() {
  const own = new Map(),
    buttons = {};
  const node = {
    attrs: {},
    style: {},
    dataset: {},
    removed: false,
    focused: null,
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    addEventListener: (type, fn) => on(own, type, fn),
    remove() {
      this.removed = true;
      body.children = body.children.filter((x) => x !== node);
    },
    set innerHTML(html) {
      this.html = html;
      for (const kind of ["modded", "vanilla"])
        buttons[kind] = {
          dataset: { start: kind },
          focus() {
            node.focused = kind;
          },
          closest() {
            return this;
          },
        };
    },
    get innerHTML() {
      return this.html;
    },
    querySelector(selector) {
      if (selector === "p") return this.p || (this.p = { textContent: "" });
      return buttons[/modded/.test(selector) ? "modded" : "vanilla"];
    },
    click(kind) {
      for (const fn of own.get("click") || []) fn({ target: buttons[kind] });
    },
  };
  return node;
}
const body = {
  children: [],
  append(node) {
    this.children.push(node);
  },
};
globalThis.document = {
  body,
  createElement: element,
  addEventListener: (type, fn) => on(listeners, type, fn),
  removeEventListener(type, fn) {
    listeners.set(
      type,
      (listeners.get(type) || []).filter((f) => f !== fn),
    );
  },
};
globalThis.requestAnimationFrame = (fn) => {
  frames.push(fn);
  return frames.length;
};
globalThis.cancelAnimationFrame = () => {};
let pads = [];
Object.defineProperty(globalThis, "navigator", {
  value: { getGamepads: () => pads },
  configurable: true,
});
const key = (k) => {
  for (const fn of listeners.get("keydown") || [])
    fn({ key: k, preventDefault() {} });
};
const mods = ["A", "B", "C", "D", "E", "F", "G"].map((name) => ({
  manifest: { name },
}));

const { askStart } = await import("../../android/web/mod-loader.js");

// Enter starts modded; the window names the mods that are on and focuses "Start modded".
let choice = askStart(mods);
const box = body.children[0];
assert.equal(box.attrs.role, "dialog");
assert.match(box.innerHTML, /Start modded[\s\S]*Start vanilla/);
assert.equal(
  box.p.textContent,
  "On: A, B, C, D, E and 2 more. Start vanilla plays this start without mods; they stay on in Mods for the next start.",
);
assert.equal(box.focused, "modded");
key("Enter");
assert.equal(await choice, true);
assert.equal(body.children.length, 0, "the window closes");
assert.deepEqual(listeners.get("keydown"), [], "its keys stop listening");

// Escape and a click on "Start vanilla" start vanilla.
choice = askStart(mods);
key("Escape");
assert.equal(await choice, false);
choice = askStart(mods);
body.children[0].click("vanilla");
assert.equal(await choice, false);
choice = askStart(mods);
body.children[0].click("modded");
assert.equal(await choice, true);

// A controller: B starts vanilla, but only a press made after the window opened (A held through the start counts as nothing).
pads = [{ index: 0, buttons: [{ pressed: true }, { pressed: false }] }];
choice = askStart(mods);
frames.shift()();
assert.equal(
  body.children.length,
  1,
  "A held from before the window does not choose",
);
pads = [{ index: 0, buttons: [{ pressed: false }, { pressed: true }] }];
frames.at(-1)();
assert.equal(await choice, false);

// No page (tests, workers): modded without asking.
delete globalThis.document;
assert.equal(await askStart(mods), true);
console.log(
  "PASS mod start choice: Enter and a click start modded, Escape, a click and a controller B (pressed after it opened) start vanilla, the window closes and names the mods",
);
