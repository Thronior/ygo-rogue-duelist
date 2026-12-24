// Review Dec 24 (user: "add a search on the booster packs inspection list and the shop boost list"): the shared search
// box of the card list windows (pack window, shop boost list) and its 300 ms wait.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PACK_SEARCH_MS,
  filterPackEntries,
  packSearchInput,
  watchPackSearch,
} from "../../android/web/src/packs/pack-inspection.js";

const box = () => {
  const listeners = {};
  return {
    value: "",
    addEventListener: (name, fn) => (listeners[name] = fn),
    type(text) {
      this.value = text;
      listeners.input?.();
    },
  };
};

afterEach(() => vi.useRealTimers());

describe("card list search box", () => {
  it("is the deck editor's search box with the existing translated strings", () => {
    const html = packSearchInput();
    expect(html).toContain('class="deck-bar-search pack-search"');
    expect(html).toContain("data-pack-search");
    expect(html).toContain('placeholder="Search cards"');
    expect(html).toContain('aria-label="Search names and effect text"');
  });
  it("applies once, 300 ms after the last letter, and not after the window is gone", () => {
    vi.useFakeTimers();
    const input = box(),
      applied = [];
    let alive = true;
    watchPackSearch(
      input,
      (t) => applied.push(t),
      () => alive,
    );
    input.type("d");
    input.type("da");
    input.type("dar");
    vi.advanceTimersByTime(PACK_SEARCH_MS - 1);
    expect(applied).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(applied).toEqual(["dar"]);
    input.type("dar");
    vi.advanceTimersByTime(PACK_SEARCH_MS);
    expect(applied).toEqual(["dar"]);
    alive = false;
    input.type("dark");
    vi.advanceTimersByTime(PACK_SEARCH_MS);
    expect(applied).toEqual(["dar"]);
  });
  it("searches a whole shop boost list (no summary-link filter), not only the first 80", () => {
    const cards = new Map(
      Array.from({ length: 300 }, (_, i) => [
        i + 1,
        { id: i + 1, name: i === 250 ? "Blue-Eyes White Dragon" : `C${i}` },
      ]),
    );
    const entries = [...cards.keys()].map((id) => ({ id }));
    const list = filterPackEntries(entries, (id) => cards.get(id), {
      query: "blue-eyes",
      matchesQuery: (c, q) => c.name.toLowerCase().includes(q),
    });
    expect(list).toEqual([{ id: 251 }]);
  });
});
