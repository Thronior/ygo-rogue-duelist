// Room list (user, 2026-11-26; built 2026-11-27): a host may list a lobby under a name; Join shows listed rooms that are
// open, on the same game version. Private rooms (no `listed`) never appear.
import test from "node:test";
import assert from "node:assert/strict";
import {
  Registry,
  cleanRoomName,
  tagListing,
  placeOf,
  parsePlace,
  estimatePing,
} from "./registry.mjs";
import { DraftRegistry, CollectorRegistry } from "./collector.mjs";

test("room names are trimmed, single-spaced, without markup or control characters, and at most 24 characters", () => {
  assert.equal(
    cleanRoomName("  Chill   <b>duels</b>\u0007 "),
    "Chill bduels/b",
  );
  assert.equal(cleanRoomName("x".repeat(40)).length, 24);
  assert.equal(cleanRoomName(42), "");
  assert.equal(
    tagListing({ listed: true, name: "   ", version: "0.2.48" }),
    null,
    "a listed room needs a name",
  );
  assert.equal(
    tagListing({ listed: true, name: "Room", version: "bad version" }),
    null,
    "and a valid version",
  );
  assert.equal(
    tagListing({ name: "Room", version: "0.2.48" }),
    null,
    "private unless listed",
  );
  assert.deepEqual(
    tagListing({
      listed: true,
      name: "Room",
      version: "0.2.48",
      character: 3,
      level: 9,
      easy: true,
    }),
    { name: "Room", version: "0.2.48", character: 3, level: 0, easy: true },
  );
});

test("places are coarse (0.5 degrees), never trusted when malformed, and give a ping estimate from distance", () => {
  assert.equal(placeOf({ latitude: "48.8566", longitude: "2.3522" }), "49,2.5");
  assert.equal(placeOf({}), "");
  assert.equal(placeOf({ latitude: "0", longitude: "0" }), "");
  assert.deepEqual(parsePlace("49,2.5"), [49, 2.5]);
  assert.equal(parsePlace("48.8566,2.3522"), null, "only rounded places");
  assert.equal(parsePlace("99,2"), null);
  const paris = [49, 2.5],
    london = [51.5, 0],
    tokyo = [35.5, 139.5];
  assert.equal(estimatePing(paris, paris), 15);
  assert(estimatePing(paris, london) < 25);
  assert(estimatePing(paris, tokyo) > 150 && estimatePing(paris, tokyo) < 200);
  assert.equal(estimatePing(paris, null), null);
});

test("Tag: the list shows listed open rooms on the same version, newest first, and drops them once full or started", async () => {
  let now = 100000,
    saved;
  const r = new Registry({
    clock: () => now,
    save: async (data) => (saved = structuredClone(data)),
    ice: async () => [],
  });
  const a = await r.request(
    "create",
    {
      listed: true,
      name: "Relaxed Tag",
      version: "0.2.48",
      character: 5,
      level: 2,
    },
    "",
    "a",
    "51.5,0",
  );
  now += 1000;
  const b = await r.request(
    "create",
    {
      listed: true,
      name: "Easy fun",
      version: "0.2.48",
      character: 7,
      easy: true,
    },
    "",
    "b",
    "35.5,139.5",
  );
  now += 1000;
  await r.request("create", {}, "", "c");
  now += 1000;
  await r.request(
    "create",
    { listed: true, name: "Old client room", version: "0.2.47" },
    "",
    "d",
  );
  let list = (await r.request("list", { version: "0.2.48" }, "", "x", "49,2.5"))
    .rooms;
  assert.deepEqual(
    list.map((x) => x.code),
    [b.code, a.code],
    "private rooms and other versions are left out; newest first",
  );
  assert.deepEqual(list[1], {
    code: a.code,
    name: "Relaxed Tag",
    character: 5,
    level: 2,
    ping: estimatePing([49, 2.5], [51.5, 0]),
  });
  assert.equal(list[0].easy, true);
  assert(
    list[0].ping > list[1].ping,
    "each room has its estimated ping to the asker",
  );
  assert.equal(
    JSON.stringify(list).includes("139.5"),
    false,
    "no place is ever sent",
  );
  assert.deepEqual(
    (await r.request("list", { version: "0.2.48" })).rooms.map((x) => x.ping),
    [null, null],
    "an asker without a place gets no estimate",
  );
  assert.deepEqual(
    (await r.request("list", {})).rooms,
    [],
    "no version, no rooms",
  );
  // The listing survives a restart.
  const restored = new Registry({ saved, clock: () => now });
  assert.equal(
    (await restored.request("list", { version: "0.2.48" })).rooms.length,
    2,
  );
  await r.request("join", { code: a.code, joinId: "j1" }, "", "e");
  list = (await r.request("list", { version: "0.2.48" })).rooms;
  assert.deepEqual(
    list.map((x) => x.code),
    [b.code],
    "a full room leaves the list",
  );
  await r.request("started", { code: b.code }, b.token);
  assert.deepEqual(
    (await r.request("list", { version: "0.2.48" })).rooms,
    [],
    "a started room leaves the list",
  );
});

async function draftRegistry(Kind = DraftRegistry) {
  const values = new Map(),
    storage = {
      list: async () => values,
      put: async (k, v) => values.set(k, v),
      delete: async (k) => values.delete(k),
      setAlarm: async () => {},
    };
  storage.transaction = (fn) => fn(storage);
  let ready;
  const r = new Kind({
    storage,
    blockConcurrencyWhile: (fn) => {
      ready = fn();
    },
  });
  await ready;
  return r;
}
function caller(reg, kind = "draft", version = "0.2.48", place = "49,2.5") {
  return async (i, op, body = {}, status = 200) => {
    const res = await reg.fetch(
      new Request(`https://test/v2/${kind}/` + op, {
        method: "POST",
        headers: { "X-Place": place },
        body: JSON.stringify({
          id: "p" + i,
          token: "token-" + i + "-".repeat(40),
          net: 3,
          draft: 5,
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
}

test("Draft: listed rooms show their name, host and options until they fill; private rooms stay hidden", async () => {
  const reg = await draftRegistry(),
    call = caller(reg);
  for (let i = 0; i < 5; i++)
    await call(i, "register", {
      duelist: {
        id: "p" + i,
        name: "Player " + i,
        character: [0, 2, 3, 4, 5][i],
      },
    });
  const listed = await call(0, "host", {
    listed: true,
    name: " Friday   drafts ",
    noRelics: true,
  });
  const team = await call(1, "host", {
    listed: true,
    name: "2v2 night",
    size: 4,
  });
  await call(2, "host", {});
  let rooms = (await call(9, "rooms")).rooms;
  assert.deepEqual(
    rooms.map((x) => x.name).sort(),
    ["2v2 night", "Friday drafts"],
    "no player check, and the private room stays hidden",
  );
  const friday = rooms.find((x) => x.name === "Friday drafts");
  assert.deepEqual(friday, {
    code: listed.room.code,
    name: "Friday drafts",
    host: "Player 0",
    character: 0,
    players: 1,
    size: 2,
    noRelics: true,
    randomPack: true,
    ping: 15,
  });
  assert.equal(
    reg.data.rooms[listed.room.code].place,
    "49,2.5",
    "the host place is kept on the room only",
  );
  assert.equal(rooms.find((x) => x.name === "2v2 night").size, 4);
  assert.deepEqual(
    (await caller(reg, "draft", "0.2.47")(9, "rooms")).rooms,
    [],
    "other versions see none",
  );
  assert.deepEqual(
    (await call(9, "rooms", { draft: 4 })).rooms.map((x) => x.name),
    ["Friday drafts"],
    "a client without 2v2 support does not see 2v2 rooms",
  );
  await call(3, "join", { code: listed.room.code });
  rooms = (await call(9, "rooms")).rooms;
  assert.deepEqual(
    rooms.map((x) => x.code),
    [team.room.code],
    "a full room leaves the list",
  );
  await call(4, "join", { code: team.room.code });
  assert.equal(
    (await call(9, "rooms")).rooms[0].players,
    2,
    "a 2v2 room stays until four players are in",
  );
});

test("Ultimate Collector answers the room list without a Collector too", async () => {
  const reg = await draftRegistry(CollectorRegistry);
  assert.deepEqual((await caller(reg, "collector")(9, "rooms")).rooms, []);
});

// Players with mods use the online functions on their own (user, Dec 10: "just make sure they don't mix in the matchmaking
// and room lists with non modded games"): a modded client's version is "<version>+m<12 hex digits of its mod set>"
// (mod-loader.js roomVersion), so its rooms show only to players with the same mods, and vanilla rooms never to them.
test("Tag: modded rooms list only for the same mods; vanilla rooms never for modded players", async () => {
  const r = new Registry({
    clock: () => 1000,
    save: async () => {},
    ice: async () => [],
  });
  const vanilla = await r.request(
    "create",
    { listed: true, name: "Vanilla", version: "0.2.57" },
    "",
    "a",
  );
  const mine = await r.request(
    "create",
    { listed: true, name: "Modded", version: "0.2.57+m0123456789ab" },
    "",
    "b",
  );
  await r.request(
    "create",
    { listed: true, name: "Other mods", version: "0.2.57+mfedcba987654" },
    "",
    "c",
  );
  const codes = async (version) =>
    (await r.request("list", { version })).rooms.map((x) => x.code);
  assert.deepEqual(
    await codes("0.2.57"),
    [vanilla.code],
    "a vanilla player sees no modded room",
  );
  assert.deepEqual(
    await codes("0.2.57+m0123456789ab"),
    [mine.code],
    "a modded player sees only rooms with the same mods",
  );
});
