import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeContext } from '../../android/net_test_harness.mjs';
const { MatchQueue, readTicket, matchSettings, HOST_WAIT, QUEUE_MAX, SILENT } = await import('./queue.mjs');
const worker = (await import('./worker.mjs')).default;

let clock = 1_000_000;
const realNow = Date.now;
test.beforeEach(() => {
  clock = 1_000_000;
  Date.now = () => clock;
});
test.after(() => {
  Date.now = realNow;
});

function setup(mode = 'tag') {
  const ctx = new FakeContext(),
    queue = new MatchQueue(ctx, {});
  let n = 0;
  const join = async (ticket = {}, { build = '0.2.57+abc' } = {}) => {
    const id = ticket.id || `player-${++n}-xxxx`,
      q = JSON.stringify({ version: '0.2.57', name: 'P' + n, character: n, ...ticket, id });
    const response = await queue.fetch(
      new Request('https://queue/v3/queue?q=' + encodeURIComponent(q), {
        headers: { Upgrade: 'websocket', 'X-Queue-Mode': mode, 'X-Build': build }
      })
    );
    if (response.status !== 101) return { status: response.status, body: await response.json() };
    const inbox = [],
      closed = [];
    response.webSocket.fake = {
      fromServer: text => inbox.push(JSON.parse(text)),
      closedByServer: (code, reason) => closed.push(code)
    };
    const server = response.webSocket.server;
    return {
      id,
      server,
      inbox,
      closed,
      last: t => inbox.findLast(m => m.t === t),
      say: data => queue.webSocketMessage(server, JSON.stringify(data)),
      quit: async () => {
        server.readyState = 3;
        await queue.webSocketClose(server, 1000, '');
      }
    };
  };
  return { ctx, queue, join };
}

test('two Tag players match: the first queued hosts, the room plays the lower LVL, the code reaches the guest', async () => {
  const { join } = setup();
  const a = await join({ level: 4 });
  assert.equal(a.last('queued').size, 2);
  assert.equal(a.last('host'), undefined);
  clock += 5000;
  const b = await join({ level: 2 });
  const host = a.last('host'),
    guest = b.last('match');
  assert.deepEqual(host.settings, { level: 2, easy: false, mode: '' });
  assert.equal(guest.settings, undefined, 'only the host learns the settings');
  assert.deepEqual(
    guest.players.map(p => p.name),
    ['P1', 'P2']
  );
  assert.equal(guest.players[0].host, true);
  assert.equal(guest.you, 1);
  await a.say({ t: 'room', code: 'ABCDE' });
  assert.equal(b.last('room').code, 'ABCDE');
  assert.deepEqual(a.closed, [1000]);
  assert.deepEqual(b.closed, [1000]);
});

test('Easy only meets Easy; LVL -1 and mod modes keep apart; other versions, mods and builds never meet', async () => {
  const { join } = setup();
  const easy = await join({ easy: true }),
    normal = await join({ level: 3 }),
    relicless = await join({ level: -1 }),
    endless = await join({ mode: 'endless' });
  const other = await join({ level: 1, version: '0.2.56' }),
    modded = await join({ level: 1, version: '0.2.57+m0123456789ab' }),
    fork = await join({ level: 1 }, { build: '0.2.57+fork' });
  for (const p of [easy, normal, relicless, endless, other, modded, fork]) assert.equal(p.last('host'), undefined);
  const easy2 = await join({ easy: true, level: 5 });
  assert.equal(easy2.last('match').t, 'match');
  assert.deepEqual(easy.last('host').settings, { level: 0, easy: true, mode: '' });
  const normal2 = await join({ level: 6 });
  assert.equal(normal.last('host').settings.level, 3);
  assert.equal(relicless.last('host'), undefined);
  assert.equal(endless.last('host'), undefined);
});

test('2v2 Draft waits for four; room boxes are on only when every player ticked them', async () => {
  const { join } = setup('draft');
  const one = await join({ size: 2, noRelics: true });
  const p = [
    await join({ size: 4, noRelics: true }),
    await join({ size: 4, noRelics: true, starterRelics: true }),
    await join({ size: 4, noRelics: true })
  ];
  for (const x of [one, ...p]) assert.equal(x.last('host'), undefined);
  const fourth = await join({ size: 4, noRelics: true });
  assert.deepEqual(p[0].last('host').settings, { size: 4, noRelics: true, starterRelics: false });
  assert.deepEqual(
    [p[1], p[2], fourth].map(x => x.last('match').you),
    [1, 2, 3]
  );
  assert.equal(one.last('host'), undefined, 'a 1v1 ticket never fills a 2v2 room');
  assert.deepEqual(
    matchSettings('draft', [
      { size: 2, noRelics: false, starterRelics: true },
      { size: 2, noRelics: false, starterRelics: true }
    ]),
    { size: 2, noRelics: false, starterRelics: true }
  );
  assert.deepEqual(
    matchSettings('draft', [
      { size: 2, noRelics: true, starterRelics: false },
      { size: 2, noRelics: false, starterRelics: true }
    ]),
    { size: 2, noRelics: false, starterRelics: false }
  );
});

test('Ultimate Collector matches anyone on the same build; names are cleaned', async () => {
  const { join } = setup('collector');
  const a = await join({ name: '<b>Kaiba\n  Corp</b> with a very long name indeed' }),
    b = await join({ name: 'Mai' });
  assert.equal(b.last('match').players[0].name, 'bKaiba Corp/b with a ver');
  assert.deepEqual(a.last('host').settings, {});
});

test('a matched guest who leaves before the code puts the host back in the queue, keeping its place', async () => {
  const { join } = setup();
  const a = await join(),
    b = await join();
  clock += 1000;
  const c = await join();
  assert.ok(a.last('host'));
  assert.equal(c.last('host'), undefined);
  // c waits alone: only a and b were matched. b leaves: a goes back first in line and meets c, a still hosting.
  await b.quit();
  assert.equal(a.last('requeue').t, 'requeue');
  assert.equal(a.inbox.filter(m => m.t === 'host').length, 2);
  assert.equal(c.last('match').players[0].name, 'P1');
});

test('a host that never sends a code is closed by the alarm and its guest is matched again', async () => {
  const { ctx, join } = setup();
  const a = await join(),
    b = await join();
  assert.equal(ctx.storage.alarm, clock + HOST_WAIT);
  clock += HOST_WAIT - 1;
  await new MatchQueue(ctx, {}).alarm();
  assert.deepEqual(a.closed, [], 'still inside the wait');
  clock += 1;
  const c = await join();
  await new MatchQueue(ctx, {}).alarm();
  assert.deepEqual(a.closed, [4005]);
  assert.equal(b.last('requeue').t, 'requeue');
  assert.equal(b.last('host').t, 'host', 'b queued before c, so b hosts');
  assert.equal(c.last('match').t, 'match');
});

test('a host that reports a failure is closed and the others go back in the queue', async () => {
  const { join } = setup();
  const a = await join(),
    b = await join();
  await a.say({ t: 'fail' });
  assert.deepEqual(a.closed, [4005]);
  assert.equal(b.last('requeue').t, 'requeue');
  await b.say({ t: 'room', code: 'ABCDE' });
  assert.equal(b.last('room'), undefined, 'a waiting player cannot send a code');
});

test('guests cannot send codes, bad codes are ignored, oversized frames are dropped', async () => {
  const { queue, join } = setup();
  const a = await join(),
    b = await join();
  await b.say({ t: 'room', code: 'ABCDE' });
  await a.say({ t: 'room', code: 'abc' });
  await queue.webSocketMessage(a.server, 'x'.repeat(600));
  assert.equal(b.last('room'), undefined);
  assert.deepEqual(a.closed, []);
});

test('the same player queueing again replaces the older ticket and never meets itself', async () => {
  const { join } = setup();
  const first = await join({ id: 'same-player-1' }),
    second = await join({ id: 'same-player-1' });
  assert.deepEqual(first.closed, [4001]);
  assert.equal(second.last('host'), undefined);
  clock += 1000;
  const other = await join();
  assert.equal(second.last('host').t, 'host');
  assert.equal(other.last('match').t, 'match');
});

test('silent sockets are never matched and old tickets are closed when someone connects', async () => {
  const { join } = setup();
  const quiet = await join();
  clock += SILENT;
  const fresh = await join();
  assert.deepEqual(quiet.closed, [4003]);
  assert.equal(fresh.last('host'), undefined);
  fresh.server.pongAt = clock + QUEUE_MAX;
  clock += QUEUE_MAX;
  const late = await join({ version: '0.2.58' });
  assert.deepEqual(fresh.closed, [4004]);
  assert.deepEqual(late.closed, []);
});

test('bad tickets are refused before a socket opens', async () => {
  const { join } = setup();
  assert.equal((await join({ version: '<script>' })).status, 400);
  assert.equal((await join({ id: 'short' })).status, 400);
  assert.equal(readTicket('ranked', '{}'), null);
  assert.equal(readTicket('tag', '[1]'), null);
  assert.equal(readTicket('tag', JSON.stringify({ id: 'abcdefgh', version: '0.2.57', level: 99 })).level, 0);
});

test('the Worker routes only known modes to the queue and passes the checked build ID', async () => {
  const seen = [];
  const env = {
    QUEUE: {
      idFromName: n => n,
      get: name => ({
        fetch: async request => {
          seen.push([name, request.headers.get('X-Queue-Mode'), request.headers.get('X-Build')]);
          return new Response('{}');
        }
      })
    }
  };
  const call = (url, headers = {}) =>
    worker.fetch(new Request(url, { headers: { Upgrade: 'websocket', ...headers } }), env, {});
  await call('https://rooms/v3/queue?mode=draft&b=0.2.57%2Babc', { 'X-Build': 'spoofed' });
  assert.deepEqual(seen, [['queue-v1:draft', 'draft', '0.2.57+abc']]);
  assert.equal((await call('https://rooms/v3/queue?mode=ranked')).status, 404);
  assert.equal(
    (await worker.fetch(new Request('https://rooms/v3/queue?mode=tag'), env, {})).status,
    404,
    'only sockets'
  );
});
