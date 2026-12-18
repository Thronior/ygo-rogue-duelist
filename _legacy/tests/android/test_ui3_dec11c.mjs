// Player review Dec 11 evening (dec11c, ui3):
// 1. Araw (Discord bugs-and-glitches, Dec 11 18:17): in the Watch CPU duel tournament, filling the slots by hand never
//    allowed Start, while "Fill empty slots" did. On a phone the right half of a 16 or 32 bracket starts off screen
//    (slots 8-15 of a 16 bracket sit at x=755 on a 375 px screen), so slots stayed empty there and Start stayed greyed
//    out with no hint. The status now counts the empty slots, and after each pick the bracket scrolls to the next
//    empty slot (cpu-viewer.js showTournament, t.reveal).
// 2. cynoid (Discord general, Dec 11 20:42): the Firefox notice has a "Don't show this again" box, remembered on the
//    device in localStorage.
import { has, squash } from "../tools/source-text.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8");
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};

// --- 1. Tournament: empty-slot count and the next empty slot (Araw) -----------------------------------------------------
const T = await import(
  pathToFileURL(root + "android/web/cpu-tournament.js").href
);
const content = {
  characters: {
    1: { name: "Yami Yugi", sprite: "a.png" },
    2: { name: "Seto Kaiba", sprite: "b.png" },
  },
  cpuDecks: {
    1: [{ label: "Tier 1", main: [1] }],
    2: [{ label: "Tier 1", main: [1] }],
  },
};
for (const size of T.TOURNAMENT_SIZES) {
  const t = T.newTournament(size),
    status = () =>
      /class="t-status[^"]*"[^>]*>([^<]*)</.exec(
        T.tournamentMarkup(t, content),
      )[1];
  const start = () =>
    /<button[^>]*data-cpu="t-start"[^>]*>/.exec(
      T.tournamentMarkup(t, content),
    )[0];
  ok(
    status() === "Tap a slot to choose a duelist.",
    "an empty bracket keeps its first hint",
  );
  ok(
    T.nextEmptySlot(t) === 0,
    "the first empty slot of a new bracket is slot 0",
  );
  // Fill by hand: the left half first, as a phone shows it.
  for (let s = 0; s < size / 2; s++) {
    t.slots[s] = { id: s % 2 ? 2 : 1, tier: 0 };
    ok(T.nextEmptySlot(t, s) === s + 1, "the next empty slot follows the pick");
  }
  ok(
    status() ===
      `${size / 2} of ${size} slots still empty. Tap one to choose a duelist.`,
    `${size}: the status counts the empty slots`,
  );
  ok(/disabled/.test(start()), "Start waits while slots are empty");
  t.slots[size - 1] = { id: 1, tier: 0 };
  ok(
    T.nextEmptySlot(t, size - 1) === size / 2,
    "the search goes round from the last slot",
  );
  for (let s = size / 2; s < size - 1; s++) t.slots[s] = { id: 1, tier: 0 }; // the same duelist more than once is fine
  ok(
    T.filled(t) && T.nextEmptySlot(t, 0) === null,
    "a full bracket has no empty slot",
  );
  ok(
    status() === "Every slot is filled." && !/disabled/.test(start()),
    `${size}: Start is enabled once every slot is filled by hand`,
  );
}
const viewer = read("android/web/cpu-viewer.js");
ok(
  /t\.slots\[t\.picking\]=[^;]*\{id,tier\}/.test(viewer) &&
    /t\.reveal=nextEmptySlot\(t,t\.picking\);t\.picking=null/.test(viewer),
  "a pick marks the next empty slot",
);
ok(
  /if\(t\?\.reveal!=null\)\{const face=this\.root\.querySelector\(`\[data-cpu="t-slot"\]\[data-slot="\$\{t\.reveal\}"\]`\);t\.reveal=null;face\?\.scrollIntoView\?\.\(\{block:'nearest',inline:'nearest'\}\)\}/.test(
    viewer,
  ),
  "the bracket scrolls that slot into view",
);

// --- 2. Firefox notice: "Don't show this again" (cynoid) ----------------------------------------------------------------
const src = read("android/web/mobile.js");
const begin = src.indexOf("const FIREFOX_NOTICE_OFF="),
  end = src.indexOf("\n}", src.indexOf("function firefoxNotice(){")) + 2;
ok(begin > 0 && end > begin, "firefoxNotice found");
const body = src.slice(begin, end);
function run(stored) {
  const store = new Map(stored ? [["ygo-firefox-notice-off", "1"]] : []),
    shown = [],
    listeners = [];
  const localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const document = {
    addEventListener: (type, fn) => listeners.push([type, fn]),
  };
  const make = new Function(
    "document",
    "localStorage",
    "window",
    "modal",
    "compatibilityBrowser",
    "compatibilityEnabled",
    "dialog",
    "esc",
    "btn",
    `${body};return firefoxNotice`,
  );
  const notice = make(
    document,
    localStorage,
    {},
    { open: false },
    () => true,
    () => true,
    (title, html) => shown.push([title, html]),
    (s) => String(s).replace(/'/g, "&#39;"),
    (l) => `<button>${l}</button>`,
  );
  notice();
  const change = listeners.find(([type]) => type === "change")[1];
  const toggle = (checked) =>
    change({
      target: {
        checked,
        matches: (q) => q === "input[data-firefox-notice-off]",
      },
    });
  return { shown, store, toggle };
}
{
  const r = run(false);
  ok(
    r.shown.length === 1 && r.shown[0][0] === "Playing on Firefox",
    "the notice still shows by default",
  );
  ok(
    /<input type="checkbox" data-firefox-notice-off><span>Don&#39;t show this again<\/span>/.test(
      r.shown[0][1],
    ),
    'it has a "Don\'t show this again" box',
  );
  ok(
    /Compatibility Mode is on/.test(r.shown[0][1]) &&
      /<div class="actions"><button>OK<\/button><\/div>$/.test(r.shown[0][1]),
    "the rest of the notice is unchanged",
  );
  r.toggle(true);
  ok(
    r.store.get("ygo-firefox-notice-off") === "1",
    "ticking the box remembers it",
  );
  r.toggle(false);
  ok(!r.store.has("ygo-firefox-notice-off"), "unticking forgets it");
}
ok(
  run(true).shown.length === 0,
  "once remembered, the notice is not shown again",
);

// --- New strings are in the translation script (run by the coordinator) ------------------------------------------------
const terms = read("tools/i18n/add_dec11c_ui3_terms.py");
for (const key of [
  "'{0} of {1} slots still empty. Tap one to choose a duelist.'",
  `"Don't show this again"`,
])
  ok(has(terms, key), "translated: " + key);

console.log(`test_ui3_dec11c: ${checks} checks passed`);
