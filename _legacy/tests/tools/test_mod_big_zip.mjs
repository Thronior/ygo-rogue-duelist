// Large mods (user, Dec 11: "make it possible for the mod loader to load larger files too ... even something as
// expansive as the TCG expansion"). A ZIP over 32 MB is read in slices: pictures and other non-text files stay Blobs
// (on disk once in IndexedDB), text files are bytes as before. Checks: same files and same mod hash as the in-memory
// reader, CRC/size checks, export round trip, ZIP64 archives, and the piecewise SHA-256.
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
const Z = await import("../../android/web/mod-zip.js");
const F = await import("../../android/web/mod-format.js");

// ---- Piecewise SHA-256 matches crypto.subtle, whatever the piece sizes ----
const random = (n) => {
  const b = new Uint8Array(n);
  for (let at = 0; at < n; at += 65536)
    webcrypto.getRandomValues(b.subarray(at, Math.min(n, at + 65536)));
  return b;
};
const hex = (b) =>
  Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 70001]) {
  const data = random(n),
    h = F.sha256Stream();
  for (let at = 0; at < n;) {
    const step = 1 + ((at * 7) % 97);
    h.update(data.subarray(at, at + step));
    at += step;
  }
  assert.equal(
    h.hex(),
    hex(await crypto.subtle.digest("SHA-256", data)),
    `SHA-256 of ${n} bytes`,
  );
}

// ---- A mod of about 60 MB ----
const files = new Map([
  [
    "mod.json",
    JSON.stringify({
      format: 1,
      id: "big-test",
      name: "Big Test",
      version: "1.0.0",
    }),
  ],
  ["cards/cards.json", JSON.stringify([{ id: 9000001, name: "Big Card" }])],
  ["code/lua/rule.lua", "-- a rule\n".repeat(500)],
]);
for (let i = 0; i < 180; i++)
  files.set(`assets/cards/${9000000 + i}.jpg`, random(200000));
files.set("assets/big/video.webm", random(21 * 1024 * 1024)); // over 16 MB: hashed piece by piece
files.set("assets/data/table.bin", new Uint8Array(3 * 1024 * 1024).fill(7)); // not text, deflated by writeZip
const zip = await Z.writeZip(files);
assert.ok(zip.size > Z.BIG_ZIP, "the test ZIP is a large one");

const big = await Z.readZip(zip);
const small = await Z.readZip(new Uint8Array(await zip.arrayBuffer())); // the in-memory reader, for comparison
assert.equal(big.size, small.size);
assert.ok(
  big.get("assets/cards/9000005.jpg") instanceof Blob,
  "pictures stay Blobs",
);
assert.equal(big.get("assets/cards/9000005.jpg").type, "image/jpeg");
assert.ok(
  big.get("assets/data/table.bin") instanceof Blob,
  "deflated non-text files are unpacked into Blobs",
);
assert.ok(
  big.get("mod.json") instanceof Uint8Array &&
    big.get("code/lua/rule.lua") instanceof Uint8Array,
  "text files are bytes",
);
for (const path of [
  "assets/cards/9000005.jpg",
  "assets/data/table.bin",
  "assets/big/video.webm",
])
  assert.deepEqual(
    new Uint8Array(await big.get(path).arrayBuffer()),
    small.get(path),
    path + " reads back the same",
  );
const a = await F.inspectMod(big),
  b = await F.inspectMod(small);
assert.equal(
  a.hash,
  b.hash,
  "a large mod has the same hash whichever way it was read (updates and reinstalls compare it)",
);
assert.equal(a.size, b.size);
assert.equal(a.manifest.id, "big-test");
assert.deepEqual(a.code, ["code/lua/rule.lua"]);

// Export (writeZip with Blobs) reads back the same mod.
const again = await Z.readZip(await Z.writeZip(big));
assert.equal(
  (await F.inspectMod(again)).hash,
  a.hash,
  "exporting a large mod keeps every file",
);

// A damaged picture (wrong length) is refused.
const bytes = new Uint8Array(await zip.arrayBuffer()),
  view = new DataView(bytes.buffer);
let end = bytes.length - 22;
while (view.getUint32(end, true) !== 0x06054b50) end--;
const dirAt = view.getUint32(end + 16, true);
let p = dirAt;
for (;;) {
  const len = view.getUint16(p + 28, true);
  if (
    new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + len)) ===
    "assets/cards/9000003.jpg"
  )
    break;
  p += 46 + len + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
}
const broken = bytes.slice();
new DataView(broken.buffer).setUint32(p + 24, 199999, true);
await assert.rejects(
  Z.readZip(new Blob([broken])),
  /damaged: assets\/cards\/9000003\.jpg/,
);

// Small ZIPs given as a Blob are still read into memory.
const tiny = await Z.readZip(
  await Z.writeZip(
    new Map([
      ["mod.json", "{}"],
      ["assets/a.png", new Uint8Array(10)],
    ]),
  ),
);
assert.ok(tiny.get("assets/a.png") instanceof Uint8Array);
// A folder ZIP ("MyMod/mod.json ...") and system junk are tidied as before.
const nested = new Map(
  [...files].slice(0, 3).map(([k, v]) => ["MyMod/" + k, v]),
);
nested.set("MyMod/assets/x.png", random(40 * 1024 * 1024));
nested.set("__MACOSX/MyMod/._x.png", "x");
const tidy = await Z.readZip(await Z.writeZip(nested));
assert.deepEqual([...tidy.keys()].sort(), [
  "assets/x.png",
  "cards/cards.json",
  "code/lua/rule.lua",
  "mod.json",
]);

// ---- ZIP64: hand-made, stored entries with ZIP64 extra fields and the ZIP64 end records ----
function zip64(entries) {
  const enc = new TextEncoder(),
    parts = [],
    central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nb = enc.encode(name),
      crc = Z.crc32(data);
    const local = new Uint8Array(30 + nb.length + 20),
      l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 45, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, 0xffffffff, true);
    l.setUint32(22, 0xffffffff, true);
    l.setUint16(26, nb.length, true);
    l.setUint16(28, 20, true);
    local.set(nb, 30);
    l.setUint16(30 + nb.length, 1, true);
    l.setUint16(32 + nb.length, 16, true);
    l.setBigUint64(34 + nb.length, BigInt(data.length), true);
    l.setBigUint64(42 + nb.length, BigInt(data.length), true);
    const c = new Uint8Array(46 + nb.length + 28),
      v = new DataView(c.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 45, true);
    v.setUint16(6, 45, true);
    v.setUint32(16, crc, true);
    v.setUint32(20, 0xffffffff, true);
    v.setUint32(24, 0xffffffff, true);
    v.setUint16(28, nb.length, true);
    v.setUint16(30, 28, true);
    v.setUint32(42, 0xffffffff, true);
    c.set(nb, 46);
    const x = 46 + nb.length;
    v.setUint16(x, 1, true);
    v.setUint16(x + 2, 24, true);
    v.setBigUint64(x + 4, BigInt(data.length), true);
    v.setBigUint64(x + 12, BigInt(data.length), true);
    v.setBigUint64(x + 20, BigInt(offset), true);
    parts.push(local, data);
    central.push(c);
    offset += local.length + data.length;
  }
  const dirSize = central.reduce((n, c) => n + c.length, 0),
    rec = new Uint8Array(56),
    r = new DataView(rec.buffer);
  r.setUint32(0, 0x06064b50, true);
  r.setBigUint64(4, 44n, true);
  r.setUint16(12, 45, true);
  r.setUint16(14, 45, true);
  r.setBigUint64(24, BigInt(entries.length), true);
  r.setBigUint64(32, BigInt(entries.length), true);
  r.setBigUint64(40, BigInt(dirSize), true);
  r.setBigUint64(48, BigInt(offset), true);
  const loc = new Uint8Array(20),
    lo = new DataView(loc.buffer);
  lo.setUint32(0, 0x07064b50, true);
  lo.setBigUint64(8, BigInt(offset + dirSize), true);
  lo.setUint32(16, 1, true);
  const endRec = new Uint8Array(22),
    e = new DataView(endRec.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, 0xffff, true);
  e.setUint16(10, 0xffff, true);
  e.setUint32(12, 0xffffffff, true);
  e.setUint32(16, 0xffffffff, true);
  return new Blob([...parts, ...central, rec, loc, endRec]);
}
const z64 = await Z.readZip(
  zip64([
    [
      "mod.json",
      new TextEncoder().encode(
        '{"format":1,"id":"z64","name":"Z","version":"1.0.0"}',
      ),
    ],
    ["assets/cards/1.jpg", random(5000)],
  ]),
  { blobs: true },
);
assert.equal(
  new TextDecoder().decode(z64.get("mod.json")).includes('"z64"'),
  true,
);
assert.equal(
  z64.get("assets/cards/1.jpg").size,
  5000,
  "ZIP64 archives are read",
);

assert.equal(Z.MAX_MOD_BYTES, 2 * 1024 * 1024 * 1024);
console.log(
  "PASS large mods: ZIPs over 32 MB read in slices with pictures kept as Blobs, same files and hash as the in-memory reader, export round trip, damaged files refused, ZIP64 read, piecewise SHA-256 matches",
);
