// The relic hover card on the opponent screen stays beside its chip and inside the window at every UI Scale.
import { beforeEach, describe, expect, it, vi } from "vitest";

const WINDOW = { width: 2560, height: 1440 };
const TIP = { width: 280, height: 245 };
const GAP = 10;

let listeners, tip, scale;

const rect = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  x: left,
  y: top,
  right: left + width,
  bottom: top + height,
});

function element() {
  const style = {};
  return {
    style,
    dataset: {},
    setAttribute() {},
    remove() {},
    getBoundingClientRect() {
      if (style.cssText) return rect(0, 0, 100 * scale, scale);
      return rect(
        (parseFloat(style.left) || 0) * scale,
        (parseFloat(style.top) || 0) * scale,
        TIP.width * scale,
        TIP.height * scale,
      );
    },
  };
}

async function hover(uiScale, chipRect) {
  scale = uiScale;
  vi.resetModules();
  vi.stubGlobal("innerWidth", WINDOW.width);
  vi.stubGlobal("innerHeight", WINDOW.height);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("document", {
    documentElement: { style: { zoom: uiScale === 1 ? "" : String(uiScale) } },
    body: {
      append: (el) => el.className === "route-relic-hover" && (tip = el),
    },
    createElement: element,
    addEventListener: (name, run) => (listeners[name] = run),
  });
  const { installRouteRelicHover } =
    await import("../../android/web/src/campaign/route-relic-hover.js");
  installRouteRelicHover({ active: () => true, detail: () => "<p>Relic</p>" });
  const chip = {
    dataset: { relic: "last_word" },
    getBoundingClientRect: () => chipRect,
  };
  listeners.pointerover({
    pointerType: "mouse",
    target: { closest: () => chip },
  });
  return tip.getBoundingClientRect();
}

describe("relic hover card on the opponent screen", () => {
  beforeEach(() => {
    listeners = {};
    tip = null;
  });

  it.each([1, 1.15, 1.5])(
    "stays on screen for the last row at UI Scale %s",
    async (uiScale) => {
      const box = await hover(uiScale, rect(860, 1266, 60, 60));
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(WINDOW.height);
    },
  );

  it.each([1, 1.15, 1.5])(
    "sits right beside its chip at UI Scale %s",
    async (uiScale) => {
      const chip = rect(700, 489, 60, 60);
      const box = await hover(uiScale, chip);
      expect(
        Math.abs(box.left - (chip.right + GAP * uiScale)),
      ).toBeLessThanOrEqual(uiScale);
      expect(
        Math.abs(box.top + box.height / 2 - (chip.top + chip.height / 2)),
      ).toBeLessThanOrEqual(uiScale);
    },
  );

  it("moves to the chip's left when the right side has no room", async () => {
    const chip = rect(2450, 489, 60, 60);
    const box = await hover(1.15, chip);
    expect(box.right).toBeLessThanOrEqual(chip.left);
  });
});
