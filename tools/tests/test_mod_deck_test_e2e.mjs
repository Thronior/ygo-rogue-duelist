// End-to-end check of the Mod Maker's deck builder "Test against…" (deck-builder.js -> test-in-game.js -> the game's
// mod-deck-test.js and its Web Worker -> results back in the Maker) in headless Edge.
//   runtime/ai/node.exe tools/tests/test_mod_deck_test_e2e.mjs <maker URL> <game URL>
// Both URLs must be served over HTTP (see test_mod_test_e2e.mjs). Run from PowerShell: Edge started from Git Bash fails
// silently on this machine.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [makerURL, gameURL] = process.argv.slice(2);
if (!makerURL || !gameURL) {
  console.error('usage: test_mod_deck_test_e2e.mjs <maker URL> <game URL>');
  process.exit(2);
}
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  PORT = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'mod-deck-e2e-'));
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
  const waiting = new Map();
  socket.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      const { resolve, reject } = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? reject(Error(m.error.message)) : resolve(m.result);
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
    if (r.timedOut) throw Error('timed out: ' + expression.slice(0, 80));
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { ready, send, evaluate, close: () => socket.close() };
}
async function until(fn, label, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    await sleep(500);
  }
  throw Error('waited too long for ' + label);
}
const SOONER = `(()=>{const b=[...document.querySelectorAll('.loading button')].find(b=>/start sooner/i.test(b.innerText));if(b)b.click();return true})()`;

const results = [];
let maker, game;
const check = (ok, text) => {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) process.exitCode = 1;
};
try {
  await json('/json/version');
  const tab = await json('/json/new?' + encodeURIComponent(makerURL.replace(/#.*$/, '') + '#decks'));
  maker = connect(tab.webSocketDebuggerUrl);
  await maker.ready;
  await maker.send('Runtime.enable');
  await until(() => maker.evaluate(`!!document.querySelector('#test')&&!!globalThis.modMaker`), 'the Maker');
  // A mod with one deck (a copy of a game deck) and a CPU hint; the page is drawn again with them.
  const vs =
    await maker.evaluate(`(async()=>{localStorage.setItem('ygo-mod-maker-game-url',${JSON.stringify(gameURL)});const s=await import('./store.js'),{game}=await import('./schemas.js');
  for(const k of Object.keys(s.project.files))delete s.project.files[k];for(const k of Object.keys(s.project.text))delete s.project.text[k];
  s.project.files['mod.json']={id:'e2e-decks',name:'E2E Decks',version:'1.0.0',author:'Tests'};
  s.project.files['cpu.json']={cards:{'55144522':{activate:'never'}}};
  const [a,b]=game.gameDecks.filter(d=>d.main.length>=40);
  s.project.text['decks/e2e-deck.ydk']='#main\\n'+a.main.join('\\n')+'\\n#extra\\n'+a.extra.join('\\n')+'\\n!side\\n';
  await s.save();location.hash='#home';await new Promise(r=>setTimeout(r,200));location.hash='#decks';return b.file})()`);
  await until(
    () => maker.evaluate(`!!document.querySelector('select[aria-label="Test against"]')`),
    'the deck builder page'
  );
  const page = await maker.evaluate(`document.querySelector('main').innerText`);
  check(
    /Main 4\d|Main 5\d|Main 60/.test(page) && /Test against/.test(page),
    'the deck builder shows the deck, its counts and Test against'
  );
  check(/How the CPU plays cards \(1 hint\)/.test(page), 'the page lists the CPU hint');
  await maker.evaluate(`(()=>{const v=document.querySelector('select[aria-label="Test against"]');v.value=${JSON.stringify(vs)};v.dispatchEvent(new Event('change'));
  const n=document.querySelector('select[aria-label="Number of duels"]');n.value='5';n.dispatchEvent(new Event('change'));
  [...document.querySelectorAll('button')].find(b=>/Run the test/.test(b.innerText)).click();return true})()`);
  const target = await until(
    async () => (await json('/json/list')).find(t => t.type === 'page' && t.url.includes('modtest')),
    'the game pop-up',
    30000
  );
  game = connect(target.webSocketDebuggerUrl);
  await game.ready;
  await game.send('Runtime.enable');
  await until(
    async () => {
      await game.evaluate(SOONER);
      return game.evaluate(`!!document.querySelector('.mod-test-wait [data-test=start]')`);
    },
    'the test question',
    420000
  );
  const asked = await game.evaluate(`document.querySelector('.mod-test-wait').innerText`);
  check(
    /E2E Decks/.test(asked) && /CPU hint/.test(asked),
    `the game names the mod and its CPU hint (${asked.replace(/\s+/g, ' ').slice(0, 160)})`
  );
  await game.evaluate(
    `document.querySelector('[name=mod-test-save][value=fresh]').click();document.querySelector('[data-test=start]').click();true`
  );
  // The game restarts with the mod and plays the duels in a worker; the Maker shows each result.
  const progress = await until(
    async () => {
      try {
        await game.evaluate(SOONER);
      } catch {}
      return maker.evaluate(
        `(document.querySelector('ul.checks li')?.innerText||'').match(/played|won \\d/)?document.querySelector('ul.checks li').innerText:''`
      );
    },
    'progress in the Maker',
    600000
  );
  check(/won \d/.test(progress), `the Maker shows progress (${progress.replace(/\s+/g, ' ')})`);
  const done = await until(
    () => maker.evaluate(`document.querySelector('ul.checks li.ok')?.innerText||''`),
    'the finished test',
    600000
  );
  const m = /won (\d+), lost (\d+), drawn (\d+).*win rate (\d+)%.*?([\d.]+) turns on average/.exec(
    done.replace(/\s+/g, ' ')
  );
  check(
    !!m && Number(m[1]) + Number(m[2]) + Number(m[3]) === 5,
    `5 duels played, with a win rate and average turns (${done.replace(/\s+/g, ' ')})`
  );
  const panel = await game.evaluate(`document.body.innerText.includes('Deck test done')`);
  check(panel, 'the game shows the result too');
  const again = await maker.evaluate(
    `(async()=>{[...document.querySelectorAll('button')].find(b=>/Run the test/.test(b.innerText)).click();return true})()`
  );
  const second = await until(
    () => maker.evaluate(`document.querySelectorAll('ul.checks li.ok').length>=2`),
    'a second test without reloading',
    600000
  );
  check(again && second, 'a second test of the same mod version runs at once');
  maker.close();
  game.close();
} catch (error) {
  check(false, error.message);
  for (const [name, page] of [
    ['Maker', maker],
    ['game', game]
  ])
    if (page)
      try {
        console.log(
          name + ':',
          JSON.stringify(await page.evaluate(`({url:location.href,body:document.body.innerText.slice(0,600)})`))
        );
      } catch {}
} finally {
  edge.kill();
  await sleep(800);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
  console.log(results.join('\n'));
}
