// Online chat (2026-11-30): the rules in chat-core.js, their match with the rooms Worker, the report's acceptance by
// the replays Worker, and the Tag path: real TagSession, TagPeer, TagHub and Registry over the simulated network
// (net_test_harness.mjs), including the injection guards (user: "make sure the chat can't be used for injecting code").
// The page side (text nodes only, mute, badge, rate note, toggle) is android/test_online_chat_browser_nov30.cjs.
// node android/test_online_chat_nov30.mjs
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { FakeNet, FakeContext, asClient, sleep } from "./net_test_harness.mjs";
globalThis.document ??= {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
};
globalThis.location ??= { href: "http://localhost/" };
globalThis.window ??= { addEventListener() {} };
const stores = new Map();
let current = "host";
const store = () =>
  stores.get(current) ?? stores.set(current, new Map()).get(current);
globalThis.localStorage = {
  getItem: (k) => store().get(k) ?? null,
  setItem: (k, v) => store().set(k, String(v)),
  removeItem: (k) => store().delete(k),
};
const core = await import("./web/chat-core.js");
const hub = await import("../multiplayer/cloudflare/hub.mjs");
const { validate } = await import("../multiplayer/replays/worker.mjs");
const {
  cleanChat,
  readChatFrame,
  frameTooLarge,
  ChatRate,
  ChatLog,
  ChatUnread,
  chatReportRecord,
  CHAT_MAX,
} = core;
const NUL = String.fromCharCode(0),
  RLO = String.fromCharCode(0x202e),
  LRI = String.fromCharCode(0x2066),
  PDI = String.fromCharCode(0x2069),
  ZWSP = String.fromCharCode(0x200b),
  BEL = String.fromCharCode(7),
  LS = String.fromCharCode(0x2028);
// Payloads every layer must keep as plain text or refuse.
export const PAYLOADS = [
  "<img src=x onerror=alert(1)>",
  "<script>alert(1)</script>",
  "<svg onload=alert(1)>",
  '<a href="javascript:alert(1)">x</a>',
  "javascript:alert(1)",
  '"><b>bold</b>',
  "'><iframe src=//evil>",
  "{0}{1}%s%d",
  "${alert(1)}",
  "`${document.cookie}`",
  "&lt;b&gt;",
  "<style>*{display:none}</style>",
  "__proto__",
  "constructor",
  `a${RLO}evil${PDI}b`,
  `x${NUL}y${BEL}z`,
  `one${LS}two\nthree`,
  `${LRI}spoof${ZWSP}`,
];

// 1. The client and the Worker clean text the same way, and markup stays as characters.
{
  for (const p of [
    ...PAYLOADS,
    "x".repeat(10000),
    "  spaced   out  ",
    "éè 日本語 😀",
  ])
    assert.equal(
      cleanChat(p),
      hub.cleanChat(p),
      "client and hub agree: " + JSON.stringify(p).slice(0, 40),
    );
  assert.equal(
    cleanChat("<img src=x onerror=alert(1)>"),
    "<img src=x onerror=alert(1)>",
    "markup is kept as text, never rewritten into something else",
  );
  assert.equal(cleanChat(`a${RLO}evil${PDI}b`), "aevilb");
  assert.equal(cleanChat(`x${NUL}y${BEL}z`), "xyz");
  assert.equal(cleanChat(`one${LS}two\nthree`), "onetwo three");
  assert.equal(cleanChat("x".repeat(10000)).length, CHAT_MAX);
  assert.equal(
    cleanChat("😀".repeat(300)),
    "😀".repeat(200),
    "cut by characters, never mid-emoji",
  );
  for (const v of [null, undefined, 12, {}, ["x"], { toString: () => "x" }])
    assert.equal(cleanChat(v), "");
  for (const key of [
    "CHAT_MAX",
    "CHAT_HISTORY",
    "CHAT_EVERY",
    "CHAT_BURST",
    "CHAT_FRAME_MAX",
  ])
    assert.equal(core[key], hub[key], key + " matches the Worker");
  console.log(
    "PASS chat text: client and rooms Worker clean alike; control, zero-width and bidi characters go; markup stays text",
  );
}
// 2. Frame checks: only {id, seq, text} come out; odd shapes, prototype keys and oversized frames are dropped.
{
  assert.deepEqual(
    readChatFrame({
      kind: "chat",
      id: "a1",
      seq: 3,
      text: " hi ",
      seat: 0,
      name: "Host",
      html: "<b>",
    }),
    { id: "a1", seq: 3, text: "hi" },
  );
  const parsed = JSON.parse(
    '{"id":"p1","seq":1,"text":"x","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}',
  );
  const out = readChatFrame(parsed);
  assert.deepEqual(Object.keys(out), ["id", "seq", "text"]);
  assert.equal(out.polluted, undefined);
  assert.equal({}.polluted, undefined);
  for (const bad of [
    null,
    "x",
    [],
    7,
    { id: "a", seq: 1 },
    { id: "a", seq: "1", text: "x" },
    { id: "a", seq: -1, text: "x" },
    { id: "a", seq: 1.5, text: "x" },
    { id: "bad id", seq: 1, text: "x" },
    { id: "", seq: 1, text: "x" },
    { id: "a".repeat(25), seq: 1, text: "x" },
    { id: "a", seq: 1, text: { toString: () => "x" } },
    { id: "a", seq: 1, text: ["x"] },
    { id: "a", seq: 1, text: "x".repeat(CHAT_MAX * 4 + 1) },
    { id: "a", seq: 1, text: `${RLO}${NUL}  ` },
  ])
    assert.equal(
      readChatFrame(bad),
      null,
      "dropped: " + JSON.stringify(bad)?.slice(0, 50),
    );
  assert(frameTooLarge("x".repeat(2049)));
  assert(!frameTooLarge('{"t":"chat"}'));
  assert(frameTooLarge({ text: "x".repeat(3000) }));
  const loop = {};
  loop.self = loop;
  assert(frameTooLarge(loop), "a frame that cannot be measured is too large");
  console.log(
    "PASS chat frames: only id/seq/text are read; prototype keys, wrong types and oversized frames are dropped",
  );
}
// 3. Rate, list, mute and unread rules.
{
  const r = new ChatRate();
  let t = 1000;
  const sent = [];
  for (let i = 0; i < 8; i++) sent.push(r.take(t));
  assert.deepEqual(
    sent,
    [true, true, true, true, true, false, false, false],
    "a burst of five",
  );
  assert.equal(r.take(t + 1000), false);
  assert.equal(r.take(t + 1500), true, "one more after 1.5 s");
  assert(r.wait(t + 1500) > 0);
  const log = new ChatLog(50);
  for (let i = 0; i < 60; i++)
    log.add({ id: "m" + i, seat: 1, text: "line " + i, at: i });
  assert.equal(log.items.length, 50);
  assert.equal(log.items[0].text, "line 10");
  assert.equal(
    log.add({ id: "m59", seat: 1, text: "again", at: 99 }),
    null,
    "a repeated message is ignored",
  );
  assert.equal(
    log.add({ id: "zz", seat: "1", text: "x" }),
    null,
    "a seat must be a number",
  );
  assert.equal(log.add({ id: "zz", seat: 9, text: "x" }), null);
  log.mute(1);
  assert.equal(log.items.length, 0, "muting hides that player");
  assert.equal(
    log.add({ id: "n1", seat: 1, text: "hi" }),
    null,
    "and drops new lines",
  );
  assert(log.add({ id: "n2", seat: 0, text: "mine", mine: true }));
  log.unmute(1);
  assert(log.add({ id: "n3", seat: 1, text: "back" }));
  const pending = log.add({
    id: "p1",
    seat: 0,
    text: "sending",
    mine: true,
    pending: true,
  });
  assert(pending.pending);
  log.add({ id: "p1", seat: 0, text: "sending", mine: true });
  assert.equal(pending.pending, false, "the hub echo confirms it");
  const u = new ChatUnread(10000);
  assert.equal(u.arrive(0), true);
  assert.equal(u.arrive(4000), false, "one alert per 10 s");
  assert.equal(u.arrive(10000), true);
  assert.equal(u.count, 3);
  u.clear();
  assert.equal(u.count, 0);
  console.log(
    "PASS chat rules: burst 5 then 1 per 1.5 s, 50 messages kept, repeats ignored, mute, one alert per 10 s",
  );
}
// 4. A report rides the behaviour-flag channel and the replays Worker accepts it; its messages stay plain strings.
{
  const payload = {
    kind: "chat-report",
    via: "hub",
    room: "ABCDE",
    reporter: 0,
    muted: [1],
    messages: PAYLOADS.map((p, i) => ({
      seat: 1,
      name: "Joey",
      mine: false,
      text: cleanChat(p) || "x",
      at: i,
    })),
  };
  const { record, description } = chatReportRecord("0.2.51");
  record.behaviourReport = {
    ...payload,
    version: 1,
    description,
    at: Date.now(),
    step: record.responses.length,
  };
  const bytes = zlib.gzipSync(Buffer.from(JSON.stringify(record)));
  const meta = await validate(new Uint8Array(bytes));
  assert.equal(meta.steps, 0);
  assert(bytes.length < 100000);
  const back = JSON.parse(zlib.gunzipSync(bytes));
  assert(
    back.behaviourReport.messages.every(
      (m) => typeof m.text === "string" && typeof m.name === "string",
    ),
  );
  assert(
    description.length >= 1 && description.length <= 2000,
    "uploadBehaviour takes 1-2,000 characters",
  );
  console.log(
    'PASS chat report: an empty replay with behaviourReport {kind:"chat-report", messages:[{seat,name,mine,text,at}]} passes the replays Worker check',
  );
}
// 5. Tag: chat frames leave before decode() and the game queue; the sender is always the partner's seat.
const { TagSession } = await import("./web/tag-session.js");
{
  const s = new TagSession({
    endpoint: "https://rooms.example",
    character: 0,
    profile: {},
    content: { cards: [] },
    backend: async () => null,
  });
  s.seat = 0;
  s.code = "ABCDE";
  const got = [];
  s.onChat = (x) => got.push(x);
  let gameMessages = 0;
  const receive = s.receive.bind(s);
  s.receive = (m) => {
    gameMessages++;
    return receive(m);
  };
  const deliver = (m) => s.peer.onMessage(m);
  deliver({
    kind: "chat",
    id: "g1",
    seq: 1,
    text: "<img src=x onerror=alert(1)>",
    seat: 0,
    name: "Host",
    from: 0,
  });
  assert.equal(got.length, 1);
  assert.equal(got[0].seat, 1, "the partner seat, whatever the frame says");
  assert.equal(got[0].room, "ABCDE");
  assert.equal(got[0].via, "tag");
  deliver({ kind: "chat", id: "g2", seq: 2, text: "x".repeat(5000) });
  assert.equal(got.length, 1, "an oversized frame is dropped");
  deliver({
    kind: "chat-history",
    items: Array.from({ length: 31 }, (_, i) => ({
      id: "h" + i,
      seq: 0,
      text: "x",
    })),
  });
  assert.equal(got.length, 1, "a history list over 30 is dropped");
  deliver({ kind: "chat-history", items: "nope" });
  deliver({
    kind: "chat-history",
    items: [
      null,
      7,
      { id: "bad id", seq: 0, text: "x" },
      { id: "h1", seq: 0, text: "ok", at: 5, seat: 0 },
    ],
  });
  assert.equal(got.length, 2, "only well-formed history items go on");
  assert.deepEqual(got[1].frame, { id: "h1", seq: 0, text: "ok" });
  assert(got.slice(1).every((x) => x.history && x.seat === 1));
  await sleep(20);
  assert.equal(gameMessages, 0, "no chat frame ever reached the game queue");
  // The real receiver (online-chat.js) refuses every malformed item again: with no room open it takes nothing.
  const { receiveChatFrame } = await import("./web/online-chat.js");
  assert.equal(
    receiveChatFrame({
      via: "tag",
      room: "ABCDE",
      seat: 1,
      frame: { id: "a", seq: 1, text: "x" },
    }),
    false,
    "nothing is shown outside an open room",
  );
  s.peer.close?.().catch?.(() => {});
  console.log(
    "PASS Tag chat handler: chat skips decode() and the game queue, the sender is the partner seat, oversized frames and lists are dropped",
  );
}
// 6. Round trip over the real Tag link: hub relay, both directions, injection payloads arrive as the same text, and a
//    returning player gets the partner's recent messages.
{
  const { TagHub } = await import("../multiplayer/cloudflare/hub.mjs");
  const { Registry } = await import("../multiplayer/cloudflare/registry.mjs");
  const registry = new Registry({}),
    hubs = new Map();
  const net = new FakeNet(async (url, protocols) => {
    const code = protocols.find((p) => p.startsWith("room.")).slice(5),
      token = protocols.find((p) => p.startsWith("auth.")).slice(5),
      room = registry.rooms.get(code),
      seat = room?.tokens.indexOf(token);
    if (!room || seat < 0) return { status: 403 };
    const h =
      hubs.get(code) ??
      hubs.set(code, new TagHub(new FakeContext(), {})).get(code);
    const result = await h.fetch(
      new Request("https://hub/", { headers: { "X-Seat": String(seat) } }),
    );
    return { ...result, webSocket: result.webSocket, hub: h };
  });
  globalThis.RTCPeerConnection = undefined;
  globalThis.fetch = async (url, init) => {
    net.requests++;
    const action = new URL(url).pathname.split("/").pop(),
      auth = (init.headers.Authorization || "").replace("Bearer ", "");
    try {
      const data = await registry.request(
        action,
        JSON.parse(init.body),
        auth,
        "a",
      );
      return {
        ok: true,
        status: 200,
        json: async () => structuredClone({ ...data, relayAvailable: true }),
      };
    } catch (e) {
      return {
        ok: false,
        status: 400,
        json: async () => ({ error: e.message }),
      };
    }
  };
  const view = { phase: "lobby", revision: 1, run: {}, seat: 0 };
  const backend = async (action) => {
    if (
      [
        "tag-create",
        "tag-pause",
        "tag-journal-trim",
        "tag-journal",
        "tag-finish",
      ].includes(action)
    )
      return;
    if (action === "tag-receipt") return null;
    if (action === "tag-restore") return view;
    if (action === "tag-view") return structuredClone(view);
    if (action === "tag-profile") return;
    throw Error("Unexpected backend call " + action);
  };
  const options = {
    endpoint: "http://localhost:8787",
    character: 0,
    profile: {},
    content: { cards: [], tokenCards: [] },
    backend,
  };
  const player = (name) => {
    current = name;
    const session = asClient(name, () => new TagSession(options));
    const peer = session.peer,
      real = peer.connectHub.bind(peer);
    peer.relayOnly = true;
    peer.connectHub = () => asClient(name, () => real());
    session.inbox = [];
    session.onChat = (x) => session.inbox.push(x);
    return session;
  };
  const host = player("host"),
    guest = player("guest");
  current = "host";
  await host.host();
  current = "guest";
  await guest.join(host.code);
  current = "host";
  host.active = true;
  const until = async (check, ms, label) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (check()) return;
      await sleep(25);
    }
    assert.fail("Timed out: " + label);
  };
  await until(() => host.connected && guest.connected, 8000, "both connected");
  for (const [i, text] of PAYLOADS.entries())
    guest.send({ kind: "chat", id: "g" + i, seq: i + 1, text });
  host.send({
    kind: "chat",
    id: "h1",
    seq: 1,
    text: '"><script>alert(1)</script>',
    seat: 1,
    name: "Guest",
  });
  guest.send({ kind: "chat", seq: 99, text: "no id" });
  guest.send({ kind: "chat", id: "big", seq: 100, text: "z".repeat(9000) });
  await until(
    () =>
      host.inbox.length >= PAYLOADS.filter((p) => cleanChat(p)).length &&
      guest.inbox.length >= 1,
    8000,
    "chat arrived",
  );
  await sleep(200);
  assert(
    host.inbox.every(
      (x) => x.frame.id !== "big" && typeof x.frame.id === "string",
    ),
    "malformed frames never arrive as chat",
  );
  const expected = PAYLOADS.filter((p) => cleanChat(p));
  assert.equal(host.inbox.length, expected.length);
  for (const [i, x] of host.inbox.entries()) {
    assert.equal(x.seat, 1);
    assert.equal(
      x.frame.text,
      cleanChat(expected[i]),
      "the text arrives as the same characters, cleaned, to be drawn as text",
    );
  }
  assert.equal(
    guest.inbox[0].seat,
    0,
    "the guest sees the host seat, not the forged one",
  );
  // The link keeps working for the game after all of that.
  assert(host.connected && guest.connected);
  console.log(
    "PASS Tag chat round trip: " +
      PAYLOADS.length +
      " injection payloads cross the hub as plain strings, forged seats ignored, malformed frames dropped, link still up",
  );
  // 7. Prototype keys in partner frames (user, 2026-11-30): a frame built with an own "__proto__" key (what JSON.parse
  //    makes of {"__proto__":...}) crosses the real link; it must not set the frame's prototype or Object.prototype,
  //    must not turn a game frame into chat, and normal frames keep working.
  const seen = [];
  const realReceive = host.receive.bind(host);
  host.receive = (m) => {
    seen.push(m);
    return realReceive(m);
  };
  const forged = JSON.parse(
    '{"kind":"noop","__proto__":{"kind":"chat","polluted":"yes","isAdmin":true},"constructor":{"prototype":{"polluted":"yes"}},"nested":{"__proto__":{"polluted":"yes"},"ok":1}}',
  );
  assert.equal(
    Object.getPrototypeOf(forged),
    Object.prototype,
    "the test frame really holds an own __proto__ key",
  );
  assert(Object.hasOwn(forged, "__proto__"));
  guest.send(forged);
  guest.send(
    JSON.parse(
      '{"kind":"chat","id":"pp1","seq":90,"text":"after the forged frame","__proto__":{"seat":0,"mine":true}}',
    ),
  );
  await until(
    () =>
      seen.some((m) => m?.kind === "noop") &&
      host.inbox.some((x) => x.frame.id === "pp1"),
    8000,
    "forged frames arrived",
  );
  const noop = seen.find((m) => m?.kind === "noop");
  assert.equal(
    Object.getPrototypeOf(noop),
    Object.prototype,
    "the frame prototype is unchanged",
  );
  assert(
    !Object.hasOwn(noop, "__proto__") && !Object.hasOwn(noop, "constructor"),
    "prototype keys are dropped",
  );
  assert.equal(noop.polluted, undefined);
  assert.equal(noop.isAdmin, undefined);
  assert.equal(noop.nested.ok, 1);
  assert.equal(noop.nested.polluted, undefined);
  assert.equal(Object.getPrototypeOf(noop.nested), Object.prototype);
  assert.equal({}.polluted, undefined, "Object.prototype is untouched");
  assert.equal({}.isAdmin, undefined);
  const pp = host.inbox.find((x) => x.frame.id === "pp1");
  assert.equal(pp.seat, 1, "a prototype key cannot change the sender");
  assert.deepEqual(Object.keys(pp.frame), ["id", "seq", "text"]);
  const { decode } = await import("./web/tag-session.js"),
    { parseRemote } = await import("./web/safe-json.js");
  const local = decode(
    JSON.parse(
      '{"a":{"__proto__":{"polluted":"yes"},"b":{"__bigint":"5"}},"__proto__":{"x":1}}',
    ),
  );
  assert.equal(Object.getPrototypeOf(local), Object.prototype);
  assert.equal(Object.getPrototypeOf(local.a), Object.prototype);
  assert.equal(local.a.b, 5n, "BigInt frames still decode");
  assert.equal(local.x, undefined);
  assert.deepEqual(
    parseRemote(
      '{"a":1,"__proto__":{"p":1},"prototype":2,"constructor":3,"b":[{"__proto__":{"q":1}}]}',
    ),
    { a: 1, b: [{}] },
  );
  // Normal traffic still flows both ways.
  host.send({ kind: "chat", id: "h2", seq: 2, text: "still fine" });
  await until(
    () => guest.inbox.some((x) => x.frame.id === "h2"),
    8000,
    "normal frame after forged ones",
  );
  assert(host.connected && guest.connected);
  console.log(
    "PASS partner frames: __proto__/constructor/prototype keys are dropped on the Tag link (hub and decode), no prototype changes, normal frames keep working",
  );
  for (const s of [host, guest]) s.peer.suspend?.();
}
process.exit(0);
