// "Duel could not start: p.checkVisibility is not a function" (bug report, Dec 14): Element.checkVisibility() exists only
// from Chrome/WebView 105, Firefox 106 and Safari 17.4. animation-speed.js, the first script index.html loads, adds a
// fallback where it is missing and leaves a native one alone.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const web = new URL("./web/", import.meta.url);
const src = fs.readFileSync(new URL("animation-speed.js", web), "utf8");
const html = fs.readFileSync(new URL("index.html", web), "utf8");
const firstScript = html.match(/<script[^>]*src="([^"?]+)/)[1];
assert.equal(
  firstScript,
  "animation-speed.js",
  "the fallback lives in the first script the page loads",
);
const block = src.slice(
  src.indexOf("if(typeof Element"),
  src.indexOf("// Presentation timing only"),
);
assert.ok(
  block.includes("Element.prototype.checkVisibility=function"),
  "the fallback block is at the top of the file",
);

const styles = new Map();
class Element {
  constructor({
    parent = null,
    connected = true,
    rects = 1,
    visibility = "visible",
    opacity = "1",
  } = {}) {
    Object.assign(this, {
      parentElement: parent,
      isConnected: connected,
      rects,
    });
    styles.set(this, { visibility, opacity });
  }
  getClientRects() {
    return { length: this.rects };
  }
}
const run = (E) =>
  vm.runInNewContext(block, {
    Element: E,
    getComputedStyle: (el) => styles.get(el),
  });

run(Element);
const cv = Element.prototype.checkVisibility;
assert.equal(
  typeof cv,
  "function",
  "missing checkVisibility gets the fallback",
);
const opts = { opacityProperty: true, visibilityProperty: true };
const parent = new Element();
assert.equal(
  cv.call(new Element({ parent })),
  true,
  "a laid-out element is visible",
);
assert.equal(
  cv.call(new Element({ connected: false })),
  false,
  "a detached element is not visible",
);
assert.equal(
  cv.call(new Element({ rects: 0 })),
  false,
  "display:none (no layout box) is not visible",
);
assert.equal(
  cv.call(new Element({ visibility: "hidden" })),
  true,
  "visibility is only checked when asked",
);
assert.equal(
  cv.call(new Element({ visibility: "hidden" }), opts),
  false,
  "visibility:hidden with visibilityProperty",
);
const faded = new Element({ opacity: "0" });
assert.equal(
  cv.call(new Element({ parent: faded })),
  true,
  "opacity is only checked when asked",
);
assert.equal(
  cv.call(new Element({ parent: faded }), opts),
  false,
  "opacity 0 above, with opacityProperty",
);
assert.equal(
  cv.call(new Element({ parent: faded }), { checkOpacity: true }),
  false,
  "the older option name works too",
);

class Native {
  checkVisibility() {
    return "native";
  }
}
const native = Native.prototype.checkVisibility;
run(Native);
assert.equal(
  Native.prototype.checkVisibility,
  native,
  "a native checkVisibility is left alone",
);

console.log("PASS checkVisibility fallback");
