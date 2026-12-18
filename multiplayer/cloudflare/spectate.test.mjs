// Spectating (user, 2026-12-07): "add the ability to spectate online rooms for any gamemode. Joining full rooms
// automatically makes you a spectator." Full rooms answer a join that sends watch:true with a watch ticket, the room list
// shows them marked watch, and spectator sockets on the room hubs only ever receive.
import test from "node:test";
import assert from "node:assert/strict";
import { FakeContext } from "../../android/net_test_harness.mjs";
import { Registry, SEAT_TAKEN, SEAT_IN_RUN } from "./registry.mjs";
import { DraftRegistry, CollectorRegistry } from "./collector.mjs";
const { MatchHub, TagHub, WATCH_MAX, WATCH_NEED_EVERY } =
  await import("./hub.mjs");

const socketOf = async (hub, headers) => {
  const s = await hub.fetch(new Request("https://hub/", { headers })),
    inbox = [];
  s.webSocket.fake = { fromServer: (t) => inbox.push(t), closedByServer() {} };
  return {
    server: s.webSocket.server,
    inbox,
    json: () => inbox.map((t) => JSON.parse(t)),
  };
};

test("Tag: a full room makes a new joiner a spectator only when the client asks for it", async () => {
  let now = 100000,
    saved;
  const r = new Registry({
    clock: () => now,
    save: async (data) => (saved = structuredClone(data)),
    seatOnline: async () => true,
  });
  const host = await r.request(
    "create",
    { listed: true, name: "Watch me", version: "0.2.54", character: 3 },
    "",
    "a",
  );
  await r.request("join", { code: host.code, joinId: "j1" }, "", "b");
  now += 60000;
  await assert.rejects(
    r.request("join", { code: host.code, joinId: "j2" }, "", "c"),
    { message: SEAT_TAKEN },
    "an older client keeps the old answer",
  );
  const ticket = await r.request(
    "join",
    { code: host.code, joinId: "j3", watch: true },
    "",
    "d",
  );
  assert.equal(ticket.spectate, true);
  assert.equal(ticket.code, host.code);
  assert.match(ticket.watch, /^[0-9a-f]{64}$/);
  assert.equal(ticket.token, undefined, "no seat token");
  assert.equal(
    (await r.request("watch", { code: host.code }, "", "e")).watch,
    ticket.watch,
    "one key per room",
  );
  assert.equal(
    saved[host.code].watch,
    ticket.watch,
    "the key is kept with the room",
  );
  assert.equal(
    new Registry({ saved, clock: () => now }).rooms.get(host.code).watch,
    ticket.watch,
    "and survives a restart",
  );
  await r.request("started", { code: host.code }, host.token);
  await assert.rejects(
    r.request("join", { code: host.code, joinId: "j4" }, "", "f"),
    { message: SEAT_IN_RUN },
  );
  assert.equal(
    (
      await r.request(
        "join",
        { code: host.code, joinId: "j5", watch: true },
        "",
        "g",
      )
    ).spectate,
    true,
    "a started run too",
  );
  await assert.rejects(
    r.request("watch", { code: "ZZZZZ" }, "", "h"),
    /Room not found/,
  );
});

test("Tag: the list adds full rooms, marked watch and after the open ones, for clients that can spectate", async () => {
  let now = 100000;
  const r = new Registry({ clock: () => now, seatOnline: async () => true });
  const full = await r.request(
    "create",
    { listed: true, name: "Full", version: "0.2.54" },
    "",
    "a",
  );
  now += 1000;
  await r.request("join", { code: full.code, joinId: "j1" }, "", "b");
  now += 1000;
  const open = await r.request(
    "create",
    { listed: true, name: "Open", version: "0.2.54" },
    "",
    "c",
  );
  assert.deepEqual(
    (await r.request("list", { version: "0.2.54" })).rooms.map((x) => x.code),
    [open.code],
    "an older client sees open rooms only",
  );
  const rooms = (await r.request("list", { version: "0.2.54", watch: true }))
    .rooms;
  assert.deepEqual(
    rooms.map((x) => [x.code, !!x.watch]),
    [
      [open.code, false],
      [full.code, true],
    ],
  );
  assert.deepEqual(
    (await r.request("list", { version: "0.2.53", watch: true })).rooms,
    [],
    "same version only",
  );
});

test("Tag hub: spectators hear only the host's spectator frames, never act, and are capped", async () => {
  const ctx = new FakeContext(),
    hub = new TagHub(ctx, {});
  const host = await socketOf(hub, { "X-Seat": "0" }),
    guest = await socketOf(hub, { "X-Seat": "1" });
  host.inbox.length = 0;
  guest.inbox.length = 0;
  const watcher = await socketOf(hub, { "X-Watch": "1" });
  assert.deepEqual(
    watcher.json()[0],
    { hub: "welcome", watch: true, host: true, chat: 1, me: 1, chatLog: [] },
    "spectator chat (2026-12-08): the hub numbers each spectator",
  );
  assert.deepEqual(
    host.json().at(-1),
    { hub: "watchers", count: 1, need: true },
    "the host is asked for everything",
  );
  assert.equal(
    guest.inbox.length,
    0,
    "the guest hears nothing about spectators",
  );
  hub.webSocketMessage(host.server, '{"watch":{"kind":"step","i":0}}');
  assert.equal(watcher.inbox.at(-1), '{"watch":{"kind":"step","i":0}}');
  assert.equal(
    guest.inbox.length,
    0,
    "spectator frames never reach the partner",
  );
  hub.webSocketMessage(guest.server, '{"watch":{"kind":"view"}}');
  assert.equal(watcher.inbox.length, 2, "only the host speaks to spectators");
  assert.equal(host.inbox.length, 1);
  hub.webSocketMessage(host.server, '{"x":1}');
  assert.equal(guest.inbox.at(-1), '{"x":1}');
  assert.equal(
    watcher.inbox.length,
    2,
    "partner frames stay between the players",
  );
  hub.webSocketMessage(watcher.server, '{"x":2}');
  hub.webSocketMessage(watcher.server, "check");
  assert.equal(host.inbox.length, 1);
  assert.equal(guest.inbox.length, 1, "a spectator sends nothing to anyone");
  hub.webSocketMessage(watcher.server, "need");
  assert.equal(host.inbox.length, 2);
  hub.webSocketMessage(watcher.server, "need");
  assert.equal(host.inbox.length, 2, "need is throttled");
  watcher.server.attachment.needAt -= WATCH_NEED_EVERY;
  hub.webSocketMessage(watcher.server, "need");
  assert.equal(host.inbox.length, 3);
  const more = [];
  for (let i = 1; i < WATCH_MAX; i++)
    more.push(await socketOf(hub, { "X-Watch": "1" }));
  const extra = await socketOf(hub, { "X-Watch": "1" });
  assert.deepEqual(extra.json(), [{ hub: "watch-full" }]);
  assert.equal(extra.server.readyState, 3, "one too many is turned away");
  assert.equal(hub.watchers().length, WATCH_MAX);
  hub.webSocketClose(watcher.server, 1000, "");
  watcher.server.readyState = 3;
  assert.deepEqual(host.json().at(-1), {
    hub: "watchers",
    count: WATCH_MAX - 1,
  });
  hub.webSocketClose(host.server, 1006, "");
  host.server.readyState = 3;
  assert.deepEqual(
    JSON.parse(more[0].inbox.at(-1)),
    { hub: "host", online: false },
    "spectators learn the host left",
  );
  for (const s of [guest, ...more]) {
    hub.webSocketClose(s.server, 1000, "");
    s.server.readyState = 3;
  }
  const spectatorOnly = await socketOf(hub, { "X-Watch": "1" });
  assert.equal(spectatorOnly.json()[0].host, false);
  const presence = await (
    await hub.fetch(new Request("https://hub/presence", { method: "POST" }))
  ).json();
  assert.equal(presence.occupied, true, "the empty count starts");
  assert.equal(
    hub.online(0) || hub.online(1),
    false,
    "a spectator never holds a seat",
  );
});

test("Match hub: spectators replay the log, hear events and chat (user, 2026-12-08), and cannot answer, emote or drop a seat", async () => {
  const ctx = new FakeContext(),
    hub = new MatchHub(ctx, {
      DRAFT: {
        idFromName: (n) => n,
        get: () => ({ fetch: async () => ({ ok: true }) }),
      },
    });
  const summary = JSON.stringify({
    kind: "draft",
    code: "ROOM1",
    phase: "duel",
    game: 1,
    players: 2,
    actor: 0,
  });
  const a = await socketOf(hub, { "X-Seat": "0", "X-Hub-Summary": summary }),
    b = await socketOf(hub, { "X-Seat": "1", "X-Hub-Summary": summary });
  await hub.webSocketMessage(
    a.server,
    JSON.stringify({
      t: "r",
      game: 1,
      n: 0,
      response: { type: 1 },
      nextActor: 1,
      turn: 1,
    }),
  );
  const w = await socketOf(hub, { "X-Watch": "1", "X-Hub-Summary": summary });
  await hub.webSocketMessage(
    w.server,
    JSON.stringify({ t: "hello", game: 1, after: 0 }),
  );
  const sync = w.json().find((m) => m.t === "sync");
  assert.equal(sync.count, 1);
  assert.deepEqual(
    sync.events.map((e) => e.seat),
    [0],
  );
  assert.equal(sync.watch, true);
  assert.equal(sync.chat, 1);
  assert.equal(sync.me, 1);
  assert.deepEqual(sync.chatLog, []);
  await hub.webSocketMessage(
    w.server,
    JSON.stringify({
      t: "r",
      game: 1,
      n: 1,
      response: { type: 1 },
      nextActor: 0,
      turn: 1,
    }),
  );
  assert.equal(hub.meta.count, 1, "a spectator cannot answer");
  await hub.webSocketMessage(
    w.server,
    JSON.stringify({ t: "chat", id: "x", seq: 0, text: "hi" }),
  );
  await hub.webSocketMessage(
    w.server,
    JSON.stringify({ t: "emote", game: 1, emoji: "❤️" }),
  );
  assert.equal(a.json().filter((m) => m.t === "emote").length, 0, "nor emote");
  assert.deepEqual(
    a
      .json()
      .filter((m) => m.t === "chat")
      .map((m) => [m.seat, m.watch, m.text]),
    [[undefined, 1, "hi"]],
    "a spectator line reaches the players, marked with its spectator number",
  );
  await hub.webSocketMessage(
    b.server,
    JSON.stringify({
      t: "r",
      game: 1,
      n: 1,
      response: { type: 2 },
      nextActor: 0,
      turn: 1,
    }),
  );
  assert.equal(
    w.json().findLast((m) => m.t === "ev").n,
    1,
    "events reach spectators",
  );
  await hub.webSocketMessage(
    a.server,
    JSON.stringify({ t: "chat", id: "abc", seq: 1, text: "gg" }),
  );
  assert.equal(b.json().findLast((m) => m.t === "chat").text, "gg");
  assert.equal(
    w.json().findLast((m) => m.t === "chat").text,
    "gg",
    "spectators read the players",
  );
  await hub.webSocketMessage(
    a.server,
    JSON.stringify({ t: "emote", game: 1, emoji: "❤️" }),
  );
  assert.equal(
    w.json().findLast((m) => m.t === "emote").emoji,
    "❤️",
    "emotes are part of the show",
  );
  await hub.webSocketClose(w.server, 1000, "");
  w.server.readyState = 3;
  assert.deepEqual(
    hub.meta.offlineAt,
    [null, null],
    "a spectator leaving drops no seat",
  );
});

async function registry(Kind, env = {}) {
  const values = new Map(),
    storage = {
      list: async () => values,
      put: async (k, v) => values.set(k, v),
      delete: async (k) => values.delete(k),
      setAlarm: async () => {},
    };
  storage.transaction = (fn) => fn(storage);
  let ready;
  const r = new Kind(
    {
      storage,
      blockConcurrencyWhile: (fn) => {
        ready = fn();
      },
    },
    env,
  );
  await ready;
  return r;
}
const caller =
  (reg, kind, version = "0.2.54") =>
  async (i, op, body = {}, status = 200) => {
    const res = await reg.fetch(
      new Request(`https://test/v2/${kind}/` + op, {
        method: "POST",
        body: JSON.stringify({
          id: "p" + i,
          token: "token-" + i + "-".repeat(40),
          net: 3,
          draft: 6,
          version,
          ...body,
        }),
      }),
    );
    const data = await res.json();
    assert.equal(
      res.status,
      status,
      op + " " + JSON.stringify(data).slice(0, 300),
    );
    return data;
  };

test("Draft: joining a full room with watch:true gives a ticket with the public room, never tokens or pools", async () => {
  const hubs = [];
  const reg = await registry(DraftRegistry, {
      MATCH_HUB: {
        idFromName: (n) => n,
        get: () => ({
          fetch: async (request) => {
            hubs.push(request);
            return new Response("{}");
          },
        }),
      },
    }),
    call = caller(reg, "draft");
  for (let i = 0; i < 4; i++)
    await call(i, "register", {
      duelist: { id: "p" + i, name: "Player " + i, character: [0, 2, 3, 4][i] },
    });
  const hosted = await call(0, "host", { listed: true, name: "Finals" }),
    code = hosted.room.code;
  await call(1, "join", { code });
  assert.match(
    (await call(2, "join", { code }, 400)).error,
    /Room unavailable/,
    "an older client keeps the old answer",
  );
  const { spectate } = await call(2, "join", { code, watch: true });
  assert.equal(spectate.kind, "draft");
  assert.equal(spectate.code, code);
  assert.match(spectate.key, /^[0-9a-f]{64}$/);
  assert.deepEqual(
    spectate.room.players.map((p) => p.name),
    ["Player 0", "Player 1"],
  );
  const text = JSON.stringify(spectate);
  for (const secret of ["token-", "pool", 'watch"'])
    assert.equal(text.includes(secret), false, secret);
  assert.equal(
    reg.data.players.p2.room ?? null,
    null,
    "the spectator joined nothing",
  );
  assert.equal(
    (await call(9, "watch", { code })).spectate.key,
    spectate.key,
    "the room list Watch needs no player",
  );
  assert.match(
    (await caller(reg, "draft", "0.2.53")(9, "watch", { code }, 400)).error,
    /same version/,
  );
  // During a duel the shuffled decks come along, so the spectator's engine matches the players'.
  Object.assign(reg.data.rooms[code], {
    phase: "duel",
    game: 1,
    first: 0,
    seed: 7,
    decks: [
      { main: [1], extra: [], side: [] },
      { main: [2], extra: [], side: [] },
    ],
  });
  const duel = (await call(9, "watch", { code })).spectate.room;
  assert.deepEqual(
    duel.decks.map((d) => d.main),
    [[1], [2]],
  );
  assert.equal(duel.seed, 7);
  const list = (await call(9, "rooms", { watch: true })).rooms;
  assert.deepEqual(
    list.map((x) => [x.code, x.watch]),
    [[code, true]],
  );
  assert.deepEqual(
    (await call(9, "rooms")).rooms,
    [],
    "an older client sees open rooms only",
  );
  // The hub: the right key gets a spectator socket; a wrong key or a spoofed seat header gets nothing.
  const upgrade = (protocols, headers = {}) =>
    reg.fetch(
      new Request("https://test/v3/draft/hub", {
        headers: {
          Upgrade: "websocket",
          "Sec-WebSocket-Protocol": protocols.join(", "),
          ...headers,
        },
      }),
    );
  const sockets = () =>
    hubs.filter((r) => r?.headers?.get("X-Watch") || r?.headers?.get("X-Seat"));
  await upgrade(["shadowrun", "room." + code, "watch." + spectate.key], {
    "X-Seat": "0",
  });
  const [s] = sockets();
  assert.equal(sockets().length, 1);
  assert.equal(s.headers.get("X-Watch"), "1");
  assert.equal(
    s.headers.get("X-Seat"),
    null,
    "a spectator can never claim a seat",
  );
  assert.equal(JSON.parse(s.headers.get("X-Hub-Summary")).code, code);
  assert.equal(
    (await upgrade(["shadowrun", "room." + code, "watch." + "0".repeat(64)]))
      .status,
    403,
  );
  assert.equal(sockets().length, 1);
  reg.data.rooms[code].phase = "complete";
  assert.match((await call(9, "watch", { code }, 400)).error, /ended/);
});

test("Ultimate Collector: a full room is watchable the same way", async () => {
  const reg = await registry(CollectorRegistry),
    call = caller(reg, "collector");
  reg.validate = () => [];
  for (let i = 0; i < 3; i++)
    await call(i, "register", {
      duelist: {
        id: "p" + i,
        name: "Collector " + i,
        character: [1, 2, 3][i],
        pool: [],
      },
    });
  const hosted = await call(0, "host", { listed: true, name: "UC" }),
    code = hosted.room.code;
  await call(1, "join", { code });
  const { spectate } = await call(2, "join", { code, watch: true });
  assert.equal(spectate.kind, "collector");
  assert.equal(JSON.stringify(spectate).includes("token-"), false);
});
