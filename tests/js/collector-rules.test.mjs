// Ultimate Collector and Draft room rules shared by the client and the Worker (android/web/src/collector/collector-rules.js).
import { describe, expect, it } from "vitest";
import {
  RANDOM_FIRST,
  RANDOM_MAX,
  deckCards,
  duelOrder,
  isRandomId,
  randomBlock,
  randomBooster,
  rankFor,
  roomSize,
  teamOf,
  teamSeats,
} from "../../android/web/src/collector/collector-rules.js";

describe("rankFor", () => {
  it.each([
    [0, "Bronze"],
    [1, "Silver"],
    [4, "God"],
    [99, "God"],
    [-3, "Bronze"],
  ])("%i wins is %s", (wins, rank) => {
    expect(rankFor(wins)).toBe(rank);
  });
});

describe("deckCards", () => {
  it("joins main, side and extra in that order", () => {
    expect(deckCards({ main: [1, 2], side: [3], extra: [4] })).toEqual([
      1, 2, 3, 4,
    ]);
  });
  it("treats missing parts as empty", () => {
    expect(deckCards({})).toEqual([]);
  });
});

describe("Draft Random Pack ids", () => {
  it("numbers each seat's boosters in their own block", () => {
    expect(randomBlock(0, 0)).toBe(RANDOM_FIRST);
    expect(randomBlock(0, 1)).toBe(RANDOM_FIRST + 1000);
    expect(randomBlock(1, 0)).not.toBe(randomBlock(0, 0));
  });

  it("maps a card id back to its booster for that seat only", () => {
    for (const seat of [0, 1, 2, 3]) {
      const id = randomBlock(seat, 7) + 12;
      expect(randomBooster(id, seat)).toBe(7);
    }
    expect(randomBooster(randomBlock(0, 7), 1)).toBe(-1);
  });

  it("keeps every seat's ids distinct and recognised as random", () => {
    const firsts = [0, 1, 2, 3].map((s) => randomBlock(s, 0));
    const lasts = [0, 1, 2, 3].map((s) => randomBlock(s, RANDOM_MAX - 1) + 999);
    expect(new Set(firsts).size).toBe(4);
    for (const id of [...firsts, ...lasts]) expect(isRandomId(id)).toBe(true);
    expect(isRandomId(89631139)).toBe(false); // a real card id
  });
});

describe("Draft rooms", () => {
  it("1v1 rooms have two seats, each its own team", () => {
    const room = {};
    expect(roomSize(room)).toBe(2);
    expect(teamOf(room, 1)).toBe(1);
  });

  it("2v2 rooms pair seats into two teams", () => {
    const room = { size: 4 };
    expect(roomSize(room)).toBe(4);
    expect(teamSeats(room, 0)).toEqual([0, 2]);
    expect(teamSeats(room, 1)).toEqual([1, 3]);
  });

  it("partners take turns leading off", () => {
    const room = { size: 4, first: 0 };
    expect(duelOrder({ ...room, game: 0 })).toEqual([
      [2, 0],
      [3, 1],
    ]);
    expect(duelOrder({ ...room, game: 1 })).toEqual([
      [0, 2],
      [1, 3],
    ]);
  });
});
