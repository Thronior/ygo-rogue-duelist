// Solo and Tag duels share one CPU decision function: Tag mode must never fork the CPU policy.
// The build runs this file (tools/mobile_bundle.py) and stops a release if it fails.
import { describe, expect, it } from "vitest";
import { MobileDuel } from "../../android/web/src/engine/duel.js";
import { TagDuel } from "../../android/web/src/engine/tag-duel.js";

describe("CPU policy parity", () => {
  it("TagDuel is a MobileDuel", () => {
    expect(Object.getPrototypeOf(TagDuel.prototype)).toBe(MobileDuel.prototype);
  });

  it("Tag duels use the solo CPU decision function", () => {
    expect(TagDuel.prototype.auto).toBe(MobileDuel.prototype.auto);
  });

  it("TagDuel does not define its own auto()", () => {
    expect(Object.hasOwn(TagDuel.prototype, "auto")).toBe(false);
  });
});
