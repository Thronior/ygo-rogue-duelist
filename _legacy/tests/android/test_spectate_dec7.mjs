// Spectating online rooms (user, 2026-12-07: "add the ability to spectate online rooms for any gamemode. Joining full
// rooms automatically makes you a spectator"). Checks the client side:
// - tag-duel.js spectatorSnapshot shows no hand, no face-down card and no Deck list, and offers no prompt;
// - a SpectateUI fed the host's Tag frames (tag-session.js watchFull / watchStep) replays the same duel and refuses a
//   host on another build;
// - the host's frame carries no profile, trade, shop, collection or deck list;
// - the room lists put full rooms last with a Watch tag that sends "watch-listed".
// node android/test_spectate_dec7.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
const noop = () => {};
const el = () => ({
  setAttribute: noop,
  append: noop,
  remove: noop,
  addEventListener: noop,
  removeEventListener: noop,
  querySelector: () => null,
  querySelectorAll: () => [],
  classList: { add: noop, remove: noop, toggle: noop },
  style: {},
  dataset: {},
});
globalThis.document ??= {
  hidden: false,
  addEventListener: noop,
  removeEventListener: noop,
  getElementById: () => null,
  createElement: el,
  querySelector: () => null,
  querySelectorAll: () => [],
  body: el(),
  documentElement: el(),
};
globalThis.location ??= { href: "http://localhost/", search: "" };
globalThis.window ??= { addEventListener: noop, removeEventListener: noop };
globalThis.localStorage ??= {
  getItem: () => null,
  setItem: noop,
  removeItem: noop,
};
const { TagDuel, flipPerspective } = await import("./web/tag-duel.js");
const { M, R, L } = await import("./web/duel.js");
const read = (n) =>
  JSON.parse(fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)));
const meta = read("content"),
  engineData = read("engine-data"),
  scripts = read("scripts"),
  known = new Set(meta.cards.map((c) => c.id));
const ydk = (f) => {
  let z = "main";
  const o = { main: [], extra: [] };
  for (const l of fs
    .readFileSync(
      new URL("../data/decks/" + f + ".ydk", import.meta.url),
      "utf8",
    )
    .split(/\r?\n/)) {
    if (l.startsWith("#extra")) z = "extra";
    else if (l.startsWith("#main")) z = "main";
    else if (l.startsWith("!side")) z = "side";
    else if (/^\d+$/.test(l.trim()) && z !== "side" && known.has(+l))
      o[z].push(+l);
  }
  return o;
};
const decks = ["arcana-knights-siegfried-tier-3", "tea-gardner-tier-3"].map(
  ydk,
);
const config = {
  teams: [[decks[0]], [decks[1]]],
  lp: 8000,
  enemyLP: 8000,
  seed: 777,
  mode: "pvp",
  rules: 2,
  names: [["Siegfried"], ["Tea"]],
};
const newEngine = async () => {
  const e = new TagDuel(meta.cards);
  await e.init([engineData, scripts]);
  return e;
};

// 1. Host engine plays; the spectator snapshot never shows hidden cards.
const host = await newEngine();
host.startTag(structuredClone(config));
const log = [];
let hiddenSeen = 0,
  setSeen = 0;
for (let step = 0; step < 400 && !host.finished; step++) {
  const seat = host.respondingSeat,
    m = host.pending;
  assert(seat !== null && m, "a prompt is pending");
  let response =
    m.type === M.SELECT_CHAIN && !m.forced
      ? { type: R.SELECT_CHAIN, index: null }
      : host.auto(m);
  if (seat === 1) response = flipPerspective(response);
  host.respondFor(seat, step, structuredClone(response));
  log.push({ seat, number: step, response: structuredClone(response) });
  const s = host.spectatorSnapshot();
  assert.equal(s.pending, null, "a spectator gets no prompt");
  assert.equal(s.tag.spectator, true);
  assert.equal(s.tag.canRespond, false);
  assert.equal(s.tag.rewardEvents, undefined, "no reward events");
  for (const [p, side] of s.players.entries()) {
    assert(
      side.hand.every((c) => !c || c.code === 0),
      `side ${p} hand is hidden`,
    );
    hiddenSeen += side.hand.length;
    assert.equal(side.deckCards, undefined);
    assert.equal(side.extraCards, undefined);
    for (const c of [...side.monsters, ...side.spells])
      if (c && !(c.position & 5)) {
        setSeen++;
        assert.equal(c.code, 0, "a face-down card has no code");
      }
    for (const c of side.banished || [])
      if (c && !(c.position & 5)) assert.equal(c.code, 0);
  }
  const real = host.snapshotFor(0);
  assert.equal(
    s.players[0].hand.length,
    real.players[0].hand.length,
    "hand sizes still show",
  );
  host.visuals.splice(0);
}
assert(
  hiddenSeen > 0 && setSeen > 0,
  "the duel had hands and Set cards to hide",
);
const cues = host.spectatorCues([
  { kind: "move", code: 123 },
  { kind: "reveal", code: 5, public: false },
  { kind: "reveal", code: 6, public: true },
  { kind: "damage", amount: 3 },
]);
assert.deepEqual(
  cues.map((c) => c.kind),
  ["move", "reveal", "damage"],
);
assert.equal(cues[0].code, 0, "moving cards travel face down");

// 2. The host's watch frames, as tag-session.js builds them.
const { TagSession, TAG_PROTOCOL, tagContentHash } =
  await import("./web/tag-session.js");
const { replayVersion } = await import("./web/replay-version.js");
const { modsInfo } = await import("./web/mod-loader.js");
const content = {
  cards: meta.cards,
  tokenCards: meta.tokenCards || [],
  characters: {
    0: { name: "Siegfried", sprite: "a.png" },
    1: { name: "Tea", sprite: "b.png" },
  },
};
const contentHash = await tagContentHash(content);
const sent = [],
  half = Math.floor(log.length / 2);
const view = {
  phase: "duel",
  characters: [0, 1],
  opponents: [null, null],
  run: {
    character: 0,
    opponent: 1,
    pool: [1, 2, 3],
    selected: [1, 2],
    artifacts: [],
  },
  profile: { secret: true },
  trade: { id: "x" },
  shopping: {},
  duel: structuredClone(config),
};
const fakeHost = {
  seat: 0,
  watchers: 1,
  view,
  engine: {},
  log: log.slice(0, half),
  contentHash,
  duelKey: config.seed,
  peer: { watchSend: (f) => sent.push(structuredClone(f)) },
};
await TagSession.prototype.watchFull.call(fakeHost);
assert.equal(sent.length, 1);
const full = sent[0];
assert.equal(full.kind, "view");
assert.equal(full.protocol, TAG_PROTOCOL);
assert.equal(full.build, replayVersion);
assert.equal(full.view.profile, undefined, "no profile");
assert.equal(full.view.trade, undefined, "no trade");
assert.equal(full.view.shopping, undefined, "no shop");
assert.deepEqual(full.view.run.pool, []);
assert.deepEqual(full.view.run.selected, []);
assert.equal(full.duel.responses.length, half);
TagSession.prototype.watchStep.call(
  { ...fakeHost, watchers: 0 },
  half,
  log[half],
);
assert.equal(sent.length, 1, "no step frame without spectators");
for (let i = half; i < log.length; i++)
  TagSession.prototype.watchStep.call(fakeHost, i, log[i]);
assert.equal(sent.length, 1 + log.length - half);

// 3. A SpectateUI replays them and shows the same duel, masked.
const { SpectateUI, WATCH_MISMATCH } = await import("./web/spectate-ui.js");
const shown = [];
const root = { innerHTML: "", querySelector: () => null };
const ui = new SpectateUI({
  root,
  content,
  backend: async () => ({ cards: [] }),
  kind: "tag",
  code: "ABCDE",
  endpoint: "https://rooms.example",
  ticket: { watch: "a".repeat(64) },
  duelFactory: newEngine,
  onView: noop,
  onDuel: (s, c) => {
    shown.push({ s, c });
  },
});
ui.hub = { send: noop, stop: noop };
const deliver = (f) => {
  ui.message(JSON.stringify({ watch: f }));
  return ui.queue;
};
await deliver(full);
assert(ui.engine, "the spectator started the duel: " + ui.status);
assert.equal(ui.log.length, half);
for (const f of sent.slice(1)) await deliver(f);
await ui.queue;
assert.equal(ui.log.length, log.length, "every step was replayed");
assert.equal(
  ui.engine.checksum(),
  host.checksum(),
  "the spectator duel matches the host",
);
assert(shown.length > 0, "the duel was shown");
// Tag spectators see the players' hands (user, 2026-12-08; test_spectate_hands_dec8.mjs): this is Tag's final 1v1.
const last = shown.at(-1).s;
assert.equal(last.tag.spectator, true);
for (const p of [0, 1])
  assert.deepEqual(
    last.players[p].hand.filter(Boolean).map((c) => c.code),
    host
      .query(p, L.HAND)
      .filter(Boolean)
      .map((c) => c.code),
  );
// A gap asks the host again (at most every 5 s); an old step is ignored.
let needs = 0;
ui.hub.send = (x) => {
  if (x === "need") needs++;
};
await deliver({
  kind: "step",
  i: log.length + 3,
  entry: log[0],
  key: config.seed,
});
await deliver({
  kind: "step",
  i: log.length + 4,
  entry: log[0],
  key: config.seed,
});
assert.equal(needs, 1, "one need for a gap, throttled");
assert.equal(ui.log.length, log.length);
await deliver({ kind: "step", i: 0, entry: log[0], key: config.seed });
assert.equal(ui.log.length, log.length, "an old step changes nothing");
// Actions and seats are not a spectator's. Chat is (user, 2026-12-08): the duel's chat button
// (test_team_spectator_chat_dec8.mjs).
await assert.rejects(ui.session.request("surrender"), /watching/);
assert.equal(ui.session.seat, -1);
const { chatPlace } = await import("./web/online-chat.js");
assert.equal(chatPlace(ui), "duel", "spectators chat from the duel screen");
ui.destroy();
// A host on another build is refused.
const other = new SpectateUI({
  root: { innerHTML: "" },
  content,
  backend: async () => ({ cards: [] }),
  kind: "tag",
  code: "ABCDE",
  endpoint: "https://rooms.example",
  ticket: { watch: "a".repeat(64) },
  onView: noop,
  onDuel: noop,
});
other.hub = { send: noop, stop: noop };
other.message(JSON.stringify({ watch: { ...full, build: "0.0.1" } }));
await other.queue;
assert(!other.engine);
assert.equal(other.status, WATCH_MISMATCH);
assert.match(other.root.innerHTML, /different version/);
other.destroy();
assert.equal(modsInfo().hash, full.modHash);

// 4. Room lists: full rooms last, tagged Watch, and their button watches.
const { RoomBrowser } = await import("./web/room-list.js");
const b = new RoomBrowser();
b.update([
  { code: "FULLA", name: "Busy", character: 0, watch: true, ping: 10 },
  { code: "OPENA", name: "Open", character: 0, ping: 300 },
]);
assert.deepEqual(
  b.rooms.map((r) => r.code),
  ["OPENA", "FULLA"],
  "open rooms first",
);
const html = b.markup(content, "data-collector");
assert.match(html, /data-collector="watch-listed" data-code="FULLA"/);
assert.match(html, /data-collector="join-listed" data-code="OPENA"/);
assert.equal((html.match(/room-watch-tag/g) || []).length, 1);
console.log(
  "PASS spectating: masked snapshots, host watch frames, spectator replay, version check, Watch rooms",
);
