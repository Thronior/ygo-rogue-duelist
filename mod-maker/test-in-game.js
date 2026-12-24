// "Test in game": opens the game with "?modtest" and sends it this mod's ZIP by postMessage (the game's mod-test.js). The
// game asks the player, then restarts with only this mod, on a test save, uploading nothing. Clicking again sends the new
// version to the same game tab, which restarts with it. The game sends back its start, the mod's problems and errors.
// The live webapp has the mod loader since 0.2.56 (2026-12-09), so every Maker opens it (user, 2026-12-09: the
// mod-game test build is no longer updated).
// The mods it needs (deps.js, Discord #51/58) go with it; the game loads them for the test without installing them.
import { dependencyZips } from "./deps.js";
const KEY = "ygo-mod-maker-game-url",
  DEFAULT = "https://ygo-rogue.pages.dev/";
// The game's address: the saved one, else the live webapp.
export const gameURL = () => {
  try {
    return localStorage.getItem(KEY) || DEFAULT;
  } catch {
    return DEFAULT;
  }
};
// Saves a new game address (empty restores the default) and returns the one in use; throws for a non-http(s) one.
export function setGameURL(value) {
  const text = String(value || "").trim();
  if (!text) {
    localStorage.removeItem(KEY);
    return DEFAULT;
  }
  const url = new URL(text);
  if (!/^https?:$/.test(url.protocol))
    throw Error("The game address must start with http:// or https://.");
  localStorage.setItem(KEY, url.href);
  return url.href;
}
// Messages go only to, and are only accepted from, the game's origin.
const origin = () => new URL(gameURL()).origin;

// win: the game tab; pending: the job waiting for that tab to say it is ready; listener: the test page's redraw.
let win = null,
  pending = null,
  listener = () => {};
// What the test page shows: {text, level ('', 'ok', 'error'), log: [{level, text}]}.
export const testState = { text: "", level: "", log: [] };
// Sets the test page's redraw function.
export function onTestChange(fn) {
  listener = fn;
}
// Sets the status line.
function set(text, level = "") {
  testState.text = text;
  testState.level = level;
  listener();
}
// Adds a log line (newest first, at most 100).
function log(text, level = "error") {
  testState.log.unshift({ level, text, at: new Date().toLocaleTimeString() });
  testState.log.length = Math.min(testState.log.length, 100);
  listener();
}

// Sends {type: 'ygo-mod-test', zip, scenario} (the ZIP bytes are transferred, not copied); the game's mod-test.js
// reads these names. scenario: a "Test in a duel" setup (test-duel.js) the game opens a duel with once it has
// started, or null.
function send({ bytes, scenario }) {
  const deps = dependencyZips();
  win.postMessage(
    { type: "ygo-mod-test", zip: bytes, scenario, deps },
    origin(),
    [bytes, ...deps],
  );
}
// makeZip: () => Promise<Blob>.
export async function testInGame(makeZip, scenario = null) {
  if (!scenario || typeof scenario !== "object" || scenario instanceof Event)
    scenario = null; // a click handler's event is no scenario
  const job = { bytes: await (await makeZip()).arrayBuffer(), scenario };
  if (win && !win.closed) {
    send(job);
    win.focus();
    set(
      scenario
        ? "Sent the test duel: the game restarts with it."
        : "Sent the new version: the game restarts with it.",
    );
    return;
  }
  const url = new URL(gameURL());
  url.searchParams.set("modtest", "1");
  pending = job;
  win = window.open(url.href, "ygo-mod-test");
  if (!win) {
    pending = null;
    throw Error(
      "The browser blocked the game window. Allow pop-ups for this page, then try again.",
    );
  }
  set("Opening the game…");
}

// Answers from the game tab (mod-test.js): ygo-mod-test-ready, -started, -duel, -error and -log. These type names are
// the protocol with the game, so they must stay.
addEventListener("message", (e) => {
  if (!win || e.source !== win || e.origin !== origin()) return;
  const d = e.data || {};
  if (d.type === "ygo-mod-test-ready") {
    if (pending) {
      const b = pending;
      pending = null;
      send(b);
    }
    set('In the game tab: choose "Start the test".');
  } else if (d.type === "ygo-mod-test-started") {
    // A game tab still running an older test (the Maker was reloaded): send it the new version.
    if (pending) {
      const b = pending;
      pending = null;
      send(b);
      set("Sent the new version: the game restarts with it.");
      return;
    }
    set(
      `${d.name} v${d.version} is running in the game.`,
      d.problems?.length ? "error" : "ok",
    );
    for (const p of d.problems || []) log(p);
  }
  // The same mod version: the game opened the test duel at once, without restarting (the game's mod-test.js).
  else if (d.type === "ygo-mod-test-duel")
    set("The test duel started in the game (same version, no restart).", "ok");
  else if (d.type === "ygo-mod-test-error") {
    set("The game could not use the mod.", "error");
    log(d.message);
  } else if (d.type === "ygo-mod-test-log") log(d.message);
});
