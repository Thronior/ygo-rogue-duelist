// Shadow Betting update notes and the bell (user, 2026-11-29): the standalone pops new notes up once per new version, the
// full game never pops them up, and the bell lists only Shadow Betting's own entries.
import assert from "node:assert/strict";
import fs from "node:fs";
const rows = new Map();
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: (k) => rows.delete(k),
};
globalThis.location = { hostname: "127.0.0.1", href: "http://127.0.0.1/" };
globalThis.window = { addEventListener() {} };
globalThis.addEventListener = () => {};
globalThis.document = {
  hidden: false,
  addEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({}),
};
if (!globalThis.navigator) globalThis.navigator = {};
const M = await import("./web/idle-bets-model.js");
const N = await import("./web/idle-bets-notes.js");
const { DuelBets } = await import("./web/idle-bets.js");
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

// ---- the one source: every entry has a version, a date and the same lines in all 9 languages, newest first ----
const source = JSON.parse(
  fs.readFileSync(
    new URL("./web/idle-bets-notes.json", import.meta.url),
    "utf8",
  ),
);
assert.ok(source.entries.length >= 1);
const LANGS = ["en", "de", "es", "fr", "it", "ja", "ko", "pt", "zh"];
for (const e of source.entries) {
  assert.match(
    e.version,
    /^\d+\.\d+$/,
    "version 1.0, 1.1... (tools/shadow_betting_version.py)",
  );
  assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
  for (const l of LANGS) {
    assert.ok(
      Array.isArray(e.notes[l]) && e.notes[l].length === e.notes.en.length,
      `${e.version}: ${l} has every line`,
    );
    for (const line of e.notes[l]) assert.ok(line.trim());
  }
}
assert.deepEqual(
  source.entries.map((e) => e.date),
  [...source.entries.map((e) => e.date)].sort().reverse(),
  "newest first",
);
assert.equal(
  new Set(source.entries.map((e) => e.version)).size,
  source.entries.length,
  "versions are unique",
);
const today = source.entries
  .find((e) => e.version === "1.0")
  .notes.en.join(" "); // v1.0 (2026-11-29)
for (const w of [
  "Language",
  "Cloud save",
  "Sound",
  "Destiny",
  "tutorial",
  "Full screen",
])
  assert.ok(today.includes(w), "the first entry covers: " + w);

// ---- pure rules ----
const E = [
  {
    version: "2026.1201",
    date: "2026-12-01",
    notes: { en: ["c"], de: ["c-de"] },
  },
  { version: "2026.1130", date: "2026-11-30", notes: { en: ["b"] } },
  { version: "2026.1129", date: "2026-11-29", notes: { en: ["a"] } },
];
assert.equal(
  N.popupDecision(E, null),
  "show",
  "a player who never saw notes gets the newest",
);
assert.equal(N.popupDecision(E, "2026.1130"), "show");
assert.equal(N.popupDecision(E, "2026.1201"), "none", "already seen");
assert.equal(N.popupDecision([], null), "none");
assert.equal(
  N.popupDecision(E, null, { freshPlayer: true }),
  "mark",
  "a brand-new player is not greeted with notes",
);
assert.deepEqual(
  N.unseen(E, "2026.1129").map((e) => e.version),
  ["2026.1201", "2026.1130"],
  "the pop-up shows everything since the last one seen",
);
assert.deepEqual(
  N.unseen(E, "gone").map((e) => e.version),
  ["2026.1201"],
);
assert.deepEqual(N.linesFor(E[0], "de"), ["c-de"]);
assert.deepEqual(N.linesFor(E[1], "de"), ["b"], "missing language: English");
const html = N.notesHtml(E, "en", esc);
assert.ok(
  html.includes("data-no-i18n"),
  "already translated: the page does not re-translate it",
);
assert.equal((html.match(/<article/g) || []).length, 3);

// ---- a DuelBets stub: what the bell and pop-up use ----
const requests = [];
globalThis.fetch = async (url) => {
  requests.push(String(url));
  if (String(url) === "idle-bets-notes.json")
    return new Response(JSON.stringify(source));
  return new Response("{}", { status: 404 });
};
function game({ notesPopup, freshPlayer = false }) {
  const g = Object.create(DuelBets.prototype);
  const modals = [];
  Object.assign(g, {
    notesPopup,
    freshPlayer,
    el: {},
    language: () => "de",
    state: {
      ...M.newState(),
      guide: M.GUIDE_DONE,
      pendingRun: true,
      tips: { cheer: true },
    },
    boards: [],
    cheerStep() {},
    save() {},
    root: { querySelector: (q) => (q === ".db-bell .db-dot" ? g.dot : null) },
    dot: { hidden: true },
    modal(title, body) {
      modals.push({ title, body });
      return { classList: { add() {} } };
    },
  });
  g.modals = modals;
  return g;
}
const tick = (g, ms) => {
  for (let t = 0; t < ms; t += 250) DuelBets.prototype.step.call(g, 250);
};
const settle = () => new Promise((r) => setTimeout(r, 20));

// Standalone: new notes pop up once, the bell has a dot until then, and the next start stays quiet.
{
  rows.clear();
  N.resetNotesCache();
  const g = game({ notesPopup: true });
  g.checkNotes();
  await settle();
  assert.equal(g.dot.hidden, false, "the bell shows an unread dot");
  assert.equal(g.notesDue, true);
  tick(g, 1000);
  await settle();
  assert.equal(g.modals.length, 1, "pops up once on launch");
  assert.match(g.modals[0].title, /What's new/);
  assert.ok(
    g.modals[0].body.includes(source.entries[0].notes.de[0]),
    "in the player's language",
  );
  assert.equal(
    rows.get(N.NOTES_SEEN_KEY),
    source.entries[0].version,
    "remembers the last version seen",
  );
  assert.equal(g.dot.hidden, true, "the dot goes once it is read");
  tick(g, 5000);
  await settle();
  assert.equal(g.modals.length, 1, "only once");
  const again = game({ notesPopup: true });
  again.checkNotes();
  await settle();
  tick(again, 3000);
  await settle();
  assert.equal(again.modals.length, 0, "the next start: no pop-up");
  assert.equal(again.dot.hidden, true);
  // A newer entry pops up again, just that one.
  const newer = {
    ...source,
    entries: [
      {
        version: "2099.0101",
        date: "2099-01-01",
        notes: Object.fromEntries(LANGS.map((l) => [l, ["next " + l]])),
      },
      ...source.entries,
    ],
  };
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify(newer));
  };
  N.resetNotesCache();
  const later = game({ notesPopup: true });
  later.checkNotes();
  await settle();
  tick(later, 1000);
  await settle();
  assert.equal(later.modals.length, 1, "a new version pops up once more");
  assert.ok(later.modals[0].body.includes("next de"));
  assert.ok(
    !later.modals[0].body.includes(source.entries[0].notes.de[0]),
    "only what is new",
  );
  // It waits for an open window, a tip or a Destiny Duel.
  rows.delete(N.NOTES_SEEN_KEY);
  const busy = game({ notesPopup: true });
  busy.checkNotes();
  await settle();
  busy.destiny = {};
  tick(busy, 3000);
  await settle();
  assert.equal(busy.modals.length, 0, "not during a Destiny Duel");
  busy.destiny = null;
  tick(busy, 1000);
  await settle();
  assert.equal(busy.modals.length, 1);
  // A brand-new player: remembered, never popped up.
  rows.clear();
  const fresh = game({ notesPopup: true, freshPlayer: true });
  fresh.checkNotes();
  await settle();
  tick(fresh, 3000);
  await settle();
  assert.equal(fresh.modals.length, 0);
  assert.equal(rows.get(N.NOTES_SEEN_KEY), "2099.0101");
  assert.equal(fresh.dot.hidden, true);
}

// Full game: never pops up and never marks anything; the bell lists only Shadow Betting's entries.
{
  rows.clear();
  N.resetNotesCache();
  requests.length = 0;
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify(source));
  };
  const g = game({ notesPopup: false });
  g.checkNotes();
  await settle();
  tick(g, 10000);
  await settle();
  assert.equal(g.modals.length, 0, "the full game never pops the notes up");
  assert.equal(g.dot.hidden, true, "no unread dot in the full game");
  assert.equal(requests.length, 0, "nothing fetched until the bell is opened");
  await g.openNotes();
  assert.equal(g.modals.length, 1);
  assert.equal(g.modals[0].title, "Update notes");
  assert.deepEqual(
    requests,
    ["idle-bets-notes.json"],
    "the bell reads only Shadow Betting's notes, not the game's patch notes",
  );
  assert.equal(
    (g.modals[0].body.match(/<article/g) || []).length,
    source.entries.length,
    "every Shadow Betting entry",
  );
  assert.equal(
    rows.get(N.NOTES_SEEN_KEY),
    undefined,
    "the full game keeps no seen marker",
  );
}
console.log("Shadow Betting update notes tests passed");
