// Dead rooms (user, 2026-12-10: "make sure that inactive rooms where the players are disconnected don't show on the room
// list anymore"). Every room type leaves the list once nobody has had a live hub connection for ROOM_AWAY_HIDE, started or
// not, and comes back on the next connect; nothing else about the room changes.
import test from "node:test";
import assert from "node:assert/strict";
import { FakeContext } from "../../android/net_test_harness.mjs";
import { Registry, ROOM_AWAY_HIDE } from "./registry.mjs";
import { DraftRegistry, CollectorRegistry } from "./collector.mjs";
import { MatchHub } from "./hub.mjs";

const realNow = Date.now;
let clock;
test.beforeEach(() => {
  clock = 1_900_000_000_000;
  Date.now = () => clock;
});
test.afterEach(() => {
  Date.now = realNow;
});

// Tag (registry.mjs). The worker sets hostSeen and calls hostBack on the host's hub connect; the room hub calls hostAway.
function tagRegistry() {
  let saved;
  const r = new Registry({
    clock: () => clock,
    save: async (data) => (saved = structuredClone(data)),
    ice: async () => [],
    seatOnline: async () => false,
  });
  return { r, saved: () => saved };
}
const hubConnect = async (r, code) => {
  const room = r.rooms.get(code);
  room.hostSeen = clock;
  await r.hostBack(code);
};
const tagList = async (r, spectate = false) =>
  (
    await r.request("list", {
      version: "0.2.57",
      ...(spectate ? { watch: true } : {}),
    })
  ).rooms.map((x) => x.code);

test("Tag: a host that never reaches the hub drops off after the grace; the first connect lists the room again", async () => {
  const { r, saved } = tagRegistry(),
    a = await r.request(
      "create",
      { listed: true, name: "Lobby", version: "0.2.57" },
      "",
      "a",
    );
  assert.deepEqual(await tagList(r), [a.code], "a new room is listed at once");
  clock += ROOM_AWAY_HIDE - 1;
  assert.deepEqual(await tagList(r), [a.code], "still inside the grace");
  clock += 1;
  assert.deepEqual(
    await tagList(r),
    [],
    "no host connect for the whole grace: hidden",
  );
  assert(saved()[a.code].tokens[0], "the room and its seat stay saved");
  await hubConnect(r, a.code);
  assert.deepEqual(
    await tagList(r),
    [a.code],
    "the host connects: listed again",
  );
});

test("Tag: a disconnected host hides a waiting lobby after the grace, and a full or started room for spectators too", async () => {
  const { r, saved } = tagRegistry();
  const lobby = await r.request(
    "create",
    { listed: true, name: "Lobby", version: "0.2.57" },
    "",
    "a",
  );
  clock += 10;
  const run = await r.request(
    "create",
    { listed: true, name: "Run", version: "0.2.57" },
    "",
    "b",
  );
  await hubConnect(r, lobby.code);
  await hubConnect(r, run.code);
  await r.request("join", { code: run.code, joinId: "j" }, "", "c");
  await r.request("started", { code: run.code }, run.token);
  assert.deepEqual(await tagList(r), [lobby.code]);
  assert.deepEqual(await tagList(r, true), [lobby.code, run.code]);
  clock += 1000;
  await r.hostAway(lobby.code, clock);
  await r.hostAway(run.code, clock);
  assert(
    r.rooms.get(lobby.code).hostAway,
    "an unstarted room is marked too (was started rooms only)",
  );
  clock += ROOM_AWAY_HIDE - 1;
  assert.deepEqual(
    await tagList(r, true),
    [lobby.code, run.code],
    "inside the grace both stay",
  );
  clock += 1;
  assert.deepEqual(
    await tagList(r, true),
    [],
    "host away for the grace: both hidden",
  );
  // Hiding is all it does: the saved room (what Continue and seat 1 need) is untouched, and the code still works.
  assert.deepEqual(saved()[run.code].tokens, r.rooms.get(run.code).tokens);
  assert.equal(saved()[run.code].started, true);
  assert.equal(
    (await r.request("join", { code: lobby.code, joinId: "k" }, "", "d")).seat,
    1,
    "joining with the code works as before",
  );
  // The mark survives a restart.
  const restored = new Registry({ saved: saved(), clock: () => clock });
  assert.deepEqual(
    (await restored.request("list", { version: "0.2.57", watch: true })).rooms,
    [],
  );
});

test("Tag: a reconnect inside the grace keeps the room listed, and a late away report is ignored", async () => {
  const { r } = tagRegistry(),
    a = await r.request(
      "create",
      { listed: true, name: "Lobby", version: "0.2.57" },
      "",
      "a",
    );
  await hubConnect(r, a.code);
  clock += 5000;
  const closedAt = clock;
  await r.hostAway(a.code, closedAt);
  clock += ROOM_AWAY_HIDE / 2;
  await hubConnect(r, a.code);
  clock += ROOM_AWAY_HIDE;
  assert.deepEqual(await tagList(r), [a.code], "back in time: never hidden");
  await r.hostAway(a.code, closedAt);
  assert(
    !r.rooms.get(a.code).hostAway,
    "a report older than the latest connect is ignored",
  );
  clock += ROOM_AWAY_HIDE;
  assert.deepEqual(await tagList(r), [a.code]);
});

// Draft and Ultimate Collector (collector.mjs): the registry stamps `away` on a new hub room, a player's hub connect clears
// it, and the match hub reports when every seat has left.
async function matchRegistry(Kind = DraftRegistry) {
  const values = new Map(),
    storage = {
      list: async () => values,
      put: async (k, v) => values.set(k, v),
      delete: async (k) => values.delete(k),
      setAlarm: async () => {},
    };
  storage.transaction = (fn) => fn(storage);
  const env = {
    MATCH_HUB: {
      idFromName: (n) => n,
      get: () => ({ fetch: async () => new Response("hub") }),
    },
  };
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
  return { r, values };
}
function caller(reg, kind) {
  return async (i, op, body = {}) => {
    const res = await reg.fetch(
      new Request(`https://test/v2/${kind}/` + op, {
        method: "POST",
        body: JSON.stringify({
          id: "p" + i,
          token: "token-" + i + "-".repeat(40),
          net: 3,
          draft: 6,
          version: "0.2.57",
          ...body,
        }),
      }),
    );
    const data = await res.json();
    assert.equal(
      res.status,
      200,
      op + " " + JSON.stringify(data).slice(0, 200),
    );
    return data;
  };
}
const connect = (reg, i) =>
  reg.fetch(
    new Request("https://test/v3/draft/hub", {
      headers: {
        Upgrade: "websocket",
        "Sec-WebSocket-Protocol": `shadowrun, id.p${i}, auth.token-${i}${"-".repeat(40)}`,
      },
    }),
  );
const away = (reg, code, at) =>
  reg.fetch(
    new Request("https://internal/hub-report", {
      method: "POST",
      headers: { "X-Hub-Report": "1" },
      body: JSON.stringify({ type: "away", code, at }),
    }),
  );
const listed = async (call) =>
  (await call(9, "rooms")).rooms.map((x) => x.code);

test("Draft: a room whose host never connects, or whose seats have all left, drops off after the grace", async () => {
  const { r, values } = await matchRegistry(),
    call = caller(r, "draft");
  for (let i = 0; i < 3; i++)
    await call(i, "register", {
      duelist: { id: "p" + i, name: "Player " + i, character: i },
    });
  const solo = (await call(0, "host", { listed: true, name: "Solo" })).room
      .code,
    team = (await call(1, "host", { listed: true, name: "Team", size: 4 })).room
      .code;
  await call(2, "join", { code: team });
  assert.deepEqual(
    (await listed(call)).sort(),
    [solo, team].sort(),
    "new rooms are listed at once",
  );
  clock += ROOM_AWAY_HIDE;
  assert.deepEqual(
    await listed(call),
    [],
    "nobody reached the hub for the whole grace: hidden",
  );
  assert(
    values.has(`collector:timing:${solo}`),
    "the mark rides in the small timing row",
  );
  assert.equal((await connect(r, 0)).status, 200);
  assert.deepEqual(
    await listed(call),
    [solo],
    "the host connects: listed again",
  );
  // The 2v2 room: two players in, then both leave the hub.
  await connect(r, 1);
  await connect(r, 2);
  assert.deepEqual((await listed(call)).sort(), [solo, team].sort());
  clock += 1000;
  await away(r, team, clock);
  clock += ROOM_AWAY_HIDE - 1;
  assert.deepEqual(
    (await listed(call)).sort(),
    [solo, team].sort(),
    "inside the grace it stays",
  );
  clock += 1;
  assert.deepEqual(
    await listed(call),
    [solo],
    "all seats away for the grace: hidden",
  );
  assert.equal(
    r.data.rooms[team].players.length,
    2,
    "the room and its players stay",
  );
});

test("Draft: a reconnect inside the grace keeps the room listed; a late away report is ignored", async () => {
  const { r } = await matchRegistry(),
    call = caller(r, "draft");
  await call(0, "register", {
    duelist: { id: "p0", name: "Host", character: 0 },
  });
  const code = (await call(0, "host", { listed: true, name: "Room" })).room
    .code;
  await connect(r, 0);
  clock += 5000;
  const closedAt = clock;
  await away(r, code, closedAt);
  assert(r.data.rooms[code].away);
  clock += ROOM_AWAY_HIDE / 2;
  await connect(r, 0);
  assert(!r.data.rooms[code].away, "the reconnect clears the mark");
  clock += ROOM_AWAY_HIDE;
  assert.deepEqual(await listed(call), [code]);
  await away(r, code, closedAt);
  assert(
    !r.data.rooms[code].away,
    "a report older than the latest connect is ignored",
  );
});

test("Ultimate Collector: the same rule hides a listed room nobody is connected to", async () => {
  const { r } = await matchRegistry(CollectorRegistry),
    call = caller(r, "collector");
  r.validate = () => [];
  await call(0, "register", {
    duelist: { id: "p0", name: "Collector", character: 1, pool: [] },
  });
  const code = (await call(0, "host", { listed: true, name: "UC" })).room.code;
  assert(
    r.data.rooms[code].away,
    "a new UC room is marked until a hub connect",
  );
  assert.deepEqual(await listed(call), [code]);
  clock += ROOM_AWAY_HIDE;
  assert.deepEqual(await listed(call), [], "hidden after the grace");
  await r.fetch(
    new Request("https://test/v3/collector/hub", {
      headers: {
        Upgrade: "websocket",
        "Sec-WebSocket-Protocol": `shadowrun, id.p0, auth.token-0${"-".repeat(40)}`,
      },
    }),
  );
  assert.deepEqual(
    await listed(call),
    [code],
    "the host connects: listed again",
  );
});

// The match hub reports once every seat has left (not when one player of two drops).
test("Match hub: reports away only when the last seat leaves", async () => {
  const reports = [],
    ctx = new FakeContext(),
    env = {
      DRAFT: {
        idFromName: (n) => n,
        get: () => ({
          fetch: async (_, init) => {
            reports.push(JSON.parse(init.body));
            return { ok: true };
          },
        }),
      },
    },
    hub = new MatchHub(ctx, env);
  const summary = {
    kind: "draft",
    code: "ROOM2",
    phase: "waiting",
    game: 0,
    players: 2,
    size: 2,
    actor: null,
  };
  const join = async (seat) => {
    const socket = await hub.fetch(
      new Request("https://hub/", {
        headers: {
          "X-Seat": String(seat),
          "X-Hub-Summary": JSON.stringify(summary),
        },
      }),
    );
    socket.webSocket.fake = { fromServer() {}, closedByServer() {} };
    return socket.webSocket.server;
  };
  const a = await join(0),
    b = await join(1);
  a.readyState = 3;
  await hub.webSocketClose(a, 1000, "gone");
  assert.deepEqual(reports, [], "one seat still here");
  b.readyState = 3;
  await hub.webSocketClose(b, 1000, "gone");
  await Promise.resolve();
  assert.deepEqual(
    reports.map((x) => [x.type, x.code]),
    [["away", "ROOM2"]],
  );
  assert.equal(reports[0].at, clock);
});
