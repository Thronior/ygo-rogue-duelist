// Imported by mobile.js, mod-deck-test.js and mod-loader.js. The other side of the conversation is mod-maker/test-in-game.js.
// Messages (window.postMessage; the type names are a contract with the Maker, keep them): Maker to game "ygo-mod-test" { zip, scenario };
// game to Maker "ygo-mod-test-ready" { protocol: 1 }, "-started" { name, version, problems }, "-error", "-duel" and "-log".
// Testing a mod from the Mod Maker (docs/modding/DESIGN.md, Dec 7 2026). "Test in game" in the Maker opens the game with
// "?modtest" and sends the mod's ZIP by postMessage. After the player agrees, the game restarts with only that mod (and
// installed mods it needs), on a test save of its own, uploading nothing. "Test in game" again sends the new version and
// the game restarts with it; the game sends its start and its errors back to the Maker.
// The test lives in IndexedDB "ygo-mod-test" under a token kept in sessionStorage, so it belongs to this tab only.
import { readZip } from './mod-zip.js';
import { inspectMod, describeMod, modIcon } from './mod-format.js';

// DB: the IndexedDB database (stores "tests" and "saves", keyed by test token). TOKEN: the sessionStorage key holding this tab's test token.
// KEEP: how long (7 days, in ms) an unused old test is kept. MAX_LOGS: errors sent to the Maker per test.
const DB = 'ygo-mod-test',
  TOKEN = 'ygo-mod-test',
  KEEP = 7 * 864e5,
  MAX_LOGS = 60;
// Longest error text sent to the Maker, and the largest "Test in a duel" setup kept (characters of JSON, 64 KB).
const MAX_LOG_CHARS = 800,
  MAX_SCENARIO_CHARS = 65536;
// The test's mod record sorts after every installed mod.
const LAST_IN_ORDER = 1e6;
// Code files named in the "This mod contains code" warning before "…".
const CODE_FILES_SHOWN = 8;
// The "ready" hello goes to the Maker every HELLO_EVERY_MS until the mod arrives, for at most HELLO_FOR_MS.
const HELLO_EVERY_MS = 1000,
  HELLO_FOR_MS = 60000;
const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// mobile.js: starts a test duel in the running game; false when it cannot now (a run duel, a lesson, an online room).
let testDuelStarter = null;
// Lets mobile.js register how to start a test duel in the running game.
export function setTestDuelStarter(starter) {
  testDuelStarter = starter;
}
// True when the page was opened with ?modtest.
export const testRequested = () => new URLSearchParams(globalThis.location?.search || '').has('modtest');

// Opens the test database.
function db() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('tests');
      request.result.createObjectStore('saves');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// Runs one IndexedDB request on a store and resolves with its result once the transaction completes.
async function op(store, mode, makeRequest) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, mode),
      request = makeRequest(tx.objectStore(store));
    tx.oncomplete = () => {
      database.close();
      resolve(request?.result);
    };
    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };
  });
}
// This tab's test token from sessionStorage, or null.
const token = () => {
  try {
    return sessionStorage.getItem(TOKEN);
  } catch {
    return null;
  }
};

// The test this tab runs, or null.
export async function currentTest() {
  const testToken = token();
  return testToken ? (await op('tests', 'readonly', store => store.get(testToken))) || null : null;
}

// The test's own save. Its first start reads a copy of the normal save (never writes it), or starts a new save.
export const testSave = {
  async load(test) {
    const saved = await op('saves', 'readonly', store => store.get(test.token));
    if (saved !== undefined) return saved;
    if (test.fresh) return '{}';
    return globalThis.ShadowNative ? await ShadowNative.load() : localStorage.getItem('shadow-run-mobile') || '{}';
  },
  store: (test, data) => op('saves', 'readwrite', store => store.put(data, test.token)).then(() => true)
};

// ---- Asking the player -----------------------------------------------------------------------------------------------
// The full-screen waiting / question box (.mod-test-wait); reuses it if already open.
function overlay(html) {
  let el = document.querySelector('.mod-test-wait');
  if (!el) {
    el = document.createElement('div');
    el.className = 'mod-test-wait';
    document.body.append(el);
  }
  el.innerHTML = `<div class="mod-test-box mod-manager">${html}</div>`;
  return el;
}
// Removes the "waiting for the Mod Maker" box.
const closeOverlay = () => document.querySelector('.mod-test-wait')?.remove();
// Posts to the Maker window that opened this tab, if any.
const reply = (origin, message) => {
  try {
    window.opener?.postMessage(message, origin);
  } catch {}
};
// Forgets the test token and reloads the game without ?modtest.
function leaveTest() {
  try {
    sessionStorage.removeItem(TOKEN);
  } catch {}
  const url = new URL(location.href);
  url.searchParams.delete('modtest');
  location.replace(url.href);
}
// Deletes tests (and their saves) other than `keep` that are older than KEEP.
async function forgetOld(keep) {
  const now = Date.now(),
    tests = await op('tests', 'readonly', store => store.getAll()),
    old = tests.filter(test => test.token !== keep && now - test.at > KEEP).map(test => test.token);
  for (const oldToken of old) {
    await op('tests', 'readwrite', store => store.delete(oldToken));
    await op('saves', 'readwrite', store => store.delete(oldToken));
  }
}
// scenario: the Maker's "Test in a duel" setup (mod-test-duel.js), or null for a plain test. Kept as plain JSON, 64 KB at most.
const cleanScenario = scenario => {
  try {
    const text = JSON.stringify(scenario ?? null);
    return text.length < MAX_SCENARIO_CHARS && scenario && typeof scenario === 'object' ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};
// Stores the test (its mod record, save choice and duel setup) and reloads; on reload the game starts with only this mod.
// The record is shaped like an installed mod (enabled, trusted, sorted last).
async function startTest(info, files, origin, test, fresh = false, scenario = null) {
  const testToken = test?.token || crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const record = {
    id: info.manifest.id,
    manifest: info.manifest,
    files,
    code: info.code,
    hash: info.hash,
    size: info.size,
    enabled: true,
    trusted: true,
    order: LAST_IN_ORDER,
    installedAt: Date.now()
  };
  await op('tests', 'readwrite', store =>
    store.put(
      {
        token: testToken,
        origin,
        fresh: test ? test.fresh : fresh,
        at: Date.now(),
        record,
        scenario: cleanScenario(scenario)
      },
      testToken
    )
  );
  try {
    sessionStorage.setItem(TOKEN, testToken);
  } catch {}
  await forgetOld(testToken).catch(() => {});
  location.reload();
}
// The mod's icon as an <img> (an object URL), or "".
const iconTag = (files, manifest) => {
  const blob = modIcon(files, manifest);
  return blob ? `<img class="mod-icon" src="${URL.createObjectURL(blob)}" alt="">` : '';
};
// test: the running test when a new version arrives (keeps its save), or null for the first start.
function ask(info, files, origin, test, scenario = null) {
  const { manifest, code } = info;
  const box = overlay(`<h2>Test a mod</h2>
  <p class="mod-head">${iconTag(files, manifest)}<span>The Mod Maker at <b>${esc(origin)}</b> wants to test <b>${esc(manifest.name)}</b> v${esc(manifest.version)}${manifest.author ? ' by ' + esc(manifest.author) : ''}.</span></p>
  <p class="muted">${esc(describeMod(files).join(' · ') || 'No changes found.')}</p>
  ${code.length ? `<div class="mod-warning"><b>This mod contains code.</b><p>Code can do anything the game can do on this device, including reading and changing your save. Only test it if you trust where it comes from.</p><p class="muted">${esc(code.slice(0, CODE_FILES_SHOWN).join(', '))}${code.length > CODE_FILES_SHOWN ? '…' : ''}</p></div>` : ''}
  <p>The test uses a save of its own and uploads nothing. Your normal save is not changed, and installed mods are off during the test.</p>
  ${
    test
      ? ''
      : `<label class="mod-test-choice"><input type="radio" name="mod-test-save" value="copy" checked> Start from a copy of my save</label>
  <label class="mod-test-choice"><input type="radio" name="mod-test-save" value="fresh"> Start from a new save</label>`
  }
  <div class="actions"><button class="primary" data-test="start">${test ? 'Restart with this version' : 'Start the test'}</button><button data-test="leave">${test ? 'Keep the current version' : 'Play without it'}</button></div>`);
  box.querySelector('[data-test=start]').onclick = async e => {
    e.currentTarget.disabled = true;
    try {
      await startTest(
        info,
        files,
        origin,
        test,
        box.querySelector('[name=mod-test-save]:checked')?.value === 'fresh',
        scenario
      );
    } catch (error) {
      e.currentTarget.disabled = false;
      reply(origin, { type: 'ygo-mod-test-error', message: error.message });
      alert(error.message);
    }
  };
  box.querySelector('[data-test=leave]').onclick = () => (test ? closeOverlay() : leaveTest());
}
// Handles the Maker's ZIP. In order: a deck test of the same version runs at once; a new duel setup of the same version
// starts in the open game; the same mod with no new code files restarts silently; anything else asks the player first.
async function received(e, test) {
  try {
    const files = await readZip(e.data.zip),
      info = await inspectMod(files);
    // A new version of the same mod with no new code file restarts at once; anything else is asked again.
    const known = new Set(test?.record.code || []);
    // The Maker's deck test of the same mod version runs at once, without a restart (mod-deck-test.js).
    if (test && e.data.scenario?.deckTest && info.hash === test.record.hash) {
      const deckTest = await import('./mod-deck-test.js');
      if (deckTest.deckTestReady()) {
        void deckTest.runDeckTest(e.data.scenario.deckTest);
        return;
      }
    }
    // Faster test duels (user, 2026-12-10: "figure out how to create a faster loading duel test"): the same mod version
    // with a new "Test in a duel" setup starts that duel in the open game, with no restart and no new loading. The setup is
    // kept with the test, so a reload opens it again.
    const scenario = cleanScenario(e.data.scenario);
    if (test && scenario && !scenario.deckTest && info.hash === test.record.hash && testDuelStarter) {
      await op('tests', 'readwrite', store => store.put({ ...test, at: Date.now(), scenario }, test.token));
      if (await testDuelStarter(scenario)) {
        reply(e.origin, { type: 'ygo-mod-test-duel' });
        return;
      }
    }
    if (test && info.manifest.id === test.record.id && info.code.every(path => known.has(path)))
      await startTest(info, files, test.origin, test, false, e.data.scenario);
    else ask(info, files, e.origin, test, e.data.scenario);
  } catch (error) {
    reply(e.origin, { type: 'ygo-mod-test-error', message: error.message });
    if (!test)
      overlay(
        `<h2>Mod test</h2><p class="mod-note warn">${esc(error.message)}</p><p>Waiting for the Mod Maker…</p><div class="actions"><button data-test="leave">Play without it</button></div>`
      ).querySelector('[data-test=leave]').onclick = leaveTest;
  }
}
// Runs `task` once document.body exists.
const whenReady = task =>
  document.body ? task() : document.addEventListener('DOMContentLoaded', task, { once: true });

// No test yet: wait for the Maker's mod. Never resolves (the game restarts with the test, or without "?modtest").
export function waitForTest() {
  return new Promise(() =>
    whenReady(() => {
      const opener = window.opener;
      const box = overlay(
        `<h2>Mod test</h2><p>${opener ? 'Waiting for the Mod Maker…' : 'Open this page with "Test in game" in the Mod Maker.'}</p><div class="actions"><button data-test="leave">Play without it</button></div>`
      );
      box.querySelector('[data-test=leave]').onclick = leaveTest;
      if (!opener) return;
      // Tells the Maker this tab is ready; repeated every HELLO_EVERY_MS for HELLO_FOR_MS until the mod arrives.
      const hello = () => {
        try {
          opener.postMessage({ type: 'ygo-mod-test-ready', protocol: 1 }, '*');
        } catch {}
      };
      hello();
      const timer = setInterval(hello, HELLO_EVERY_MS);
      setTimeout(() => clearInterval(timer), HELLO_FOR_MS);
      addEventListener('message', e => {
        if (e.source === opener && e.data?.type === 'ygo-mod-test') {
          clearInterval(timer);
          received(e, null);
        }
      });
    })
  );
}

// A test is running: a banner at the top, new versions accepted only from the Maker window that started it (same
// origin), and errors forwarded to the Maker.
export function watchTest(test) {
  let logs = 0;
  // Sends an error to the Maker (at most MAX_LOGS per test).
  const log = message => {
    if (logs++ < MAX_LOGS)
      reply(test.origin, { type: 'ygo-mod-test-log', message: String(message).slice(0, MAX_LOG_CHARS) });
  };
  addEventListener('error', e => log(e.message || 'An error happened.'));
  addEventListener('unhandledrejection', e => log(e.reason?.message || String(e.reason)));
  addEventListener('message', e => {
    if (e.source === window.opener && e.origin === test.origin && e.data?.type === 'ygo-mod-test') received(e, test);
  });
  whenReady(() => {
    const el = document.createElement('div');
    el.className = 'mod-test-banner';
    el.textContent = `Testing ${test.record.manifest.name} v${test.record.manifest.version} · test save · nothing uploaded`;
    document.body.append(el);
  });
}
// The game finished starting: tell the Maker, with any problem the mod has.
export function reportTest(test, problems) {
  reply(test.origin, {
    type: 'ygo-mod-test-started',
    name: test.record.manifest.name,
    version: test.record.manifest.version,
    problems
  });
}
