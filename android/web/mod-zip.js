// ZIP files for mods (docs/modding/DESIGN.md, 2026-12-01). Read and written with the browser's own
// (De)CompressionStream, so the game ships no archive library. Only what mods need: stored and deflated entries, no
// encryption; ZIP64 is read (big ZIPs, readZipBlob) but never written.
// Imported by mod-manager.js, mod-test.js, mod-updates.js, mod-folder.js and the Mod Maker (mod-maker/store.js,
// mod-maker/edopro.js).
// Lookup table for the CRC-32 (polynomial 0xEDB88320) that every ZIP entry stores
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
// CRC-32 of the bytes, as an unsigned number
export function crc32(bytes, previous = 0) {
  let c = (previous ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// A Blob's CRC, read 4 MB at a time.
export async function crc32Blob(blob) {
  let c = 0;
  for (let at = 0; at < blob.size; at += 4194304)
    c = crc32(new Uint8Array(await blob.slice(at, at + 4194304).arrayBuffer()), c);
  return c;
}
// Runs bytes through a (De)CompressionStream and returns the result
const pipe = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
// Large mods (user, 2026-12-11: "make it possible for the mod loader to load larger files too ... even something as
// expansive as the TCG expansion", ~600 MB and 12,700 files): up to 2 GB and 60,000 files. A ZIP picked or downloaded
// as a Blob over 32 MB is read in slices (readZipBlob): its pictures, sounds and other non-text files stay Blobs, which
// IndexedDB keeps on disk, so neither installing nor starting the game holds the mod in memory.
export const MAX_MOD_BYTES = 2 * 1024 * 1024 * 1024,
  MAX_MOD_FILES = 60000,
  BIG_ZIP = 32 * 1024 * 1024;
// Bytes as "x MB" or "x.x GB" for error messages.
const SIZE_TEXT = n => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : `${Math.round(n / 1048576)} MB`);
const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2'
};
// A file's MIME type from its extension.
export const mimeOf = path => MIME[String(path).split('.').pop().toLowerCase()] || 'application/octet-stream';
// A mod file's size, whether bytes or a Blob.
export const fileSize = v =>
  v == null ? 0 : typeof v.size === 'number' && !(v instanceof Uint8Array) ? v.size : v.length;

// A path inside a mod: forward slashes, no leading slash, no "." or ".." parts, no drive letters.
// Normalises a ZIP entry name; returns null for a path that tries to leave the mod folder or has characters Windows forbids.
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
const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|\._[^/]*$|Thumbs\.db$|desktop\.ini$|\.git\/)/i,
  TEXT = /\.(json|ydk|lua|js|mjs|py|css|md|txt)$/i;
// Starting bytes of archives players mistake for a ZIP, to give a clear error
const NOT_ZIP = [
  [[0x52, 0x61, 0x72, 0x21], 'a RAR archive'],
  [[0x37, 0x7a, 0xbc, 0xaf], 'a 7z archive'],
  [[0x1f, 0x8b], 'a .gz/.tar.gz archive']
];
// Turns UTF-8 with a BOM, or UTF-16 text, into plain UTF-8 bytes
function plainText(data) {
  if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) return data.slice(3);
  const le = data[0] === 0xff && data[1] === 0xfe,
    be = data[0] === 0xfe && data[1] === 0xff;
  if (!le && !be) return data;
  return new TextEncoder().encode(new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(data.subarray(2)));
}
// Cleans a hand-made ZIP as described above and returns the file map: removes junk files, finds mod.json inside a folder, fixes text encodings.
function tidy(files) {
  for (const k of [...files.keys()]) if (JUNK.test(k)) files.delete(k);
  // The folder holding a mod.json (or mod.json.txt) for this path, or null when the file is not one.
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
// Reads the central directory (EOCD signature 0x06054b50, entry 0x02014b50, local header 0x04034b50), checks size limits and the CRC of each file,
// and inflates deflated entries (method 8; method 0 = stored).
export async function readZip(input, { maxFiles = MAX_MOD_FILES, keep = null, blobs } = {}) {
  if (input instanceof Blob && (blobs ?? input.size > BIG_ZIP)) return readZipBlob(input, { maxFiles, keep });
  const bytes =
    input instanceof Uint8Array ? input : new Uint8Array(input instanceof Blob ? await input.arrayBuffer() : input);
  if (bytes.length > MAX_MOD_BYTES) throw Error(`This mod is larger than ${SIZE_TEXT(MAX_MOD_BYTES)}.`);
  for (const [magic, what] of NOT_ZIP)
    if (magic.every((b, i) => bytes[i] === b))
      throw Error(
        `This file is ${what}, not a ZIP. Unpack it and zip the mod's files again as a .zip (Deflate compression).`
      );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error('This file is not a ZIP archive.');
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
    if (total > MAX_MOD_BYTES) throw Error(`This mod unpacks to more than ${SIZE_TEXT(MAX_MOD_BYTES)}.`);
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

// A big ZIP read in slices: the end record and the file list, then each file. Text files (JSON, Lua, code, ...) are
// unpacked into bytes as usual; every other file becomes a Blob (a slice of the ZIP when stored, unpacked as a stream
// when deflated), checked by size. ZIP64 archives (what ZIP tools write past 65,535 files or 4 GB, and some always) are
// read too.
async function readZipBlob(blob, { maxFiles, keep }) {
  if (blob.size > MAX_MOD_BYTES) throw Error(`This mod is larger than ${SIZE_TEXT(MAX_MOD_BYTES)}.`);
  // Bytes a..b of the ZIP Blob, read without loading the whole file.
  const at = async (a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());
  const head = await at(0, 4);
  for (const [magic, what] of NOT_ZIP)
    if (magic.every((b, i) => head[i] === b))
      throw Error(
        `This file is ${what}, not a ZIP. Unpack it and zip the mod's files again as a .zip (Deflate compression).`
      );
  // The end-of-central-directory record is in the last 22 + 65535 bytes (its comment can be up to 64 KB).
  const tailStart = Math.max(0, blob.size - 65557),
    tail = await at(tailStart, blob.size),
    tv = new DataView(tail.buffer);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (tv.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error('This file is not a ZIP archive.');
  let count = tv.getUint16(end + 10, true),
    dirSize = tv.getUint32(end + 12, true),
    dirOffset = tv.getUint32(end + 16, true);
  // ZIP64: a locator just before the end record points to the ZIP64 end record with the real counts.
  if (end >= 20 && tv.getUint32(end - 20, true) === 0x07064b50) {
    const off = Number(tv.getBigUint64(end - 12, true)),
      z = await at(off, off + 56),
      zv = new DataView(z.buffer);
    if (z.length < 56 || zv.getUint32(0, true) !== 0x06064b50) throw Error('The ZIP archive is damaged.');
    count = Number(zv.getBigUint64(32, true));
    dirSize = Number(zv.getBigUint64(40, true));
    dirOffset = Number(zv.getBigUint64(48, true));
  } else if (count === 0xffff || dirOffset === 0xffffffff) throw Error('The ZIP archive is damaged.');
  if (count > maxFiles)
    throw Error(
      `This ZIP has ${count.toLocaleString('en')} files; a mod can have at most ${maxFiles.toLocaleString('en')}.`
    );
  const dir = await at(dirOffset, dirOffset + dirSize),
    view = new DataView(dir.buffer),
    utf8 = new TextDecoder(),
    files = new Map();
  let p = 0,
    total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > dir.length || view.getUint32(p, true) !== 0x02014b50) throw Error('The ZIP archive is damaged.');
    const flags = view.getUint16(p + 8, true),
      method = view.getUint16(p + 10, true),
      crc = view.getUint32(p + 16, true),
      nameLength = view.getUint16(p + 28, true),
      extraLength = view.getUint16(p + 30, true),
      commentLength = view.getUint16(p + 32, true);
    let size = view.getUint32(p + 20, true),
      plain = view.getUint32(p + 24, true),
      local = view.getUint32(p + 42, true);
    const rawName = utf8.decode(dir.subarray(p + 46, p + 46 + nameLength));
    // ZIP64 sizes and offsets: 0xFFFFFFFF in the entry, the real value in its extra field 0x0001, in this order.
    if (size === 0xffffffff || plain === 0xffffffff || local === 0xffffffff)
      for (let x = p + 46 + nameLength, stop = x + extraLength; x + 4 <= stop;) {
        const id = view.getUint16(x, true),
          len = view.getUint16(x + 2, true);
        if (id === 1) {
          let y = x + 4;
          // Reads the next 8-byte value of the ZIP64 extra field.
          const next = () => {
            const v = Number(view.getBigUint64(y, true));
            y += 8;
            return v;
          };
          if (plain === 0xffffffff) plain = next();
          if (size === 0xffffffff) size = next();
          if (local === 0xffffffff) local = next();
          break;
        }
        x += 4 + len;
      }
    p += 46 + nameLength + extraLength + commentLength;
    if (/[\/\\]$/.test(rawName)) continue;
    if (flags & 1) throw Error('Encrypted ZIP archives are not supported.');
    const name = cleanPath(rawName);
    if (!name) throw Error('The mod contains an unsafe file path: ' + rawName);
    if (keep && !keep(name)) continue;
    if (JUNK.test(name)) continue;
    if (method !== 0 && method !== 8)
      throw Error(
        'Unsupported compression in ' +
          name +
          '. Save the ZIP with normal (Deflate) compression (in 7-Zip: Archive format "zip", Compression method "Deflate").'
      );
    total += plain;
    if (total > MAX_MOD_BYTES) throw Error(`This mod unpacks to more than ${SIZE_TEXT(MAX_MOD_BYTES)}.`);
    const lh = await at(local, local + 30),
      lv = new DataView(lh.buffer);
    if (lv.getUint32(0, true) !== 0x04034b50) throw Error('The ZIP archive is damaged.');
    const start = local + 30 + lv.getUint16(26, true) + lv.getUint16(28, true),
      packed = blob.slice(start, start + size);
    let data;
    if (TEXT.test(name) || /\.csv$/i.test(name)) {
      const raw = new Uint8Array(await packed.arrayBuffer());
      data = method === 0 ? raw : await pipe(raw, new DecompressionStream('deflate-raw'));
      if (data.length !== plain || crc32(data) !== crc) throw Error('The ZIP archive is damaged: ' + name);
    } else {
      const type = mimeOf(name);
      data =
        method === 0
          ? packed.slice(0, size, type)
          : new Blob([await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()], {
              type
            });
      if (data.size !== plain) throw Error('The ZIP archive is damaged: ' + name);
    }
    files.set(name, data);
  }
  return tidy(files);
}

// File types that are already compressed, so they are stored without deflating
const STORED = /\.(jpe?g|png|webp|gif|m4a|mp3|ogg|mp4|webm|zip|gz)$/i;
// entries: Map or object of path -> Uint8Array | string | Blob (stored as it is). Returns a Blob (application/zip).
// Builds a ZIP Blob. Names are written as UTF-8 (flag 0x800); small and already-compressed files are stored.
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
    const blob = value instanceof Blob,
      data = typeof value === 'string' ? encoder.encode(value) : value,
      crc = blob ? await crc32Blob(data) : crc32(data),
      plain = fileSize(data);
    let method = 0,
      packed = data;
    if (!blob && !STORED.test(name) && data.length > 64) {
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
    h.setUint32(18, fileSize(packed), true);
    h.setUint32(22, plain, true);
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
    c.setUint32(20, fileSize(packed), true);
    c.setUint32(24, plain, true);
    c.setUint16(28, nameBytes.length, true);
    c.setUint32(42, offset, true);
    entry.set(nameBytes, 46);
    parts.push(header, packed);
    central.push(entry);
    offset += header.length + fileSize(packed);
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
