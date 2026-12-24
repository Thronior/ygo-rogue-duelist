// Review Dec 24 (rulesb).
//  25. Flag 1b7bbb56 (0.2.67): on Chain sometimes a Set Scapegoat was passed in the opponent's End Phase without asking.
//      The prompt below is the one the engine sent there in that replay (turn 2, phase 0x200, turn player 1).
//  29. Discord promise (Thronior, Dec 24): two copies of the game after an update both wrote the same save. A newer
//      start claims the save; the older copy stops saving (single-instance.js).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  chainWindowAllowed,
  endPhaseHint,
} from "../../android/web/src/duel/duel-presentation.js";
import {
  OWNER_KEY,
  createSingleInstance,
} from "../../android/web/src/core/single-instance.js";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const json = (p) =>
  JSON.parse(
    fs.readFileSync(path.join(ROOT, p), "utf8").replace(/^\uFEFF/, ""),
  );
const meta = json("android/web/public/content.json");
const scripts = json("android/web/public/scripts.json");
const byId = new Map(meta.cards.map((card) => [card.id, card]));

const SCAPEGOAT = 73915051;
const POT_OF_GREED_LIKE = 55144522; // Pot of Greed: a Normal Spell, never listed here; only used for its script
const context = (phase, turnPlayer) => ({
  phase,
  turnPlayer,
  card: (code) => byId.get(code),
  script: (code) => scripts[`c${code}.lua`],
});
const prompt = (code, hintOther) => ({
  type: 16,
  player: 0,
  spe_count: 1,
  forced: false,
  hint_timing: 0,
  hint_timing_other: hintOther,
  selects: [
    {
      code,
      controller: 0,
      location: 8,
      sequence: 2,
      position: 10,
      description: "0",
    },
  ],
});

describe("Chain sometimes in the opponent's End Phase (flag 1b7bbb56)", () => {
  it("asks for a Set Scapegoat at the opponent's End Phase", () => {
    expect(
      chainWindowAllowed(
        prompt(SCAPEGOAT, 32),
        "sometimes",
        [],
        context(0x200, 1),
      ),
    ).toBe(true);
  });
  it("still passes Scapegoat in the opponent's Main Phase 2", () => {
    expect(
      chainWindowAllowed(
        prompt(SCAPEGOAT, 4),
        "sometimes",
        [],
        context(0x100, 1),
      ),
    ).toBe(false);
  });
  it("reads the opponent's-turn argument of SetHintTiming", () => {
    expect(endPhaseHint("e1:SetHintTiming(0,TIMING_END_PHASE)")).toBe(true);
    expect(endPhaseHint("e1:SetHintTiming(TIMING_END_PHASE)")).toBe(true);
    expect(endPhaseHint("e1:SetHintTiming(TIMING_END_PHASE,0)")).toBe(false);
    expect(endPhaseHint("e1:SetHintTiming(0,TIMINGS_CHECK_MONSTER)")).toBe(
      false,
    );
    expect(endPhaseHint(scripts[`c${POT_OF_GREED_LIKE}.lua`])).toBe(false);
  });
});

// A localStorage and a BroadcastChannel shared by every copy made in one test, like two tabs of one site.
function sharedBrowser() {
  const items = new Map(),
    channels = new Set();
  const storage = {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
  class Channel {
    constructor() {
      channels.add(this);
    }
    postMessage(data) {
      for (const other of channels)
        if (other !== this) other.onmessage?.({ data });
    }
    close() {
      channels.delete(this);
    }
  }
  return { storage, Channel, items };
}

describe("one copy of the game saves (Discord promise, Dec 24)", () => {
  it("the older copy stops saving when a newer one starts", () => {
    const browser = sharedBrowser();
    let noticed = 0;
    const old = createSingleInstance({
      ...browser,
      host: "ygo-rogue.pages.dev",
      id: "old",
      onSuperseded: () => noticed++,
    });
    old.claim();
    expect(old.active()).toBe(true);
    const fresh = createSingleInstance({
      ...browser,
      host: "ygo-rogue.pages.dev",
      id: "new",
    });
    fresh.claim();
    expect(fresh.active()).toBe(true);
    expect(old.active()).toBe(false);
    expect(noticed).toBe(1);
  });
  it("a copy that missed the message still stops at its next save", () => {
    const browser = sharedBrowser();
    const old = createSingleInstance({
      storage: browser.storage,
      host: "ygo-rogue.pages.dev",
      id: "old",
    });
    old.claim();
    browser.items.set(OWNER_KEY, JSON.stringify({ id: "new", at: 2 }));
    expect(old.active()).toBe(false);
  });
  it("keeps saving when the storage was wiped, and on localhost", () => {
    const browser = sharedBrowser();
    const only = createSingleInstance({
      storage: browser.storage,
      host: "ygo-rogue.pages.dev",
      id: "only",
    });
    only.claim();
    browser.items.clear();
    expect(only.active()).toBe(true);
    const local = createSingleInstance({
      ...browser,
      host: "localhost",
      id: "a",
    });
    const second = createSingleInstance({
      ...browser,
      host: "localhost",
      id: "b",
    });
    local.claim();
    second.claim();
    expect(local.active()).toBe(true);
  });
});
