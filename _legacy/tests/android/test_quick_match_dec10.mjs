// Quick Match (user, 2026-12-10): the client window (web/quick-match.js) against the real rooms Worker queue
// (multiplayer/cloudflare/queue.mjs) behind the in-process network of net_test_harness.mjs. Each waiting player costs one
// connect; the first queued hosts with the queue's settings and the others join with the code it sends; Cancel, a failed
// host and a room nobody reaches all leave or requeue cleanly.
// Run: runtime/ai/node.exe android/test_quick_match_dec10.mjs
import assert from "node:assert/strict";
import { FakeContext, FakeNet, sleep } from "./net_test_harness.mjs";
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.document = { querySelector: () => null };
const { QuickMatch, queueURL, minutes, deviceQueueId } =
  await import("./web/quick-match.js");
const { MatchQueue } = await import("../multiplayer/cloudflare/queue.mjs");

// Plain helpers.
assert.equal(
  queueURL("https://rooms.example/", "draft", { id: "x" }),
  "wss://rooms.example/v3/queue?mode=draft&q=%7B%22id%22%3A%22x%22%7D",
);
assert.match(
  queueURL("http://127.0.0.1:8787", "tag", {}),
  /^ws:\/\/127\.0\.0\.1:8787\/v3\/queue\?mode=tag/,
);
assert.deepEqual([0, 59999, 61000, 600000].map(minutes), [
  "0:00",
  "0:59",
  "1:01",
  "10:00",
]);
const id = deviceQueueId();
assert.match(id, /^[\w-]{8,64}$/);
assert.equal(deviceQueueId(), id, "one id per device");

function world(mode = "tag") {
  const ctx = new FakeContext(),
    queue = new MatchQueue(ctx, {});
  const net = new FakeNet(async (url) => {
    const u = new URL(url),
      r = await queue.fetch(
        new Request(url.replace(/^ws/, "http"), {
          headers: {
            Upgrade: "websocket",
            "X-Queue-Mode": u.searchParams.get("mode"),
            "X-Build": "",
          },
        }),
      );
    return r.status === 101 ? { ...r, hub: queue } : r;
  });
  let n = 0;
  const player = (ticket = {}, driver = {}) => {
    const k = ++n,
      me = { id: `player-${k}-quick`, hosted: [], joined: [], left: 0 };
    me.qm = new QuickMatch({
      mode,
      endpoint: async () => "http://rooms.test",
      ticket: async () => ({
        id: me.id,
        name: "P" + k,
        character: k,
        version: "0.2.57",
        ...ticket,
      }),
      dialog: () => {},
      foundPause: 20,
      arriveWait: 200,
      host: async (settings) => {
        me.hosted.push(settings);
        return "ABCDE";
      },
      join: async (code) => {
        me.joined.push(code);
      },
      arrived: () => true,
      abandon: async () => {
        me.left++;
      },
      ...driver,
    });
    return me;
  };
  return { ctx, queue, net, player };
}
let dbg = () => null; // a block sets it to show its players' states when a wait times out
const until = async (test, ms = 3000) => {
  const end = Date.now() + ms;
  while (!test()) {
    if (Date.now() > end)
      throw Error("Timed out: " + test + " " + JSON.stringify(dbg()));
    await sleep(10);
  }
};

{
  // Two Tag players: the first hosts at the lower LVL, the second joins with the code; one connect each.
  const { net, player } = world(),
    a = player({ level: 5 }),
    b = player({ level: 1 });
  dbg = () => [
    a.qm.state,
    a.qm.status,
    a.qm.note,
    b.qm.state,
    b.qm.status,
    b.qm.note,
    a.hosted,
    b.joined,
  ];
  a.qm.start();
  await until(() => a.qm.state === "searching");
  assert.equal(a.qm.status, "Searching for players…");
  b.qm.start();
  await until(() => a.qm.state === "done" && b.qm.state === "done");
  assert.deepEqual(a.hosted, [{ level: 1, easy: false, mode: "" }]);
  assert.deepEqual(b.joined, ["ABCDE"]);
  assert.equal(a.joined.length + b.hosted.length, 0);
  assert.equal(net.requests, 2, "waiting costs one Worker request per player");
  assert.deepEqual(
    b.qm.players.map((p) => p.name),
    ["P1", "P2"],
  );
  assert.equal(b.qm.you, 1);
}
{
  // Cancel leaves the queue at once: a later player waits alone instead of meeting a ghost.
  const { queue, player } = world("collector"),
    a = player(),
    b = player();
  a.qm.start();
  await until(() => a.qm.state === "searching");
  a.qm.cancel();
  assert.equal(a.qm.state, "stopped");
  await until(() => queue.live().length === 0);
  b.qm.start();
  await until(() => b.qm.state === "searching");
  await sleep(50);
  assert.equal(b.qm.state, "searching");
  assert.equal(b.joined.length + b.hosted.length, 0);
  b.qm.cancel();
}
{
  // Different versions (or mods) never meet.
  const { player } = world("collector"),
    a = player({ version: "0.2.57" }),
    b = player({ version: "0.2.57+m0123456789ab" });
  a.qm.start();
  b.qm.start();
  await until(() => a.qm.state === "searching" && b.qm.state === "searching");
  await sleep(50);
  assert.equal(a.qm.state, "searching");
  assert.equal(b.qm.state, "searching");
  a.qm.cancel();
  b.qm.cancel();
}
{
  // A host that cannot open the room stops with the error; the other player goes back to searching.
  const { player } = world("draft"),
    a = player(
      { size: 2 },
      {
        host: async () => {
          throw Error("Room service is busy. Try again shortly.");
        },
      },
    ),
    b = player({ size: 2 });
  a.qm.start();
  await until(() => a.qm.state === "searching");
  b.qm.start();
  await until(() => a.qm.state === "stopped" && b.qm.state === "searching");
  assert.equal(a.qm.status, "Room service is busy. Try again shortly.");
  assert.equal(b.qm.status, "The other player left. Searching again…");
  b.qm.cancel();
}
{
  // Nobody reaches the hosted room: the host leaves it and searches again.
  const { player } = world(),
    a = player({}, { arrived: () => false }),
    b = player(
      {},
      {
        join: async () => {
          throw Error("Room not found or expired.");
        },
      },
    );
  a.qm.start();
  await until(() => a.qm.state === "searching");
  b.qm.start();
  await until(() => a.left === 1 && a.qm.state === "searching");
  assert.equal(a.qm.status, "Nobody came to the room. Searching again…");
  await until(
    () =>
      b.qm.state === "searching" ||
      b.qm.state === "connecting" ||
      b.qm.state === "reconnecting",
  );
  a.qm.cancel();
  b.qm.cancel();
}
{
  // Dead rooms (Dec 10): a joiner whose host never shows up in the room leaves it and searches again; one whose host
  // turns up in time stays.
  const { player } = world(),
    a = player(),
    b = player({}, { hostHere: () => false });
  a.qm.start();
  await until(() => a.qm.state === "searching");
  b.qm.start();
  await until(
    () => a.qm.state === "done" && b.left === 1 && b.qm.state === "searching",
  );
  assert.deepEqual(b.joined, ["ABCDE"]);
  assert.equal(b.qm.status, "The other player left. Searching again…");
  b.qm.cancel();
  let seen = false;
  const c = player(),
    d = player({}, { hostHere: () => seen });
  setTimeout(() => {
    seen = true;
  }, 80);
  c.qm.start();
  await until(() => c.qm.state === "searching");
  d.qm.start();
  await until(() => d.qm.state === "done");
  assert.equal(d.left, 0, "the host arrived inside the wait: the joiner stays");
}
{
  // Draft Quick Match is always 1v1 with relics and no starter relics (user, Dec 14), whatever the room boxes say.
  const { player } = world("draft"),
    p = [
      player({ size: 4, starterRelics: true }),
      player({ size: 4, noRelics: true }),
    ];
  for (const x of p) {
    x.qm.start();
    await until(() =>
      ["searching", "found", "hosting", "done"].includes(x.qm.state),
    );
  }
  await until(() => p.every((x) => x.qm.state === "done"));
  assert.deepEqual(p[0].hosted, [
    { size: 2, noRelics: false, starterRelics: false },
  ]);
  assert.deepEqual(p[1].joined, ["ABCDE"]);
}
{
  // A lost connection reconnects and queues again; then the match still happens.
  const { net, player } = world("collector"),
    a = player(),
    b = player();
  a.qm.start();
  await until(() => a.qm.state === "searching");
  net.kill("client");
  net.restore("client");
  await until(() => a.qm.state === "reconnecting");
  await until(() => a.qm.state === "searching", 5000);
  b.qm.start();
  await until(() => a.qm.state === "done" && b.qm.state === "done");
}
console.log("quick match: ok");
process.exit(0);
