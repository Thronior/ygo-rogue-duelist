// ZIP files for mods (docs/modding/DESIGN.md, 2026-12-01). Read and written with the browser's own
// (De)CompressionStream, so the game ships no archive library. Only what mods need: stored and deflated entries, no
// ZIP64, no encryption. This is the Mod Maker's copy (used by store.js and edopro.js); the game has its own
// android/web/mod-zip.js (mod-manager.js, mod-folder.js, mod-test.js, mod-updates.js).
// Lookup table for the CRC-32 every ZIP entry carries (polynomial 0xEDB88320).
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
// CRC-32 of the bytes, as an unsigned number.
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// Runs bytes through a (De)CompressionStream and returns the result.
const pipe = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
// Limits on a mod: 256 MB unpacked and 20,000 files.
export const MAX_MOD_BYTES = 256 * 1024 * 1024,
  MAX_MOD_FILES = 20000;

// A path inside a mod: forward slashes, no leading slash, no "." or ".." parts, no drive letters.
export function cleanPath(name) {
  const parts = String(name)
    .replace(/\\/g, '/')
    .split('/')
    .filter(p => p && p !== '.');
  if (!parts.length || parts.some(p => p === '..' || /[:*?"<>|\u0000-\u001f]/.test(p))) return null;
  return parts.join('/');
}

// Returns Map(path -> Uint8Array). Folders are skipped. Hand-made ZIPs are tidied so they install as they are
// (user 2026-12-09: "for the player it will be press and play"):
// - a ZIP made by zipping the mod's folder, even inside more folders, is read from the folder that holds mod.json;
// - what macOS, Windows and Linux add on their own (__MACOSX/, .DS_Store, ._ files, Thumbs.db, desktop.ini) is left out;
// - Mod.json, MOD.JSON and mod.json.txt (Windows hides the .txt Notepad adds) count as mod.json;
// - text files saved as UTF-16 ("Unicode" in Notepad) or with a UTF-8 BOM are turned into plain UTF-8.
// File names that operating systems add to ZIPs by themselves; they are dropped on reading. TEXT: files whose encoding is repaired (see tidy).
const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|\._[^/]*$|Thumbs\.db$|desktop\.ini$|\.git\/)/i,
  TEXT = /\.(json|ydk|lua|js|mjs|py|css|md|txt)$/i;
// First bytes of other archive formats (RAR, 7z, gzip) so the error can say what the file really is.
const NOT_ZIP = [
  [[0x52, 0x61, 0x72, 0x21], 'a RAR archive'],
  [[0x37, 0x7a, 0xbc, 0xaf], 'a 7z archive'],
  [[0x1f, 0x8b], 'a .gz/.tar.gz archive']
];
// Removes a UTF-8 BOM, or converts UTF-16 text to UTF-8.
function plainText(data) {
  if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) return data.slice(3);
  const le = data[0] === 0xff && data[1] === 0xfe,
    be = data[0] === 0xfe && data[1] === 0xff;
  if (!le && !be) return data;
  return new TextEncoder().encode(new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(data.subarray(2)));
}
// Normalizes a freshly read ZIP: drops junk, finds the folder that holds mod.json (an archive made by zipping the mod's folder), and repairs text encodings.
function tidy(files) {
  for (const k of [...files.keys()]) if (JUNK.test(k)) files.delete(k);
  const top = k => {
    const name = k.split('/').pop(),
      dir = k.slice(0, k.length - name.length);
    return /^mod\.json(\.txt)?$/i.test(name) ? dir : null;
  };
  if (!files.has('mod.json')) {
    // The shallowest folder holding mod.json; every file must be inside it.
    const dirs = [...files.keys()]
      .map(top)
      .filter(d => d !== null)
      .sort((a, b) => a.split('/').length - b.split('/').length);
    const root = dirs[0];
    if (
      root !== undefined &&
      dirs.filter(d => d.split('/').length === root.split('/').length).length === 1 &&
      [...files.keys()].every(k => k.startsWith(root))
    ) {
      const out = new Map();
      for (const [k, v] of files) {
        const rel = k.slice(root.length);
        out.set(top(rel) === '' ? 'mod.json' : rel, v);
      }
      files = out;
    }
  }
  for (const [k, v] of files) if (TEXT.test(k)) files.set(k, plainText(v));
  return files;
}
// options (the Mod Maker's card import, Dec 10): maxFiles, and keep(name) to skip files it has no use for.
export async function readZip(input, { maxFiles = MAX_MOD_FILES, keep = null } = {}) {
  const bytes =
    input instanceof Uint8Array ? input : new Uint8Array(input instanceof Blob ? await input.arrayBuffer() : input);
  if (bytes.length > MAX_MOD_BYTES) throw Error('This mod is larger than 256 MB.');
  for (const [magic, what] of NOT_ZIP)
    if (magic.every((b, i) => bytes[i] === b))
      throw Error(
        `This file is ${what}, not a ZIP. Unpack it and zip the mod's files again as a .zip (Deflate compression).`
      );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Find the End Of Central Directory record (signature 0x06054b50) by scanning back from the end; the comment after it can be up to 65535 bytes.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error('This file is not a ZIP archive.');
  // Entry count and where the central directory (the file list) starts, read from that record. 0x02014b50 marks a central entry, 0x04034b50 a local file header.
  const count = view.getUint16(end + 10, true),
    dirOffset = view.getUint32(end + 16, true);
  const utf8 = new TextDecoder(),
    files = new Map();
  let p = dirOffset,
    total = 0;
  // Too many files: say how many, and whether it is a mod for this loader at all (Shanel1997 on Discord, Dec 10: an old
  // community card pack, made before the loader, only said "too many files").
  if (count > maxFiles) {
    let q = dirOffset,
      hasMod = false;
    for (let n = 0; n < count && q + 46 <= bytes.length && view.getUint32(q, true) === 0x02014b50; n++) {
      const len = view.getUint16(q + 28, true);
      if (utf8.decode(bytes.subarray(q + 46, q + 46 + len)) === 'mod.json') {
        hasMod = true;
        break;
      }
      q += 46 + len + view.getUint16(q + 30, true) + view.getUint16(q + 32, true);
    }
    const many = `This ZIP has ${count.toLocaleString('en')} files; a mod can have at most ${maxFiles.toLocaleString('en')}.`;
    throw Error(
      hasMod
        ? many
        : `${many} It has no mod.json either, so it is not a mod for this game's mod loader (packs made for other tools or older versions of the game are not). Make a mod with the Mod Maker, or see the modding guide.`
    );
  }
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw Error('The ZIP archive is damaged.');
    const flags = view.getUint16(p + 8, true),
      method = view.getUint16(p + 10, true),
      crc = view.getUint32(p + 16, true),
      size = view.getUint32(p + 20, true),
      plain = view.getUint32(p + 24, true),
      nameLength = view.getUint16(p + 28, true),
      extraLength = view.getUint16(p + 30, true),
      commentLength = view.getUint16(p + 32, true),
      local = view.getUint32(p + 42, true);
    const rawName = utf8.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extraLength + commentLength;
    if (/[\/\\]$/.test(rawName)) continue;
    if (flags & 1) throw Error('Encrypted ZIP archives are not supported.');
    const name = cleanPath(rawName);
    if (!name) throw Error('The mod contains an unsafe file path: ' + rawName);
    if (keep && !keep(name)) continue;
    if (view.getUint32(local, true) !== 0x04034b50) throw Error('The ZIP archive is damaged.');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
      packed = bytes.subarray(start, start + size);
    total += plain;
    if (total > MAX_MOD_BYTES) throw Error('This mod unpacks to more than 256 MB.');
    let data;
    if (method === 0) data = packed.slice();
    else if (method === 8) data = await pipe(packed, new DecompressionStream('deflate-raw'));
    else
      throw Error(
        'Unsupported compression in ' +
          name +
          '. Save the ZIP with normal (Deflate) compression (in 7-Zip: Archive format "zip", Compression method "Deflate").'
      );
    if (data.length !== plain || crc32(data) !== crc) throw Error('The ZIP archive is damaged: ' + name);
    files.set(name, data);
  }
  return tidy(files);
}

// Already-compressed formats are stored without deflating.
const STORED = /\.(jpe?g|png|webp|gif|m4a|mp3|ogg|mp4|webm|zip|gz)$/i;
// entries: Map or object of path -> Uint8Array | string. Returns a Blob (application/zip).
// Entries are deflated only when that makes them smaller (method 8), else stored (method 0). Flag 0x800 says the names are UTF-8; times are the current local time.
export async function writeZip(entries) {
  const list = entries instanceof Map ? [...entries] : Object.entries(entries),
    encoder = new TextEncoder(),
    parts = [],
    central = [];
  let offset = 0;
  const stamp = new Date(),
    time = (stamp.getHours() << 11) | (stamp.getMinutes() << 5) | (stamp.getSeconds() >> 1),
    date = ((stamp.getFullYear() - 1980) << 9) | ((stamp.getMonth() + 1) << 5) | stamp.getDate();
  for (const [rawName, value] of list) {
    const name = cleanPath(rawName);
    if (!name) throw Error('Unsafe file path: ' + rawName);
    const data = typeof value === 'string' ? encoder.encode(value) : value,
      crc = crc32(data);
    let method = 0,
      packed = data;
    if (!STORED.test(name) && data.length > 64) {
      const deflated = await pipe(data, new CompressionStream('deflate-raw'));
      if (deflated.length < data.length) {
        method = 8;
        packed = deflated;
      }
    }
    const nameBytes = encoder.encode(name),
      header = new Uint8Array(30 + nameBytes.length),
      h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x800, true);
    h.setUint16(8, method, true);
    h.setUint16(10, time, true);
    h.setUint16(12, date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, packed.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, nameBytes.length, true);
    header.set(nameBytes, 30);
    const entry = new Uint8Array(46 + nameBytes.length),
      c = new DataView(entry.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x800, true);
    c.setUint16(10, method, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, packed.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, nameBytes.length, true);
    c.setUint32(42, offset, true);
    entry.set(nameBytes, 46);
    parts.push(header, packed);
    central.push(entry);
    offset += header.length + packed.length;
  }
  const size = central.reduce((n, e) => n + e.length, 0),
    end = new Uint8Array(22),
    e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, central.length, true);
  e.setUint16(10, central.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
