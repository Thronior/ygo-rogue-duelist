// Hold to Read Cards (android/web/hold-to-read.js, 冷到零度 C's mod built in, user 2026-12-11) in headless Edge with real
// touch input on a phone-sized screen: a Free Duel (unlocked with a testing code on a fresh profile), then holds, taps,
// moves and drags on hand cards and field cards, the "No chain" screen hold, and the Settings > Gameplay switch.
//   runtime/ai/node.exe tools/tests/test_hold_to_read_e2e.mjs <game URL> [screenshot folder]
// The URL must be served over HTTP (for example the android-web preview, http://localhost:4181/). Run from PowerShell:
// Edge started from Git Bash fails silently on this machine. The web game runs the Python files in campaign-files.json,
// so run tools/build_android.py first after changing storage.py.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { startEdge, stopEdge } from "../temp_folders.mjs";

const [gameURL, shots] = process.argv.slice(2);
if (!gameURL) {
  console.error(
    "usage: test_hold_to_read_e2e.mjs <game URL> [screenshot folder]",
  );
  process.exit(2);
}
const PORT = 9300 + Math.floor(Math.random() * 500);
const edge = startEdge("hold-to-read-e2e-", [
  `--remote-debugging-port=${PORT}`,
  "--window-size=412,915",
  "about:blank",
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(path) {
  for (let i = 0; i < 60; i++) {
    try {
      return await (
        await fetch(`http://127.0.0.1:${PORT}${path}`, {
          method: path.startsWith("/json/new") ? "PUT" : "GET",
        })
      ).json();
    } catch {
      await sleep(500);
    }
  }
  throw Error("Edge did not start");
}
function connect(ws) {
  const socket = new WebSocket(ws);
  let id = 0;
  const waiting = new Map(),
    errors = [];
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      const { resolve, reject } = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? reject(Error(m.error.message)) : resolve(m.result);
    } else if (m.method === "Runtime.exceptionThrown")
      errors.push(
        m.params.exceptionDetails?.exception?.description ||
          m.params.exceptionDetails?.text,
      );
    else if (
      m.method === "Runtime.consoleAPICalled" &&
      m.params.type === "error"
    )
      errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      waiting.set(n, { resolve, reject });
      socket.send(JSON.stringify({ id: n, method, params }));
    });
  const ready = new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.exceptionDetails)
      throw Error(
        r.exceptionDetails.exception?.description || r.exceptionDetails.text,
      );
    return r.result.value;
  };
  return { ready, send, evaluate, errors };
}
async function until(fn, label, timeout = 240000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    await sleep(400);
  }
  throw Error(`Timed out waiting for ${label} (${JSON.stringify(last)})`);
}
const RETRY = `(()=>{const sooner=[...document.querySelectorAll('.loading button')].find(b=>/start sooner/i.test(b.innerText));if(sooner){sooner.click();return 'sooner'}const r=[...document.querySelectorAll('.loading button')].find(b=>/retry/i.test(b.innerText)&&/could not|failed/i.test(document.querySelector('.loading')?.innerText||''));if(r){r.click();return 'retried'}return ''})()`;
let page;
const results = [];
const check = (ok, text) => {
  results.push(`${ok ? "PASS" : "FAIL"} ${text}`);
  if (!ok) process.exitCode = 1;
};
const note = (text) => results.push(`NOTE ${text}`);
async function title() {
  await until(
    async () => {
      if (await page.evaluate(`!!document.querySelector('.title')`))
        return true;
      await page.evaluate(RETRY);
      return false;
    },
    "the title",
    420000,
  );
  for (let i = 0; i < 8; i++) {
    await sleep(700);
    const open = await page.evaluate(
      `(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(!d)return false;(d.querySelector('[data-do="close"]')||[...d.querySelectorAll('button')].find(b=>/close|not now|later|no thanks|skip/i.test(b.innerText)))?.click();if(d.open)d.close();return true})()`,
    );
    if (!open && i > 2) break;
  }
  return true;
}
async function shot(name) {
  if (!shots) return;
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(shots, name), Buffer.from(data, "base64"));
}
const center = (sel) =>
  page.evaluate(
    `(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.getBoundingClientRect().width>0);if(!e)return null;e.scrollIntoView?.({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,code:e.dataset.preview||e.dataset.code||''}})()`,
  );
const STATE = `({modal:!!document.querySelector('#modal')?.open,inspect:!!document.querySelector('#modal[open] .inspect'),insName:(document.querySelector('#modal .inspect h2,#modal .inspect h3')?.textContent||'').trim(),insImg:(document.querySelector('#modal .inspect img')?.getAttribute('src')||''),pop:!!document.querySelector('.action-pop'),popText:(document.querySelector('.action-pop')?.innerText||'').replace(/\\s+/g,' '),chain:document.querySelector('#chain-toggle')?.title||'',hand:document.querySelectorAll('.hand [data-hand]').length,dragging:!!document.querySelector('.drag-ghost,.dragging,.card-drag')})`;
const state = () => page.evaluate(STATE);
const pt = (x, y) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
async function touch(
  p,
  { hold = 80, moveTo = null, moveAt = 150, during = null } = {},
) {
  await page.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: pt(p.x, p.y),
  });
  let seen = null;
  if (moveTo) {
    await sleep(moveAt);
    for (let i = 1; i <= 6; i++) {
      await page.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: pt(
          p.x + ((moveTo.x - p.x) * i) / 6,
          p.y + ((moveTo.y - p.y) * i) / 6,
        ),
      });
      await sleep(16);
    }
    await sleep(Math.max(0, hold - moveAt - 100));
  } else await sleep(hold);
  if (during) seen = await during();
  const end = moveTo || p;
  await page.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  return seen;
}
async function clear() {
  await page.evaluate(
    `(()=>{document.querySelector('.action-pop')&&document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));const m=document.querySelector('#modal');if(m?.open&&m.querySelector('.inspect'))m.querySelector('[data-do="close"]')?.click();return true})()`,
  );
  await sleep(300);
  if ((await state()).pop) {
    const empty = await center(".duel .phase-strip,.duel .turn,.duel .lpbar");
    if (empty) await touch(empty, { hold: 40 });
    await sleep(300);
  }
}

try {
  await json("/json/version");
  const tab = await json("/json/new?about:blank");
  page = connect(tab.webSocketDebuggerUrl);
  await page.ready;
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: 412,
    height: 915,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await page.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 5,
  });
  await page.send("Page.navigate", { url: gameURL });
  await title();
  // Free Duels: unlock with the testing code, then start the default setup.
  const openMenu = (name, done) =>
    until(
      () =>
        page.evaluate(
          `(()=>{if(${done})return true;const b=[...document.querySelectorAll('.menu-card')].find(b=>new RegExp(${JSON.stringify(name)},'i').test(b.innerText));if(b)b.click();else document.querySelector('[data-do="menu-next"]')?.click();return false})()`,
        ),
      name,
      60000,
    );
  await openMenu(
    "^\\s*Settings",
    '!!document.querySelector("#cheat-code,[role=tab]")&&!document.querySelector(".title")',
  );
  await until(
    () =>
      page.evaluate(
        `(()=>{if(document.querySelector('#cheat-code'))return true;document.querySelector('[data-tab="about"]')?.click();return false})()`,
      ),
    "the testing code field",
    30000,
  );
  await page.evaluate(
    `(()=>{const i=document.querySelector('#cheat-code');i.closest('details')&&(i.closest('details').open=true);i.value='heartofthecards';document.querySelector('[data-do="cheat"]').click();return true})()`,
  );
  await sleep(1500);
  await page.evaluate(
    `(document.querySelector('[data-do="settings-back"]')||document.querySelector('header [data-do="title"]'))?.click(),true`,
  );
  await until(
    () => page.evaluate(`!!document.querySelector('.title')`),
    "back to title",
    30000,
  );
  await openMenu("Free Duels", '!!document.querySelector("[data-cpu=start]")');
  await until(
    () =>
      page.evaluate(
        `(()=>{const s=document.querySelector('[data-cpu="start"]');if(s){s.click();return true}return false})()`,
      ),
    "Free Duel start",
    60000,
  );
  await until(
    () =>
      page.evaluate(
        `document.querySelectorAll('.duel .hand [data-hand]').length>=4&&!document.querySelector('.encounter-cinematic,.loading')`,
      ),
    "the duel",
    240000,
  );
  await sleep(4000);
  for (let i = 0; i < 6; i++) {
    const open = await page.evaluate(
      `(()=>{const m=document.querySelector('#modal');if(!m?.open)return false;m.querySelector('[data-do="close"]')?.click();if(m.open)m.close();return true})()`,
    );
    if (!open && i > 1) break;
    await sleep(800);
  }
  await clear();
  await shot("0-duel.png");
  note("duel state " + JSON.stringify(await state()));

  // 1. A quick tap on a hand card: the game's normal behaviour.
  let c = await center(".duel .hand [data-hand]");
  await touch(c, { hold: 70 });
  await sleep(500);
  let s = await state();
  check(!s.inspect, "a quick tap does not open the hold window");
  note(
    "quick tap result: " +
      JSON.stringify({
        pop: s.pop,
        popText: s.popText,
        modal: s.modal,
        inspect: s.inspect,
      }),
  );
  await clear();

  // 2. Hold a hand card: the card window opens while held and closes on release.
  c = await center(".duel .hand [data-hand]");
  const held = await touch(c, {
    hold: 800,
    during: async () => {
      const v = await state();
      await shot("1-held.png");
      return v;
    },
  });
  check(
    held.inspect,
    "holding a hand card 0.8 s opens its card window " +
      JSON.stringify({ name: held.insName, img: held.insImg, code: c.code }),
  );
  check(held.insImg.includes(c.code), "the window shows the held card");
  await sleep(500);
  s = await state();
  check(!s.modal && !s.inspect, "releasing closes the window");
  check(
    !s.pop,
    "releasing does not also open the card's action menu " + (s.popText || ""),
  );
  await clear();

  // 3. A short hold (0.3 s) stays a tap.
  c = await center(".duel .hand [data-hand]");
  const short = await touch(c, { hold: 300, during: state });
  check(!short.inspect, "a 0.3 s press does not open the window");
  await sleep(400);
  await clear();

  // 4. Moving the finger before the window opens cancels it (scrolling the hand, dragging).
  c = await center(".duel .hand [data-hand]");
  const moved = await touch(c, {
    hold: 800,
    moveTo: { x: c.x + 40, y: c.y },
    moveAt: 150,
    during: state,
  });
  check(!moved.inspect, "moving 40 px before the hold opens nothing");
  await sleep(400);
  await clear();

  // 5. Hold, then drag up toward the field: the window stays, nothing is played.
  c = await center(".duel .hand [data-hand]");
  const before = (await state()).hand;
  const dragged = await touch(c, {
    hold: 1300,
    moveTo: { x: c.x, y: c.y - 260 },
    moveAt: 700,
    during: state,
  });
  check(dragged.inspect, "dragging after the window opened keeps it open");
  await sleep(800);
  s = await state();
  check(
    s.hand === before,
    `no card is played by a hold then drag (hand ${before}->${s.hand})`,
  );
  check(!s.modal, "release after the drag closes the window");
  await clear();

  // 6. A field card or pile the player can see (data-preview outside the hand).
  const field = await center(
    ".duel .zone[data-preview]:not(.pile),.duel .pile[data-preview]",
  );
  if (field) {
    const f = await touch(field, { hold: 800, during: state });
    check(
      f.inspect && f.insImg.includes(field.code),
      "holding a visible field card or pile opens it " + field.code,
    );
    await sleep(400);
    s = await state();
    check(!s.modal, "and release closes it");
  } else note("no visible field card or pile to hold yet");
  await clear();
  // Face-down opponent cards carry no data-preview: nothing to hold.
  note(
    "opponent face-down zones with data-preview: " +
      (await page.evaluate(
        `[...document.querySelectorAll('.duel .zone[data-zone^="1,"][data-preview]')].filter(z=>z.querySelector('img')?.getAttribute('src')?.includes('back')).length`,
      )),
  );

  // 7. Mouse press-and-hold does nothing new (mod is touch only).
  c = await center(".duel .hand [data-hand]");
  await page.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: c.x,
    y: c.y,
    button: "left",
    clickCount: 1,
  });
  await sleep(800);
  const mouse = await state();
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: c.x,
    y: c.y,
    button: "left",
    clickCount: 1,
  });
  check(!mouse.inspect, "a mouse hold does not open the window");
  await sleep(400);
  await clear();

  // 8. Chain set to "No chain": the game's own hold (always chain while held) vs the card hold.
  for (
    let i = 0;
    i < 4 &&
    !(await page.evaluate(
      `/No chain/.test(document.querySelector('#chain-toggle')?.title||'')`,
    ));
    i++
  ) {
    const t = await center("#chain-toggle");
    if (!t) break;
    await touch(t, { hold: 40 });
    await sleep(400);
    await clear();
  }
  const chainTitle = (await state()).chain;
  note("chain toggle now: " + chainTitle);
  if (/No chain/.test(chainTitle)) {
    c = await center(".duel .hand [data-hand]");
    const ch = await touch(c, { hold: 800, during: state });
    check(ch.inspect, "with No chain the hold still opens the window");
    check(
      !/held/.test(ch.chain),
      'and does not switch on "Always chain (held)" (' + ch.chain + ")",
    );
    await sleep(400);
    s = await state();
    check(
      !/held/.test(s.chain),
      "chain is back to No chain after release (" + s.chain + ")",
    );
    await clear();
    // Holding empty field space keeps the game's own always-chain hold.
    const empty = await center(".duel .zone:not([data-preview])");
    if (empty) {
      const e = await touch(empty, { hold: 600, during: state });
      note(
        'holding an empty zone with No chain: chain shows "' + e.chain + '"',
      );
      await sleep(400);
      await clear();
    }
    for (
      let i = 0;
      i < 4 &&
      (await page.evaluate(
        `/No chain/.test(document.querySelector('#chain-toggle')?.title||'')`,
      ));
      i++
    ) {
      const t = await center("#chain-toggle");
      await touch(t, { hold: 40 });
      await sleep(400);
      await clear();
    }
  }

  // 9. The setting in Duel settings: turning it off stops the hold.
  {
    await page.evaluate(
      `(document.querySelector('[data-do="duel-options"]')||document.querySelector('[data-do="pause"]'))?.click(),true`,
    );
    await sleep(800);
    const opt = await until(
      () =>
        page.evaluate(
          `(()=>{if(document.querySelector('[data-hold-read]'))return true;const ds=document.querySelector('[data-do="duel-settings"]');if(ds&&!document.querySelector('#modal [data-tab="gameplay"]')){ds.click();return false}document.querySelector('#modal [data-tab="gameplay"]')?.click();return false})()`,
        ),
      "the hold setting",
      15000,
    ).catch((e) => false);
    check(!!opt, 'Settings > Gameplay shows the "Hold to Read Cards" switch');
    if (opt) {
      await shot("2-setting.png");
      note(
        "setting row: " +
          (await page.evaluate(
            `document.querySelector('[data-hold-read]').closest('label').innerText.replace(/\\s+/g,' ')`,
          )),
      );
      await page.evaluate(
        `(()=>{const i=document.querySelector('[data-hold-read]');i.click();return i.checked})()`,
      );
      await page.evaluate(
        `(()=>{const m=document.querySelector('#modal');m.querySelector('[data-do="close"]')?.click();if(m.open)m.close();return true})()`,
      );
      await sleep(600);
      c = await center(".duel .hand [data-hand]");
      const off = await touch(c, { hold: 800, during: state });
      check(!off.inspect, "with the switch off a hold opens nothing");
      await sleep(400);
      await clear();
      await page.evaluate(
        `(document.querySelector('[data-do="duel-options"]')||document.querySelector('[data-do="pause"]'))?.click(),true`,
      );
      await sleep(800);
      const saved = await until(
        () =>
          page.evaluate(
            `(()=>{const i=document.querySelector('[data-hold-read]');if(i)return i.checked?'on':'off';const ds=document.querySelector('[data-do="duel-settings"]');if(ds&&!document.querySelector('#modal [data-tab="gameplay"]')){ds.click();return ''}document.querySelector('#modal [data-tab="gameplay"]')?.click();return ''})()`,
          ),
        "the switch again",
        15000,
      );
      check(
        saved === "off",
        "the switch stays off when Duel settings opens again",
      );
      await page.evaluate(
        `(()=>{const i=document.querySelector('[data-hold-read]');i.click();const m=document.querySelector('#modal');m.querySelector('[data-do="close"]')?.click();if(m.open)m.close();return true})()`,
      );
      await sleep(600);
      c = await center(".duel .hand [data-hand]");
      const back = await touch(c, { hold: 800, during: state });
      check(back.inspect, "switched on again, the hold works again");
      await sleep(400);
      await clear();
    }
  }
  note("errors: " + JSON.stringify(page.errors.slice(0, 8)));
} catch (error) {
  check(false, error.message);
  try {
    await shot("x-fail.png");
    console.log(
      "page:",
      JSON.stringify(
        await page.evaluate(
          `({url:location.href,loading:document.querySelector('.loading')?.innerText||'',title:!!document.querySelector('.title'),duel:!!document.querySelector('.duel'),modal:document.querySelector('#modal')?.innerText?.slice(0,300)||''})`,
        ),
      ),
    );
  } catch {}
  if (page) console.log("errors:", JSON.stringify(page.errors.slice(0, 8)));
} finally {
  stopEdge(edge);
  console.log(results.join("\n"));
}
