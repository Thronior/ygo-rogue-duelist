// Discord Dec 9: web-client reports from the 2026-12-08/09 Discord export (UI area).
// Chris        iPhone: "Duel could not start: [object WebAssembly.Exception]", then Settings "null is not an object
//              (evaluating 'localStorage.getItem')". The toast now says what the core was doing; a core crash drops the
//              shared core so the retry starts on a fresh instance; window.localStorage never reads as null.
//              No deck/curse cause: MarlonX's UC deck with Time Limit, Junk and Tribute Payment starts cleanly here.
// Nori         Final Countdown chip sat inside the turn pill and was clipped; it now hangs below the header bar.
// Nori         amplified Time Limit says "after 15 turns ... (counting that turn as the 1st turn)".
// Post         Mystical Sheep #1 was tagged Spell Counters, not Fusion support.
// Qetali       Enter in the cloud save / Link devices / Testing Code / UC room code boxes presses their button.
// WhiteTetsu   right-click never opens the browser menu while a window is open (text fields keep it).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "./web/duel.js";
import { engineErrorText, isCoreCrash, dropSharedCore } from "./web/engine.js";
import { guardLocalStorage } from "./web/storage-guard.js";
import { curseDescription } from "./web/experience-ui.js";
import { genres } from "./web/card-search.js";
import { cloudRestoreMarkup } from "./web/cloud-save-ui.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(read(p));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
let checks = 0;
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
    ],
    { cwd: root, maxBuffer: 1 << 26, env: { ...process.env, PYTHONUTF8: "1" } },
  ).toString();
const mobile = read("android/web/mobile.js"),
  css = read("android/web/mobile.css");
const wasmException = () =>
  new WebAssembly.Exception(new WebAssembly.Tag({ parameters: ["i32"] }), [42]);

// Chris: readable error, fresh core after a crash, MarlonX + the new curses start.
{
  const x = wasmException();
  same(
    String(x),
    "[object WebAssembly.Exception]",
    "the value the toast used to print",
  );
  ok(
    isCoreCrash(x) &&
      isCoreCrash(new WebAssembly.RuntimeError("unreachable")) &&
      !isCoreCrash(Error("x")) &&
      !isCoreCrash(undefined),
    "core crashes: Wasm exceptions and traps only",
  );
  same(
    engineErrorText(x),
    "EDOPro core error (WebAssembly.Exception)",
    "no engine: still readable",
  );
  same(
    engineErrorText(x, { coreStep: "adding card 123", errors: ["boom"] }),
    "EDOPro core error (WebAssembly.Exception) while adding card 123 · last script error: boom",
    "names the step and the last script error",
  );
  same(
    engineErrorText(Error("Could not load duel data")),
    "Could not load duel data",
    "ordinary errors keep their message",
  );
  same(
    engineErrorText(undefined),
    "unknown error",
    "undefined (Discord 2026-11-12) still reads",
  );
  same(engineErrorText("text"), "text", "strings pass through");

  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  const fc = json("data/fallen-collectors.json").opponents.find((o) =>
    /marlonx/i.test(o.name),
  );
  ok(fc, "MarlonX is a UC roster duelist");
  const run = {
    curses: [
      "time_limit",
      "junk",
      "tribute_payment",
      "tax",
      "drain",
      "frailty",
    ],
    artifacts: [],
    challenge_level: 6,
    started_at: 1765000000,
    round: 2,
    loop: 0,
  };
  const passives = py(
    `import json,passives;print(passives.script(json.loads(${JSON.stringify(JSON.stringify(run))})))`,
  );
  e.start(
    fc.deck.main.slice(),
    fc.deck.main.slice(),
    8000,
    8000,
    5,
    7,
    [],
    fc.deck.extra,
    passives,
  );
  for (let i = 0; i < 400 && e.pending && !e.finished && e.turn < 6; i++)
    e.respond(e.auto());
  same(
    [e.turn >= 6, e.errors],
    [true, []],
    "MarlonX's deck with the amplified new curses runs 6 turns without a script error",
  );
  same(e.coreStep, "running the duel", "the step after start");
  // A core that throws mid-start: the message names the card being added.
  const add = e.core.duelNewCard;
  let n = 0;
  e.core.duelNewCard = (...a) => {
    if (++n === 3) throw wasmException();
    return add.apply(e.core, a);
  };
  let thrown = null;
  try {
    e.start([46986414, 46986414, 46986414], [46986414], 8000, 8000, 5, 7);
  } catch (error) {
    thrown = error;
  } finally {
    e.core.duelNewCard = add;
  }
  ok(
    thrown instanceof WebAssembly.Exception,
    "the core's exception reaches the caller",
  );
  same(
    engineErrorText(thrown, e),
    "EDOPro core error (WebAssembly.Exception) while adding card 46986414",
    "the toast says which step failed",
  );
  const before = e.core;
  e.destroy();
  const fresh = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  same(fresh.core, before, "without a crash the core is shared");
  dropSharedCore();
  const next = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  ok(
    next.core !== before,
    "after dropSharedCore the next duel gets a new core",
  );
  next.start(
    Array(40).fill(46986414),
    Array(40).fill(46986414),
    8000,
    8000,
    5,
    3,
  );
  same([next.turn, next.errors], [1, []], "and it duels");
  next.destroy();
  ok(
    /const message=engineErrorText\(e,engine\);if\(isCoreTrap\(e\)\)dropSharedCore\(\);/.test(
      mobile,
    ),
    "startDuel: readable toast; a trap (itch Dec 10: not an exception) gets a fresh core for its retry",
  );
  for (const what of [
    "Tutorial could not start",
    "Free Duel could not start",
    "Selection could not resolve",
  ])
    ok(
      mobile.includes(`toast('${what}: '+engineErrorText(e,engine))`),
      what + " uses the readable text too",
    );
}

// Chris: Settings read localStorage.getItem on a null localStorage.
{
  const real = new Map(),
    store = {
      getItem: (k) => (real.has(k) ? real.get(k) : null),
      setItem: (k, v) => real.set(k, String(v)),
      removeItem: (k) => real.delete(k),
    };
  let gone = false;
  const proto = {};
  Object.defineProperty(proto, "localStorage", {
    configurable: true,
    enumerable: true,
    get() {
      return gone ? null : store;
    },
  });
  const win = Object.create(proto);
  const g = guardLocalStorage(win);
  same(
    [g.available, win.localStorage === store],
    [true, true],
    "live storage passes through",
  );
  gone = true;
  ok(
    win.localStorage === store,
    "WebKit returning null later: the page keeps the storage it started with",
  );
  win.localStorage.setItem("a", "1");
  same(win.localStorage.getItem("a"), "1", "and it still works");
  const blocked = {};
  Object.defineProperty(blocked, "localStorage", {
    configurable: true,
    get() {
      return null;
    },
  });
  const g2 = guardLocalStorage(blocked);
  same(
    [
      g2.available,
      blocked.localStorage.getItem("x"),
      blocked.localStorage.length,
    ],
    [false, null, 0],
    "null from the start: reads come back empty",
  );
  assert.throws(
    () => blocked.localStorage.setItem("shadow-run-mobile", "{}"),
    /not available/,
  );
  checks++;
  const throwing = {};
  Object.defineProperty(throwing, "localStorage", {
    configurable: true,
    get() {
      throw Error("SecurityError");
    },
  });
  guardLocalStorage(throwing);
  same(
    throwing.localStorage.getItem("x"),
    null,
    "a throwing getter (blocked storage) reads empty instead",
  );
  ok(
    /^\/\/ Before anything: window.localStorage[^\n]*\nimport '.\/storage-guard.js';/.test(
      mobile,
    ),
    "mobile.js loads the guard first",
  );
  ok(
    read("android/web/global-stats.js").includes(
      "export const statsEnabled=()=>{try{return localStorage.getItem(CONSENT)!=='false'}catch{return true}};",
    ),
    "the Settings line that failed is guarded",
  );
}

// Nori: the Final Countdown chips hang below the header bar, readable, in the UI colours.
{
  ok(
    mobile.includes(
      '<div class="turn">TURN<b>${displayTurn}</b></div>${finalCountdownChips()}',
    ),
    "the chips are no longer inside the turn pill (its height and the Duel Disk clip cut them off)",
  );
  ok(
    mobile.includes(
      "return list.length?`<div class=\"final-countdowns\">${finalCountdownChipList(list,turn)}</div>`:'';",
    ),
    "one row, only when a countdown runs",
  );
  const rule = (sel) =>
    css.match(
      new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}"),
    )?.[1] || "";
  ok(
    /position:absolute/.test(rule(".lpbar .final-countdowns")) &&
      /top:100%/.test(rule(".lpbar .final-countdowns")),
    "row placed under the bar",
  );
  ok(
    /pointer-events:none/.test(rule(".lpbar .final-countdowns")),
    "never blocks a tap on the opponent hand under it",
  );
  const chip = rule(".lpbar .final-countdown");
  ok(
    /font:800 13px/.test(chip) &&
      /border:1.5px solid #bcdff6/.test(chip) &&
      /color:#ffffff/.test(chip),
    "13px white text with the pastel-blue edge",
  );
  ok(
    !/\.turn \.final-countdown/.test(css) && !/#3a2a07/.test(chip),
    "no clipped in-pill rule or gold-brown chip left",
  );
}

// Nori: amplified Time Limit wording, client and Python, every language.
{
  const amp = curseDescription(meta, "time_limit", 2);
  ok(
    amp.includes(
      "after 15 turns have passed (counting that turn as the 1st turn)",
    ) && !amp.includes("6th"),
    "client text",
  );
  same(
    JSON.parse(
      py(
        `import json,challenge_levels as c,content;print(json.dumps(c.curse_description(dict(challenge_level=2),'time_limit',content.CURSES['time_limit'][1])))`,
      ),
    ),
    amp,
    "Python says the same",
  );
  for (const lang of ["de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar"]) {
    const t = json(`android/web/i18n/${lang}.json`).ui[amp];
    ok(t && t.includes("15") && !t.includes("20"), lang + ": translated");
  }
}

// Post: Mystical Sheep #1 under Fusion support.
{
  const card = (name) => meta.cards.find((c) => c.name === name);
  same(
    genres(card("Mystical Sheep #1")).map((g) => g.id),
    ["fusion-material"],
    "Mystical Sheep #1 (substitutes for a Fusion Material) is Fusion support, no Spell Counter icon",
  );
  same(
    genres(card("Mystical Sheep #2")),
    [],
    "Mystical Sheep #2 is a Normal Monster: Normal Monsters get no effect category (card-search.js genres)",
  );
  ok(
    json("data/card-genre-index.json")["30451366"].includes("fusion-material"),
    "the source index agrees",
  );
}

// Qetali: Enter submits the code boxes.
{
  const map = mobile.match(/const SEARCH_BUTTONS=(\{[^;]*\});/)?.[1];
  ok(map, "Enter map");
  const buttons = Function(`return ${map}`)();
  same(
    buttons["cloud-restore-code"],
    '[data-do="cloud-restore-find"]',
    "cloud save code → Find my save",
  );
  same(
    buttons["device-link-code"],
    '[data-do="device-sync-join"]',
    "Link devices code → Link Devices",
  );
  same(buttons["cheat-code"], '[data-do="cheat"]', "Testing Code → Apply");
  same(
    buttons["collector-code"],
    '[data-collector="join-room"]',
    "UC room code → Join",
  );
  const btn = (label, action) =>
    `<button data-do="${action}">${label}</button>`;
  ok(
    cloudRestoreMarkup(btn).includes('id="cloud-restore-code"') &&
      cloudRestoreMarkup(btn).includes('data-do="cloud-restore-find"'),
    "both in the restore window",
  );
  ok(
    mobile.includes('<input id="device-link-code"') &&
      mobile.includes("btn('Link Devices','device-sync-join')"),
    "Link devices markup",
  );
  ok(
    mobile.includes('<input id="cheat-code"') &&
      mobile.includes("btn('Apply','cheat')"),
    "Testing Code markup",
  );
  ok(
    read("android/web/collector-ui.js").includes("button('Join','join-room')"),
    "UC join markup",
  );
}

// WhiteTetsu: no browser menu while a window is open.
{
  const at = mobile.indexOf("// Discord Dec 9 (WhiteTetsu, Firefox)");
  ok(at > 0, "handler");
  const body = mobile.slice(at, at + 700);
  ok(
    body.includes(
      "if(document.querySelector('dialog[open]')&&!e.target.closest?.('input,textarea,select,[contenteditable=\"true\"]'))e.preventDefault();",
    ),
    "menu suppressed in windows, kept in text fields",
  );
  ok(
    body.indexOf("e.preventDefault()") <
      body.indexOf("if(!rightClickCloses())return;"),
    "before the 300 ms / button checks that let it through",
  );
  ok(
    mobile.includes(
      "document.addEventListener('contextmenu',e=>{if(screen==='duel')e.preventDefault()},true);",
    ),
    "duels already never showed it",
  );
}

console.log(`test_ui_discord_dec9: ${checks} checks passed`);
