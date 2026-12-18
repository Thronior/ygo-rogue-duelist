// Drag to attack, Dec 15 (user): "dragging past the field for a direct attack also works (like into the area where the
// opponent hand cards are or would be)" and "if it's MP1 and someone drags to attack it automatically goes into the battle
// phase and starts the attack (by going step by step so the opponent still has a choice to chain something)".
import assert from "node:assert/strict";
import {
  dropTarget,
  dragTargets,
  installAttackDrag,
} from "./web/attack-drag.js";
import { readFileSync } from "node:fs";

const M = {
    SELECT_IDLECMD: 11,
    SELECT_BATTLECMD: 10,
    SELECT_YESNO: 13,
    SELECT_EFFECTYN: 12,
    SELECT_CARD: 15,
    SELECT_CHAIN: 16,
  },
  L = { MZONE: 4, SZONE: 8 };
const rect = (left, top, w = 50, h = 70) => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
  width: w,
  height: h,
});
const zone = (player, loc, seq, occupied, r) => ({
  player,
  loc,
  seq,
  occupied,
  rect: r,
  el: { id: `${player},${loc},${seq}` },
});
// Opponent: Spell & Traps on y=-80, monsters on y=0; their hand above at y=-180.
const board = (m) => [
  ...[0, 1, 2, 3, 4].map((i) =>
    zone(1, L.MZONE, i, m.includes(i), rect(i * 60, 0)),
  ),
  ...[0, 1, 2, 3, 4].map((i) => zone(1, L.SZONE, i, false, rect(i * 60, -80))),
];
const hand = { rect: rect(40, -180, 200, 60), el: { id: "hand" } };
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

// Past the field: their hand, or anywhere above their zones, is a direct attack when one is allowed.
let t = dragTargets({ zones: board([]), extras: [hand], canDirect: true, L });
ok(dropTarget(t, 100, -150)?.kind === "direct", "their hand area");
ok(
  dropTarget(t, 500, -300)?.kind === "direct",
  "beyond their field, where no hand cards are",
);
ok(
  dropTarget(t, 100, -81)?.kind === "direct",
  "just above their Spell & Trap row",
);
ok(dropTarget(t, 130, 230) === null, "your own side still is no target");
t = dragTargets({ zones: board([1]), extras: [hand], canDirect: true, L });
ok(dropTarget(t, 70, 30)?.kind === "monster", "a monster still wins");
ok(
  dropTarget(t, 100, -150)?.kind === "direct",
  "past their monsters with a direct attack",
);
t = dragTargets({ zones: board([1]), extras: [], canDirect: false, L });
ok(
  dropTarget(t, 100, -150) === null,
  "no direct attack allowed: past the field is no target",
);

// Main Phase 1: a drag enters the Battle Phase, waits for the opponent's chances, then declares and targets.
const listeners = {};
const on = (type, f) => {
  (listeners[type] ||= []).push(f);
};
const classList = () => {
  const s = new Set();
  return {
    add: (...c) => c.forEach((x) => s.add(x)),
    remove: (...c) => c.forEach((x) => s.delete(x)),
    toggle: (c, v) => (v ? s.add(c) : s.delete(c)),
    has: (c) => s.has(c),
    contains: (c) => s.has(c),
  };
};
const el = (dataset, r, filled = true) => ({
  dataset,
  isConnected: true,
  classList: (() => {
    const c = classList();
    if (!filled) c.add("empty");
    return c;
  })(),
  getBoundingClientRect: () => r,
  closest(sel) {
    return sel.includes("can-attack") && dataset.attack ? this : null;
  },
});
const own = el({ zone: "0,4,2", attack: 1 }, rect(120, 200));
own.querySelector = () => null;
const enemy = [0, 1, 2, 3, 4]
  .map((i) => el({ zone: `1,4,${i}` }, rect(i * 60, 0), i === 3))
  .concat(
    [0, 1, 2, 3, 4].map((i) =>
      el({ zone: `1,8,${i}` }, rect(i * 60, -80), false),
    ),
  );
const handEl = {
  getBoundingClientRect: () => hand.rect,
  classList: classList(),
};
globalThis.document = {
  addEventListener: on,
  createElement: (tag) => ({
    tag,
    className: "",
    style: {},
    classList: classList(),
    children: [],
    setAttribute() {},
    append(x) {
      this.children.push(x);
    },
    set innerHTML(_) {
      this.firstChild = { style: {} };
    },
    remove() {},
  }),
  body: { append() {} },
};
globalThis.window = { addEventListener() {} };
globalThis.requestAnimationFrame = (f) => (f(), 0);
globalThis.cancelAnimationFrame = () => {};
const timers = [];
globalThis.setTimeout = (f) => (timers.push(f), timers.length);
globalThis.clearTimeout = () => {};
const run = () => {
  while (timers.length) timers.shift()();
};
const idle = { player: 0, type: M.SELECT_IDLECMD, to_bp: true },
  battle = {
    player: 0,
    type: M.SELECT_BATTLECMD,
    attacks: [{ sequence: 2, can_direct: false }],
  };
const select = {
  player: 0,
  type: M.SELECT_CARD,
  selects: [{ controller: 1, location: L.MZONE, sequence: 3 }],
};
let pending = idle,
  log = [],
  enemyHasMonsters = true;
const drag = installAttackDrag({
  M,
  L,
  root: () => ({
    querySelectorAll: (s) =>
      s.startsWith(".zone") ? enemy : s.includes("enemy-hand") ? [handEl] : [],
  }),
  active: (loose) => !!loose || pending?.type === M.SELECT_BATTLECMD,
  idleActive: () => pending?.type === M.SELECT_IDLECMD,
  battleFor: (seq) => (seq === 2 ? { canDirect: !enemyHasMonsters } : null),
  enterBattle: () => {
    log.push(["battle phase"]);
    pending = { player: 1, type: M.SELECT_CHAIN };
  },
  pending: () => pending,
  hint: () => 549,
  attacker: () => ({ player: 0, sequence: 2 }),
  busy: () => false,
  attackFor: (seq) =>
    pending?.type === M.SELECT_BATTLECMD && seq === 2
      ? { choice: { response: { type: "battle", index: 0 } }, canDirect: false }
      : null,
  declare: (c, seq) => {
    log.push(["declare", seq]);
    pending = select;
  },
  answerYesNo: (y) => log.push(["yesno", y]),
  chooseTarget: (i) => log.push(["target", i]),
  rerender: () => log.push(["rerender"]),
});
const fire = (type, x, y, extra = {}) => {
  for (const f of listeners[type] || [])
    f({
      type,
      isTrusted: true,
      isPrimary: true,
      button: 0,
      pointerId: 1,
      clientX: x,
      clientY: y,
      target: own,
      preventDefault() {},
      stopImmediatePropagation() {},
      ...extra,
    });
};

fire("pointerdown", 145, 235);
fire("pointermove", 160, 180);
ok(drag.dragging, "a Main Phase 1 drag starts");
fire("pointermove", 200, 30);
fire("pointerup", 200, 30);
ok(
  JSON.stringify(log) === '[["battle phase"]]',
  "the drop only enters the Battle Phase",
);
ok(drag.owesBattle, "the attack is owed");
drag.afterRender();
run();
ok(
  log.length === 1,
  "the opponent's chain window comes first: nothing is declared",
);
pending = { player: 0, type: M.SELECT_CHAIN };
drag.afterRender();
run();
ok(log.length === 1, "your own chain prompt is left to you");
pending = battle;
drag.afterRender();
run();
ok(
  JSON.stringify(log.slice(1)) === '[["declare",2]]',
  "then the attack is declared in the Battle Phase",
);
drag.afterRender();
run();
ok(JSON.stringify(log.slice(2)) === '[["target",0]]', "and its target picked");
ok(!drag.owesBattle, "done");

// Stopped in Main Phase (the phase change did not happen): the drag gives up.
log = [];
pending = idle;
fire("pointerdown", 145, 235);
fire("pointermove", 160, 180);
fire("pointerup", 200, 30);
pending = { ...idle };
drag.afterRender();
run();
ok(
  JSON.stringify(log) === '[["battle phase"]]' && !drag.owesBattle,
  "back in Main Phase: nothing else is sent",
);

// Empty field in Main Phase 1: a drop on their hand is a direct attack.
enemyHasMonsters = false;
enemy[3].classList.add("empty");
log = [];
pending = idle;
fire("pointerdown", 145, 235);
fire("pointermove", 160, 180);
fire("pointerup", 100, -150);
pending = battle;
drag.afterRender();
run();
ok(
  JSON.stringify(log) === '[["battle phase"],["declare",2]]',
  "Battle Phase, then the direct attack",
);

// mobile.js wiring.
const src = readFileSync(new URL("./web/mobile.js", import.meta.url), "utf8");
ok(
  /function canDragIntoBattle\(/.test(src) &&
    src.includes("' can-attack-next'"),
  "Main Phase 1 monsters are marked draggable",
);
ok(
  /enterBattle:\(\)=>\{removeActions\(\);const a=phaseAction\(8\);battlePhaseNotice\(a\);if\(a\)respond\(a\.response\)\}/.test(
    src,
  ),
  "the Battle Phase is entered like its button",
);
ok(
  readFileSync(
    new URL("./web/attack-drag.js", import.meta.url),
    "utf8",
  ).includes(".enemy-hand"),
  "their hand is a drop area",
);
ok(
  readFileSync(new URL("./web/mobile.css", import.meta.url), "utf8").includes(
    ".zone.can-attack,.zone.can-attack-next{touch-action:none",
  ),
  "no scrolling while dragging from Main Phase 1",
);
console.log(
  `PASS drag attacks past the field and from Main Phase 1 (${checks} checks)`,
);
