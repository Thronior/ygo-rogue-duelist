// First web visit (perf, 2026-12-08): card art proven whole by its bytes skips the decode; anything else is decoded.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { completeImage } from "./web/card-assets.js";
const blob = (bytes) => new Blob([Uint8Array.from(bytes)]);
const riff = (size, extra = 0) => {
  const b = new Uint8Array(size + 8 + extra);
  b.set([82, 73, 70, 70], 0);
  new DataView(b.buffer).setUint32(4, size, true);
  b.set([87, 69, 66, 80], 8);
  return b;
};
assert.equal(await completeImage(new Blob([riff(40)])), true, "whole WebP");
assert.equal(
  await completeImage(new Blob([riff(40).slice(0, 30)])),
  false,
  "cut-off WebP is decoded",
);
assert.equal(
  await completeImage(
    blob([0xff, 0xd8, 0xff, 0xe0, ...Array(30).fill(1), 0xff, 0xd9]),
  ),
  true,
  "whole JPEG",
);
assert.equal(
  await completeImage(blob([0xff, 0xd8, 0xff, 0xe0, ...Array(30).fill(1)])),
  false,
  "JPEG without its end marker is decoded",
);
assert.equal(
  await completeImage(
    blob([
      0x89,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      ...Array(20).fill(0),
      0,
      0,
      0,
      0,
      73,
      69,
      78,
      68,
      0xae,
      0x42,
      0x60,
      0x82,
    ]),
  ),
  true,
  "whole PNG",
);
assert.equal(
  await completeImage(new Blob(["<!doctype html><html>captive portal</html>"])),
  false,
  "an HTML page is decoded",
);
assert.equal(
  await completeImage(new Blob(["bad"])),
  false,
  "tiny file is decoded",
);
assert.equal(await completeImage(new Blob()), false, "empty file is decoded");
// Every shipped card image passes, so a first visit decodes none of them (optional: needs a packaged build).
const root = process.argv[2];
if (root) {
  const dir = path.join(root, "assets", "cards");
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    assert.equal(
      await completeImage(new Blob([fs.readFileSync(path.join(dir, f))])),
      true,
      f,
    );
    n++;
  }
  console.log(`PASS ${n} packaged card images are whole by their bytes`);
}
console.log("PASS completeImage");
