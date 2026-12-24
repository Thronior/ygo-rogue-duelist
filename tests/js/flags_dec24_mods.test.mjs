// Dec 24 (Discord, All-in-One / Ultimate Mod Compatibility on Android after 0.2.67): code mods read their option values
// and the list of mods that are on from the documented api (api.options, api.mods), not from bundled game files.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { codeModFacts } from "../../android/web/src/mods/mod-options.js";

const era = {
  id: "aio",
  manifest: {
    name: "All-in-One",
    version: "3.0.21",
    options: [
      { id: "gx", label: "GX", type: "bool", default: true },
      {
        id: "level",
        label: "Level",
        type: "number",
        min: 1,
        max: 5,
        default: 2,
      },
    ],
  },
  options: { gx: false, level: 9 },
};
const umc = { id: "umc", manifest: { name: "UMC", version: "3.1.3" } };

describe("code mod api: options and mods", () => {
  it("gives this mod's option values (saved, else default) and the mods in load order", () => {
    const { options, mods } = codeModFacts([umc, era], era);
    expect(options).toEqual({ gx: false, level: 2 });
    expect(mods).toEqual([
      { id: "umc", name: "UMC", version: "3.1.3", order: 0 },
      { id: "aio", name: "All-in-One", version: "3.0.21", order: 1 },
    ]);
  });

  it("is read-only and holds no internals (files, trust, saved records)", () => {
    const { options, mods } = codeModFacts([era], era);
    expect(
      Object.isFrozen(options) &&
        Object.isFrozen(mods) &&
        Object.isFrozen(mods[0]),
    ).toBe(true);
    expect(Object.keys(mods[0]).sort()).toEqual([
      "id",
      "name",
      "order",
      "version",
    ]);
    expect(codeModFacts([umc], umc).options).toEqual({});
  });

  it("is on the api object code/main.js gets, and documented", () => {
    const loader = fs.readFileSync(
      "android/web/src/mods/mod-loader.js",
      "utf8",
    );
    const start = loader.slice(
      loader.indexOf("export async function startCodeMods"),
    );
    expect(start.slice(0, start.indexOf("catch (error)"))).toContain(
      "...codeModFacts(state.mods, mod)",
    );
    const docs = fs.readFileSync("docs/modding/MODDING.md", "utf8");
    expect(docs).toContain("`api.options`");
    expect(docs).toContain("`api.mods`");
  });
});
