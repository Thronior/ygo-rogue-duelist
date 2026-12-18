// Dual screens on desktop browsers (Dec 15): a real Chrome window runs the web bridge (dual-screen-web.js) with the
// game's host (dual-screen-host.js) and opens the real second-screen page (dual-screen-panel.html) as a pop-up window.
// Two monitors are faked (screen.isExtended, getScreenDetails), so the window opens on the same screen here.
// Checks: the switch opens the window from a click, the panel renders the game's
// read-only JSON in the player's language, its Copy snapshot reaches the game, closing the window tells the game (the
// switch stays on), a reload of the game re-adopts a window that is still open, and switching off closes it.
//   runtime/ai/node.exe android/test_dual_screen_web_popup.cjs
const { chromium } = require("../tools/require-module.cjs").requireModule(
  "playwright",
);
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
process.env.TEMP = process.env.TMP = path.resolve("temp");
const web = path.resolve(__dirname, "web");
const TYPES = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const HOST = `<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><div id="app"><button id="on">Dual screens on</button><button id="off">off</button><p id="state">draft</p></div>
<script type="module">
import {createWebBridge} from './dual-screen-web.js';import {installDualScreen} from './dual-screen-host.js';
const notices=[];
const lang=localStorage.getItem('lang')||'en';
const t=text=>lang==='fr'?({'Cards':'Cartes','Current deck':'Deck actuel','Copy snapshot':'Copier l\\'instantané'}[text]||text):text;
const bridge=createWebBridge({load:()=>localStorage.getItem('dual')==='1',save:on=>localStorage.setItem('dual',on?'1':'0'),notify:k=>notices.push(k),changed:()=>{}});
const snapshot=()=>({screen:'draft',character:'Yugi Muto',lp:8000,gold:40,relics:[],offers:[],inventory:[],
 deck:[{id:46986414,name:'Dark Magician',type:'Normal Monster',race:'Spellcaster',attribute:'DARK',level:7,atk:2500,def:2100,text:'The ultimate wizard in terms of attack and defense.',count:1,limit:3}],
 opponentHand:['Secret Card'],enemyField:[{name:'Face-down card',faceDown:true}]});
installDualScreen({read:snapshot,copyText:async()=>true,bridge,translate:t,language:()=>lang});
window.__dual={bridge,notices,active:()=>window.RogueDualScreen.active};
document.querySelector('#on').onclick=()=>bridge.setEnabled(true);document.querySelector('#off').onclick=()=>bridge.setEnabled(false);
</script></body></html>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, why, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw Error("timed out: " + why);
    await sleep(50);
  }
}
(async () => {
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  let checks = 0;
  const ok = (v, why) => {
    assert(v, why);
    checks++;
  };
  try {
    const context = await browser.newContext({
      viewport: { width: 1000, height: 700 },
    });
    // Two monitors side by side; the game is on the left one.
    await context.addInitScript(() => {
      Object.defineProperty(Screen.prototype, "isExtended", {
        configurable: true,
        get: () => true,
      });
      const left = {
        left: 0,
        top: 0,
        availLeft: 0,
        availTop: 0,
        availWidth: 1920,
        availHeight: 1040,
        width: 1920,
        height: 1080,
        isPrimary: true,
        label: "Left",
      };
      const right = {
        left: 1920,
        top: 0,
        availLeft: 1920,
        availTop: 0,
        availWidth: 1280,
        availHeight: 1000,
        width: 1280,
        height: 1024,
        isPrimary: false,
        label: "Right",
      };
      window.getScreenDetails = async () => ({
        screens: [left, right],
        currentScreen: left,
        addEventListener() {},
      });
    });
    await context.route("http://dual.test/**", (route) => {
      const name = decodeURIComponent(
        new URL(route.request().url()).pathname.slice(1),
      );
      if (name === "host.html")
        return route.fulfill({ contentType: TYPES[".html"], body: HOST });
      const file = path.join(web, name);
      if (!file.startsWith(web) || !fs.existsSync(file))
        return route.fulfill({ status: 404, body: "" });
      return route.fulfill({
        contentType: TYPES[path.extname(file)] || "application/octet-stream",
        body: fs.readFileSync(file),
      });
    });
    const game = await context.newPage();
    const errors = [];
    game.on("pageerror", (e) => errors.push(e.message));
    await game.goto("http://dual.test/host.html");
    await game.evaluate(() => localStorage.setItem("lang", "fr"));
    await game.reload();
    await until(() => game.evaluate(() => !!window.__dual), "host ready");
    ok(
      await game.evaluate(() => window.__dual.bridge.supported()),
      "two monitors: the switch would show",
    );
    ok(
      !(await game.evaluate(() => window.__dual.active())),
      "nothing runs before the switch is on",
    );
    const [panel] = await Promise.all([
      context.waitForEvent("page"),
      game.click("#on"),
    ]);
    const panelErrors = [];
    panel.on("pageerror", (e) => panelErrors.push(e.message));
    panel.on("console", (m) => {
      if (m.type() === "error") panelErrors.push(m.text());
    });
    await panel.waitForLoadState();
    ok(
      panel.url() === "http://dual.test/dual-screen-panel.html",
      "the switch opens the second-screen page",
    );
    await until(
      () => game.evaluate(() => window.__dual.active()),
      "panel said hello and the host is active",
    );
    ok(true, "host active after the panel loaded");
    // Placement on the other monitor (moveTo/resizeTo) is checked in test_dual_screen_web.mjs: headless Chrome has one
    // real screen and keeps the window on it.
    const text = await until(async () => {
      const t = await panel.evaluate(() => document.body.innerText);
      return /Dark Magician/.test(t) ? t : null;
    }, "panel shows the deck");
    ok(/Dark Magician/.test(text), "the panel shows the game's deck");
    ok(/Cartes/.test(text), "in the player's language (French labels)");
    ok(!/Secret Card/.test(text), "never the opponent's hand");
    ok(
      (await panel.evaluate(() => document.documentElement.lang)) === "fr",
      "the panel page takes the language",
    );
    const csp = await panel.evaluate(
      () =>
        document.querySelector('meta[http-equiv="Content-Security-Policy"]')
          ?.content || "",
    );
    ok(
      /default-src 'none'/.test(csp) && /connect-src 'none'/.test(csp),
      "the panel page has the locked-down CSP",
    );
    // The panel's Copy snapshot opens the game's snapshot window.
    const copy = panel.locator("button", { hasText: "Copier l'instantané" });
    ok(
      (await copy.count()) === 1,
      "the panel's Copy snapshot button is translated",
    );
    await copy.click();
    await until(
      () =>
        game.evaluate(
          () => !!document.querySelector("#dual-screen-export[open]"),
        ),
      "snapshot window in the game",
    );
    ok(true, "the panel's Copy snapshot opens the game's window");
    await game.evaluate(() =>
      document.querySelector("#dual-screen-export").close(),
    );
    // A reload of the game: the window stays open and says hello again.
    await game.reload();
    await until(() => game.evaluate(() => !!window.__dual), "host ready again");
    await until(
      () => game.evaluate(() => window.__dual.active()),
      "the open window is adopted again after a reload",
      8000,
    );
    ok(true, "reload re-adopts the open window");
    ok(
      await game.evaluate(() => window.__dual.bridge.open()),
      "the bridge knows the window is open",
    );
    // The player closes the window: the game hears it, the switch stays on.
    await panel.close();
    await until(
      () => game.evaluate(() => window.__dual.notices.includes("closed")),
      "closed notice",
      6000,
    );
    ok(
      await game.evaluate(
        () => window.__dual.bridge.enabled() && !window.__dual.active(),
      ),
      "switch stays on, host idle",
    );
    // Open second screen (reopen) from a click, then switching off closes it.
    await game.evaluate(() => {
      document.querySelector("#on").onclick = () =>
        window.__dual.bridge.reopen();
    });
    const [again] = await Promise.all([
      context.waitForEvent("page"),
      game.click("#on"),
    ]);
    await until(
      () => game.evaluate(() => window.__dual.active()),
      "reopened window active",
    );
    ok(true, "Open second screen opens it again");
    await game.click("#off");
    await until(() => again.isClosed(), "switching off closes the window");
    ok(
      !(await game.evaluate(() => window.__dual.active())),
      "switch off: host idle",
    );
    ok(errors.length === 0, "game errors: " + errors.join("; "));
    ok(panelErrors.length === 0, "panel errors: " + panelErrors.join("; "));
    console.log(
      `PASS ${checks} checks: the web bridge opens, feeds, re-adopts and closes the real second-screen page in Chrome.`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
