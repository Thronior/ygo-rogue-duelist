// Review Dec 24, item 40 (Discord promises): a search box in the pack window that filters the whole pack, and a hover
// card for the GUARANTEED PACK on the opponent screen (route-relic-hover.js, like the relic chips).
import { describe, expect, it } from "vitest";
import {
  filterPackEntries,
  rarestPackCards,
} from "../../android/web/src/packs/pack-inspection.js";

const cards = new Map(
  Array.from({ length: 200 }, (_, i) => [
    i + 1,
    { id: i + 1, name: i === 149 ? "Dark Magician" : `Card ${i + 1}` },
  ]),
);
const card = (id) => cards.get(id);
const entries = [...cards.keys()].map((id) => ({ id, chance: 0.1 }));
const matchesQuery = (c, q) => c.name.toLowerCase().includes(q.toLowerCase());

describe("pack window search", () => {
  it("finds a card past the first 80 drawn ones", () => {
    const list = filterPackEntries(entries, card, {
      query: "dark magician",
      matchesQuery,
    });
    expect(list.map((x) => x.id)).toEqual([150]);
  });
  it("keeps the summary-link filter and the box together, and an empty box changes nothing", () => {
    const even = (c) => c.id % 2 === 0;
    expect(
      filterPackEntries(entries, card, {
        match: even,
        query: "card 1",
        matchesQuery,
      }).every((x) => x.id % 2 === 0),
    ).toBe(true);
    expect(
      filterPackEntries(entries, card, { query: "  ", matchesQuery }),
    ).toBe(entries);
    expect(
      filterPackEntries(entries, card, { match: even, matchesQuery }),
    ).toHaveLength(100);
  });
});

describe("rarest cards of a pack", () => {
  it("puts Secret before Ultra before Super, then Rares, then the rest", () => {
    const pack = {
      rare: [1, 2, 3],
      common: [4, 5],
      rarities: {
        1: ["Rare"],
        2: ["Super Rare"],
        3: ["Secret Rare"],
        4: ["Common"],
        5: ["Ultra Rare"],
      },
    };
    expect(rarestPackCards(pack, 4)).toEqual([3, 5, 2, 1]);
    expect(rarestPackCards(null)).toEqual([]);
  });
});

describe("opponent screen pack hover", () => {
  it("shows the pack card on a mouse hover over a GUARANTEED PACK, the relic card over a relic chip", async () => {
    const listeners = {};
    const body = { append: (el) => (body.child = el) };
    globalThis.document = {
      addEventListener: (name, fn) => (listeners[name] = fn),
      createElement: () => {
        const classes = new Set();
        return {
          hidden: true,
          style: {},
          setAttribute() {},
          getBoundingClientRect: () => ({ width: 100, height: 50 }),
          classList: {
            toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
            contains: (c) => classes.has(c),
          },
        };
      },
      body,
    };
    globalThis.addEventListener = () => {};
    globalThis.innerWidth = 1280;
    globalThis.innerHeight = 720;
    const { installRouteRelicHover } =
      await import("../../android/web/src/campaign/route-relic-hover.js");
    installRouteRelicHover({
      active: () => true,
      detail: (id) => `relic ${id}`,
      pack: (pid) => `pack ${pid}`,
    });
    const target = (dataset, selector) => ({
      closest: (sel) =>
        sel.includes(selector)
          ? {
              dataset,
              getBoundingClientRect: () => ({
                left: 10,
                right: 60,
                top: 10,
                bottom: 40,
                width: 50,
                height: 30,
              }),
            }
          : null,
    });
    listeners.pointerover({
      pointerType: "mouse",
      target: target({ pack: "EN-LOD" }, ".encounter-pack[data-pack]"),
    });
    expect(body.child.innerHTML).toBe("pack EN-LOD");
    expect(body.child.hidden).toBe(false);
    expect(body.child.classList.contains("route-pack-hover")).toBe(true);
    listeners.pointerover({
      pointerType: "mouse",
      target: target({ relic: "lucky" }, ".route-relic-chip[data-relic]"),
    });
    expect(body.child.innerHTML).toBe("relic lucky");
    expect(body.child.classList.contains("route-pack-hover")).toBe(false);
    listeners.pointerover({
      pointerType: "touch",
      target: target({ pack: "EN-LOD" }, ".encounter-pack[data-pack]"),
    });
    expect(body.child.innerHTML).toBe("relic lucky");
  });
});
