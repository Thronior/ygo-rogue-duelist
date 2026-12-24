// Lookup table for the CRC-32 that every ZIP entry stores
// ZIP files for mods (docs/modding/DESIGN.md, 2026-12-01). Read and written with the browser's own
// (De)CompressionStream, so the game ships no archive library. Only what mods need: stored and deflated entries, no
// encryption; ZIP64 is read (big ZIPs, readZipBlob) but never written.
// Imported by mod-manager.js, mod-test.js, mod-updates.js, mod-folder.js and the Mod Maker (mod-maker/store.js,
// mod-maker/edopro.js).
//
// The ZIP layout used below (all numbers little-endian):
// - end record (22 bytes + comment, signature 0x06054b50 "PK\5\6"): +8 and +10 entry count, +12 size and +16 offset
//   of the central directory;
// - central directory entry (46 bytes + name + extra + comment, signature 0x02014b50 "PK\1\2"): +4 version made by,
//   +6 version needed, +8 flags (bit 0 = encrypted, 0x800 = UTF-8 name), +10 method (0 stored, 8 deflate), +12 time,
//   +14 date, +16 CRC-32, +20 packed size, +24 unpacked size, +28 name length, +30 extra length, +32 comment length,
//   +42 offset of the local header;
// - local header (30 bytes + name + extra, signature 0x04034b50 "PK\3\4"): +4 version, +6 flags, +8 method, +10 time,
//   +12 date, +14 CRC-32, +18 packed size, +22 unpacked size, +26 name length, +28 extra length; the data follows;
// - ZIP64: a 20-byte locator (signature 0x07064b50) just before the end record holds at +8 the offset of the ZIP64 end
//   record (signature 0x06064b50: +32 entry count, +40 directory size, +48 directory offset, 8 bytes each).
// ZIP record signatures ("PK" and two bytes, read as little-endian numbers) and fixed record sizes in bytes.
const LOCAL_HEADER_SIGNATURE = 0x04034b50; // "PK\3\4"
const DIRECTORY_ENTRY_SIGNATURE = 0x02014b50; // "PK\1\2"
const END_RECORD_SIGNATURE = 0x06054b50; // "PK\5\6"
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50; // "PK\6\7"
const ZIP64_END_SIGNATURE = 0x06064b50; // "PK\6\6"
const LOCAL_HEADER_SIZE = 30;
const DIRECTORY_ENTRY_SIZE = 46;
const END_RECORD_SIZE = 22;
const ZIP64_LOCATOR_SIZE = 20;
const ZIP64_END_SIZE = 56;
// The end record is in the last 22 + 65535 bytes: its comment can be up to 64 KB.
const END_RECORD_SEARCH_BYTES = 65557;
// A size or offset too big for the classic record; the real value is in the ZIP64 record or extra field.
const ZIP64_MARKER = 0xffffffff;
const ZIP64_COUNT_MARKER = 0xffff;
// Id of the extra field that holds an entry's ZIP64 sizes and offset
const ZIP64_EXTRA_FIELD_ID = 1;
// Compression methods: stored as it is, or Deflate
const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;
// Entry flags: bit 0 = encrypted, bit 11 = the name is UTF-8
const FLAG_ENCRYPTED = 1;
const FLAG_UTF8_NAME = 0x800;
// "Version needed to extract" and "made by" written for every entry: 2.0, enough for Deflate
const ZIP_VERSION = 20;
// Files up to this many bytes are stored without trying Deflate
const STORE_UP_TO_BYTES = 64;
// Blobs are read 4 MB (4194304 bytes) at a time
const READ_CHUNK_BYTES = 4194304;
// The CRC-32 polynomial (reversed form) that every ZIP entry's CRC uses
const CRC32_POLYNOMIAL = 0xedb88320;
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let byteValue = 0; byteValue < 256; byteValue++) {
    let crc = byteValue;
    for (let bit = 0; bit < 8; bit++)
      crc = crc & 1 ? CRC32_POLYNOMIAL ^ (crc >>> 1) : crc >>> 1;
    table[byteValue] = crc >>> 0;
  }
  return table;
})();
// A file name: UTF-8 when the entry says so (flag 0x800) or when its bytes are UTF-8; else the code page the tool that
// made the ZIP used. Windows' own "Send to ZIP" and older tools write names in an old code page without the flag, so "épée"
// came out as "�p�e" and the duelist's background was not found (Dragunfire's mod, Dec 14). Between CP437 (the ZIP
// standard) and Windows-1252, the one that gives more of the accented letters and apostrophes names use wins.
const CP437_HIGH =
  "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0";
const LETTERS = /[àâäçéèêëîïôöùûüÿœæáíóúñãõßÀÂÄÇÉÈÊËÎÏÔÖÙÛÜÑ’‘]/g; // letters and marks names really use
function zipName(bytes, flags, utf8) {
  if (flags & 0x800) return utf8.decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {}
  const cp437 = Array.from(bytes, (b) =>
    b < 128 ? String.fromCharCode(b) : CP437_HIGH[b - 128],
  ).join("");
  let ansi = "";
  try {
    ansi = new TextDecoder("windows-1252").decode(bytes);
  } catch {}
  const score = (t) => (t.match(LETTERS) || []).length;
  return ansi && score(ansi) > score(cp437) ? ansi : cp437;
}
// CRC-32 of the bytes, as an unsigned number; `previous` continues the CRC of earlier bytes.
export function crc32(bytes, previous = 0) {
  let crc = (previous ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++)
    crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
// A Blob's CRC, read 4 MB (4194304 bytes) at a time.
export async function crc32Blob(blob) {
  let crc = 0;
  for (let at = 0; at < blob.size; at += READ_CHUNK_BYTES)
    crc = crc32(
      new Uint8Array(await blob.slice(at, at + READ_CHUNK_BYTES).arrayBuffer()),
      crc,
    );
  return crc;
}
// Bytes written straight into the (De)CompressionStream (Dec 13): before, each file went through a new Blob and its
// stream, a round trip to the browser per file that made mods with thousands of files slow to install on Android.
const runThroughStream = async (bytes, stream) => {
  const writer = stream.writable.getWriter();
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
};
// SHA-256 of the files readZipBlob unpacked (Dec 13), so mod-format.js modHash does not read each one back from the
// browser's storage: with 11,000 pictures that was 11,000 more round trips.
const HASHES = new WeakMap();
export const knownHash = (value) =>
  value && typeof value === "object" ? HASHES.get(value) : undefined;
const hexOf = (buffer) =>
  Array.from(new Uint8Array(buffer), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
// A Blob read from its start to its end once, in order: skip(n) and read(n) (or read(n, each) for a large file, piece by
// piece). One pass is what every source reads fastest: a picked file on Android (a content:// document that may have to
// be read again from its start for every slice), the mods folder stream, a download.
function byteReader(blob) {
  const reader = blob.stream().getReader();
  let chunk = new Uint8Array(0),
    at = 0,
    pos = 0;
  const more = async () => {
    const { done, value } = await reader.read();
    if (done) throw Error("The ZIP archive is damaged.");
    chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
    at = 0;
  };
  return {
    get pos() {
      return pos;
    },
    async skip(n) {
      while (n > 0) {
        if (at >= chunk.length) await more();
        const k = Math.min(n, chunk.length - at);
        at += k;
        pos += k;
        n -= k;
      }
    },
    async read(n, each = null) {
      const out = each ? null : new Uint8Array(n);
      let o = 0;
      while (o < n) {
        if (at >= chunk.length) await more();
        const k = Math.min(n - o, chunk.length - at),
          piece = chunk.subarray(at, at + k);
        if (each) await each(piece);
        else out.set(piece, o);
        o += k;
        at += k;
        pos += k;
      }
      return out;
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  };
}
// Large mods (user, 2026-12-11: "make it possible for the mod loader to load larger files too ... even something as
// expansive as the TCG expansion", ~600 MB and 12,700 files): up to 2 GB and 60,000 files. A ZIP picked or downloaded
// as a Blob over 32 MB is read in slices (readZipBlob): its pictures, sounds and other non-text files stay Blobs, which
// IndexedDB keeps on disk, so neither installing nor starting the game holds the mod in memory.
export const MAX_MOD_BYTES = 2 * 1024 * 1024 * 1024,
  MAX_MOD_FILES = 60000,
  BIG_ZIP = 32 * 1024 * 1024;
// WebKit (the Linux app's WebKitGTK, Safari, every iPhone browser) stores a slice of a picked file in IndexedDB by
// copying the whole file: installing a 600 MB mod with 12,000 pictures wrote a ZIP-sized "Blob-…" temp file per picture
// and filled 50 GB in a minute (AgetianMaywind on Discord, Dec 12, Linux app 0.2.59). There the stored files are copied
// out of the ZIP into their own Blobs; Chromium (Android, Windows, Chrome, Edge) keeps the slices, which it stores right.
export const slicesCopyWholeFile = (ua) =>
  /AppleWebKit/.test(ua) && !/(Chrome|Chromium)\//.test(ua);
const SLICES_COPY_WHOLE_FILE = slicesCopyWholeFile(
  String(globalThis.navigator?.userAgent || ""),
);
// Bytes as "x MB" or "x.x GB" for error messages (1073741824 bytes = 1 GB, 1048576 = 1 MB).
const sizeText = (bytes) =>
  bytes >= 1073741824
    ? `${(bytes / 1073741824).toFixed(1)} GB`
    : `${Math.round(bytes / 1048576)} MB`;
const MIME_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
};
// A file's MIME type from its extension.
export const mimeOf = (path) =>
  MIME_TYPES[String(path).split(".").pop().toLowerCase()] ||
  "application/octet-stream";
// A mod file's size, whether bytes or a Blob.
export const fileSize = (value) =>
  value == null
    ? 0
    : typeof value.size === "number" && !(value instanceof Uint8Array)
      ? value.size
      : value.length;

// Normalises a ZIP entry name to a path inside a mod: forward slashes, no leading slash, no "." parts. Returns null for
// a path that tries to leave the mod folder ("..") or has characters Windows forbids (drive letters included).
export function cleanPath(name) {
  const parts = String(name)
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== ".");
  if (
    !parts.length ||
    parts.some((part) => part === ".." || /[:*?"<>|\u0000-\u001f]/.test(part))
  )
    return null;
  return parts.join("/");
}

// Hand-made ZIPs are tidied so they install as they are (user 2026-12-09: "for the player it will be press and play"):
// - a ZIP made by zipping the mod's folder, even inside more folders, is read from the folder that holds mod.json;
// - what macOS, Windows and Linux add on their own (__MACOSX/, .DS_Store, ._ files, Thumbs.db, desktop.ini) is left out;
// - Mod.json, MOD.JSON and mod.json.txt (Windows hides the .txt Notepad adds) count as mod.json;
// - text files saved as UTF-16 ("Unicode" in Notepad) or with a UTF-8 BOM are turned into plain UTF-8.
const JUNK_FILE =
    /(^|\/)(__MACOSX\/|\.DS_Store$|\._[^/]*$|Thumbs\.db$|desktop\.ini$|\.git\/)/i,
  TEXT_FILE = /\.(json|ydk|lua|js|mjs|py|css|md|txt)$/i;
// Starting bytes of archives players mistake for a ZIP, to give a clear error
const NOT_ZIP = [
  [[0x52, 0x61, 0x72, 0x21], "a RAR archive"],
  [[0x37, 0x7a, 0xbc, 0xaf], "a 7z archive"],
  [[0x1f, 0x8b], "a .gz/.tar.gz archive"],
];
// Turns UTF-8 with a BOM (EF BB BF), or UTF-16 text (BOM FF FE or FE FF), into plain UTF-8 bytes
function plainText(data) {
  if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf)
    return data.slice(3);
  const littleEndian = data[0] === 0xff && data[1] === 0xfe,
    bigEndian = data[0] === 0xfe && data[1] === 0xff;
  if (!littleEndian && !bigEndian) return data;
  return new TextEncoder().encode(
    new TextDecoder(littleEndian ? "utf-16le" : "utf-16be").decode(
      data.subarray(2),
    ),
  );
}
// Cleans a hand-made ZIP as described above and returns the file map: removes junk files, finds mod.json inside a folder, fixes text encodings.
function tidy(files) {
  for (const path of [...files.keys()])
    if (JUNK_FILE.test(path)) files.delete(path);
  // The folder holding a mod.json (or mod.json.txt) for this path, or null when the file is not one.
  const modJsonFolder = (path) => {
    const name = path.split("/").pop(),
      folder = path.slice(0, path.length - name.length);
    return /^mod\.json(\.txt)?$/i.test(name) ? folder : null;
  };
  if (!files.has("mod.json")) {
    // The shallowest folder holding mod.json; every file must be inside it.
    const folders = [...files.keys()]
      .map(modJsonFolder)
      .filter((folder) => folder !== null)
      .sort((a, b) => a.split("/").length - b.split("/").length);
    const root = folders[0];
    if (
      root !== undefined &&
      folders.filter(
        (folder) => folder.split("/").length === root.split("/").length,
      ).length === 1 &&
      [...files.keys()].every((path) => path.startsWith(root))
    ) {
      const moved = new Map();
      for (const [path, data] of files) {
        const relativePath = path.slice(root.length);
        moved.set(
          modJsonFolder(relativePath) === "" ? "mod.json" : relativePath,
          data,
        );
      }
      files = moved;
    }
  }
  for (const [path, data] of files)
    if (TEXT_FILE.test(path)) files.set(path, plainText(data));
  return files;
}
// options (the Mod Maker's card import, Dec 10): maxFiles, and keep(name) to skip files it has no use for.
// onProgress(done, total) is told every 100 files (BabblesBaffoon on Discord, Dec 12: a large mod read for a minute
// with nothing on screen, "the window closes and nothing happens"); the Mods window shows it. It counts the mod's files
// only (Dec 13): folders and left-out files counted too, so an 11,000-file mod's counter ran to 19,000 and jumped there.
export async function readZip(
  input,
  {
    maxFiles = MAX_MOD_FILES,
    keep = null,
    blobs,
    onProgress = null,
    copySlices,
  } = {},
) {
  if (input instanceof Blob && (blobs ?? input.size > BIG_ZIP))
    return readZipBlob(input, { maxFiles, keep, onProgress, copySlices });
  const bytes =
    input instanceof Uint8Array
      ? input
      : new Uint8Array(
          input instanceof Blob ? await input.arrayBuffer() : input,
        );
  if (bytes.length > MAX_MOD_BYTES)
    throw Error(`This mod is larger than ${sizeText(MAX_MOD_BYTES)}.`);
  for (const [magic, what] of NOT_ZIP)
    if (magic.every((byte, i) => bytes[i] === byte))
      throw Error(
        `This file is ${what}, not a ZIP. Unpack it and zip the mod's files again as a .zip (Deflate compression).`,
      );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end record is in the last 22 + 65535 bytes (its comment can be up to 64 KB).
  let endRecord = -1;
  for (
    let i = bytes.length - END_RECORD_SIZE;
    i >= Math.max(0, bytes.length - END_RECORD_SEARCH_BYTES);
    i--
  )
    if (view.getUint32(i, true) === END_RECORD_SIGNATURE) {
      endRecord = i;
      break;
    }
  if (endRecord < 0) throw Error("This file is not a ZIP archive.");
  const entryCount = view.getUint16(endRecord + 10, true),
    directoryOffset = view.getUint32(endRecord + 16, true);
  const utf8 = new TextDecoder(),
    files = new Map();
  let entryOffset = directoryOffset,
    unpackedTotal = 0;
  // Too many files: say how many, and whether it is a mod for this loader at all (Shanel1997 on Discord, Dec 10: an old
  // community card pack, made before the loader, only said "too many files").
  if (entryCount > maxFiles) {
    let scanOffset = directoryOffset,
      hasMod = false;
    for (
      let n = 0;
      n < entryCount &&
      scanOffset + DIRECTORY_ENTRY_SIZE <= bytes.length &&
      view.getUint32(scanOffset, true) === DIRECTORY_ENTRY_SIGNATURE;
      n++
    ) {
      const nameLength = view.getUint16(scanOffset + 28, true);
      if (
        utf8.decode(
          bytes.subarray(
            scanOffset + DIRECTORY_ENTRY_SIZE,
            scanOffset + DIRECTORY_ENTRY_SIZE + nameLength,
          ),
        ) === "mod.json"
      ) {
        hasMod = true;
        break;
      }
      scanOffset +=
        DIRECTORY_ENTRY_SIZE +
        nameLength +
        view.getUint16(scanOffset + 30, true) +
        view.getUint16(scanOffset + 32, true);
    }
    const tooMany = `This ZIP has ${entryCount.toLocaleString("en")} files; a mod can have at most ${maxFiles.toLocaleString("en")}.`;
    throw Error(
      hasMod
        ? tooMany
        : `${tooMany} It has no mod.json either, so it is not a mod for this game's mod loader (packs made for other tools or older versions of the game are not). Make a mod with the Mod Maker, or see the modding guide.`,
    );
  }
  const entries = [];
  for (let n = 0; n < entryCount; n++) {
    if (view.getUint32(entryOffset, true) !== DIRECTORY_ENTRY_SIGNATURE)
      throw Error("The ZIP archive is damaged.");
    const flags = view.getUint16(entryOffset + 8, true),
      method = view.getUint16(entryOffset + 10, true),
      crc = view.getUint32(entryOffset + 16, true),
      packedSize = view.getUint32(entryOffset + 20, true),
      unpackedSize = view.getUint32(entryOffset + 24, true),
      nameLength = view.getUint16(entryOffset + 28, true),
      extraLength = view.getUint16(entryOffset + 30, true),
      commentLength = view.getUint16(entryOffset + 32, true),
      localHeader = view.getUint32(entryOffset + 42, true);
    const rawName = zipName(
      bytes.subarray(
        entryOffset + DIRECTORY_ENTRY_SIZE,
        entryOffset + DIRECTORY_ENTRY_SIZE + nameLength,
      ),
      flags,
      utf8,
    );
    entryOffset +=
      DIRECTORY_ENTRY_SIZE + nameLength + extraLength + commentLength;
    if (/[\/\\]$/.test(rawName)) continue;
    if (flags & FLAG_ENCRYPTED)
      throw Error("Encrypted ZIP archives are not supported.");
    const name = cleanPath(rawName);
    if (!name) throw Error("The mod contains an unsafe file path: " + rawName);
    if (keep && !keep(name)) continue;
    entries.push({
      name,
      method,
      crc,
      size: packedSize,
      plain: unpackedSize,
      local: localHeader,
    });
  }
  for (const [
    n,
    {
      name,
      method,
      crc,
      size: packedSize,
      plain: unpackedSize,
      local: localHeader,
    },
  ] of entries.entries()) {
    if (onProgress && n % 100 === 0) onProgress(n, entries.length);
    if (view.getUint32(localHeader, true) !== LOCAL_HEADER_SIGNATURE)
      throw Error("The ZIP archive is damaged.");
    const dataStart =
        localHeader +
        LOCAL_HEADER_SIZE +
        view.getUint16(localHeader + 26, true) +
        view.getUint16(localHeader + 28, true),
      packed = bytes.subarray(dataStart, dataStart + packedSize);
    unpackedTotal += unpackedSize;
    if (unpackedTotal > MAX_MOD_BYTES)
      throw Error(`This mod unpacks to more than ${sizeText(MAX_MOD_BYTES)}.`);
    let data;
    if (method === METHOD_STORED) data = packed.slice();
    else if (method === METHOD_DEFLATE)
      data = await runThroughStream(
        packed,
        new DecompressionStream("deflate-raw"),
      );
    else
      throw Error(
        "Unsupported compression in " +
          name +
          '. Save the ZIP with normal (Deflate) compression (in 7-Zip: Archive format "zip", Compression method "Deflate").',
      );
    if (data.length !== unpackedSize || crc32(data) !== crc)
      throw Error("The ZIP archive is damaged: " + name);
    files.set(name, data);
  }
  onProgress?.(entries.length, entries.length);
  return tidy(files);
}

// A big ZIP (Dec 13): the end record and the file list, then the files in the order they lie in the ZIP, read in one
// pass from its start to its end (byteReader). Before, each file took its own reads (its header, its data, then its
// hash), which on Android read a picked ZIP from its start again each time: an 11,000-file mod took 2 to 6 hours to
// install, and the same files packed in 19 ZIPs inside one installed in seconds (Discord, Dec 13). Text files (JSON,
// Lua, code, ...) are unpacked into bytes as usual; every other file becomes a Blob, checked by size. Files up to
// 4 MB are unpacked from the bytes read and hashed on the way (knownHash); a larger one is a slice of the ZIP when
// stored (copied out on WebKit, slicesCopyWholeFile) or unpacked as a stream when deflated. ZIP64 archives (what ZIP
// tools write past 65,535 files or 4 GB, and some always) are read too.
const SMALL_FILE = 4 * 1048576;
async function readZipBlob(
  blob,
  { maxFiles, keep, onProgress, copySlices = SLICES_COPY_WHOLE_FILE },
) {
  if (blob.size > MAX_MOD_BYTES)
    throw Error(`This mod is larger than ${sizeText(MAX_MOD_BYTES)}.`);
  // Bytes from..to of the ZIP Blob, read without loading the whole file.
  const readBytes = async (from, to) =>
    new Uint8Array(await blob.slice(from, to).arrayBuffer());
  const head = await readBytes(0, 4);
  for (const [magic, what] of NOT_ZIP)
    if (magic.every((byte, i) => head[i] === byte))
      throw Error(
        `This file is ${what}, not a ZIP. Unpack it and zip the mod's files again as a .zip (Deflate compression).`,
      );
  // The end-of-central-directory record is in the last 22 + 65535 bytes (its comment can be up to 64 KB).
  const tailStart = Math.max(0, blob.size - END_RECORD_SEARCH_BYTES),
    tail = await readBytes(tailStart, blob.size),
    tailView = new DataView(tail.buffer);
  let endRecord = -1;
  for (let i = tail.length - END_RECORD_SIZE; i >= 0; i--)
    if (tailView.getUint32(i, true) === END_RECORD_SIGNATURE) {
      endRecord = i;
      break;
    }
  if (endRecord < 0) throw Error("This file is not a ZIP archive.");
  let entryCount = tailView.getUint16(endRecord + 10, true),
    directorySize = tailView.getUint32(endRecord + 12, true),
    directoryOffset = tailView.getUint32(endRecord + 16, true);
  // ZIP64: a locator just before the end record points to the ZIP64 end record with the real counts.
  if (
    endRecord >= ZIP64_LOCATOR_SIZE &&
    tailView.getUint32(endRecord - ZIP64_LOCATOR_SIZE, true) ===
      ZIP64_LOCATOR_SIGNATURE
  ) {
    const zip64EndOffset = Number(tailView.getBigUint64(endRecord - 12, true)),
      zip64End = await readBytes(zip64EndOffset, zip64EndOffset + 56),
      zip64View = new DataView(zip64End.buffer);
    if (
      zip64End.length < ZIP64_END_SIZE ||
      zip64View.getUint32(0, true) !== ZIP64_END_SIGNATURE
    )
      throw Error("The ZIP archive is damaged.");
    entryCount = Number(zip64View.getBigUint64(32, true));
    directorySize = Number(zip64View.getBigUint64(40, true));
    directoryOffset = Number(zip64View.getBigUint64(48, true));
  } else if (
    entryCount === ZIP64_COUNT_MARKER ||
    directoryOffset === ZIP64_MARKER
  )
    throw Error("The ZIP archive is damaged.");
  if (entryCount > maxFiles)
    throw Error(
      `This ZIP has ${entryCount.toLocaleString("en")} files; a mod can have at most ${maxFiles.toLocaleString("en")}.`,
    );
  const directory = await readBytes(
      directoryOffset,
      directoryOffset + directorySize,
    ),
    view = new DataView(directory.buffer),
    utf8 = new TextDecoder(),
    entries = [];
  let entryOffset = 0,
    unpackedTotal = 0;
  for (let n = 0; n < entryCount; n++) {
    if (
      entryOffset + DIRECTORY_ENTRY_SIZE > directory.length ||
      view.getUint32(entryOffset, true) !== DIRECTORY_ENTRY_SIGNATURE
    )
      throw Error("The ZIP archive is damaged.");
    const flags = view.getUint16(entryOffset + 8, true),
      method = view.getUint16(entryOffset + 10, true),
      crc = view.getUint32(entryOffset + 16, true),
      nameLength = view.getUint16(entryOffset + 28, true),
      extraLength = view.getUint16(entryOffset + 30, true),
      commentLength = view.getUint16(entryOffset + 32, true);
    let packedSize = view.getUint32(entryOffset + 20, true),
      unpackedSize = view.getUint32(entryOffset + 24, true),
      localHeader = view.getUint32(entryOffset + 42, true);
    const rawName = zipName(
      directory.subarray(
        entryOffset + DIRECTORY_ENTRY_SIZE,
        entryOffset + DIRECTORY_ENTRY_SIZE + nameLength,
      ),
      flags,
      utf8,
    );
    // ZIP64 sizes and offsets: 0xFFFFFFFF in the entry, the real value in its extra field 0x0001, in this order.
    if (
      packedSize === ZIP64_MARKER ||
      unpackedSize === ZIP64_MARKER ||
      localHeader === ZIP64_MARKER
    )
      for (
        let fieldOffset = entryOffset + DIRECTORY_ENTRY_SIZE + nameLength,
          fieldsEnd = fieldOffset + extraLength;
        fieldOffset + 4 <= fieldsEnd;
      ) {
        const fieldId = view.getUint16(fieldOffset, true),
          fieldLength = view.getUint16(fieldOffset + 2, true);
        if (fieldId === ZIP64_EXTRA_FIELD_ID) {
          let valueOffset = fieldOffset + 4;
          // Reads the next 8-byte value of the ZIP64 extra field.
          const nextValue = () => {
            const value = Number(view.getBigUint64(valueOffset, true));
            valueOffset += 8;
            return value;
          };
          if (unpackedSize === ZIP64_MARKER) unpackedSize = nextValue();
          if (packedSize === ZIP64_MARKER) packedSize = nextValue();
          if (localHeader === ZIP64_MARKER) localHeader = nextValue();
          break;
        }
        fieldOffset += 4 + fieldLength;
      }
    entryOffset +=
      DIRECTORY_ENTRY_SIZE + nameLength + extraLength + commentLength;
    if (/[\/\\]$/.test(rawName)) continue;
    if (flags & FLAG_ENCRYPTED)
      throw Error("Encrypted ZIP archives are not supported.");
    const name = cleanPath(rawName);
    if (!name) throw Error("The mod contains an unsafe file path: " + rawName);
    if (keep && !keep(name)) continue;
    if (JUNK_FILE.test(name)) continue;
    if (method !== METHOD_STORED && method !== METHOD_DEFLATE)
      throw Error(
        "Unsupported compression in " +
          name +
          '. Save the ZIP with normal (Deflate) compression (in 7-Zip: Archive format "zip", Compression method "Deflate").',
      );
    unpackedTotal += unpackedSize;
    if (unpackedTotal > MAX_MOD_BYTES)
      throw Error(`This mod unpacks to more than ${sizeText(MAX_MOD_BYTES)}.`);
    entries.push({
      n: entries.length,
      name,
      method,
      crc,
      size: packedSize,
      plain: unpackedSize,
      local: localHeader,
    });
  }
  // In the ZIP's own order; the file list's order decides which of two files with the same name is kept, as before.
  const order = [...entries].sort((a, b) => a.local - b.local),
    found = new Array(entries.length),
    hashing = [];
  const damaged = (name) => Error("The ZIP archive is damaged: " + name);
  // One file the single pass has gone past (two list entries pointing at the same data): read on its own.
  const readAlone = async (e) => {
    const localHeaderBytes = await readBytes(e.local, e.local + 30),
      lv = new DataView(localHeaderBytes.buffer);
    if (localHeaderBytes.length < 30 || lv.getUint32(0, true) !== 0x04034b50)
      throw Error("The ZIP archive is damaged.");
    const start =
        e.local + 30 + lv.getUint16(26, true) + lv.getUint16(28, true),
      packed = new Uint8Array(
        await blob.slice(start, start + e.size).arrayBuffer(),
      );
    return e.method === 0
      ? packed
      : runThroughStream(packed, new DecompressionStream("deflate-raw"));
  };
  const reader = byteReader(blob);
  let done = 0;
  try {
    for (const e of order) {
      if (onProgress && done % 100 === 0) onProgress(done, entries.length);
      const text = TEXT_FILE.test(e.name) || /\.csv$/i.test(e.name),
        type = mimeOf(e.name);
      let data;
      if (e.local < reader.pos) {
        const raw = await readAlone(e);
        if (raw.length !== e.plain || (text && crc32(raw) !== e.crc))
          throw damaged(e.name);
        data = text ? raw : new Blob([raw], { type });
      } else {
        await reader.skip(e.local - reader.pos);
        const localHeaderBytes = await reader.read(30),
          localView = new DataView(localHeaderBytes.buffer);
        if (localView.getUint32(0, true) !== LOCAL_HEADER_SIGNATURE)
          throw Error("The ZIP archive is damaged.");
        await reader.skip(
          localView.getUint16(26, true) + localView.getUint16(28, true),
        );
        if (text || Math.max(e.size, e.plain) <= SMALL_FILE) {
          const packed = await reader.read(e.size),
            raw =
              e.method === 0
                ? packed
                : await runThroughStream(
                    packed,
                    new DecompressionStream("deflate-raw"),
                  );
          if (raw.length !== e.plain || (text && crc32(raw) !== e.crc))
            throw damaged(e.name);
          if (text) data = raw;
          else {
            const file = (data = new Blob([raw], { type }));
            hashing.push(
              crypto.subtle.digest("SHA-256", raw).then(
                (h) => {
                  HASHES.set(file, hexOf(h));
                },
                () => {},
              ),
            );
          }
        } else if (e.method === 0 && !copySlices) {
          data = blob.slice(reader.pos, reader.pos + e.size, type);
          await reader.skip(e.size);
        } else if (e.method === 0) {
          const parts = [];
          await reader.read(e.size, (piece) => {
            parts.push(piece.slice());
          });
          data = new Blob(parts, { type });
        } else {
          const inflate = new DecompressionStream("deflate-raw"),
            writer = inflate.writable.getWriter(),
            out = new Response(inflate.readable).blob();
          out.catch(() => {});
          try {
            await reader.read(e.size, (piece) => writer.write(piece));
            await writer.close();
          } catch {
            writer.abort().catch(() => {});
            throw damaged(e.name);
          }
          const unpacked = await out.catch(() => {
            throw damaged(e.name);
          });
          data =
            unpacked.type === type
              ? unpacked
              : unpacked.slice(0, unpacked.size, type);
        }
        if (!text && data.size !== e.plain) throw damaged(e.name);
      }
      found[e.n] = data;
      done++;
      if (hashing.length >= 64) await Promise.all(hashing.splice(0));
    }
    await Promise.all(hashing);
  } finally {
    reader.cancel();
  }
  const files = new Map();
  for (const e of entries) files.set(e.name, found[e.n]);
  onProgress?.(entries.length, entries.length);
  return tidy(files);
}

const STORED_FILE = /\.(jpe?g|png|webp|gif|m4a|mp3|ogg|mp4|webm|zip|gz)$/i;
// Builds a ZIP Blob (application/zip) from entries: a Map or object of path -> Uint8Array | string | Blob (a Blob is
// stored as it is). Names are written as UTF-8 (flag 0x800); files of 64 bytes or less, already-compressed files and
// files that deflate no smaller are stored.
export async function writeZip(entries) {
  const entryList =
      entries instanceof Map ? [...entries] : Object.entries(entries),
    encoder = new TextEncoder(),
    parts = [],
    central = [];
  let offset = 0;
  // MS-DOS time and date: hours << 11 | minutes << 5 | seconds / 2, and (year - 1980) << 9 | month << 5 | day.
  const now = new Date(),
    time =
      (now.getHours() << 11) |
      (now.getMinutes() << 5) |
      (now.getSeconds() >> 1),
    date =
      ((now.getFullYear() - 1980) << 9) |
      ((now.getMonth() + 1) << 5) |
      now.getDate();
  for (const [rawName, value] of entryList) {
    const name = cleanPath(rawName);
    if (!name) throw Error("Unsafe file path: " + rawName);
    const isBlob = value instanceof Blob,
      data = typeof value === "string" ? encoder.encode(value) : value,
      crc = isBlob ? await crc32Blob(data) : crc32(data),
      unpackedSize = fileSize(data);
    let method = METHOD_STORED,
      packed = data;
    if (!isBlob && !STORED_FILE.test(name) && data.length > STORE_UP_TO_BYTES) {
      const deflated = await runThroughStream(
        data,
        new CompressionStream("deflate-raw"),
      );
      if (deflated.length < data.length) {
        method = METHOD_DEFLATE;
        packed = deflated;
      }
    }
    // The local header, then the central directory entry (layout at the top of the file); version 2.0 = 20.
    const nameBytes = encoder.encode(name),
      header = new Uint8Array(LOCAL_HEADER_SIZE + nameBytes.length),
      headerView = new DataView(header.buffer);
    headerView.setUint32(0, LOCAL_HEADER_SIGNATURE, true);
    headerView.setUint16(4, ZIP_VERSION, true);
    headerView.setUint16(6, FLAG_UTF8_NAME, true);
    headerView.setUint16(8, method, true);
    headerView.setUint16(10, time, true);
    headerView.setUint16(12, date, true);
    headerView.setUint32(14, crc, true);
    headerView.setUint32(18, fileSize(packed), true);
    headerView.setUint32(22, unpackedSize, true);
    headerView.setUint16(26, nameBytes.length, true);
    header.set(nameBytes, LOCAL_HEADER_SIZE);
    const entry = new Uint8Array(DIRECTORY_ENTRY_SIZE + nameBytes.length),
      entryView = new DataView(entry.buffer);
    entryView.setUint32(0, DIRECTORY_ENTRY_SIGNATURE, true);
    entryView.setUint16(4, ZIP_VERSION, true);
    entryView.setUint16(6, ZIP_VERSION, true);
    entryView.setUint16(8, FLAG_UTF8_NAME, true);
    entryView.setUint16(10, method, true);
    entryView.setUint16(12, time, true);
    entryView.setUint16(14, date, true);
    entryView.setUint32(16, crc, true);
    entryView.setUint32(20, fileSize(packed), true);
    entryView.setUint32(24, unpackedSize, true);
    entryView.setUint16(28, nameBytes.length, true);
    entryView.setUint32(42, offset, true);
    entry.set(nameBytes, DIRECTORY_ENTRY_SIZE);
    parts.push(header, packed);
    central.push(entry);
    offset += header.length + fileSize(packed);
  }
  const directorySize = central.reduce((sum, entry) => sum + entry.length, 0),
    endRecord = new Uint8Array(END_RECORD_SIZE),
    endView = new DataView(endRecord.buffer);
  endView.setUint32(0, END_RECORD_SIGNATURE, true);
  endView.setUint16(8, central.length, true);
  endView.setUint16(10, central.length, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);
  return new Blob([...parts, ...central, endRecord], {
    type: "application/zip",
  });
}
