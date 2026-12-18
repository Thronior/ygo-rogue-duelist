// Tag: X-Head Cannon fuses with the partner's Y-Dragon Head (Discord Dec 12, Phoenix; user: "yes if they are both on the field
// at the same time and the player has the fusion in their fusion deck"). The team shares one field, so the pieces either
// partner Summoned are all materials for the contact Fusion; it comes from the Extra Deck of the duelist whose turn it is, so
// it is offered only when that duelist has it. Same for XYZ-Dragon Cannon with pieces from both partners.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { TagDuel } from "./web/tag-duel.js";
import { M, R, L, I, B } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  all = [...meta.cards, ...meta.tokenCards],
  id = (n) => {
    const c = all.find((c) => c.name === n);
    assert.ok(c, n);
    return c.id;
  };
const d = await new TagDuel(all).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
const X = id("X-Head Cannon"),
  Y = id("Y-Dragon Head"),
  Z = id("Z-Metal Tank"),
  XY = id("XY-Dragon Cannon"),
  XYZ = id("XYZ-Dragon Cannon"),
  K = id("Kuriboh");
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
// The host (seat 0) plays turns 1 and 5, the partner (seat 1) turn 3; each Normal Summons its deck's top piece. `fuse`: the
// Fusion to Special Summon when offered. Returns, per turn, which Fusions were offered, and the field at the end.
function play({
  hostDeck,
  partnerDeck,
  hostExtra,
  partnerExtra,
  fuse = null,
  mode = {},
}) {
  d.startTag({
    teams: [
      [
        { main: hostDeck, extra: hostExtra },
        { main: partnerDeck, extra: partnerExtra },
      ],
      [
        { main: Array(20).fill(K), extra: [] },
        { main: Array(20).fill(K), extra: [] },
      ],
    ],
    lp: 8000,
    enemyLP: 8000,
    seed: 5,
    ...mode,
  });
  const offered = {},
    summoned = new Set();
  for (let i = 0; i < 3000 && d.pending && !d.finished && d.turn <= 5; i++) {
    const m = d.pending;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const extra = (m.special_summons || []).filter(
        (c) => c.location === L.EXTRA,
      );
      offered[d.turn] ??= new Set();
      for (const c of extra) offered[d.turn].add(c.code);
      const f = fuse ? extra.findIndex((c) => c.code === fuse) : -1;
      if (f >= 0) {
        d.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_SPECIAL_SUMMON,
          index: m.special_summons.indexOf(extra[f]),
        });
        continue;
      }
      if (m.summons?.length && !summoned.has(d.turn)) {
        summoned.add(d.turn);
        d.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_SUMMON,
          index: 0,
        });
        continue;
      }
      d.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    // Our optional effects (the Union pieces equipping to each other) stay unused, so every piece stays a monster.
    if (m.player === 0 && m.type === M.SELECT_CHAIN && !m.forced) {
      d.respond({ type: R.SELECT_CHAIN, index: null });
      continue;
    }
    if (m.type === M.SELECT_BATTLECMD) {
      d.respond({
        type: R.SELECT_BATTLECMD,
        action: m.to_m2 ? B.TO_M2 : B.TO_EP,
        index: null,
      });
      continue;
    }
    if (m.player === 1 && m.type === M.SELECT_IDLECMD) {
      d.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    d.respond(d.auto(m));
  }
  assert.deepEqual(
    d.errors.filter((x) => String(x).trim()),
    [],
    "no script errors",
  );
  return {
    offered: (t) => offered[t] || new Set(),
    field: d
      .query(0, L.MZONE)
      .filter(Boolean)
      .map((c) => c.code),
    banished: d
      .query(0, L.REMOVED)
      .filter(Boolean)
      .map((c) => c.code),
  };
}
for (const [label, mode] of [
  ["Tag", {}],
  ["2v2 rooms", { mode: "team", rules: 2 }],
]) {
  // 1. The host's X-Head Cannon + the partner's Y-Dragon Head, XY-Dragon Cannon in the host's Extra Deck: offered on the
  // host's turn, not on the partner's (it is not in the partner's Extra Deck), and the Summon banishes both pieces.
  let s = play({
    hostDeck: Array(20).fill(X),
    partnerDeck: Array(20).fill(Y),
    hostExtra: [XY],
    partnerExtra: [],
    mode,
  });
  ok(
    !s.offered(3).has(XY),
    `${label}: not offered to the partner, whose Extra Deck does not have it`,
  );
  ok(
    s.offered(5).has(XY),
    `${label}: offered to the host with both pieces on the field`,
  );
  s = play({
    hostDeck: Array(20).fill(X),
    partnerDeck: Array(20).fill(Y),
    hostExtra: [XY],
    partnerExtra: [],
    fuse: XY,
    mode,
  });
  ok(
    s.field.includes(XY) && s.banished.includes(X) && s.banished.includes(Y),
    `${label}: the host Summons XY-Dragon Cannon with the partner's Y-Dragon Head: ${JSON.stringify(s)}`,
  );
  // 2. The partner has the Fusion: offered on the partner's turn, not on the host's.
  s = play({
    hostDeck: Array(20).fill(X),
    partnerDeck: Array(20).fill(Y),
    hostExtra: [],
    partnerExtra: [XY],
    mode,
  });
  ok(
    s.offered(3).has(XY) && !s.offered(5).has(XY),
    `${label}: only the duelist with the Fusion in their Extra Deck`,
  );
  // 3. Only one piece on the field: never offered.
  s = play({
    hostDeck: Array(20).fill(X),
    partnerDeck: Array(20).fill(K),
    hostExtra: [XY],
    partnerExtra: [XY],
    mode,
  });
  ok(
    ![1, 3, 5].some((t) => s.offered(t).has(XY)),
    `${label}: needs both pieces on the field`,
  );
}
// 4. XYZ-Dragon Cannon from both partners' pieces: the host's X-Head Cannon (turn 1) and Z-Metal Tank (turn 5) with the
// partner's Y-Dragon Head (turn 3).
const s = play({
  hostDeck: Array.from({ length: 20 }, (_, i) => (i % 2 ? Z : X)),
  partnerDeck: Array(20).fill(Y),
  hostExtra: [XYZ],
  partnerExtra: [],
  fuse: XYZ,
});
ok(
  s.field.includes(XYZ) && [X, Y, Z].every((c) => s.banished.includes(c)),
  "XYZ-Dragon Cannon from both partners' pieces: " + JSON.stringify(s),
);
console.log(`PASS Tag partner contact Fusions (XY, XYZ): ${checks} checks`);
