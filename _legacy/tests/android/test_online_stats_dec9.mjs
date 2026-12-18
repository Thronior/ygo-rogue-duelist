// Discord Dec 9 (mango, #general 12-09 02:46): wins in the online, Draft and Tag modes were not tracked anywhere. The
// developer: "I can add that though". Stats → Device stats now has an Online tab with wins, losses and win rate per
// online mode (android/web/online-record.js, storage.add_online_results, mobile_backend online-result).
// Covered here: recording per mode (Tag vs CPU, Tag final duel, Draft 1v1, Draft 2v2, Ultimate Collector), a 2v2 team
// result for both partners, a match cut off mid-duel, no double count on repeated polls / reconnects / reloads,
// spectators and cancelled rooms never counted, the profile merge after a Tag/Draft room, and the tab's markup.
import { has, squash } from "../tools/source-text.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  roomResults,
  noteRoomResults,
  noteTagResult,
  noteOnlineResults,
  setOnlineResultSink,
  onlineRecordMarkup,
  ONLINE_MODES,
} from "./web/online-record.js";
globalThis.document ??= {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
};
globalThis.location ??= { href: "http://localhost/" };
globalThis.window ??= { addEventListener() {} };
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
const { TagSession } = await import("./web/tag-session.js");
// collector-ui.js needs a browser (Audio, document) at import, so its hook is checked in the source and driven the same way.
const hydrateSource =
  fs
    .readFileSync(new URL("./web/collector-ui.js", import.meta.url), "utf8")
    .match(
      /\n hydrate\(result\)\{[\s\S]*?\n const r=result\.room;if\(!r\?\.hub\)return;/,
    )?.[0] || "";
const CollectorUI = {
  prototype: {
    hydrate(result) {
      noteRoomResults(!!this.isDraft, result);
    },
  },
};
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8");
let checks = 0;
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
    ],
    { cwd: root, maxBuffer: 1 << 26, env: { ...process.env, PYTHONUTF8: "1" } },
  ).toString();
const sent = [];
setOnlineResultSink((entries) => {
  sent.push(...entries);
  return Promise.resolve({});
});
const tally = () => {
  const t = {};
  for (const e of sent) {
    const r = (t[e.mode] ??= { w: 0, l: 0 });
    r[e.won ? "w" : "l"]++;
  }
  return t;
};
const room = (extra) => ({
  code: "ABCDE",
  phase: "siding",
  game: 2,
  seed: 77,
  players: [{ id: "a" }, { id: "b" }],
  score: [1, 1],
  games: [
    { game: 1, winner: 0, at: 100 },
    { game: 2, winner: 1, at: 200 },
  ],
  ...extra,
});

// Draft 1v1 and Ultimate Collector: one result per finished duel from room.games, seen from the reply's seat.
{
  same(
    roomResults(true, { room: room(), seat: 0 }).map((e) => [e.mode, e.won]),
    [
      ["draft", true],
      ["draft", false],
    ],
    "Draft 1v1, seat 0",
  );
  same(
    roomResults(false, { room: room(), seat: 1 }).map((e) => [e.mode, e.won]),
    [
      ["collector", false],
      ["collector", true],
    ],
    "Ultimate Collector, seat 1",
  );
  same(
    roomResults(true, {
      room: room({ games: [{ game: 1, winner: 2, at: 100 }] }),
      seat: 0,
    }),
    [],
    "a drawn duel counts neither way",
  );
}
// Draft 2v2: the team result counts for both partners (room.teams seat -> team).
{
  const r = room({
    size: 4,
    players: [{}, {}, {}, {}],
    teams: [0, 1, 1, 0],
    games: [{ game: 1, winner: 1, at: 5 }],
  });
  same(
    [0, 1, 2, 3].map((seat) => roomResults(true, { room: r, seat })[0].won),
    [false, true, true, false],
    "partners share the result",
  );
  same(
    roomResults(true, { room: r, seat: 2 })[0].mode,
    "draft-2v2",
    "2v2 mode",
  );
  same(
    roomResults(true, { room: { ...r, players: [{}, {}, {}] }, seat: 0 }),
    [],
    "a 2v2 room still filling counts nothing",
  );
}
// A match ended while a duel ran (leaving, match surrender, disconnect time, Draft turn timer): that duel counts for the
// side the server names the winner. Ended between duels or with no winner: nothing extra. Cancelled rooms: nothing.
{
  const cut = room({
    phase: "complete",
    game: 3,
    winner: 0,
    reason: "Left the match",
  });
  same(
    roomResults(true, { room: cut, seat: 0 }).map((e) => e.won),
    [true, false, true],
    "the cut-off 3rd duel is a win for seat 0",
  );
  same(
    roomResults(true, { room: cut, seat: 1 }).at(-1).won,
    false,
    "and a loss for the player who left",
  );
  same(
    roomResults(true, { room: room({ phase: "complete", winner: 1 }), seat: 0 })
      .length,
    2,
    "ended between duels: only the finished duels",
  );
  same(
    roomResults(true, {
      room: room({ phase: "complete", game: 3, winner: null }),
      seat: 0,
    }).length,
    2,
    "both disconnect allowances ran out: no winner, nothing extra",
  );
  same(
    roomResults(true, {
      room: room({
        phase: "complete",
        game: 0,
        games: [],
        winner: null,
        cancelled: true,
      }),
      seat: 0,
    }),
    [],
    "cancelled room",
  );
}
ok(
  hydrateSource.includes("noteRoomResults(!!this.isDraft,result);"),
  "collector-ui hydrate (Draft and Ultimate Collector accept) records results before anything else",
);
// Spectators: the Worker answers a watcher with a spectate ticket and no seat or room, so nothing is counted.
{
  same(
    roomResults(true, {
      spectate: { kind: "draft", code: "ABCDE", key: "k", room: room() },
      now: 1,
    }),
    [],
    "spectate ticket",
  );
  same(
    roomResults(false, { room: room(), seat: -1 }),
    [],
    "not seated in the room",
  );
  const before = sent.length;
  CollectorUI.prototype.hydrate.call(
    { isDraft: true },
    { spectate: { code: "ABCDE" } },
  );
  same(sent.length, before, "hydrate with a spectate reply sends nothing");
}
// No double count: the same room polled again, re-rendered or re-joined after a reconnect sends each duel once.
{
  sent.length = 0;
  const reply = { room: room(), seat: 0 };
  CollectorUI.prototype.hydrate.call({ isDraft: true }, reply);
  CollectorUI.prototype.hydrate.call({ isDraft: true }, reply);
  noteRoomResults(true, structuredClone(reply));
  same(sent.length, 2, "two duels, sent once each");
  noteRoomResults(true, {
    room: room({
      phase: "siding",
      game: 3,
      games: [...room().games, { game: 3, winner: 0, at: 300 }],
    }),
    seat: 0,
  });
  same(sent.length, 3, "the next duel adds one");
  same(tally(), { draft: { w: 2, l: 1 } }, "draft tally");
}
// Tag: host (finishWhenShown / surrender) and guest (view leaves the duel) each count once per duel seed.
{
  sent.length = 0;
  const host = { code: "TAGRM", duelSeed: 11, seat: 0, engine: { pvp: false } };
  TagSession.prototype.noteResult.call(host, 0);
  TagSession.prototype.noteResult.call(host, 0);
  same(
    sent.map((e) => [e.mode, e.won]),
    [["tag", true]],
    "Tag win vs the CPU, once",
  );
  TagSession.prototype.noteResult.call({ ...host, duelSeed: 12 }, 1);
  same(sent.at(-1).won, false, "a lost Tag duel");
  noteTagResult({ code: "TAGRM", seed: 13, pvp: true, seat: 1, winner: 1 });
  same(
    sent.at(-1),
    { mode: "tag-finale", key: "tag:TAGRM:13", won: true },
    "final duel: the guest (seat 1) won",
  );
  noteTagResult({ code: "TAGRM", seed: 14, pvp: true, seat: 0, winner: null });
  same(sent.length, 3, "a drawn final duel counts nothing");
  // The guest's view leaves the duel: finished engine, surrendered CPU duel (gameover), surrendered final duel.
  const guest = (engine, view) => {
    const g = {
      code: "GUEST",
      duelSeed: engine.seed,
      seat: 1,
      engine: { ...engine, destroy() {} },
      view: { phase: "duel" },
      presented: Promise.resolve(),
      ensureRandom: async () => {},
      peer: { setPhase() {} },
      onView() {},
    };
    return TagSession.prototype.guestView.call(
      Object.assign(g, { noteResult: TagSession.prototype.noteResult }),
      { view },
    );
  };
  await guest(
    { seed: 21, pvp: false, finished: { player: 0 } },
    { phase: "shop" },
  );
  same(
    sent.at(-1),
    { mode: "tag", key: "tag:GUEST:21", won: true },
    "guest: finished win",
  );
  await guest({ seed: 22, pvp: false }, { phase: "gameover" });
  same(sent.at(-1).won, false, "guest: surrendered CPU duel is a loss");
  await guest(
    { seed: 23, pvp: true },
    { phase: "complete", finale: { winner: 1 } },
  );
  same(
    sent.at(-1),
    { mode: "tag-finale", key: "tag:GUEST:23", won: true },
    "guest: the host surrendered the final duel",
  );
  const n = sent.length;
  await guest(
    { seed: 21, pvp: false, finished: { player: 0 } },
    { phase: "shop" },
  );
  same(sent.length, n, "the same Tag duel again (reconnect) is not resent");
}
// A failed backend call lets the next poll try again.
{
  setOnlineResultSink(() => Promise.reject(Error("busy")));
  const warn = console.warn;
  console.warn = () => {};
  noteOnlineResults([{ mode: "collector", key: "retry-1", won: true }]);
  await new Promise((r) => setTimeout(r, 0));
  console.warn = warn;
  sent.length = 0;
  setOnlineResultSink((entries) => {
    sent.push(...entries);
    return Promise.resolve({});
  });
  same(
    noteOnlineResults([{ mode: "collector", key: "retry-1", won: true }]),
    1,
    "sent again after a failure",
  );
}
// Backend: counts per mode, ignores repeated keys (a reload resends what the session set forgot), unknown modes, and the
// room profile merge never rolls the tally back.
{
  const out = JSON.parse(
    py(`import json,storage
p={}
a=storage.add_online_results(p,[{'mode':'draft','key':'k1','won':True},{'mode':'draft','key':'k2','won':False},{'mode':'tag','key':'t1','won':True}])
b=storage.add_online_results(p,[{'mode':'draft','key':'k1','won':True},{'mode':'spectate','key':'x','won':True},{'mode':'collector','key':5,'won':True}])
room={'online_record':{'draft':{'w':0,'l':0}},'online_seen':['old'],'wins':0}
merged=storage.merge_room_profile(room,json.loads(json.dumps(p)))
print(json.dumps(dict(a=a,b=b,seen=p['online_seen'],merged=merged['online_record'],mseen=merged['online_seen'])))`),
  );
  same(out.a, { draft: { w: 1, l: 1 }, tag: { w: 1, l: 0 } }, "per-mode tally");
  same(out.b, out.a, "repeat key, unknown mode and bad key ignored");
  same(out.seen, ["k1", "k2", "t1"], "keys remembered");
  same(out.merged, out.a, "room profile merge keeps the larger tally");
  same(out.mseen, ["old", "k1", "k2", "t1"], "seen keys are merged");
  const backend = read("android/mobile_backend.py");
  ok(
    has(
      backend,
      "elif action=='online-result':",
      "if action=='online-result':return partial(result,persist=True)",
    ),
    "online-result command returns a small reply",
  );
}
// The tab: no duels, then W / L / win rate per played mode, in the order of ONLINE_MODES.
{
  const empty = onlineRecordMarkup(undefined);
  ok(empty.includes("<p>No online duels yet.</p>"), "empty state");
  const html = onlineRecordMarkup({
    collector: { w: 1, l: 3 },
    draft: { w: 2, l: 0 },
    tag: { w: 0, l: 0 },
  });
  same(
    [...html.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => m[1]),
    ["Draft Duels (1v1)", "Ultimate Collector"],
    "only played modes, in order",
  );
  ok(
    html.includes(
      '<em class="cs-w">2</em> W · <em class="cs-l">0</em> L</span><small>100% win rate</small>',
    ) && html.includes("<small>25% win rate</small>"),
    "W, L and win rate",
  );
  same(ONLINE_MODES.length, 5, "five online modes");
  const mobile = read("android/web/mobile.js");
  ok(
    mobile.includes("['online','Online']") &&
      mobile.includes(
        "deviceStatsTab==='online'?`<section id=\"online-records\">${onlineRecordMarkup(p.online_record,esc)}</section>`",
      ),
    "Device stats has the Online tab",
  );
  // Translations: every new string in the 8 languages and Arabic.
  const strings = [
    "Online duels",
    "Wins and losses in online duels on this device. Every finished duel counts once; watching a room never counts.",
    "No online duels yet.",
    ...ONLINE_MODES.map((m) => m[1]),
  ];
  for (const lang of ["de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar"]) {
    const ui = JSON.parse(read(`android/web/i18n/${lang}.json`)).ui;
    for (const s of strings) ok(ui[s], `${lang}: ${s}`);
    ok(ui["{0} win rate"], `${lang}: {0} win rate`);
  }
}
console.log(`online stats Dec 9: ${checks} checks passed`);
