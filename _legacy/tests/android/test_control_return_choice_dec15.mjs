// Nori, Discord 2026-12-14: "Took over a Spirit Monster with Change of Heart - End of Turn - This Menu Shows Up. Why does
// it give me a choice between 2 of the same effect". In the End Phase the core lists two entries under the taken Yamata
// Dragon: its Spirit return ("Send to Hand") and the end of Change of Heart's control change (client_mode 2, description
// 0), so the turn player picks which happens first (ocgcore processor.cpp, official End Phase ordering). The chooser showed
// the control change as "Effect 1" with Yamata Dragon's own text. It is now "Control returns" with its own explanation,
// and the choice label says so too. Both orders still send Yamata Dragon to its owner's hand.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, B, L } from "./web/duel.js";
import {
  effectChoices,
  CONTROL_RETURN_HEAD,
  CONTROL_RETURN_TEXT,
} from "./web/effect-chooser.js";

const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const cards = json("data/cards.json"),
  engineFiles = [
    json("android/web/engine-data.json"),
    json("android/web/scripts.json"),
  ];
const id = (n) => {
  const c = cards.find((c) => c.name === n);
  assert.ok(c, n);
  return c.id;
};
const YAMATA = id("Yamata Dragon"),
  CHANGE = id("Change of Heart"),
  KURIBOH = id("Kuriboh");
let checks = 0;
const ok = (v, msg) => {
  assert.ok(v, msg);
  checks++;
};
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};

// mobile.js builds the chooser entries from the pending prompt (effectChooserEntries); run its own lines.
const source = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
const line = (start) => {
  const i = source.indexOf(start);
  assert.ok(i >= 0, "missing in mobile.js: " + start);
  return source.slice(i, source.indexOf("\n", i));
};

// Player 1 has a face-down Yamata Dragon. Player 0 takes it with Change of Heart, Flip Summons it and ends the turn.
async function endPhaseWith(pick) {
  const duel = await new MobileDuel(cards).init(engineFiles);
  const core = duel.core,
    startDuel = core.startDuel;
  core.startDuel = function (h) {
    core.duelNewCard(h, {
      code: YAMATA,
      team: 1,
      duelist: 0,
      controller: 1,
      location: L.MZONE,
      sequence: 2,
      position: 8,
    });
    return startDuel.call(this, h);
  };
  let state = duel.start(
      Array(40).fill(CHANGE),
      Array(40).fill(KURIBOH),
      8000,
      8000,
      5,
      7,
      [],
      [],
      "",
      0,
    ),
    step = 0,
    window = null;
  for (
    let guard = 0;
    guard < 400 && !state.finished && duel.turn <= 1;
    guard++
  ) {
    const m = duel.pending;
    let r = duel.auto();
    if (m.player === 0 && duel.turn === 1 && m.type === M.SELECT_IDLECMD) {
      if (step === 0 && m.activates.length) {
        r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: 0 };
        step = 1;
      } else if (step === 1 && m.pos_changes.length) {
        r = { type: R.SELECT_IDLECMD, action: I.SELECT_POS_CHANGE, index: 0 };
        step = 2;
      } else r = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
    }
    if (
      m.player === 0 &&
      duel.turn === 1 &&
      duel.phase === 512 &&
      m.type === M.SELECT_CHAIN &&
      !window
    ) {
      window = pick(duel, m);
      if (window.response) r = window.response;
    }
    state = duel.respond(r);
  }
  const hand = duel
      .query(1, L.HAND)
      .filter(Boolean)
      .map((c) => c.code),
    field = [0, 1].flatMap((p) =>
      duel
        .query(p, L.MZONE)
        .filter(Boolean)
        .map((c) => c.code),
    );
  eq(duel.errors || [], [], "no script errors");
  duel.destroy();
  return { window, hand, field };
}

const inspect = (duel, m) => {
  const choices = duel
    .choices(m)
    .filter(
      (a) =>
        a.response.type === R.SELECT_CHAIN &&
        Number.isInteger(a.response.index),
    );
  const ctx = {
    code: YAMATA,
    name: (c) => duel.name(c),
    text: (c) => cards.find((x) => x.id === c)?.desc || "",
    spellTrap: () => false,
    describe: (d) => duel.description(d),
    isSystem: (k) => Number(k) < 2000,
    hasCard: (c) => cards.some((x) => x.id === c),
    script: (c) => duel.scripts[`c${c}.lua`] || "",
    granted: () => [],
    relics: [],
  };
  const context = vm.createContext({
    engine: duel,
    R,
    I,
    B,
    effectChoices,
    chooserContext: () => ctx,
  });
  vm.runInContext(
    [
      line("function activationDescription("),
      line("function effectChooserEntries("),
    ].join("\n") + ";globalThis.entries=effectChooserEntries;",
    context,
  );
  return { m, choices, info: context.entries(choices, YAMATA) };
};

// The window the report showed: two entries under Yamata Dragon, one of them the control change's end.
const seen = await endPhaseWith((duel, m) => inspect(duel, m));
const { m, choices, info } = seen.window;
ok(m.forced, "the End Phase window is forced");
eq(
  m.selects.map((c) => c.code),
  [YAMATA, YAMATA],
  "both entries are listed under Yamata Dragon",
);
eq(
  m.selects.map((c) => Number(c.client_mode)).sort(),
  [0, 2],
  "one is the Spirit return, the other the end of the control change (client_mode 2)",
);
const ret = m.selects.findIndex((c) => Number(c.client_mode) === 2),
  spirit = 1 - ret;
eq(
  choices[ret].label,
  "Control returns · Yamata Dragon",
  "the control change is labelled as control returning, not as an activation",
);
eq(
  choices[spirit].label,
  "Activate · Yamata Dragon — Send to Hand",
  "the Spirit return keeps its label",
);
eq(
  info[ret].head,
  CONTROL_RETURN_HEAD,
  'the chooser names the control change "Control returns"',
);
eq(
  info[ret].text,
  CONTROL_RETURN_TEXT,
  "and explains it instead of showing the card text",
);
eq(info[spirit].head, "Send to Hand", "the Spirit return keeps its name");
ok(
  info[spirit].text &&
    /End Phase/.test(info[spirit].text) &&
    info[spirit].text !== info[ret].text,
  "and its own card text",
);
ok(
  !/Yamata|5 cards/.test(info[ret].text),
  "the control entry carries none of the card text",
);

// Both orders the turn player may pick send Yamata Dragon back to its owner's hand.
for (const kind of ["control first", "Spirit first"]) {
  const run = await endPhaseWith((duel, m) => {
    const index = m.selects.findIndex(
      (c) => (Number(c.client_mode) === 2) === (kind === "control first"),
    );
    return { response: { type: R.SELECT_CHAIN, index } };
  });
  ok(
    run.hand.includes(YAMATA),
    `${kind}: Yamata Dragon is in its owner's hand`,
  );
  ok(!run.field.includes(YAMATA), `${kind}: and off the field`);
}

// Effects of one card without a control change are unchanged (no clientMode, or 0).
const plain = effectChoices(
  [{ description: "1105" }, { description: "1105", clientMode: 0 }],
  {
    code: YAMATA,
    name: () => "Yamata Dragon",
    text: () => cards.find((x) => x.id === YAMATA).desc,
    spellTrap: () => false,
    describe: () => "Send to Hand",
    isSystem: () => true,
    hasCard: () => true,
    script: () => "",
    granted: () => [],
    relics: [],
  },
);
ok(
  plain.every((x) => x.head !== CONTROL_RETURN_HEAD),
  "entries without client_mode 2 are never called a control return",
);

console.log(`PASS control return choice Dec 15: ${checks} checks`);
