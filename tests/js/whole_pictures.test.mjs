import { describe, expect, it, vi } from "vitest";
vi.mock("../../android/web/src/mods/mod-loader.js", () => ({
  modAssetURL: () => null,
}));
const { keepWholePictures, pictureAddress } =
  await import("../../android/web/src/core/whole-pictures.js");
const { relicImage } =
  await import("../../android/web/src/cosmetics/ui-art.js");

const images = [
  "assets/dm01.png",
  "assets/relics/Duelist's Catalogue.png",
  "assets/relics/broken.png",
  "assets/packs/a.jpg",
];
const request = async () => ({
  ok: true,
  json: async () => ({ audio: [], images }),
});
function fakeImages() {
  const asked = [];
  return {
    asked,
    makeImage: () => ({
      set src(url) {
        asked.push(url);
        queueMicrotask(() =>
          url.includes("broken") ? this.onerror() : this.onload(),
        );
      },
    }),
  };
}

describe("whole pictures in the Linux app", () => {
  it("loads every transparent picture before the first screen, and a failed one does not stop the start", async () => {
    const { asked, makeImage } = fakeImages();
    expect(
      await keepWholePictures({ protocol: "ygo:", request, makeImage }),
    ).toBe(2);
    expect(asked).toEqual([
      "assets/dm01.png",
      "assets/relics/Duelist%27s%20Catalogue.png",
      "assets/relics/broken.png",
    ]);
  });
  it("uses the same address as the shop", () => {
    for (const name of [
      "Diamond Ankh.png",
      "Graceful & Skull Dice.png",
      "Duelist's Catalogue.png",
    ])
      expect(pictureAddress("assets/relics/" + name)).toBe(relicImage(name));
  });
  it("does nothing on the web and on Android", async () => {
    const { asked, makeImage } = fakeImages();
    expect(
      await keepWholePictures({ protocol: "https:", request, makeImage }),
    ).toBe(0);
    expect(asked).toEqual([]);
  });
});
