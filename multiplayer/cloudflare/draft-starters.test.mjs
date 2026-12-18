// "Starter relics" Draft rooms (user, 2026-12-01): a host option, off by default. When the draft starts every player's
// loadout brings its starter relic (or the duel relic replacing one that only acts outside duels) into room.relics,
// on top of the relics drafted later. Clients below draft protocol 6 cannot ask for it or join such a room.
import test from "node:test";
import assert from "node:assert/strict";
import { DraftRegistry } from "./collector.mjs";
import { DRAFT_RELICS } from "./draft-pool.mjs";
import catalog from "./draft-catalog.json" with { type: "json" };
import cards from "./collector-cards.json" with { type: "json" };
import {
  STARTER_REPLACEMENTS,
  STARTER_RANDOM,
  STARTER_RANDOM_POOL,
  DUEL_STARTERS_OUTSIDE_DRAFT_POOL,
  draftStarter,
  loadoutStarter,
  dealStarter,
} from "../../android/web/src/draft/draft-starters.js";
const byId = new Map(cards.map((c) => [c.id, c]));
function deckOf(pool, n) {
  const counts = new Map(),
    main = [];
  for (const id of pool) {
    const c = byId.get(id);
    if (c.data.type & 64) continue;
    const k = counts.get(c.name) || 0;
    if (k < 3 && main.length < n) {
      counts.set(c.name, k + 1);
      main.push(id);
    }
  }
  assert.equal(main.length, n);
  return { main, side: [], extra: [] };
}
async function registry() {
  const values = new Map(),
    storage = {
      list: async () => values,
      put: async (k, v) => values.set(k, v),
      delete: async (k) => values.delete(k),
      setAlarm: async () => {},
    };
  storage.transaction = (fn) => fn(storage);
  let ready;
  const r = new DraftRegistry({
    storage,
    blockConcurrencyWhile: (fn) => {
      ready = fn();
    },
  });
  await ready;
  return r;
}
function caller(reg, draft = 6) {
  return async (i, op, body = {}, status = 200) => {
    const res = await reg.fetch(
      new Request("https://test/v2/draft/" + op, {
        method: "POST",
        body: JSON.stringify({
          id: "p" + i,
          token: "token-" + i + "-".repeat(40),
          net: 3,
          draft,
          version: "0.2.51",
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
async function room(
  reg,
  call,
  {
    players = [
      [0, 0],
      [23, 0],
    ],
    host = {},
    size = 2,
  } = {},
) {
  for (const [i, [character, variant]] of players.entries())
    await call(i, "register", {
      duelist: {
        id: "p" + i,
        name: "Player " + i,
        character,
        ...(variant ? { variant } : {}),
      },
    });
  const made = await call(0, "host", {
    ...host,
    ...(size === 4 ? { size: 4 } : {}),
  });
  for (let i = 1; i < players.length; i++)
    await call(i, "join", { code: made.room.code });
  for (let i = 0; i < players.length; i++) await call(i, "open-ready");
  return reg.data.rooms[made.room.code];
}

test("off by default: no starter relics, relics start empty", async () => {
  const reg = await registry(),
    call = caller(reg),
    r = await room(reg, call);
  assert.equal(r.phase, "drafting");
  assert(!r.starterRelics);
  assert.deepEqual(r.relics, [[], []]);
  assert.equal(r.starters, undefined);
});

test("on: both seats get their loadout starter, a non-duel starter is replaced, drafted relics come on top", async () => {
  const reg = await registry(),
    call = caller(reg),
    r = await room(reg, call, { host: { starterRelics: true } });
  assert.equal(r.starterRelics, true);
  assert.deepEqual(
    r.starters,
    ["mage", "token_defender"],
    "Yami Yugi keeps Magician Staff; Solomon's Merchant Sigil becomes Token Defender",
  );
  assert.deepEqual(r.relics, [["mage"], ["token_defender"]]);
  // The joiner reads the same room.
  const seen = await call(1, "poll");
  assert.equal(seen.room.starterRelics, true);
  assert.deepEqual(seen.room.relics, [["mage"], ["token_defender"]]);
  for (let i = 0; i < 2; i++) {
    await call(i, "deck", { deck: deckOf(reg.data.players["p" + i].pool, 20) });
    await call(i, "ready");
  }
  assert.equal(r.phase, "duel");
  await call(0, "result", { number: 0, winner: 0 });
  await call(1, "result", { number: 0, winner: 0 });
  const offer = structuredClone(r.offer);
  await call(1, "pick", { relic: 0, pack: 0 });
  await call(0, "pick", { relic: 1, pack: 1 });
  assert.deepEqual(r.relics, [
    ["mage", offer.relics[1]],
    ["token_defender", offer.relics[0]],
  ]);
});

test("second loadouts and the random starter", async () => {
  const reg = await registry(),
    call = caller(reg),
    r = await room(reg, call, {
      players: [
        [3, 1],
        [36, 1],
      ],
      host: { starterRelics: true },
    });
  assert.equal(
    r.starters[0],
    "kindred_bond",
    "Amazoness Commander: Amazoness Standard becomes Kindred Bond",
  );
  assert(
    STARTER_RANDOM_POOL.includes(r.starters[1]),
    "Fortune's Favorite draws from the random pool",
  );
  assert.deepEqual(
    r.relics,
    r.starters.map((k) => [k]),
  );
});

test("old clients: a host below protocol 6 gets no option, and cannot join a starter room", async () => {
  const reg = await registry(),
    call = caller(reg),
    old = caller(reg, 5);
  await old(0, "register", { duelist: { id: "p0", name: "A", character: 0 } });
  const made = await old(0, "host", { starterRelics: true });
  assert(!reg.data.rooms[made.room.code].starterRelics);
  const reg2 = await registry(),
    call2 = caller(reg2),
    old2 = caller(reg2, 5);
  await call2(0, "register", {
    duelist: { id: "p0", name: "A", character: 0 },
  });
  await old2(1, "register", { duelist: { id: "p1", name: "B", character: 2 } });
  const host = await call2(0, "host", { starterRelics: true });
  assert.match(
    (await old2(1, "join", { code: host.room.code }, 400)).error,
    /starter relics\. Update/,
  );
  void call;
});

test("No relics wins over Starter relics; the room list shows the option", async () => {
  const reg = await registry(),
    call = caller(reg),
    r = await room(reg, call, {
      host: { starterRelics: true, noRelics: true },
    });
  assert(r.noRelics);
  assert(!r.starterRelics);
  assert.deepEqual(r.relics, [[], []]);
  const reg2 = await registry(),
    call2 = caller(reg2);
  await call2(0, "register", {
    duelist: { id: "p0", name: "A", character: 0 },
  });
  await call2(0, "host", {
    starterRelics: true,
    listed: true,
    name: "Starter room",
  });
  const list = await call2(1, "rooms");
  assert.equal(list.rooms.length, 1);
  assert.equal(list.rooms[0].starterRelics, true);
});

test("2v2: each of the four players brings their own starter", async () => {
  const reg = await registry(),
    call = caller(reg),
    r = await room(reg, call, {
      players: [
        [0, 0],
        [2, 0],
        [16, 0],
        [24, 0],
      ],
      host: { starterRelics: true },
      size: 4,
    });
  assert.equal(r.phase, "drafting");
  assert.deepEqual(r.starters, [
    "mage",
    "blade",
    "traps_no_more",
    "echo_glass",
  ]);
  assert.deepEqual(
    r.relics,
    r.starters.map((k) => [k]),
  );
});

test("table: every Draft loadout gets a duel relic; replacements are Draft relics, never shadow relics (fused and hidden: android test)", async () => {
  const draft = new Set(DRAFT_RELICS);
  for (const c of catalog.characters)
    for (const variant of c.alternate ? [0, 1] : [0]) {
      if (c.engine_deck || (c.copycat && variant === 0)) continue;
      const own = loadoutStarter(c, variant),
        key = draftStarter(c.id, variant, own),
        where = `${c.name} v${variant} (${own})`;
      assert(key, `${where} has a starter`);
      if (key === STARTER_RANDOM) {
        assert(STARTER_RANDOM_POOL.every((k) => draft.has(k)));
        continue;
      }
      assert(
        draft.has(key) || DUEL_STARTERS_OUTSIDE_DRAFT_POOL.includes(key),
        `${where}: ${key} must act in a Draft duel`,
      );
      const swap = STARTER_REPLACEMENTS[`${c.id}:${variant}`];
      if (swap)
        assert.equal(
          swap[1],
          own,
          `${where}: the table replaces the loadout's current starter`,
        );
    }
  for (const [k, [key, , reason]] of Object.entries(STARTER_REPLACEMENTS)) {
    assert(reason.length > 10, k);
    for (const x of key === STARTER_RANDOM ? STARTER_RANDOM_POOL : [key]) {
      assert(draft.has(x), `${k}: ${x} is a Draft relic`);
      assert(!x.startsWith("cursed_"), `${k}: ${x} is not a shadow relic`);
    }
  }
  assert.equal(dealStarter("mage"), "mage");
  assert.equal(
    dealStarter(STARTER_RANDOM, () => 0),
    STARTER_RANDOM_POOL[0],
  );
  assert.equal(
    dealStarter(STARTER_RANDOM, () => 0.9999999),
    STARTER_RANDOM_POOL.at(-1),
  );
});
