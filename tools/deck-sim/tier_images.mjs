#!/usr/bin/env node
// Renders a full-list report as one PNG per tier (three, or four when the run included Tier 4). Each image ranks that tier's decks by
// win rate against the other decks of the same tier and shows each deck by its character
// portrait. Rendered with Edge's built-in headless screenshot, so it needs no extra packages.
// Usage: tier_images.mjs <deck-sim-full-....json>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import {
  tierPage,
  portraitPaths,
  TIER_WIDTH as WIDTH,
} from "./image_pages.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const WEB = path.join(ROOT, "android", "web");
const EDGE = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find((p) => fs.existsSync(p));
export const asset = (rel) =>
  pathToFileURL(path.join(WEB, "public", rel)).href;
function portraits() {
  const meta = JSON.parse(
    fs.readFileSync(path.join(WEB, "public", "content.json"), "utf8"),
  );
  const exists = (rel) => fs.existsSync(path.join(WEB, "public", rel));
  return (id) => {
    const p = portraitPaths(meta, id, exists);
    return {
      sprite: p.sprite ? asset(p.sprite) : null,
      background: asset(p.background),
    };
  };
}

// Shared with deck_diff_images.mjs.
export function screenshot(htmlFile, pngFile, height, width = WIDTH) {
  if (!EDGE)
    return Promise.reject(
      new Error(
        "Microsoft Edge was not found, so images could not be rendered.",
      ),
    );
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "deck-sim-edge-"));
  return new Promise((resolve, reject) => {
    execFile(
      EDGE,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--no-first-run",
        "--allow-file-access-from-files",
        `--user-data-dir=${profile}`,
        "--virtual-time-budget=4000",
        `--window-size=${width},${height}`,
        `--screenshot=${pngFile}`,
        pathToFileURL(htmlFile).href,
      ],
      { timeout: 60000 },
      (error) => {
        fs.rmSync(profile, { recursive: true, force: true });
        if (error || !fs.existsSync(pngFile))
          reject(error || new Error(`Edge did not write ${pngFile}`));
        else resolve(pngFile);
      },
    );
  });
}

// The full-list report saved just before this one (same scope, so the rankings mean the same thing),
// as {file, report}, or null. Looks through the output folder that holds the report's run folder.
const stampOf = (file) =>
  path.basename(file).match(/(\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d)\.json$/)?.[1] ||
  "";
export function previousFullReport(report, reportJsonPath) {
  const own = path.resolve(reportJsonPath),
    runDir = path.dirname(own);
  const dir = /^deck-sim-/.test(path.basename(runDir))
    ? path.dirname(runDir)
    : runDir;
  const found = [];
  const isFull = (name) =>
    /^deck-sim-full-.*\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.json$/.test(name);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && isFull(entry.name))
      found.push(path.join(dir, entry.name));
    else if (entry.isDirectory())
      for (const f of fs.readdirSync(path.join(dir, entry.name)))
        if (isFull(f)) found.push(path.join(dir, entry.name, f));
  }
  const mine = stampOf(own);
  const older = found
    .filter((f) => path.resolve(f) !== own && stampOf(f) < mine)
    .sort((a, b) => stampOf(b).localeCompare(stampOf(a)));
  for (const file of older) {
    try {
      const previous = JSON.parse(fs.readFileSync(file, "utf8"));
      if (
        previous.mode === "full" &&
        (previous.scope || "all-tier") === (report.scope || "all-tier")
      )
        return { file, report: previous };
    } catch {
      /* unreadable report: try the next one */
    }
  }
  return null;
}

// Writes <report base>-tier1.png ... -tier3.png (and -tier4.png when the run played T4) next to the report and returns their paths.
// Each card shows how many places the deck moved since the previous full-list run (found automatically
// unless `previousFile` names one; pass false to leave the markers out).
export async function exportTierImages(report, reportJsonPath, previousFile) {
  if (report.mode !== "full")
    throw new Error("Tier images need a full-list report.");
  const look = portraits();
  const base = reportJsonPath.replace(/\.json$/i, "");
  const prev =
    previousFile === false
      ? null
      : previousFile
        ? {
            file: path.resolve(previousFile),
            report: JSON.parse(fs.readFileSync(previousFile, "utf8")),
          }
        : previousFullReport(report, reportJsonPath);
  if (prev) report.imagesComparedWith = path.basename(prev.file);
  else delete report.imagesComparedWith;
  const files = [];
  for (const tier of [1, 2, 3, 4].filter(
    (t) => t < 4 || report.decks.some((d) => d.tier === 4),
  )) {
    const { html, height } = tierPage(report, tier, look, asset, prev?.report);
    const htmlFile = `${base}-tier${tier}.html`,
      pngFile = `${base}-tier${tier}.png`;
    fs.writeFileSync(htmlFile, html);
    try {
      files.push(await screenshot(htmlFile, pngFile, height));
    } finally {
      fs.rmSync(htmlFile, { force: true });
    }
  }
  return files;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [file, prevArg] = process.argv.slice(2);
  if (!file) {
    console.error(
      "Usage: tier_images.mjs <deck-sim-full-....json> [previous report.json | --no-compare]",
    );
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(file, "utf8"));
  exportTierImages(
    report,
    path.resolve(file),
    prevArg === "--no-compare" ? false : prevArg,
  )
    .then((files) =>
      console.log(
        [
          report.imagesComparedWith
            ? `Compared with ${report.imagesComparedWith}`
            : "No previous full-list run to compare with",
          ...files,
        ].join("\n"),
      ),
    )
    .catch((error) => {
      console.error(error.message || error);
      process.exitCode = 1;
    });
}
