// Opponent hand count badge and crowding state (enemy-hand.js, duel-dom.js): verifies snapshot counting, in-place
// sync during patchHand animations, built CSS fallbacks, and that duel-dom restores live count attributes.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearDuelDOM,
  renderDuelDOM,
} from "../../android/web/src/duel/duel-dom.js";
import {
  ENEMY_HAND_CROWDED,
  countEnemyHand,
  enemyHandAttrs,
  syncEnemyHand,
} from "../../android/web/src/duel/enemy-hand.js";

afterEach(() => vi.unstubAllGlobals());

describe("opponent hand count helpers", () => {
  it("counts truthy cards and ignores empty or sparse slots", () => {
    expect(countEnemyHand(null)).toBe(0);
    expect(countEnemyHand([])).toBe(0);
    expect(countEnemyHand([{ code: 0 }, null, { code: 89631139 }])).toBe(2);
  });

  it("emits data-count always and data-crowded from the threshold upward", () => {
    expect(enemyHandAttrs([])).toBe(' data-count="0"');
    const below = Array.from({ length: ENEMY_HAND_CROWDED - 1 }, () => ({
      code: 0,
    }));
    expect(enemyHandAttrs(below)).toBe(` data-count="${below.length}"`);
    const atLimit = Array.from({ length: ENEMY_HAND_CROWDED }, () => ({
      code: 0,
    }));
    expect(enemyHandAttrs(atLimit)).toBe(
      ` data-count="${ENEMY_HAND_CROWDED}" data-crowded="1"`,
    );
  });

  it("syncs data-count and data-crowded in place as cards change", () => {
    const hand = { children: [], dataset: {} };
    syncEnemyHand(null);

    syncEnemyHand(hand);
    expect(hand.dataset).toEqual({ count: "0" });

    hand.children.push({}, {}, {});
    syncEnemyHand(hand);
    expect(hand.dataset).toEqual({ count: "3" });

    while (hand.children.length < ENEMY_HAND_CROWDED) hand.children.push({});
    syncEnemyHand(hand);
    expect(hand.dataset).toEqual({
      count: String(ENEMY_HAND_CROWDED),
      crowded: "1",
    });

    hand.children.length = 2;
    syncEnemyHand(hand);
    expect(hand.dataset).toEqual({ count: "2" });

    hand.children.length = 0;
    syncEnemyHand(hand);
    expect(hand.dataset).toEqual({ count: "0" });
  });
});

describe("duel-dom restoration of live enemy-hand attributes", () => {
  // Minimal DOM element supporting the subset renderDuelDOM uses for element reconciliation.
  function makeElement(tag, attrs = {}, children = []) {
    const map = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      nodeName: tag.toUpperCase(),
      parentNode: null,
      childNodes: [],
      get children() {
        return this.childNodes.filter((n) => n.nodeType === 1);
      },
      get attributes() {
        return [...map.entries()].map(([name, value]) => ({ name, value }));
      },
      get firstChild() {
        return this.childNodes[0] || null;
      },
      get nextSibling() {
        const list = this.parentNode?.childNodes || [];
        return list[list.indexOf(this) + 1] || null;
      },
      classList: {
        contains: (cls) => (map.get("class") || "").split(/\s+/).includes(cls),
        add(cls) {
          const list = new Set(
            (map.get("class") || "").split(/\s+/).filter(Boolean),
          );
          list.add(cls);
          map.set("class", [...list].join(" "));
        },
        remove(cls) {
          const list = new Set(
            (map.get("class") || "").split(/\s+/).filter(Boolean),
          );
          list.delete(cls);
          map.set("class", [...list].join(" "));
        },
      },
      style: {
        *[Symbol.iterator]() {},
        getPropertyValue: () => "",
        getPropertyPriority: () => "",
        setProperty() {},
        removeProperty() {},
      },
      hasAttribute: (name) => map.has(name),
      getAttribute: (name) => (map.has(name) ? map.get(name) : null),
      setAttribute: (name, value) => map.set(name, String(value)),
      removeAttribute: (name) => map.delete(name),
      cloneNode() {
        return makeElement(tag, Object.fromEntries(map), []);
      },
      append(child) {
        child.parentNode = this;
        this.childNodes.push(child);
      },
      insertBefore(child, ref) {
        if (child.parentNode) child.remove();
        child.parentNode = this;
        const idx = ref ? this.childNodes.indexOf(ref) : -1;
        if (idx < 0) this.childNodes.push(child);
        else this.childNodes.splice(idx, 0, child);
      },
      remove() {
        if (!this.parentNode) return;
        const list = this.parentNode.childNodes;
        const idx = list.indexOf(this);
        if (idx >= 0) list.splice(idx, 1);
        this.parentNode = null;
      },
      replaceChildren(...nodes) {
        this.childNodes = [];
        for (const node of nodes) this.append(node);
      },
      compareDocumentPosition(other) {
        const list = this.parentNode?.childNodes || [];
        return list.indexOf(other) < list.indexOf(this) ? 2 : 4;
      },
    };
    for (const child of children) el.append(child);
    return el;
  }

  it("restores data-count and removes stale data-crowded even when template matches previous render", () => {
    vi.stubGlobal("Node", { DOCUMENT_POSITION_PRECEDING: 2 });
    const parseEnemyHand = (html) => {
      const attrs = { class: "enemy-hand" };
      const count = html.match(/data-count="(\d+)"/);
      if (count) attrs["data-count"] = count[1];
      if (html.includes('data-crowded="1"')) attrs["data-crowded"] = "1";
      return makeElement("div", { class: "duel" }, [
        makeElement("div", attrs, [makeElement("img", { src: "back.jpg" })]),
      ]);
    };
    vi.stubGlobal("document", {
      createElement() {
        let root = null;
        return {
          set innerHTML(html) {
            root = parseEnemyHand(html);
          },
          get content() {
            return { firstElementChild: root };
          },
        };
      },
    });

    const container = makeElement("div");
    const html =
      '<div class="duel"><div class="enemy-hand" data-count="5"><img src="back.jpg"></div></div>';
    renderDuelDOM(container, html);

    const liveHand = container.childNodes[0].childNodes[0];
    expect(liveHand.getAttribute("data-count")).toBe("5");
    expect(liveHand.getAttribute("data-crowded")).toBe(null);

    // Simulate patchHand mutating the live node mid-animation before the settled snapshot re-renders.
    liveHand.setAttribute("data-count", "8");
    liveHand.setAttribute("data-crowded", "1");

    renderDuelDOM(container, html);
    expect(liveHand.getAttribute("data-count")).toBe("5");
    expect(liveHand.getAttribute("data-crowded")).toBe(null);
    clearDuelDOM(container);
  });
});

describe("built stylesheet for opponent hand count", () => {
  it("compiles the counter rule with vh fallbacks before dvh", () => {
    const css = readFileSync("android/web/mobile.css", "utf8");
    expect(css).toContain(
      ".duel:not(.cpu-watch) .enemy-hand[data-count]::after",
    );
    expect(css).toContain(
      "height: clamp(19px, 3.4vh, 26px);\n  height: clamp(19px, 3.4dvh, 26px);",
    );
    expect(css).toContain(
      "font-size: clamp(12px, 2vh, 15px);\n  font-size: clamp(12px, 2dvh, 15px);",
    );
  });
});
