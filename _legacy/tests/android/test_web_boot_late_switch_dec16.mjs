// Discord Dec 16 (iPhone): after 0.2.63 a web player got the new deck builder drawn with the old mobile.css.
// web-boot gave up waiting for the new worker after 6 s; on a slow phone the worker took over a moment later,
// so new modules loaded under the stylesheet the page had already loaded. A late switch must reload the page.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs
  .readFileSync(new URL("../tools/pwa/web-boot.js", import.meta.url), "utf8")
  .replace(/\r/g, "");

async function boot({ switchAfter, blocked = false }) {
  const listeners = {},
    calls = { reloads: 0, imports: 0 };
  // Time runs 1000x faster so the 20 s wait takes 20 ms.
  const fast = (fn, ms) => setTimeout(fn, (ms || 0) / 1000);
  const sw = {
    controller: {},
    addEventListener(type, fn, opts) {
      (listeners[type] ??= []).push({ fn, once: opts?.once });
    },
    removeEventListener(type, fn) {
      listeners[type] = (listeners[type] || []).filter((l) => l.fn !== fn);
    },
    fire(type, data) {
      for (const l of [...(listeners[type] || [])]) {
        if (l.once) this.removeEventListener(type, l.fn);
        l.fn(data);
      }
    },
    async getRegistration() {
      return registration;
    },
  };
  const waiting = {
    postMessage(msg) {
      assert.equal(msg.type, "SKIP_WAITING");
      if (blocked)
        fast(
          () => sw.fire("message", { data: { type: "UPDATE_BLOCKED" } }),
          10,
        );
      else if (switchAfter != null)
        fast(() => sw.fire("controllerchange", {}), switchAfter);
    },
  };
  const registration = { installing: null, waiting, async update() {} };
  const store = {};
  const context = vm.createContext({
    console,
    Promise,
    Date,
    URL,
    AbortController,
    clearTimeout,
    setTimeout: fast,
    navigator: { onLine: true, serviceWorker: sw },
    window: {},
    document: { querySelector: () => null },
    sessionStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => {
        store[k] = v;
      },
    },
    location: {
      reload() {
        calls.reloads++;
      },
    },
    fetch: async () => ({ ok: true, json: async () => ({ version: "9.9.9" }) }),
    __import: async () => {
      calls.imports++;
    },
  });
  const script = source
    .replace(
      "import {replayVersion} from './replay-version.js';",
      "const replayVersion='9.9.8';",
    )
    .replace(/import\('\.\/(mobile|pwa)\.js'\)/g, "__import()");
  vm.runInContext(script, context);
  await new Promise((r) => setTimeout(r, 200));
  return calls;
}

// Quick switch: reloads before the game modules load.
let c = await boot({ switchAfter: 500 });
assert.equal(c.reloads, 1, "quick switch reloads");
assert.equal(c.imports, 0, "no game modules before the reload");

// Slow phone: the switch lands after the wait (30 s > 20 s). The game booted, so the late switch must reload once.
c = await boot({ switchAfter: 30000 });
assert.equal(c.reloads, 1, "late switch reloads the page");

// Another game tab open: the update is blocked, the current copy boots and nothing reloads.
c = await boot({ blocked: true });
assert.equal(c.reloads, 0, "blocked update keeps the current copy");
assert.equal(c.imports, 2, "blocked update boots the game");

console.log("test_web_boot_late_switch_dec16: all passed");
