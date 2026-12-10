// End-to-end check of "Test in game" (Mod Maker test-in-game.js <-> game mod-test.js) in headless Edge:
// the Maker opens the game in a pop-up and sends a mod; the game asks, starts with it on a test save, uploads nothing,
// and reports back; a second version restarts the game without asking again.
//   runtime/ai/node.exe tools/tests/test_mod_test_e2e.mjs <maker URL> <game URL> [screenshot folder]
// Both URLs must be served over HTTP (for example the repo-static preview: /temp/mod-maker-preview/index.html and
// /android/web/index.html). Run from PowerShell: Edge started from Git Bash fails silently on this machine.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [makerURL, gameURL, shots] = process.argv.slice(2);
if (!makerURL || !gameURL) {
  console.error('usage: test_mod_test_e2e.mjs <maker URL> <game URL> [screenshot folder]');
  process.exit(2);
}
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  PORT = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'mod-test-e2e-'));
const edge = spawn(
  EDGE,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--disable-popup-blocking',
    '--no-first-run',
    '--window-size=1280,800',
    'about:blank'
  ],
  { stdio: 'ignore' }
);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function json(path) {
  for (let i = 0; i < 60; i++) {
    try {
      return await (
        await fetch(`http://127.0.0.1:${PORT}${path}`, { method: path.startsWith('/json/new') ? 'PUT' : 'GET' })
      ).json();
    } catch {
      await sleep(500);
    }
  }
  throw Error('Edge did not start');
}

function connect(ws) {
  const socket = new WebSocket(ws);
  let id = 0;
  const waiting = new Map(),
    events = [];
  socket.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      const { resolve, reject } = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? reject(Error(m.error.message)) : resolve(m.result);
    } else if (m.method) {
      events.push(m);
      if (m.method === 'Page.javascriptDialogOpening')
        send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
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
  const evaluate = async (expression, timeout = 20000) => {
    const r = await Promise.race([
      send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }),
      sleep(timeout).then(() => ({ timedOut: true }))
    ]);
    if (r.timedOut) return { timedOut: true };
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { ready, send, evaluate, events, close: () => socket.close() };
}
async function until(fn, label, timeout = 180000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    await sleep(500);
  }
  throw Error(`Timed out waiting for ${label} (${JSON.stringify(last)})`);
}
// The game's own start can fail on a local server (an artwork file that did not load): press its Retry like a player.
// A fresh profile is asked "Preload game?": answer "Start sooner" like a player.
const RETRY = `(()=>{const text=document.querySelector('.loading')?.innerText||'';const sooner=[...document.querySelectorAll('.loading button')].find(b=>/start sooner/i.test(b.innerText));if(sooner){sooner.click();return ''}if(/retry/i.test(text)&&/could not|unable|failed/i.test(text)){location.reload();return 'retried'}return ''})()`;
async function title(page, test, label) {
  let retries = 0;
  return until(
    async () => {
      if (await page.evaluate(test)) return true;
      if ((await page.evaluate(RETRY)) === 'retried' && ++retries > 2)
        throw Error('the game failed to start three times');
      return false;
    },
    label,
    420000
  );
}
async function shot(page, name) {
  if (!shots) return;
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, name), Buffer.from(data, 'base64'));
}

const results = [];
let maker, game;
const check = (ok, text) => {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) process.exitCode = 1;
};
try {
  await json('/json/version');
  const tab = await json('/json/new?' + encodeURIComponent(makerURL));
  maker = connect(tab.webSocketDebuggerUrl);
  await maker.ready;
  await maker.send('Page.enable');
  await maker.send('Runtime.enable');
  await until(() => maker.evaluate(`!!document.querySelector('#test')&&!!globalThis.modMaker`), 'the Maker');
  // A small mod: a relic made from blocks.
  await maker.evaluate(`(async()=>{localStorage.setItem('ygo-mod-maker-game-url',${JSON.stringify(gameURL)});const s=await import('./store.js');
  for(const k of Object.keys(s.project.files))delete s.project.files[k];
  s.project.files['mod.json']={id:'e2e-test',name:'E2E Test',version:'1.0.0',author:'Tests'};
  s.project.files['relics.json']={add:[{key:'e2e_charm',name:'E2E Charm',price:50,blocks:[{when:{k:'duel_start'},if:[],do:[{k:'gain_lp',n:700}]}]}]};
  await s.save();return true})()`);
  await maker.evaluate(`document.querySelector('#test').click(),true`);
  const findGame = async () => (await json('/json/list')).find(t => t.type === 'page' && t.url.includes('modtest'));
  const target = await until(findGame, 'the game pop-up', 30000);
  game = connect(target.webSocketDebuggerUrl);
  await game.ready;
  await game.send('Page.enable');
  await game.send('Runtime.enable');
  const asked = await until(
    () =>
      game.evaluate(
        `document.querySelector('.mod-test-wait [data-test=start]')?document.querySelector('.mod-test-wait').innerText:''`
      ),
    'the test question',
    420000
  );
  check(
    /E2E Test/.test(asked) && /1 new relic/.test(asked),
    'the game asks before testing, naming the mod and its changes'
  );
  check(/save of its own/.test(asked), 'the question says the test has its own save');
  await shot(game, 'mod-test-ask.png');
  await game.evaluate(
    `document.querySelector('[name=mod-test-save][value=fresh]').click();document.querySelector('[data-test=start]').click();true`
  );
  // The page restarts; the same target keeps its socket across a reload.
  await title(
    game,
    `!!document.querySelector('.mod-test-banner')&&!!document.querySelector('.title')`,
    'the game title with the test banner'
  );
  const banner = await game.evaluate(`document.querySelector('.mod-test-banner').textContent`);
  check(/Testing E2E Test v1\.0\.0/.test(banner), `the banner shows the test (${banner})`);
  const info = await game.evaluate(
    `import('./mod-loader.js').then(m=>({info:m.modsInfo(),stats:m.uploadAllowed('stats'),backup:m.uploadAllowed('backup'),save:m.modSave.active()}))`
  );
  check(info.info.active && info.info.test?.name === 'E2E Test', 'the game runs with the test mod');
  check(info.stats === false && info.backup === false, 'nothing is uploaded during a test');
  check(info.save === true, 'the test plays on its own save');
  check(!info.info.problems.length, `no mod problems (${info.info.problems.join(' | ')})`);
  const status = await until(
    () =>
      maker.evaluate(
        `/running/.test(document.querySelector('#test-status').textContent)&&document.querySelector('#test-status').textContent`
      ),
    'the Maker status',
    30000
  );
  check(/E2E Test v1\.0\.0 is running/.test(status), `the Maker hears that the game started (${status})`);
  await shot(game, 'mod-test-running.png');
  // A second version: no question, the game restarts with it.
  await maker.evaluate(
    `(async()=>{const s=await import('./store.js');s.project.files['mod.json'].version='1.0.1';await s.save();document.querySelector('#test').click();return true})()`
  );
  await title(
    game,
    `/v1\\.0\\.1/.test(document.querySelector('.mod-test-banner')?.textContent||'')&&!!document.querySelector('.title')`,
    'the second version'
  );
  check(true, 'a second version restarts the game with it, without asking');
  const status2 = await until(
    () => maker.evaluate(`/1\\.0\\.1 is running/.test(document.querySelector('#test-status').textContent)`),
    'the Maker status for 1.0.1',
    30000
  );
  check(status2 === true, 'the Maker hears the second start');
  await shot(maker, 'mod-test-maker.png');
  // "Test in a duel" (user 2026-12-07): the Maker's setup window, Skip setup with the relic; the game restarts into a Free
  // Duel on turn 3 in the player's Main Phase 1, with the relic's +700 LP from the duel start and a filled hand.
  await maker.evaluate(`(async()=>{const s=await import('./schemas.js');s.testDuelFor({relic:'e2e_charm'});
  for(let i=0;i<40&&!document.querySelector('.modal .td-sides');i++)await new Promise(r=>setTimeout(r,100));
  [...document.querySelectorAll('.modal button')].find(b=>/Skip setup/.test(b.innerText)).click();return true})()`);
  const DUEL = `(()=>{const d=document.querySelector('.duel');if(!d)return '';const t=d.querySelector('.turn')?.innerText||'';return /3/.test(t)?JSON.stringify({turn:t,lp:[...d.querySelectorAll('.lpbar')].map(x=>x.innerText.replace(/\\s+/g,' ')),hand:d.querySelectorAll('.hand [data-hand]').length}):''})()`;
  await title(game, DUEL, 'the test duel on turn 3');
  const duel = await game.evaluate(DUEL);
  const seen = JSON.parse(duel);
  check(/3/.test(seen.turn), `the test duel starts on turn 3 (${seen.turn})`);
  check(
    seen.lp.some(t => /8,?700/.test(t)),
    `the relic's duel-start +700 LP applies (${seen.lp.join(' / ')})`
  );
  check(seen.hand >= 5, `the hand is filled to 5 (${seen.hand})`);
  await shot(game, 'mod-test-duel.png');
  maker.close();
  game.close();
} catch (error) {
  check(false, error.message);
  // What each page shows, to see where it stopped.
  for (const [name, page] of [
    ['Maker', maker],
    ['game', game]
  ])
    if (page)
      try {
        console.log(
          name + ':',
          JSON.stringify(
            await page.evaluate(
              `({url:location.href,opener:!!window.opener,overlay:document.querySelector('.mod-test-wait')?.innerText||'',status:document.querySelector('#test-status')?.textContent||'',loading:document.querySelector('#loading-count')?.textContent||'',ready:document.readyState,banner:document.querySelector('.mod-test-banner')?.textContent||'',step:document.querySelector('#loading-status')?.textContent||'',token:sessionStorage.getItem('ygo-mod-test'),title:!!document.querySelector('.title'),resources:performance.getEntriesByType('resource').length,mods:performance.getEntriesByType('resource').filter(r=>/mod-|mobile\\.js/.test(r.name)).map(r=>r.name.split('/').pop()+':'+r.responseStatus)})`,
              5000
            )
          )
        );
        console.log(
          page.events
            .filter(
              e =>
                e.method === 'Runtime.exceptionThrown' ||
                (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')
            )
            .slice(-5)
            .map(e => JSON.stringify(e.params).slice(0, 300))
            .join('\n')
        );
      } catch (e) {
        console.log(name, '?', e.message);
      }
} finally {
  edge.kill();
  await sleep(800);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
  console.log(results.join('\n'));
}
