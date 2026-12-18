// Tag spectators see the players' hand cards (user, 2026-12-08: "Spectators in tag mode should also be able to see the
// player hand cards"). Checks the client side:
// - tag-duel.js spectatorSnapshot({hands:true}) shows the Tag partners' hand face up (the active partner's, with each
//   partner's own cards on their turns) and keeps the CPU's hand, face-down cards and Deck lists hidden;
// - in Tag's final 1v1 both partners' hands show, side 1's through revealedHands as the duel screen draws them;
// - without hands (Draft, Ultimate Collector) and in 2v2 duels every hand stays hidden;
// - the players' own snapshots are unchanged by it;
// - SpectateUI asks for hands in Tag rooms only, and its note says so.
// node android/test_spectate_hands_dec8.mjs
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
const { MobileDuel, M, R, I, L } = await import("./web/duel.js");
const read = (n) =>
  JSON.parse(fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)));
const meta = read("content"),
  engineData = read("engine-data"),
  scripts = read("scripts"),
  id = (n) => meta.cards.find((c) => c.name === n).id;
const newEngine = async () => {
  const e = new TagDuel(meta.cards);
  await e.init([engineData, scripts]);
  return e;
};
const codes = [
  "Battle Ox",
  "Mystical Elf",
  "Petit Dragon",
  "Giant Soldier of Stone",
].map(id);
const deck = (code) => ({ main: Array(40).fill(code), extra: [] });
const key = (v) =>
  JSON.stringify(v, (_, x) => (typeof x === "bigint" ? String(x) : x));
const facade = (state) =>
  Object.assign(Object.create(MobileDuel.prototype), state.tag.ui);
const masked = (s) => {
  for (const side of s.players) {
    assert.equal(side.deckCards, undefined);
    assert.equal(side.extraCards, undefined);
    for (const c of [...side.monsters, ...side.spells])
      if (c && !(c.position & 5))
        assert.equal(c.code, 0, "a face-down card has no code");
  }
  assert.equal(s.pending, null);
  assert.equal(s.tag.spectator, true);
  assert.equal(s.tag.canRespond, false);
  assert.equal(s.tag.rewardEvents, undefined);
};

// 1. A Tag duel against the CPU: the partners' hand shows, each partner's own cards on their turns; the CPU's stays hidden.
{
  const e = await newEngine();
  try {
    e.startTag({
      teams: [
        [deck(codes[0]), deck(codes[1])],
        [deck(codes[2]), deck(codes[3])],
      ],
      lp: 8000,
      enemyLP: 8000,
      seed: 17,
    });
    const partners = new Set();
    let checked = 0,
      setSeen = 0;
    for (let i = 0; i < 150 && e.turn < 7; i++) {
      const m = e.pending;
      assert(m);
      const before = [key(e.snapshotFor(0)), key(e.snapshotFor(1))];
      const s = e.spectatorSnapshot({ hands: true });
      masked(s);
      assert.deepEqual(
        [key(e.snapshotFor(0)), key(e.snapshotFor(1))],
        before,
        "the players' views are unchanged",
      );
      const real = e.query(0, L.HAND).filter(Boolean);
      assert.deepEqual(
        s.players[0].hand.filter(Boolean).map((c) => c.code),
        real.map((c) => c.code),
        "the partners' hand is face up",
      );
      assert(
        real.every((c) => c.code === codes[e.activeSeats[0]]),
        "it is the active partner's own hand",
      );
      partners.add(e.activeSeats[0]);
      assert(
        s.players[1].hand.length > 0 &&
          s.players[1].hand.every((c) => !c || c.code === 0),
        "the CPU's hand stays hidden",
      );
      assert.deepEqual(s.tag.ui.revealedHands, [{}, {}]);
      assert(s.players[1].hand.every((c) => !facade(s).handRevealed(0, c)));
      assert(
        e
          .spectatorSnapshot()
          .players.every((p) => p.hand.every((c) => !c || c.code === 0)),
        "without hands nothing shows",
      );
      for (const c of s.players[1].monsters)
        if (c && !(c.position & 5)) setSeen++;
      const response =
        m.type === M.SELECT_IDLECMD && m.player === 0 && e.turn < 3
          ? { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null }
          : e.auto(m);
      if (m.player === 0)
        e.respondFor(e.activeSeats[0], e.responseNumber, response);
      else e.respond(response);
      checked++;
    }
    assert.equal(partners.size, 2, "both partners' hands were shown in turn");
    assert(checked > 10);
    assert.deepEqual(e.errors, []);
  } finally {
    e.destroy();
  }
}

// 2. Tag's final 1v1 (the partners duel each other): both hands show; side 1's through revealedHands.
const pvp = {
  teams: [[deck(codes[0])], [deck(codes[3])]],
  lp: 8000,
  enemyLP: 8000,
  seed: 23,
  mode: "pvp",
  rules: 2,
  names: [["Host"], ["Partner"]],
};
{
  const e = await newEngine();
  try {
    e.startTag(structuredClone(pvp));
    let checked = 0;
    for (let step = 0; step < 120 && !e.finished; step++) {
      const seat = e.respondingSeat,
        m = e.pending;
      assert(seat !== null && m);
      const before = [key(e.snapshotFor(0)), key(e.snapshotFor(1))];
      const s = e.spectatorSnapshot({ hands: true });
      masked(s);
      assert.deepEqual(
        [key(e.snapshotFor(0)), key(e.snapshotFor(1))],
        before,
        "the players' views are unchanged",
      );
      for (const p of [0, 1])
        assert.deepEqual(
          s.players[p].hand.filter(Boolean).map((c) => c.code),
          e
            .query(p, L.HAND)
            .filter(Boolean)
            .map((c) => c.code),
          `side ${p} hand is face up`,
        );
      const view = facade(s),
        side1 = s.players[1].hand.filter(Boolean);
      assert(
        side1.length && side1.every((c) => view.handRevealed(0, c)),
        "the duel screen draws side 1's hand face up",
      );
      assert(
        e
          .pvpSnapshot(0, false)
          .players[1].hand.every((c) => !c || c.code === 0),
        "the host still sees the partner's hand as backs",
      );
      assert(
        e
          .pvpSnapshot(1, false)
          .players[1].hand.every((c) => !c || c.code === 0),
        "and the partner the host's",
      );
      assert(
        e
          .spectatorSnapshot()
          .players.every((p) => p.hand.every((c) => !c || c.code === 0)),
        "without hands nothing shows",
      );
      let response =
        m.type === M.SELECT_CHAIN && !m.forced
          ? { type: R.SELECT_CHAIN, index: null }
          : e.auto(m);
      if (seat === 1) response = flipPerspective(response);
      e.respondFor(seat, step, response);
      checked++;
    }
    assert(checked > 10);
  } finally {
    e.destroy();
  }
}

// 3. A 2v2 Draft duel (humans on both sides) keeps every hand hidden even if hands is asked for.
{
  const e = await newEngine();
  try {
    e.startTag({
      teams: [
        [deck(codes[0]), deck(codes[1])],
        [deck(codes[2]), deck(codes[3])],
      ],
      lp: 8000,
      enemyLP: 8000,
      seed: 31,
      mode: "team",
      rules: 2,
    });
    const s = e.spectatorSnapshot({ hands: true });
    masked(s);
    assert(
      s.players.every(
        (p) => p.hand.length && p.hand.every((c) => !c || c.code === 0),
      ),
      "2v2 hands stay hidden",
    );
    assert.deepEqual(s.tag.ui.revealedHands, [{}, {}]);
  } finally {
    e.destroy();
  }
}

// 4. SpectateUI: Tag rooms ask for hands, Draft and Ultimate Collector never; the note says which.
const { SpectateUI } = await import("./web/spectate-ui.js");
const content = {
  cards: meta.cards,
  tokenCards: meta.tokenCards || [],
  characters: {},
};
for (const [kind, hands, note] of [
  ["tag", true, /field and the players' hands/],
  ["draft", false, /not the players' hands/],
  ["collector", false, /not the players' hands/],
]) {
  const asked = [];
  const root = { innerHTML: "" };
  const ui = new SpectateUI({
    root,
    content,
    backend: async () => ({ cards: [] }),
    kind,
    code: "ABCDE",
    endpoint: "https://rooms.example",
    ticket: { watch: "a".repeat(64), key: "a".repeat(64) },
    onView: noop,
    onDuel: noop,
  });
  ui.render();
  assert.match(root.innerHTML, note, kind + " note");
  ui.view = { phase: "duel" };
  ui.engine = {
    visuals: [],
    spectatorSnapshot: (o) => (asked.push(o), {}),
    spectatorCues: (c) => c,
    destroy: noop,
  };
  ui.present();
  assert.deepEqual(asked, [{ hands }], kind + " asks for hands: " + hands);
  ui.engine = null;
  ui.destroy();
}
console.log(
  "PASS Tag spectators see hands: partners' hand in Tag duels (CPU hidden), both in the final 1v1, none in Draft/UC/2v2, players' views unchanged",
);
