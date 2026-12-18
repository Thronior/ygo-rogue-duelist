// Tag banish requests (Ago on Discord, user 2026-12-10, option B): one player's banish only asks; the teammate's Banish
// agrees and pays, Decline / Withdraw end the request. Runs the TagCampaign rules (tests/game/test_tag_banish_request_dec10.py:
// request, agreement paid once on both seats, decline, withdraw, reroll and leaving clear requests, no double pay), then
// draws the real Tag shop from the views it saved for both seats and drives the buttons.
// node android/test_tag_banish_request_dec10.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ownTempDir } from "../tools/temp_folders.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const python = fs.existsSync(path.join(root, "python/python.exe"))
  ? path.join(root, "python/python.exe")
  : "python";
const out = path.join(ownTempDir("tag-banish-"), "views.json");
execFileSync(python, ["-B", "tests/game/test_tag_banish_request_dec10.py", out], {
  cwd: root,
  stdio: "inherit",
});
const views = JSON.parse(fs.readFileSync(out, "utf8"));

Object.assign(globalThis, {
  window: globalThis,
  Audio: class {
    addEventListener() {}
    play() {
      return Promise.resolve();
    }
    pause() {}
    load() {}
  },
  addEventListener() {},
  innerHeight: 800,
  innerWidth: 412,
  requestAnimationFrame() {},
  document: {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    createElement() {
      return {
        style: {},
        classList: { add() {}, remove() {}, toggle() {} },
        append() {},
        remove() {},
        setAttribute() {},
        addEventListener() {},
      };
    },
    body: {
      append() {},
      classList: {
        add() {},
        remove() {},
        toggle() {},
        contains() {
          return false;
        },
      },
    },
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
const { TagUI } = await import("./web/tag-ui.js");
const content = JSON.parse(
  fs.readFileSync(new URL("./web/content.json", import.meta.url)),
);
const root$ = {
  html: "",
  style: { setProperty() {} },
  addEventListener() {},
  querySelector() {
    return null;
  },
  querySelectorAll() {
    return [];
  },
  set innerHTML(v) {
    this.html = v;
  },
  get innerHTML() {
    return this.html;
  },
};
TagUI.prototype.render = () => {};
const ui = new TagUI({
  root: root$,
  content,
  profile: { unlocked: [0] },
  image: (id) => `${id}.jpg`,
  inspect() {},
  inspectPack() {},
  dialog() {},
});
const sent = [];
let answer = {};
ui.session = {
  code: "TEST1",
  connected: true,
  peer: { seat: 0 },
  request: async (action, value) => {
    sent.push([action, value]);
    return answer;
  },
};
ui.render = () => {};
const draw = (view) => {
  ui.view = structuredClone(view);
  ui.session.seat = view.seat;
  ui.session.peer.seat = view.seat;
  try {
    ui.shop();
  } catch (error) {
    if (!/keeperTalk|querySelector|requestAnimationFrame/.test(String(error)))
      throw error;
  }
  return root$.html;
};
const tile = (html, i) => {
  const at = html.indexOf(`data-shop-item="${i}"`);
  assert.ok(at > 0, "tile " + i);
  const start = html.lastIndexOf('<div class="shop-product', at);
  return html.slice(
    start,
    html.indexOf('<div class="shop-product', at) > 0
      ? html.indexOf('<div class="shop-product', at)
      : undefined,
  );
};

// The asker (seat 0) sees "Banish requested" with Withdraw; the teammate (seat 1) sees Banish (with the team's price) and Decline.
const [asker, partner] = views.requested,
  req = asker.shopping.banishes[0];
assert.deepEqual(
  partner.shopping.banishes,
  asker.shopping.banishes,
  "both seats get the same request",
);
let html = draw(asker),
  t = tile(html, req.index);
assert.match(t, /banish-asked/);
assert.match(t, /relic-banish-request mine/);
assert.match(t, /Banish requested/);
assert.match(
  t,
  new RegExp(
    `data-tag="relic-banish-cancel" data-index="${req.index}">Withdraw`,
  ),
);
assert.ok(
  !t.includes('data-tag="relic-banish-arm"'),
  "no cross while the request waits",
);
assert.match(
  t,
  /class="purchase-check"[^>]*disabled/,
  "the asked relic cannot be picked",
);
html = draw(partner);
t = tile(html, req.index);
assert.match(t, /relic-banish-request theirs/);
assert.match(
  t,
  new RegExp(
    `class="relic-banish-yes" data-tag="relic-banish" data-index="${req.index}"><b>Banish</b><span class="relic-banish-price"><span>20</span>`,
  ),
);
assert.match(t, />Decline</);
assert.match(t, /class="purchase-check"[^>]*disabled/);
assert.match(html, /asks to banish/, "the teammate's header names the request");
assert.match(html, /tag-shop-turn your-turn/);
// A pick of the asked relic left on this screen is dropped from the local cart.
ui.selection = new Set([req.index]);
draw(partner);
assert.ok(!ui.selection.has(req.index));

// Buttons: the teammate's Banish sends relic-banish {index,id}; Decline and Withdraw send relic-banish-cancel {index,id}.
const el = (i) => ({ dataset: { index: String(i) } });
ui.view = structuredClone(partner);
answer = { banished: req.id, price: 20 };
await ui.action("relic-banish", el(req.index));
ui.view = structuredClone(partner);
answer = { declined: req.id };
await ui.action("relic-banish-cancel", el(req.index));
ui.view = structuredClone(asker);
answer = { withdrawn: req.id };
await ui.action("relic-banish-cancel", el(req.index));
assert.deepEqual(sent, [
  ["relic-banish", { index: req.index, id: req.id }],
  ["relic-banish-cancel", { index: req.index, id: req.id }],
  ["relic-banish-cancel", { index: req.index, id: req.id }],
]);
// Before anyone asks, the cross arms an "Ask to banish" button (the same relic-banish command).
const [c0] = views.confirmed,
  free = c0.run.shop.findIndex((x) => x.kind === "artifact" && !x.sold);
ui.view = structuredClone(c0);
await ui.action("relic-banish-arm", el(free));
html = draw(c0);
t = tile(html, free);
assert.match(
  t,
  /relic-banish-confirm[^"]*" data-tag="relic-banish" data-index="\d+"><b>Ask to banish<\/b><span class="relic-banish-price"><span>30<\/span>/,
  "price rose to 30 after the first banish",
);
// After the agreement both seats show the slot sold and no request.
for (const v of views.confirmed) {
  html = draw(v);
  t = tile(html, req.index);
  assert.ok(
    !t.includes("relic-banish-request") && /SOLD/.test(t),
    "seat " + v.seat,
  );
}
console.log(
  'PASS Tag banish request UI: asker sees Withdraw, teammate sees Banish (team price) / Decline and a header note, the relic cannot be picked, buttons send {index,id}, "Ask to banish" before a request',
);
