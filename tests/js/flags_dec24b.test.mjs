// Review Dec 24b: bugs from the flags and Discord of 2026-12-24 (after the first Dec 24 review).
//   runtime/ai/node.exe node_modules/vitest/vitest.mjs run tests/js/flags_dec24b.test.mjs
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "../../android/web/src/engine/duel.js";
import { smartContext } from "../../android/web/src/ai/smart_policy.js";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const read = (p) =>
  fs.readFileSync(path.join(ROOT, p), "utf8").replace(/^\uFEFF/, "");
const json = (p) => JSON.parse(read(p));
const meta = json("android/web/public/content.json"),
  data = json("android/web/public/engine-data.json");
const cards = [...meta.cards, ...(meta.tokenCards || [])];
const id = (name) => cards.find((c) => c.name === name).id;

const FACE_UP_ATTACK = 1,
  FACE_UP = 5,
  FACE_DOWN = 10;
const FIELD_ZONE = 5;
const END_TURN = { type: 1, action: 7, index: null };

// A duel that starts with `list` already in place ([name, controller, location, sequence, position]).
async function startWith(
  list,
  extra,
  { hand = 5, cpuLp = 8000, deck = "Kuriboh" } = {},
) {
  const duel = await new MobileDuel(cards).init([
    data,
    {
      ...json("android/web/public/scripts.json"),
      "c33550694.lua": read("card-scripts/official/c33550694.lua"),
    },
  ]);
  const core = duel.core,
    startDuel = core.startDuel;
  core.startDuel = function (h) {
    core.startDuel = startDuel;
    for (const [name, controller, location, sequence, position] of list)
      core.duelNewCard(h, {
        team: controller,
        duelist: 0,
        code: id(name),
        controller,
        location,
        sequence,
        position,
      });
    return startDuel.call(this, h);
  };
  const main = Array(40).fill(id(deck));
  duel.start(main, main, 8000, cpuLp, hand, 12345, extra, [], "");
  return duel;
}

describe("Fusion Gate (flag 491e4a83)", () => {
  it("still offers the Fusion Summon on later turns while the opponent's field is full", async () => {
    const wall = [0, 1, 2, 3, 4].map((i) => ["Kuriboh", 1, L.MZONE, i, 4]);
    const duel = await startWith(
      [
        ["Fusion Gate", 0, L.SZONE, FIELD_ZONE, FACE_UP],
        ["Darklord Marie", 0, L.MZONE, 1, FACE_UP_ATTACK],
        ["The Forgiving Maiden", 0, L.MZONE, 2, FACE_UP_ATTACK],
        ...wall,
      ],
      [id("St. Joan")],
    );
    const offered = {};
    let turn = 1;
    for (let i = 0; i < 80 && turn < 4; i++) {
      const m = duel.pending;
      if (m.type === M.SELECT_IDLECMD && m.player === 0)
        offered[turn] = m.activates.some((x) => x.code === id("Fusion Gate"));
      turn = duel.respond(
        m.type === M.SELECT_IDLECMD ? END_TURN : duel.auto(m),
      ).turn;
    }
    duel.destroy();
    expect(offered).toEqual({ 1: true, 3: true });
  });
});

// A hand-built board seen by the CPU in seat 1; `chain` is the opponent's or its own last link.
function cpuContext({ lp, zones, activeChain, player }) {
  const e = new MobileDuel(cards);
  Object.assign(e, {
    data,
    lp,
    turn: 4,
    player,
    phase: 4,
    events: [],
    visuals: [],
    peak: { turns: 0 },
    pendingSummons: [],
    activeChain,
    chainDepth: activeChain.length,
    effect: activeChain.at(-1),
    battleProtected: [false, false],
    tributeSets: new Set(),
    releasedForSet: [0, 0],
    cancelledAttacks: new Map(),
    piercingTurn: {},
    piercingCards: new Map(),
    feedbackStats: new Map(),
    misprintedHands: [new Set(), new Set()],
    misprintedHandStats: [new Map(), new Map()],
    attackLocks: new Map(),
    attacksThisTurn: new Map(),
    aiModifiers: {
      activeRelics: [[], []],
      statRelics: [[], []],
      firstPlayer: 0,
    },
  });
  e.query = (side, loc) => zones[side]?.[loc] || [];
  return smartContext(e, 1, L, { type: M.SELECT_CHAIN, player: 1 });
}
const place = (name, controller, location, sequence, position) => ({
  ...data[id(name)],
  code: id(name),
  controller,
  owner: controller,
  location,
  sequence,
  position,
  status: 0,
});

describe("CPU (flags b4e91ad8, cd170875)", () => {
  const solemn = (name, lp) => {
    const card = place("Solemn Judgment", 1, L.SZONE, 0, FACE_DOWN);
    return cpuContext({
      lp,
      player: 0,
      zones: [{}, { [L.SZONE]: [card] }],
      activeChain: [
        {
          code: id(name),
          player: 0,
          location: L.SZONE,
          sequence: 1,
          targets: [],
        },
      ],
    }).activation(card, true);
  };
  it("does not pay half its LP to stop a smaller LP change", () => {
    expect(solemn("Ookazi", [8000, 8000])).toBeLessThan(0);
    expect(solemn("Dian Keto the Cure Master", [8000, 8000])).toBeLessThan(0);
    expect(solemn("Raigeki", [8000, 8000])).toBeGreaterThan(0); // control
    expect(solemn("Tremendous Fire", [8000, 1600])).toBeGreaterThan(0); // 1000 is more than the 800 it costs
  });

  it("does not chain Call of the Haunted onto the monster its Premature Burial is reviving", () => {
    const score = (others) => {
      const call = place("Call of the Haunted", 1, L.SZONE, 0, FACE_DOWN);
      const grave = ["Guardian of the Throne Room", ...others].map((n, i) =>
        place(n, 1, L.GRAVE, i, FACE_UP),
      );
      const attacker = place(
        "La Jinn the Mystical Genie of the Lamp",
        1,
        L.MZONE,
        0,
        FACE_UP_ATTACK,
      );
      return cpuContext({
        lp: [1000, 8000],
        player: 1,
        zones: [
          {},
          { [L.SZONE]: [call], [L.GRAVE]: grave, [L.MZONE]: [attacker] },
        ],
        activeChain: [
          {
            code: id("Premature Burial"),
            player: 1,
            location: L.SZONE,
            sequence: 1,
            targets: [
              {
                controller: 1,
                location: L.GRAVE,
                sequence: 0,
                position: FACE_UP,
              },
            ],
          },
        ],
      }).activation(call, true);
    };
    expect(score([])).toBeLessThan(0);
    expect(score(["Summoned Skull"])).toBeGreaterThan(0); // control: another monster to revive
  });
});

describe("The Legendary Fisherman under A Legendary Ocean (Bullfluent)", () => {
  // Summoned Skull faces the CPU, whose Fisherman nothing can attack while it is face-up. What the CPU does with it.
  const fishermanAfterTurn2 = async (location, position, lp) => {
    const duel = await startWith(
      [
        ["Summoned Skull", 0, L.MZONE, 1, FACE_UP_ATTACK],
        ["A Legendary Ocean", 1, L.SZONE, FIELD_ZONE, FACE_UP],
        ["The Legendary Fisherman", 1, location, 1, position],
      ],
      [],
      { hand: 0, cpuLp: lp, deck: "Polymerization" },
    );
    let turn = 1;
    for (let i = 0; i < 80 && turn < 3; i++) {
      const m = duel.pending;
      turn = duel.respond(
        m.type === M.SELECT_IDLECMD && m.player === 0 ? END_TURN : duel.auto(m),
      ).turn;
    }
    const at = duel
      .query(1, L.MZONE)
      .find((c) => c?.code === id("The Legendary Fisherman"))?.position;
    duel.destroy();
    return at;
  };
  it("stays in Attack Position instead of defending", async () => {
    expect(await fishermanAfterTurn2(L.MZONE, FACE_UP_ATTACK, 8000)).toBe(
      FACE_UP_ATTACK,
    );
  });
  it("is Summoned, not Set, unless the wall is needed to survive", async () => {
    expect(await fishermanAfterTurn2(L.HAND, FACE_DOWN, 8000)).toBe(
      FACE_UP_ATTACK,
    );
    expect(await fishermanAfterTurn2(L.HAND, FACE_DOWN, 2000)).toBe(8); // Set: 2500 would end the duel
  });
});

it("a relic on the opponent screen has no browser tooltip over its hover card", async () => {
  // The module pulls in animation code that reads the page's root element when it loads.
  globalThis.document ??= {
    addEventListener() {},
    querySelector: () => null,
    documentElement: { classList: { contains: () => false, toggle() {} } },
  };
  globalThis.addEventListener ??= () => {};
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
  const { routeRelicChip } =
    await import("../../android/web/src/campaign/encounter-reveal.js");
  const relic = Object.keys(meta.artifactInfo).find(
    (key) => meta.artifacts[key],
  );
  const chip = routeRelicChip(meta, { relic });
  expect(chip).toContain("aria-label=");
  expect(chip).not.toContain("title=");
});
