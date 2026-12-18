// Quick Match rooms have no cheat mode (user, 2026-12-10: "disable the cheat menu in matchmaking"). A Tag room made or
// joined through Quick Match sets tagUI.quickRoom, kept with the saved room for a rejoin; mobile.js cheatVisible hides the
// C button and cheatAct refuses while it is set. A normal host or join clears it.
// Run: runtime/ai/node.exe android/test_quick_match_cheats_dec10.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
globalThis.document ??= {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  documentElement: {
    style: {
      setProperty() {},
      removeProperty() {},
      getPropertyValue: () => "",
    },
    classList: { add() {}, remove() {}, toggle() {} },
    dataset: {},
  },
  body: { classList: { add() {}, remove() {}, toggle() {} }, dataset: {} },
  querySelector: () => null,
  querySelectorAll: () => [],
};
globalThis.location ??= { href: "http://localhost/" };
globalThis.window ??= {
  addEventListener() {},
  innerWidth: 1280,
  innerHeight: 720,
};
globalThis.innerWidth ??= 1280;
globalThis.innerHeight ??= 720;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.requestAnimationFrame ??= () => 0;
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.Audio ??= class {
  constructor(src) {
    this.src = src;
  }
  addEventListener() {}
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
};
const values = new Map();
globalThis.localStorage = {
  getItem: (k) => values.get(k) ?? null,
  setItem: (k, v) => values.set(k, String(v)),
  removeItem: (k) => values.delete(k),
};
const { TagSession } = await import("./web/tag-session.js");
const { TagUI } = await import("./web/tag-ui.js");
TagSession.prototype.host = async function () {
  this.code = "HOSTA";
  return { code: "HOSTA", seat: 0 };
};
TagSession.prototype.join = async function (code) {
  this.code = code;
  return { code, seat: 1 };
};
TagUI.prototype.render = () => {};
TagUI.prototype.sceneChanged = () => {};
const ui = new TagUI({
  root: {
    innerHTML: "",
    style: {
      setProperty() {},
      removeProperty() {},
      getPropertyValue: () => "",
    },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    dataset: {},
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  },
  content: {
    characters: [{ name: "Yugi", sprite: "x.png" }],
    cards: [],
    tokenCards: [],
  },
  profile: { unlocked: [0] },
  backend: async () => ({}),
  dialog: () => {},
});
ui.render = () => {};
ui.sceneChanged = () => {};
ui.endpoint = async () => "https://rooms.test";
ui.character = 0;
ui.level = 1;
const saved = () =>
  JSON.parse(
    [...values].find(([k]) => /room/i.test(k) && k !== "tag-last-code")?.[1] ||
      "null",
  );
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

ui.quickHosting = true;
await ui.action("host", { dataset: {} });
ui.quickHosting = false;
ok(ui.quickRoom, "a Quick Match host room is marked");
ok(saved()?.quick, "and the saved room keeps the mark for a rejoin");
ui.session = null;
ui.quickRoom = false;
await ui.rejoinSavedRoom().catch(() => {});
ok(ui.quickRoom, "rejoining it keeps cheats off");
ui.session = null;
await ui.action("host", { dataset: {} });
ok(!ui.quickRoom && !saved()?.quick, "a normal host clears it");
ui.session = null;
ui.joinCode = "JOINB";
ui.quickJoining = true;
await ui.action("join-room", { dataset: {} });
ui.quickJoining = false;
ok(ui.quickRoom, "a Quick Match joiner is marked too");
ui.session = null;
ui.joinCode = "JOINC";
await ui.action("join-room", { dataset: {} });
ok(!ui.quickRoom, "a typed join clears it");

// mobile.js: the C button and the cheat actions read the mark.
const src = readFileSync(new URL("./web/mobile.js", import.meta.url), "utf8");
const body = src.match(/function cheatVisible\(\)\{([^\n]*)\}\n/)[1];
const visible = new Function(
  "cheatModeOn",
  "state",
  "cpuViewer",
  "CHEAT_SCREENS",
  "screen",
  "snapshot",
  "tagUI",
  "function f(){" + body + "}return f()",
);
const tag = (quickRoom) => ({
  quickRoom,
  view: { run: {} },
  session: { seat: 0 },
});
ok(
  visible(
    () => true,
    { profile: {} },
    null,
    new Set(["tag"]),
    "tag",
    null,
    tag(false),
  ),
  "a Tag host normally gets the C button",
);
ok(
  !visible(
    () => true,
    { profile: {} },
    null,
    new Set(["tag"]),
    "tag",
    null,
    tag(true),
  ),
  "not in a Quick Match room",
);
ok(
  /if\(tag&&tagUI\?\.quickRoom\)throw Error\('Cheat mode is off in Quick Match rooms\.'\)/.test(
    src,
  ),
  "cheatAct refuses in a Quick Match room",
);
console.log(`PASS quick match cheats: ${checks} checks`);
