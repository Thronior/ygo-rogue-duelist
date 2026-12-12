// node:test checks of the Tag room Registry (registry.mjs) with an injected clock and save function (room lifecycle,
// seats, signalling, relay fallback, persistence, expiry), and of GameRelay's close handling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Registry } from './registry.mjs';
test('room lifecycle, reserved seats, signals, persistence and expiry', async () => {
  let now = 100000,
    saved;
  const registry = new Registry({
    clock: () => now,
    save: async data => (saved = structuredClone(data)),
    ice: async () => [{ urls: 'stun:example.invalid' }]
  });
  const created = await registry.request('create', {}),
    guest = await registry.request('join', { code: created.code });
  assert.match(created.code, /^[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(guest.seat, 1);
  await assert.rejects(registry.request('join', { code: created.code }), /two players/);
  await assert.rejects(registry.request('poll', { code: created.code, after: 0 }, 'bad'), /Invalid room/);
  await registry.request(
    'signal',
    { code: created.code, generation: 0, message: { type: 'offer', sdp: 'private' } },
    created.token
  );
  const polled = await registry.request('poll', { code: created.code, generation: 0, after: 0 }, guest.token);
  assert.equal(polled.messages[0].message.sdp, 'private');
  assert.equal(
    (await registry.request('poll', { code: created.code, generation: 0, after: 1 }, guest.token)).messages.length,
    0
  );
  await assert.rejects(registry.request('started', { code: created.code }, guest.token), /host/);
  await registry.request('started', { code: created.code }, created.token);
  const resumed = await registry.request('join', { code: created.code, resumeToken: guest.token });
  assert(resumed.resumed);
  assert.equal(resumed.generation, 1);
  await assert.rejects(
    registry.request('signal', { code: created.code, generation: 0, message: { type: 'answer' } }, created.token),
    /replaced/
  );
  assert(!JSON.stringify(saved).includes('private'));
  assert.deepEqual(saved[created.code].queues, [[], []]);
  const restored = new Registry({ saved, clock: () => now });
  const host = await restored.request('join', { code: created.code, resumeToken: created.token });
  assert.equal(host.seat, 0);
  assert.equal(host.generation, 2);
  assert(host.started);
  now += 86400001;
  await assert.rejects(restored.request('join', { code: created.code }), /expired/);
});
test('rate limit and unsupported game messages', async () => {
  const registry = new Registry();
  const created = await registry.request('create', {});
  await assert.rejects(
    registry.request('signal', { code: created.code, generation: 0, message: { type: 'game-state' } }, created.token),
    /Only connection/
  );
  for (let attempt = 1; attempt < 12; attempt++) await registry.request('create', {});
  await assert.rejects(registry.request('create', {}), /Too many/);
});

test('relay fallback authenticates seats, coordinates both peers and survives resume', async () => {
  let saved;
  const registry = new Registry({ save: async data => (saved = structuredClone(data)) });
  const created = await registry.request('create', {}),
    guest = await registry.request('join', { code: created.code });
  await assert.rejects(registry.request('fallback', { code: created.code }, 'not-a-seat'), /Invalid room/);
  await registry.request('fallback', { code: created.code }, guest.token);
  const afterFallback = await registry.request('poll', { code: created.code, after: 0, generation: 0 }, created.token);
  assert.equal(afterFallback.relay, true);
  assert.equal(afterFallback.generation, 1);
  await registry.request('fallback', { code: created.code }, created.token);
  assert.equal((await registry.request('poll', { code: created.code, after: 0 }, created.token)).generation, 1);
  const restored = new Registry({ saved });
  const resumed = await restored.request('join', { code: created.code, resumeToken: guest.token });
  assert.equal(resumed.seat, 1);
  assert.equal(restored.rooms.get(created.code).relay, true);
});

test('idle service restart preserves a live generation and pending signals', async () => {
  let saved;
  const registry = new Registry({ save: async value => (saved = structuredClone(value)) });
  const created = await registry.request('create', {}),
    guest = await registry.request('join', { code: created.code });
  await registry.request(
    'signal',
    { code: created.code, generation: 0, message: { type: 'offer', sdp: 'pending-offer' } },
    created.token
  );
  const restored = new Registry({ saved });
  const poll = await restored.request('poll', { code: created.code, generation: 0, after: 0 }, guest.token);
  assert.equal(poll.generation, 0);
  assert.equal(poll.messages[0].message.sdp, 'pending-offer');
});

import { GameRelay } from './worker.mjs';
test('close without a status code notifies teammate, replaced sockets do not', () => {
  const closed = [];
  const ws = {
      deserializeAttachment: () => ({ seat: '1' }),
      close: code => {
        assert.equal(code, 1000);
      }
    },
    peer = { deserializeAttachment: () => ({ seat: '0' }), close: code => closed.push(code) };
  const relay = new GameRelay({ getWebSockets: () => [ws, peer] });
  relay.webSocketClose(ws, 1005, '');
  assert.deepEqual(closed, [4002]);
  closed.length = 0;
  ws.deserializeAttachment = () => ({ seat: '1', replaced: true });
  relay.webSocketClose(ws, 4001, '');
  assert.deepEqual(closed, []);
});
