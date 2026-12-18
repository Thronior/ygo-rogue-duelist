// Team chat in 2v2 Draft rooms (POKE2950 on Discord, user 2026-12-08) and spectator chat (user, 2026-12-08: "also allow
// spectators to join the chat of a room they are spectating"), client side: the sender rules in chat-core.js, and the
// Tag path for real (TagSession, TagPeer, TagHub and Registry over the simulated network): a spectator's line reaches
// both players, a player's line reaches spectators through the hub copy, and a partner cannot forge a spectator line.
// The Worker side is multiplayer/cloudflare/hub-chat.test.mjs; the window is android/test_team_spectator_chat_browser_dec8.cjs.
// node android/test_team_spectator_chat_dec8.mjs
import assert from "node:assert/strict";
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
const hubModule = await import("../multiplayer/cloudflare/hub.mjs");
const {
  hubChatSender,
  spectatorSeat,
  isSpectatorSeat,
  spectatorNumber,
  validSender,
  ChatLog,
  SPECTATOR_SEAT,
  WATCH_MAX,
} = core;

// 1. Senders: a hub line names a seat or a spectator, never both; spectators sit above the player seats.
{
  assert.equal(
    WATCH_MAX,
    hubModule.WATCH_MAX,
    "the client knows the hub's spectator cap",
  );
  assert.equal(
    hubChatSender({ t: "chat", seat: 2, id: "a", seq: 1, text: "x" }),
    2,
  );
  assert.equal(
    hubChatSender({ t: "chat", watch: 3, id: "a", seq: 1, text: "x" }),
    SPECTATOR_SEAT + 3,
  );
  for (const bad of [
    { seat: 2, watch: 1 },
    { seat: 4 },
    { seat: -1 },
    { seat: "1" },
    { seat: 1.5 },
    { watch: 0 },
    { watch: WATCH_MAX + 1 },
    { watch: "2" },
    {},
    null,
    [],
    "x",
  ])
    assert.equal(hubChatSender(bad), null, JSON.stringify(bad));
  assert.equal(spectatorSeat(1), 101);
  assert.equal(spectatorSeat(9), null);
  assert.equal(spectatorNumber(108), 8);
  assert(isSpectatorSeat(101) && !isSpectatorSeat(100) && !isSpectatorSeat(3));
  assert(
    validSender(0) &&
      validSender(3) &&
      validSender(105) &&
      !validSender(4) &&
      !validSender(99) &&
      !validSender(109),
  );
  const log = new ChatLog();
  assert(
    log.add({ id: "s1", seat: 102, text: "hi from the stands" }),
    "a spectator line is kept",
  );
  assert.equal(
    log.add({ id: "t1", seat: 0, text: "push", team: true }).team,
    true,
  );
  assert.equal(
    "team" in log.add({ id: "a1", seat: 1, text: "all", team: "yes" }),
    false,
    "only true marks a team line",
  );
  assert.equal(
    log.add({ id: "x1", seat: 50, text: "?" }),
    null,
    "no sender between players and spectators",
  );
  log.mute(102);
  assert.equal(
    log.add({ id: "s2", seat: 102, text: "again" }),
    null,
    "a muted spectator stays quiet",
  );
  assert(log.items.every((m) => m.seat !== 102));
  console.log(
    "PASS chat senders: seat or spectator number from the hub, never both; spectators 101-108; team flag only when true; spectators can be muted",
  );
}

// 2. Tag over the real link: a spectator socket on the room hub talks with both players.
{
  const { TagSession } = await import("./web/tag-session.js");
  const { TagHub } = hubModule;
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
  assert.equal(
    host.peer.hubChat,
    true,
    "the hub said it carries spectator chat",
  );
  const hub = hubs.get(host.code),
    open = async () => {
      const s = await hub.fetch(
          new Request("https://hub/", { headers: { "X-Watch": "1" } }),
        ),
        inbox = [];
      s.webSocket.fake = {
        fromServer: (t) => inbox.push(JSON.parse(t)),
        closedByServer() {},
      };
      return {
        server: s.webSocket.server,
        inbox,
        say: (text) => hub.webSocketMessage(s.webSocket.server, text),
      };
    };
  const watcher = await open();
  assert.equal(watcher.inbox[0].me, 1);
  // A spectator's line: both players get it as spectator 1, with the cleaned text.
  watcher.say(
    JSON.stringify({
      t: "chat",
      id: "w1",
      seq: 1,
      text: "<b>go</b>‮ host",
      seat: 0,
    }),
  );
  await until(
    () =>
      host.inbox.some((x) => x.frame.id === "w1") &&
      guest.inbox.some((x) => x.frame.id === "w1"),
    8000,
    "spectator line arrived",
  );
  for (const s of [host, guest]) {
    const x = s.inbox.find((m) => m.frame.id === "w1");
    assert.equal(x.seat, SPECTATOR_SEAT + 1);
    assert.equal(x.frame.text, "<b>go</b> host");
    assert.equal(x.via, "tag");
    assert.equal(x.room, host.code);
  }
  // A player's line: the partner gets it once (partner link), spectators get the hub copy.
  const line = { id: "h1", seq: 1, text: "thanks for watching" };
  host.send({ kind: "chat", ...line });
  assert.equal(host.chatToSpectators(line), true);
  await until(
    () =>
      guest.inbox.some((x) => x.frame.id === "h1") &&
      watcher.inbox.some((m) => m.hub === "chat" && m.id === "h1"),
    8000,
    "player line arrived",
  );
  await sleep(150);
  assert.equal(
    guest.inbox.filter((x) => x.frame.id === "h1").length,
    1,
    "no second copy for the partner",
  );
  assert.equal(guest.inbox.find((x) => x.frame.id === "h1").seat, 0);
  assert.deepEqual(
    watcher.inbox.find((m) => m.id === "h1"),
    {
      hub: "chat",
      seat: 0,
      id: "h1",
      seq: 1,
      text: "thanks for watching",
      at: watcher.inbox.find((m) => m.id === "h1").at,
    },
  );
  // A partner cannot pass a frame off as the hub's: a forged spectator line is not forwarded.
  const before = host.inbox.length;
  guest.peer.hub.send(
    JSON.stringify({
      hub: "chat",
      watch: 2,
      id: "f1",
      seq: 1,
      text: "fake spectator",
    }),
  );
  guest.peer.hub.send(
    '{"s":"x","\\u0068ub":"chat","watch":2,"id":"f2","seq":1,"text":"fake"}',
  );
  await sleep(300);
  assert.equal(host.inbox.length, before, "forged hub frames never arrive");
  // The spectator chat handler takes only spectator lines from the hub, and refuses bad ones.
  const got = [];
  host.onChat = (x) => got.push(x);
  host.spectatorChat(
    [
      { hub: "chat", seat: 1, id: "p1", seq: 1, text: "not via hub" },
      { hub: "chat", watch: 9, id: "p2", seq: 1, text: "x" },
      { hub: "chat", watch: 2, id: "bad id", seq: 1, text: "x" },
      { hub: "chat", watch: 2, id: "ok1", seq: 1, text: "ok", at: 5 },
    ],
    true,
  );
  assert.deepEqual(
    got.map((x) => [x.seat, x.frame.id, x.history]),
    [[102, "ok1", true]],
  );
  host.spectatorChat(
    Array.from({ length: 31 }, (_, i) => ({
      watch: 1,
      id: "l" + i,
      seq: 1,
      text: "x",
    })),
    true,
  );
  assert.equal(got.length, 1, "a list longer than the hub keeps is dropped");
  host.onChat = (x) => host.inbox.push(x);
  assert(host.connected && guest.connected, "the link still works");
  console.log(
    "PASS Tag spectator chat: spectator lines reach both players as spectators, player lines reach spectators through the hub copy only, forged hub frames are refused",
  );
  for (const s of [host, guest]) s.peer.suspend?.();
}

// 3. The chat window's room link: Team/All only for 2v2 Draft players; spectators chat as their hub number.
{
  const { chatPlace } = await import("./web/online-chat.js");
  assert.equal(
    chatPlace({
      spectating: true,
      alive: true,
      code: "ABCDE",
      mode: "watching",
    }),
    "lobby",
    "the watching screen has a chat button",
  );
  assert.equal(
    chatPlace({ spectating: true, alive: true, code: "ABCDE", mode: "duel" }),
    "duel",
    "in a spectated duel the duel draws it",
  );
  assert.equal(
    chatPlace({ spectating: true, alive: false, code: "ABCDE", mode: "duel" }),
    null,
  );
  console.log(
    "PASS chat places: spectators get the chat button on the watching screen and in the duel",
  );
}
process.exit(0);
