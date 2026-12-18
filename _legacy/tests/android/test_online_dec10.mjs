// Dec 10 player review, online items. Run: node android/test_online_dec10.mjs
import assert from "node:assert/strict";
import { FakeContext } from "./net_test_harness.mjs";
import {
  Registry,
  HOST_AWAY_HIDE,
} from "../multiplayer/cloudflare/registry.mjs";
const { TagHub } = await import("../multiplayer/cloudflare/hub.mjs");
let checks = 0;
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

// --- Discord Dec 10, JP (#bugs-and-glitches 12-10T12:06): every Tag room in the list said "Waiting for the host to
// connect". Finished runs stay until their room expires; the dev: "hiding lobbies that started a run and have been
// disconnected for more than 5 minutes". The hub reports the host's last socket closing; the registry hides started
// rooms whose host has been away HOST_AWAY_HIDE, and shows them again when the host reconnects.
{
  let now = 1000000,
    saved;
  const r = new Registry({
    clock: () => now,
    save: async (d) => (saved = structuredClone(d)),
    seatOnline: async () => true,
  });
  const list = async (watch = true) =>
    (await r.request("list", { version: "0.2.57", watch })).rooms.map(
      (x) => x.code,
    );
  const run = await r.request(
    "create",
    { listed: true, name: "Finished run", version: "0.2.57" },
    "",
    "a",
  );
  await r.request("join", { code: run.code, joinId: "j1" }, "", "b");
  await r.request("started", { code: run.code }, run.token);
  const lobby = await r.request(
    "create",
    { listed: true, name: "Lobby", version: "0.2.57" },
    "",
    "c",
  );
  await r.request("join", { code: lobby.code, joinId: "j2" }, "", "d");
  // A new room counts as away until its host's first hub connect (dead rooms, Dec 10); both hosts connect here.
  for (const code of [run.code, lobby.code]) {
    r.rooms.get(code).hostSeen = now;
    await r.hostBack(code);
  }
  same(
    (await list()).sort(),
    [lobby.code, run.code].sort(),
    "both full rooms show for spectators",
  );
  now += 10;
  await r.hostAway(run.code, now);
  await r.hostAway(lobby.code, now);
  // Dead rooms (user, 2026-12-10): every room is marked now, started or not, and hides after ROOM_AWAY_HIDE (90 s).
  ok(
    r.rooms.get(run.code).hostAway && r.rooms.get(lobby.code).hostAway,
    "started and unstarted rooms are both marked",
  );
  now += HOST_AWAY_HIDE - 1000;
  ok(
    (await list()).includes(run.code),
    "a host away under the grace keeps the room listed",
  );
  await r.hostBack(lobby.code);
  now += 1000;
  same(
    await list(),
    [lobby.code],
    "away for the grace: the room leaves the list",
  );
  same(saved[run.code].hostAway, 1000010, "kept with the room");
  same(
    (
      await new Registry({ saved, clock: () => now }).request("list", {
        version: "0.2.57",
        watch: true,
      })
    ).rooms.map((x) => x.code),
    [lobby.code],
    "and after a restart",
  );
  same(
    (
      await r.request(
        "join",
        { code: run.code, joinId: "j9", watch: true },
        "",
        "e",
      )
    ).spectate,
    true,
    "a spectator with the code can still watch",
  );
  await r.hostBack(run.code);
  ok((await list()).includes(run.code), "the host coming back lists it again");
  // A late report (the host already reconnected through the registry) is ignored.
  r.rooms.get(run.code).hostSeen = now;
  await r.hostAway(run.code, now - 5);
  ok(!r.rooms.get(run.code).hostAway, "late away report ignored");
  await r.hostAway(run.code, now + 5);
  ok(r.rooms.get(run.code).hostAway, "a newer one counts");
  await r.request(
    "poll",
    { code: run.code, after: 0, generation: r.rooms.get(run.code).generation },
    run.token,
  );
  ok(!r.rooms.get(run.code).hostAway, "any host action clears it");
}
{
  const calls = [],
    env = {
      ROOMS: {
        idFromName: (n) => n,
        get: (id) => ({
          fetch: async (req) => {
            calls.push([id, new URL(req.url).pathname, await req.json()]);
            return new Response("{}");
          },
        }),
      },
    };
  const ctx = new FakeContext(),
    hub = new TagHub(ctx, env);
  const open = async (headers) => {
    const s = await hub.fetch(new Request("https://hub/", { headers }));
    s.webSocket.fake = { fromServer() {}, closedByServer() {} };
    return s.webSocket.server;
  };
  const host = await open({ "X-Seat": "0", "X-Room": "ABCDE" }),
    guest = await open({ "X-Seat": "1", "X-Room": "ABCDE" });
  same(host.deserializeAttachment().room, "ABCDE");
  same(
    guest.deserializeAttachment().room,
    undefined,
    "only the host socket reports",
  );
  await hub.webSocketClose(guest, 1000, "");
  same(calls.length, 0, "the guest leaving is not reported");
  const again = await open({ "X-Seat": "0", "X-Room": "ABCDE" });
  await hub.webSocketClose(host, 4001, "");
  same(calls.length, 0, "a replaced host socket is not a leave");
  await hub.webSocketClose(again, 1006, "");
  same(calls.length, 1);
  same(calls[0][0], "rooms-v1");
  same(calls[0][1], "/host-away");
  same(calls[0][2].code, "ABCDE");
  ok(Number.isFinite(calls[0][2].at));
  const noCode = await open({ "X-Seat": "0", "X-Room": "<bad>" });
  await hub.webSocketClose(noCode, 1000, "");
  same(calls.length, 1, "no valid room name, no report");
}

// --- itch Dec 10, Xer7: the 50K survey "closed on me" while typing, "and I can't reopen it". Tapping outside a window
// closes it (mobile.js); selecting text and letting go outside the window counted as such a tap. Now only a press that
// starts and ends outside closes it, and never while a text box holds typed text. The wish is kept in the draft as it is
// typed, so the bell's "Continue survey" brings it back.
{
  const fs = await import("node:fs");
  const src = fs.readFileSync(
    new URL("./web/mobile.js", import.meta.url),
    "utf8",
  );
  const block = src.slice(
    src.indexOf("let modalPressInside=false;"),
    src.indexOf(
      "\n",
      src.indexOf("modal.addEventListener('click',event=>{const pressInside"),
    ),
  );
  ok(block.length > 100, "backdrop handler found");
  const handlers = {},
    textareas = [],
    closed = [];
  const modal = {
    getBoundingClientRect: () => ({
      left: 100,
      right: 500,
      top: 100,
      bottom: 700,
    }),
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    querySelectorAll: () => textareas,
    querySelector: () => ({ disabled: false, click: () => closed.push(1) }),
  };
  new Function("modal", block)(modal);
  const tap = (down, up, downTarget = modal) => {
    handlers.pointerdown({
      target: downTarget,
      clientX: down[0],
      clientY: down[1],
    });
    handlers.click({ target: modal, clientX: up[0], clientY: up[1] });
  };
  tap([20, 20], [20, 20]);
  same(closed.length, 1, "a tap outside still closes the window");
  tap([200, 300], [20, 20], {});
  same(closed.length, 1, "a text selection that ends outside does not");
  tap([300, 300], [20, 20]);
  same(closed.length, 1, "nor a press that started inside the box");
  textareas.push({ value: "More Tag modes please" });
  tap([20, 20], [20, 20]);
  same(closed.length, 1, "typed text keeps the window open");
  textareas[0].value = "  ";
  tap([20, 20], [20, 20]);
  same(closed.length, 2, "an empty text box does not");
  handlers.click({ target: modal, clientX: 20, clientY: 20 });
  same(
    closed.length,
    3,
    "a click without a press (keyboard) behaves as before",
  );
  const survey = fs.readFileSync(
    new URL("./web/survey-50k.js", import.meta.url),
    "utf8",
  );
  ok(
    /matches\?\.\('\.survey-wish'\)\)\{state\.wish=t\.value\.slice\(0,1000\);save\(\)\}/.test(
      survey,
    ),
    "the wish is saved to the draft as it is typed",
  );
  ok(
    /surveyBanner50k\(\)/.test(
      fs.readFileSync(new URL("./web/patch-notes.js", import.meta.url), "utf8"),
    ),
    "the bell window keeps the Continue survey button",
  );
}

// --- Discord Dec 10, MasterC0re (#betting-bugs, about Tag Duels): "Decked out by the effect of Card Destruction" in a Tag
// run vs Gozaburo although both had more cards in Deck than in hand. Can't reproduce: the replay is not among the
// uploaded 0.2.56 Tag duels (24 with Card Destruction, none lost by deck-out). The engine check: on the enemy's first
// turn, before the human partner has played, Card Destruction draws from each team's active duelist's own Deck, the
// partner holds its own 5-card hand and Deck, and the duel goes on.
{
  const fs = await import("node:fs");
  const { TagDuel } = await import("./web/tag-duel.js");
  const { M, L } = await import("./web/duel.js");
  const j = (p) =>
    JSON.parse(
      fs.readFileSync(new URL(p, import.meta.url), "utf8").replace(/^﻿/, ""),
    );
  const meta = j("./web/content.json"),
    duel = await new TagDuel([...meta.cards, ...(meta.tokenCards || [])]).init([
      j("./web/engine-data.json"),
      j("./web/scripts.json"),
    ]);
  const KURIBOH = 40640057,
    CD = 72892473,
    seen = [];
  const orig = duel.onMessage.bind(duel);
  duel.onMessage = (m) => {
    if (m.type === M.CHAINING && m.code === CD)
      seen.push({
        turn: duel.turn,
        deck: duel.core.duelQueryCount(duel.h, 0, L.DECK),
        hand: duel.core.duelQueryCount(duel.h, 0, L.HAND),
      });
    return orig(m);
  };
  duel.startTag({
    teams: [
      [{ main: Array(25).fill(KURIBOH) }, { main: Array(22).fill(KURIBOH) }],
      [{ main: Array(40).fill(CD) }, { main: Array(40).fill(CD) }],
    ],
    lp: 8000,
    enemyLP: 8000,
    seed: 7,
  });
  for (
    let i = 0;
    i < 200 && duel.pending && !duel.finished && !seen.length;
    i++
  ) {
    const m = duel.pending,
      a =
        m.type === M.SELECT_IDLECMD && m.player === 1
          ? m.activates.findIndex((c) => c.code === CD)
          : -1;
    duel.respond(
      a >= 0
        ? { type: 1, action: 5, index: a }
        : m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : m.type === M.SELECT_CHAIN
            ? { type: 8, index: m.forced ? 0 : null }
            : m.type === M.SELECT_BATTLECMD
              ? { type: 0, action: 3, index: null }
              : duel.auto(m),
    );
  }
  same(
    seen[0]?.turn,
    2,
    "the enemy activates Card Destruction on turn 2, before the partner has played",
  );
  ok(
    seen[0].deck >= seen[0].hand,
    `the active duelist's Deck (${seen[0].deck}) covers the hand (${seen[0].hand})`,
  );
  for (
    let i = 0;
    i < 20 && duel.pending && !duel.finished && duel.pending.player !== 1;
    i++
  )
    duel.respond(
      duel.pending.type === M.SELECT_CHAIN
        ? { type: 8, index: null }
        : duel.auto(duel.pending),
    );
  ok(!duel.finished, "one Card Destruction does not deck the team out");
  same(
    duel.core.duelQueryCount(duel.h, 0, L.DECK),
    seen[0].deck - seen[0].hand,
    "it drew exactly the discarded count from the active Deck",
  );
}

console.log(`test_online_dec10: ${checks} checks passed`);
