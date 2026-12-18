// Online chat on Draft and Collector room hubs (2026-11-30): fan-out to every seat (four in 2v2), the per-seat rate,
// the in-memory history for rejoiners, cleaning, and the injection guards (user: "make sure the chat can't be used for
// injecting code"). The sender's seat always comes from the socket, never the message.
import test from "node:test";
import assert from "node:assert/strict";
import { FakeContext } from "../../android/net_test_harness.mjs";
const {
  MatchHub,
  cleanChat,
  CHAT_MAX,
  CHAT_HISTORY,
  CHAT_BURST,
  CHAT_EVERY,
  CHAT_FRAME_MAX,
} = await import("./hub.mjs");

const summary = (extra = {}) => ({
  kind: "draft",
  code: "ROOM1",
  phase: "drafting",
  game: 0,
  players: 2,
  ...extra,
});
function setup(extra = {}) {
  const ctx = new FakeContext(),
    env = {
      DRAFT: {
        idFromName: (n) => n,
        get: () => ({ fetch: async () => ({ ok: true }) }),
      },
    },
    hub = new MatchHub(ctx, env);
  // The real runtime holds input until the constructor's storage read is done (blockConcurrencyWhile); wait for it.
  const ready = new Promise((r) => setTimeout(r, 0));
  const join = async (seat) => {
    await ready;
    const socket = await hub.fetch(
      new Request("https://hub/", {
        headers: {
          "X-Seat": String(seat),
          "X-Hub-Summary": JSON.stringify(summary(extra)),
        },
      }),
    );
    const server = socket.webSocket.server,
      inbox = [];
    socket.webSocket.fake = {
      fromServer: (text) => inbox.push(JSON.parse(text)),
      closedByServer() {},
    };
    return {
      server,
      inbox,
      raw: (text) => hub.webSocketMessage(server, text),
      say: (data) => hub.webSocketMessage(server, JSON.stringify(data)),
      chats: () => inbox.filter((m) => m.t === "chat"),
    };
  };
  return { hub, ctx, join };
}
const chat = (id, text, seq = 1, extra = {}) => ({
  t: "chat",
  id,
  seq,
  text,
  ...extra,
});
const realNow = Date.now;
let clock = realNow();
test.beforeEach(() => {
  clock = realNow();
  Date.now = () => clock;
});
test.afterEach(() => {
  Date.now = realNow;
});

test("a message reaches every seat, sender included, with the hub seat and time", async () => {
  const { join } = setup(),
    a = await join(0),
    b = await join(1);
  await a.say(chat("m1", "hello there"));
  for (const p of [a, b])
    assert.deepEqual(p.chats(), [
      { t: "chat", seat: 0, id: "m1", seq: 1, text: "hello there", at: clock },
    ]);
});

test("2v2 rooms fan out to all four seats", async () => {
  const { join } = setup({ size: 4, players: 4 }),
    players = [await join(0), await join(1), await join(2), await join(3)];
  await players[2].say(chat("x9", "gl team"));
  for (const p of players) assert.equal(p.chats().at(-1)?.seat, 2);
});

test("the per-seat rate: a burst of five, then one per 1.5 s; another seat is not slowed", async () => {
  const { join } = setup(),
    a = await join(0),
    b = await join(1);
  for (let i = 0; i < 8; i++) await a.say(chat("a" + i, "spam " + i, i + 1));
  assert.equal(b.chats().length, CHAT_BURST, "only the burst gets through");
  await b.say(chat("b1", "me too"));
  assert.equal(a.chats().at(-1).seat, 1, "the other seat still talks");
  clock += CHAT_EVERY;
  await a.say(chat("a9", "later", 9));
  assert.equal(b.chats().at(-1).id, "a9", "one more after the wait");
  await a.say(chat("a10", "too soon", 10));
  assert.notEqual(b.chats().at(-1).id, "a10");
});

test("history: the last 30 messages reach a player who says hello, then the hub forgets them when the match ends", async () => {
  const { hub, join } = setup(),
    a = await join(0);
  for (let i = 0; i < 40; i++) {
    clock += CHAT_EVERY;
    await a.say(chat("h" + i, "line " + i, i + 1));
  }
  const b = await join(1);
  await b.say({ t: "hello", game: 0, after: 0 });
  const sync = b.inbox.findLast((m) => m.t === "sync");
  assert.equal(sync.chat, 1, "the hub says it carries chat");
  assert.equal(sync.chatLog.length, CHAT_HISTORY);
  assert.equal(sync.chatLog.at(-1).text, "line 39");
  const keys = [...(await hub.ctx.storage.list()).keys()];
  assert(
    !keys.some((k) => /chat/i.test(k)),
    "chat is never written to storage",
  );
  await hub.apply({ ...summary(), phase: "complete" });
  assert.equal(hub.chatLog, null);
});

test("cleaning: control, zero-width and bidi characters go, newlines become spaces, 200 characters at most", () => {
  assert.equal(cleanChat("a\u0000b\u0007c‮d⁦e⁩f​g﻿h"), "abcdefgh");
  assert.equal(cleanChat("one\r\ntwo\nthree\tfour"), "one two three four");
  assert.equal(cleanChat("x".repeat(5000)).length, CHAT_MAX);
  assert.equal(cleanChat(12), "");
  assert.equal(cleanChat({ toString: () => "hi" }), "");
});

test("injection: forged senders, odd shapes and oversized frames are refused, the room keeps working", async () => {
  const { hub, join } = setup(),
    a = await join(0),
    b = await join(1);
  const before = JSON.stringify(hub.meta);
  // A forged seat, name, time or extra field never reaches the copy that goes out.
  await a.raw(
    '{"t":"chat","id":"f1","seq":1,"text":"<img src=x onerror=alert(1)>","seat":1,"name":"Host","at":1,"html":"<b>x</b>","__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}}}',
  );
  const got = b.chats().at(-1);
  assert.deepEqual(Object.keys(got).sort(), [
    "at",
    "id",
    "seat",
    "seq",
    "t",
    "text",
  ]);
  assert.equal(got.seat, 0, "the sender is the socket seat");
  assert.equal(
    got.text,
    "<img src=x onerror=alert(1)>",
    "markup stays text for the client to draw as text",
  );
  assert.equal(got.admin, undefined);
  assert.equal(Object.getPrototypeOf(got), Object.prototype);
  const count = b.chats().length;
  for (const bad of [
    chat("bad id!", "x"),
    chat("", "x"),
    chat("a".repeat(25), "x"),
    chat("ok1", "x", -1),
    chat("ok2", "x", 1.5),
    chat("ok3", "x", "1"),
    chat("ok4", {
      toString() {
        return "x";
      },
    }),
    chat("ok5", ["x"]),
    chat("ok6", null),
    chat("ok7", "   ‮\u0000  "),
    chat("ok8", "x".repeat(CHAT_MAX * 4 + 1)),
    { t: "chat", id: {}, seq: 1, text: "x" },
    { t: "chat", text: "no id" },
  ])
    await a.say(bad);
  await a.raw(
    '{"t":"chat","id":"big","seq":1,"text":"' +
      "y".repeat(CHAT_FRAME_MAX) +
      '"}',
  );
  await a.raw("null");
  await a.raw("[]");
  await a.raw('"chat"');
  await a.raw('{"t":"chat"');
  await a.raw('{"__proto__":{"t":"chat"},"id":"p1","seq":1,"text":"x"}');
  assert.equal(b.chats().length, count, "nothing malformed was sent on");
  assert.equal({}.admin, undefined, "no prototype was polluted");
  assert.equal(
    JSON.stringify(hub.meta),
    before,
    "the match state is untouched",
  );
  // The room still works: chat and a hello.
  clock += CHAT_EVERY * 5;
  await a.say(chat("ok", "still here", 2));
  assert.equal(b.chats().at(-1).text, "still here");
  await b.say({ t: "hello", game: 0, after: 0 });
  assert.equal(b.inbox.at(-1).t, "sync");
});

test("an answer carrying prototype keys is stored and sent on without them", async () => {
  const { hub, join } = setup({ phase: "duel", game: 1, actor: 0 }),
    a = await join(0),
    b = await join(1);
  await a.raw(
    '{"t":"r","game":1,"n":0,"nextActor":1,"turn":1,"response":{"type":1,"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}},"__proto__":{"admin":true}}',
  );
  const ev = b.inbox.findLast((m) => m.t === "ev");
  assert.equal(ev?.n, 0, "the answer itself is accepted");
  assert.deepEqual(ev.response, { type: 1 });
  const stored = hub.meta.open[0].response;
  assert.equal(Object.getPrototypeOf(stored), Object.prototype);
  assert(!Object.hasOwn(stored, "__proto__"));
  assert.equal(stored.polluted, undefined);
  assert.equal({}.polluted, undefined);
});
// Team chat in 2v2 Draft rooms (POKE2950 on Discord, user 2026-12-08) and spectator chat (user, 2026-12-08).
const { TagHub, WATCH_MAX } = await import("./hub.mjs");
const watch = async (hub, extra = {}) => {
  const socket = await hub.fetch(
    new Request("https://hub/", {
      headers: {
        "X-Watch": "1",
        "X-Hub-Summary": JSON.stringify(summary(extra)),
      },
    }),
  );
  const server = socket.webSocket.server,
    inbox = [];
  socket.webSocket.fake = {
    fromServer: (text) => inbox.push(JSON.parse(text)),
    closedByServer() {},
  };
  return {
    server,
    inbox,
    raw: (text) => hub.webSocketMessage(server, text),
    say: (data) => hub.webSocketMessage(server, JSON.stringify(data)),
    chats: () => inbox.filter((m) => m.t === "chat"),
  };
};
const team4 = { size: 4, players: 4, teams: [0, 1, 0, 1] };

test("2v2 team line: only the sender and the partner get it, marked team; the other team and spectators never do", async () => {
  const { hub, join } = setup(team4),
    p = [await join(0), await join(1), await join(2), await join(3)],
    w = await watch(hub, team4);
  await p[0].say(chat("t1", "push left", 1, { team: true }));
  for (const s of [0, 2])
    assert.deepEqual(
      p[s].chats(),
      [
        {
          t: "chat",
          seat: 0,
          id: "t1",
          seq: 1,
          text: "push left",
          at: clock,
          team: true,
        },
      ],
      "seat " + s,
    );
  for (const s of [1, 3])
    assert.equal(p[s].chats().length, 0, "the other team, seat " + s);
  assert.equal(w.chats().length, 0, "spectators never get a team line");
  await p[3].say(chat("t2", "ours", 1, { team: true }));
  assert.deepEqual(
    [0, 1, 2, 3].map((s) => p[s].chats().at(-1)?.id),
    ["t1", "t2", "t1", "t2"],
  );
  // All (no team field, or anything but true) is today's line: every seat and every spectator.
  await p[1].say(chat("a1", "gl hf", 2, { team: "yes" }));
  for (const x of [...p, w])
    assert.deepEqual(x.chats().at(-1), {
      t: "chat",
      seat: 1,
      id: "a1",
      seq: 2,
      text: "gl hf",
      at: clock,
    });
});

test("2v2 history: a rejoining player gets only their own team's team lines; a spectator gets none", async () => {
  const { hub, join } = setup(team4),
    p = [await join(0), await join(1), await join(2), await join(3)];
  await p[0].say(chat("t0", "team zero", 1, { team: true }));
  await p[1].say(chat("t1", "team one", 1, { team: true }));
  await p[2].say(chat("a2", "everyone", 1));
  const logOf = async (x) => {
    await x.say({ t: "hello", game: 0, after: 0 });
    return x.inbox.findLast((m) => m.t === "sync").chatLog;
  };
  assert.deepEqual(
    (await logOf(p[2])).map((m) => m.id),
    ["t0", "a2"],
  );
  assert.deepEqual(
    (await logOf(p[3])).map((m) => m.id),
    ["t1", "a2"],
  );
  const w = await watch(hub, team4),
    seen = await logOf(w);
  assert.deepEqual(
    seen.map((m) => m.id),
    ["a2"],
    "no team line for spectators",
  );
  for (const line of [...(await logOf(p[0])), ...seen])
    assert.deepEqual(
      Object.keys(line).filter(
        (k) => !["t", "seat", "id", "seq", "text", "at", "team"].includes(k),
      ),
      [],
      "the recipient list stays in the hub",
    );
  assert.equal((await logOf(p[0])).find((m) => m.id === "t0").team, true);
  assert.equal(
    p[0].inbox.findLast((m) => m.t === "sync").teamChat,
    1,
    "a 2v2 player learns the hub routes team lines",
  );
  assert.equal(w.inbox.findLast((m) => m.t === "sync").teamChat, undefined);
});

test("2v2 teams follow the registry: a lobby move re-routes team lines and is stored; unknown teams drop the line", async () => {
  const { hub, ctx, join } = setup(team4),
    p = [await join(0), await join(1), await join(2), await join(3)];
  await hub.apply({ ...summary(team4), teams: [0, 0, 1, 1], nudge: "moved" });
  assert.deepEqual(hub.meta.teams, [0, 0, 1, 1]);
  assert.deepEqual(
    (await ctx.storage.get("meta")).teams,
    [0, 0, 1, 1],
    "kept across the hub sleeping",
  );
  await p[0].say(chat("m1", "new partner", 1, { team: true }));
  assert.deepEqual(
    [0, 1, 2, 3].map((s) => p[s].chats().length),
    [1, 1, 0, 0],
  );
  // A frame cannot pick its own sender, recipients or team list.
  clock += CHAT_EVERY * 5;
  await p[0].raw(
    '{"t":"chat","id":"f1","seq":2,"text":"x","team":true,"seat":2,"to":[0,1,2,3],"teams":[0,0,0,0],"watch":1}',
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((s) => p[s].chats().at(-1)?.id),
    ["f1", "f1", undefined, undefined],
  );
  assert.equal(p[1].chats().at(-1).seat, 0);
  assert.deepEqual(Object.keys(p[1].chats().at(-1)).sort(), [
    "at",
    "id",
    "seat",
    "seq",
    "t",
    "team",
    "text",
  ]);
  const bad = setup({ size: 4, players: 4 }),
    q = [
      await bad.join(0),
      await bad.join(1),
      await bad.join(2),
      await bad.join(3),
    ];
  await q[0].say(chat("u1", "secret plan", 1, { team: true }));
  assert.deepEqual(
    q.map((x) => x.chats().length),
    [0, 0, 0, 0],
    "without teams the hub refuses rather than tell everyone",
  );
  await q[0].say(chat("u2", "hello all", 2));
  assert.deepEqual(
    q.map((x) => x.chats().length),
    [1, 1, 1, 1],
  );
  for (const teams of [[0, 1, 0], [0, 1, 2, 1], "0101", [0, 1, 0, null]]) {
    await bad.hub.apply({
      ...summary({ size: 4, players: 4 }),
      teams,
      nudge: JSON.stringify(teams),
    });
    assert.equal(bad.hub.meta.teams, undefined, JSON.stringify(teams));
  }
});

test("two-seat rooms ignore team: the line goes to both players and spectators as before", async () => {
  const { hub, join } = setup(),
    a = await join(0),
    b = await join(1),
    w = await watch(hub);
  await a.say(chat("m1", "hi", 1, { team: true }));
  for (const x of [a, b, w])
    assert.deepEqual(x.chats(), [
      { t: "chat", seat: 0, id: "m1", seq: 1, text: "hi", at: clock },
    ]);
  await a.say({ t: "hello", game: 0, after: 0 });
  assert.equal(
    a.inbox.findLast((m) => m.t === "sync").teamChat,
    undefined,
    "no Team switch in a two-seat room",
  );
});

test("match hub spectators chat: numbered by the hub, heard by everyone, rate-limited, never able to claim a seat", async () => {
  const { hub, join } = setup(team4),
    p = [await join(0), await join(1), await join(2), await join(3)],
    w1 = await watch(hub, team4),
    w2 = await watch(hub, team4);
  await w1.say({ t: "hello", game: 0, after: 0 });
  assert.equal(w1.inbox.findLast((m) => m.t === "sync").me, 1);
  await w2.say({ t: "hello", game: 0, after: 0 });
  assert.equal(w2.inbox.findLast((m) => m.t === "sync").me, 2);
  await w2.raw(
    '{"t":"chat","id":"s1","seq":1,"text":"nice <b>play</b>","seat":0,"watch":7,"team":true,"name":"Host"}',
  );
  const line = {
    t: "chat",
    watch: 2,
    id: "s1",
    seq: 1,
    text: "nice <b>play</b>",
    at: clock,
  };
  for (const x of [...p, w1, w2])
    assert.deepEqual(
      x.chats().at(-1),
      line,
      "everyone hears it, as spectator 2; team and seat fields from a spectator mean nothing",
    );
  for (let i = 0; i < 8; i++) await w1.say(chat("r" + i, "spam " + i, i + 1));
  assert.equal(
    p[0].chats().filter((m) => m.watch === 1).length,
    CHAT_BURST,
    "the same rate as a player",
  );
  await p[0].say(chat("p1", "still me"));
  assert.equal(
    w1.chats().at(-1).id,
    "p1",
    "a spectator does not slow the players",
  );
  await w1.raw(
    '{"t":"chat","id":"big","seq":1,"text":"' +
      "y".repeat(CHAT_FRAME_MAX) +
      '"}',
  );
  await w1.raw('{"t":"chat","id":"bad id","seq":1,"text":"x"}');
  assert.equal(
    p[0].chats().at(-1).id,
    "p1",
    "oversized and malformed spectator frames are dropped",
  );
  assert.deepEqual(hub.meta.offlineAt, [null, null, null, null]);
  assert.equal(hub.online(4), false);
  // Numbers: the lowest free one; a spectator past WATCH_MAX gets no number and cannot chat.
  w1.server.readyState = 3;
  const w3 = await watch(hub, team4);
  await w3.say({ t: "hello", game: 0, after: 0 });
  assert.equal(
    w3.inbox.findLast((m) => m.t === "sync").me,
    1,
    "a freed number is reused",
  );
});

test("Tag hub chat: spectator lines reach both players and spectators; a player's copy reaches spectators only", async () => {
  const hub = new TagHub(new FakeContext(), {}),
    open = async (headers) => {
      const s = await hub.fetch(new Request("https://hub/", { headers })),
        inbox = [];
      s.webSocket.fake = {
        fromServer: (t) => inbox.push(t),
        closedByServer() {},
      };
      return {
        server: s.webSocket.server,
        inbox,
        json: () => inbox.map((t) => JSON.parse(t)),
        say: (text) => hub.webSocketMessage(s.webSocket.server, text),
      };
    };
  const host = await open({ "X-Seat": "0" }),
    guest = await open({ "X-Seat": "1" }),
    w1 = await open({ "X-Watch": "1" }),
    w2 = await open({ "X-Watch": "1" });
  assert.equal(
    host.json()[0].chat,
    1,
    "the welcome says the hub carries spectator chat",
  );
  assert.deepEqual([w1.json()[0].me, w2.json()[0].me], [1, 2]);
  const chats = (x) => x.json().filter((m) => m.hub === "chat");
  w2.say('{"t":"chat","id":"w1","seq":1,"text":"go host","seat":0}');
  const line = {
    hub: "chat",
    watch: 2,
    id: "w1",
    seq: 1,
    text: "go host",
    at: clock,
  };
  for (const x of [host, guest, w1, w2])
    assert.deepEqual(chats(x).at(-1), line);
  host.say('{"t":"chat","id":"h1","seq":1,"text":"thanks","watch":1}');
  for (const x of [w1, w2])
    assert.deepEqual(chats(x).at(-1), {
      hub: "chat",
      seat: 0,
      id: "h1",
      seq: 1,
      text: "thanks",
      at: clock,
    });
  assert.equal(
    chats(guest).length,
    1,
    "the partner already has it over the partner link",
  );
  // A player cannot pass a frame off as the hub's (a spectator line, a room tool action); ordinary frames still pass.
  const before = guest.inbox.length;
  host.say(
    JSON.stringify({ hub: "chat", watch: 1, id: "x1", seq: 1, text: "fake" }),
  );
  host.say('{"s":"a","t":"b","hub":"admin"}');
  host.say('{"s":"a", "hub" : "x"}');
  host.say('{"s":"a","\\u0068ub":"chat"}');
  assert.equal(
    guest.inbox.length,
    before,
    "forged hub frames are not forwarded",
  );
  host.say('{"s":"a","t":"b","q":1,"d":{"note":{"hub":"nested is fine"}}}');
  assert.equal(guest.inbox.length, before + 1);
  // A returning player gets what spectators said; a new spectator gets everything.
  const again = await open({ "X-Seat": "1" });
  assert.deepEqual(
    again.json()[0].chatLog.map((m) => m.id),
    ["w1"],
  );
  const w3 = await open({ "X-Watch": "1" });
  assert.deepEqual(
    w3.json()[0].chatLog.map((m) => m.id),
    ["w1", "h1"],
  );
  for (let i = 0; i < 8; i++)
    w1.say(JSON.stringify(chat("r" + i, "spam", i + 1)));
  assert.equal(chats(host).filter((m) => m.watch === 1).length, CHAT_BURST);
});
