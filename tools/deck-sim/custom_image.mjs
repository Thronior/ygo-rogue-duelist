#!/usr/bin/env node
// Renders a custom-entry report as one PNG: the deck's overall stats on top, then its 8 best and
// 8 worst matchups in each tier as ranked rows with win-rate bars, each opponent shown by its
// character portrait. Rendered with Edge's headless screenshot, like the tier images.
// Usage: custom_image.mjs <deck-sim-custom-....json>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { asset, screenshot } from "./tier_images.mjs";
import {
  customPage,
  portraitPaths,
  keyCardIds,
  CUSTOM_WIDTH as WIDTH,
} from "./image_pages.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(HERE, "..", "..", "android", "web");

function lookups() {
  const meta = JSON.parse(
    fs.readFileSync(path.join(WEB, "public", "content.json"), "utf8"),
  );
  const byName = new Map(
    Object.entries(meta.characters || {}).map(([id, c]) => [c.name, id]),
  );
  const cards = new Map((meta.cards || []).map((c) => [c.id, c]));
  const exists = (rel) => fs.existsSync(path.join(WEB, "public", rel));
  // Older reports have no characterId on opponent rows, so fall back to the character's name.
  const portrait = (row) => {
    const p = portraitPaths(
      meta,
      row.characterId ?? byName.get(row.character),
      exists,
    );
    return {
      sprite: p.sprite ? asset(p.sprite) : null,
      background: asset(p.background),
    };
  };
  const keyCards = (main) =>
    keyCardIds(main, cards).map((id) => asset(`assets/cards/${id}.jpg`));
  return { portrait, keyCards };
}

// Writes <report base>-matchups.png next to the report and returns [its path].
export async function exportCustomImage(report, reportJsonPath) {
  if (report.mode !== "custom")
    throw new Error("The matchup image needs a custom-entry report.");
  const { html, height } = customPage(report, lookups(), asset);
  const base = reportJsonPath.replace(/\.json$/i, "");
  const htmlFile = `${base}-matchups.html`,
    pngFile = `${base}-matchups.png`;
  fs.writeFileSync(htmlFile, html);
  try {
    return [await screenshot(htmlFile, pngFile, height, WIDTH)];
  } finally {
    fs.rmSync(htmlFile, { force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: custom_image.mjs <deck-sim-custom-....json>");
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(file, "utf8"));
  exportCustomImage(report, path.resolve(file))
    .then((files) => console.log(files.join("\n")))
    .catch((error) => {
      console.error(error.message || error);
      process.exitCode = 1;
    });
}
