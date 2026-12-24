// Mod format (docs/modding/DESIGN.md, 2026-12-01): the manifest, code detection and the one merge rule every mod JSON
// file uses. Pure functions: the loader, the Mod Manager and tests share them.
// Imported by mod-loader.js, mod-manager.js, mod-merge.js and the other mod-*.js modules, the Mod Maker
// (mod-maker/store.js) and its tests.
import { cleanOptions, cleanVariables } from "./mod-options.js";
import { knownHash } from "./mod-zip.js";
// Mod format version this game reads; a mod.json with a higher "format" is refused.
// A Blob up to 16 MB (16777216 bytes) is hashed in one piece; a bigger one is read 4 MB (4194304 bytes) at a time.
const WHOLE_HASH_MAX_BYTES = 16777216;
const HASH_CHUNK_BYTES = 4194304;
export const FORMAT = 1;
const MOD_ID = /^[a-z0-9][a-z0-9_-]{1,39}$/;
// Any of these is code that runs with the game's own rights, so the player is asked to trust the mod first.
export const CODE_FILE = /\.(js|mjs|py|lua)$/i;
// Bytes as UTF-8 text.
const utf8Text = (bytes) => new TextDecoder().decode(bytes);
// A mod file is bytes (Uint8Array) or, in a large mod, a Blob kept on disk (mod-zip.js readZipBlob).
const isBlob = (value) => typeof Blob !== "undefined" && value instanceof Blob;
// A mod file's size in bytes, whether bytes or a Blob.
export const fileSize = (value) =>
  value == null ? 0 : isBlob(value) ? value.size : value.length;
// Parses a JSON file from the mod's file map (Map path -> bytes). Undefined when missing; throws a readable error when invalid.
// A leading BOM is removed.
export const readJSON = (files, path) => {
  const bytes = files.get(path);
  if (!bytes) return undefined;
  try {
    return JSON.parse(utf8Text(bytes).replace(/^﻿/, ""));
  } catch (error) {
    throw Error(path + " is not valid JSON: " + error.message);
  }
};

// Validates mod.json and returns a cleaned copy (text cut to sane lengths, only known fields); throws a message for the player when it is unusable.
// requires: mods that must be on; loadAfter: mods that must load before this one (see loadOrder).
export function checkManifest(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest))
    throw Error("mod.json is missing or not a JSON object.");
  if (manifest.format !== undefined && manifest.format > FORMAT)
    throw Error("This mod needs a newer version of the game.");
  if (!MOD_ID.test(String(manifest.id || "")))
    throw Error(
      'mod.json needs an "id" of 2-40 lowercase letters, digits, "-" or "_".',
    );
  if (typeof manifest.name !== "string" || !manifest.name.trim())
    throw Error('mod.json needs a "name".');
  const clean = {
    format: FORMAT,
    id: String(manifest.id),
    name: manifest.name.trim().slice(0, 60),
    version: String(manifest.version || "1.0.0").slice(0, 20),
    author: String(manifest.author || "").slice(0, 60),
    description: String(manifest.description || "").slice(0, 600),
    game: String(manifest.game || "").slice(0, 20),
    separateSave: manifest.separateSave === true,
    requires: [],
    loadAfter: [],
    icon: typeof manifest.icon === "string" ? manifest.icon : "",
  };
  for (const key of ["requires", "loadAfter"])
    clean[key] = (Array.isArray(manifest[key]) ? manifest[key] : [])
      .filter((id) => MOD_ID.test(String(id)))
      .slice(0, 50);
  // Options the player sets in the Mod Manager (mod-options.js, 2026-12-09).
  const options = cleanOptions(manifest.options);
  if (options.length) clean.options = options;
  // Variables (mod-options.js cleanVariables, Dec 11).
  const variables = cleanVariables(manifest.variables);
  if (variables.length) clean.variables = variables;
  // Updates and patch notes (mod-updates.js, 2026-12-09): "updateUrl" is an https address of the mod's update file;
  // "changelog" is [{version, date, notes: [...]}].
  if (
    typeof manifest.updateUrl === "string" &&
    /^https:\/\/\S{3,500}$/.test(manifest.updateUrl.trim())
  )
    clean.updateUrl = manifest.updateUrl.trim();
  if (Array.isArray(manifest.changelog))
    clean.changelog = manifest.changelog
      .filter(
        (release) =>
          release && typeof release === "object" && release.version != null,
      )
      .slice(0, 50)
      .map((release) => ({
        version: String(release.version).slice(0, 20),
        date: String(release.date || "").slice(0, 20),
        notes: (Array.isArray(release.notes)
          ? release.notes
          : release.notes != null
            ? [release.notes]
            : []
        )
          .map((note) => String(note).slice(0, 300))
          .slice(0, 40),
      }));
  return clean;
}

// Picture types the Mod Manager accepts for a mod icon, at most ICON_MAX_BYTES (1 MB).
const ICON_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};
export const ICON_MAX_BYTES = 1048576;
// The mod's icon (mod.json "icon": a picture in the mod, e.g. "icon.png"), shown on the left of the mod in the Mod
// Manager. Returns a Blob, or null when there is none or it is too large.
export function modIcon(files, manifest) {
  const path = String(manifest?.icon || "").replace(/^\.?\//, ""),
    type = ICON_TYPES[path.split(".").pop().toLowerCase()],
    bytes = type && files.get(path);
  return bytes && fileSize(bytes) <= ICON_MAX_BYTES
    ? new Blob([bytes], { type })
    : null;
}

// Reads a mod's files and returns {manifest, code: [code file paths], hash, size}; throws when mod.json or any .json file is broken.
export async function inspectMod(files) {
  if (!files.has("mod.json"))
    throw Error(
      "This ZIP has no mod.json. Put mod.json next to the other files of the mod (not in a folder of its own) and zip them again.",
    );
  const manifest = checkManifest(readJSON(files, "mod.json"));
  for (const [path] of files) if (path.endsWith(".json")) readJSON(files, path);
  const code = [...files.keys()].filter((path) => CODE_FILE.test(path)).sort();
  const size = [...files.values()].reduce(
    (sum, data) => sum + fileSize(data),
    0,
  );
  return { manifest, code, hash: await modHash(files), size };
}

// The bytes of an ArrayBuffer as lowercase hex
const hex = (buffer) =>
  Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
// SHA-256 over every file path and its SHA-256, sorted by path: changes whenever any file changes. Used to recognise a changed mod.
export async function modHash(files) {
  const rows = [];
  for (const path of [...files.keys()].sort())
    rows.push(path + ":" + (await sha256Hex(files.get(path))));
  return hex(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rows.join("\n")),
    ),
  );
}

// SHA-256 of bytes or a Blob, as hex. A Blob over 16 MB is read 4 MB at a time through sha256Stream, so a large mod or
// download is never held in memory whole.
export async function sha256Hex(value) {
  // Hashed while its ZIP was read (mod-zip.js knownHash, Dec 13): not read back from storage.
  const known = knownHash(value);
  if (known) return known;
  if (!isBlob(value)) return hex(await crypto.subtle.digest("SHA-256", value));
  if (value.size <= WHOLE_HASH_MAX_BYTES)
    return hex(
      await crypto.subtle.digest("SHA-256", await value.arrayBuffer()),
    );
  const hasher = sha256Stream();
  for (let at = 0; at < value.size; at += HASH_CHUNK_BYTES)
    hasher.update(
      new Uint8Array(
        await value.slice(at, at + HASH_CHUNK_BYTES).arrayBuffer(),
      ),
    );
  return hasher.hex();
}
// SHA-256 fed piece by piece (crypto.subtle has no streaming form). FIPS 180-4.
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
// Plain SHA-256 fed in pieces: update(bytes) any number of times, then hex(). For Blobs too large to hash at once.
export function sha256Stream() {
  // The hash state H (its 8 starting words), the message schedule W, and the bytes of a block not yet full.
  const state = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
      0x1f83d9ab, 0x5be0cd19,
    ]),
    schedule = new Uint32Array(64),
    pending = new Uint8Array(64);
  let pendingLength = 0,
    totalBytes = 0;
  // Compresses one 64-byte block at `offset` into the state (the standard SHA-256 round; a..h and t1, t2 are the
  // standard's names).
  const compressBlock = (data, offset) => {
    for (let i = 0; i < 16; i++)
      schedule[i] =
        (data[offset + i * 4] << 24) |
        (data[offset + i * 4 + 1] << 16) |
        (data[offset + i * 4 + 2] << 8) |
        data[offset + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const w15 = schedule[i - 15],
        w2 = schedule[i - 2];
      schedule[i] =
        (((w15 >>> 7) | (w15 << 25)) ^
          ((w15 >>> 18) | (w15 << 14)) ^
          (w15 >>> 3)) +
        schedule[i - 7] +
        (((w2 >>> 17) | (w2 << 15)) ^
          ((w2 >>> 19) | (w2 << 13)) ^
          (w2 >>> 10)) +
        schedule[i - 16];
    }
    let a = state[0],
      b = state[1],
      c = state[2],
      d = state[3],
      e = state[4],
      f = state[5],
      g = state[6],
      h = state[7];
    for (let i = 0; i < 64; i++) {
      const t1 =
        (h +
          (((e >>> 6) | (e << 26)) ^
            ((e >>> 11) | (e << 21)) ^
            ((e >>> 25) | (e << 7))) +
          ((e & f) ^ (~e & g)) +
          SHA256_K[i] +
          schedule[i]) |
        0;
      const t2 =
        ((((a >>> 2) | (a << 30)) ^
          ((a >>> 13) | (a << 19)) ^
          ((a >>> 22) | (a << 10))) +
          ((a & b) ^ (a & c) ^ (b & c))) |
        0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    state[0] += a;
    state[1] += b;
    state[2] += c;
    state[3] += d;
    state[4] += e;
    state[5] += f;
    state[6] += g;
    state[7] += h;
  };
  // Buffers partial blocks between calls; hashes every full 64-byte block.
  const update = (bytes) => {
    let i = 0;
    totalBytes += bytes.length;
    if (pendingLength) {
      while (pendingLength < 64 && i < bytes.length)
        pending[pendingLength++] = bytes[i++];
      if (pendingLength < 64) return;
      compressBlock(pending, 0);
      pendingLength = 0;
    }
    for (; i + 64 <= bytes.length; i += 64) compressBlock(bytes, i);
    while (i < bytes.length) pending[pendingLength++] = bytes[i++];
  };
  // Appends the standard padding (0x80, zeros, the length in bits as 8 bytes) and returns the digest as hex.
  const hexOut = () => {
    const bits = totalBytes * 8,
      padding = new Uint8Array(
        (pendingLength < 56 ? 56 : 120) - pendingLength + 8,
      );
    padding[0] = 0x80;
    const paddingView = new DataView(padding.buffer);
    // The bit length's high and low 32 bits (4294967296 = 2^32).
    paddingView.setUint32(padding.length - 8, Math.floor(bits / 4294967296));
    paddingView.setUint32(padding.length - 4, bits >>> 0);
    update(padding);
    return Array.from(state, (word) => word.toString(16).padStart(8, "0")).join(
      "",
    );
  };
  return { update, hex: hexOut };
}

// Order: required mods and "loadAfter" mods first, then the player's order (a mod that needs another changes what that
// one adds, Dec 12). A missing "requires" mod is reported, not guessed.
// installed: every installed mod ({manifest}, on or off), so a missing mod is named and the player told whether to turn
// it on or get it (Discord, Dec 12: "needs the mod 'rd-era-relics-gx', which is not on" left players guessing).
export function loadOrder(mods, installed = []) {
  const byId = new Map(mods.map((mod) => [mod.manifest.id, mod])),
    done = new Set(),
    order = [],
    problems = [];
  // Adds a mod after the mods it loads after (depth first); `stack` holds the mods being visited, to catch loops.
  const visit = (mod, stack = new Set()) => {
    const id = mod.manifest.id;
    if (done.has(id)) return;
    if (stack.has(id)) {
      problems.push(`${mod.manifest.name}: its load order loops.`);
      return;
    }
    stack.add(id);
    for (const afterId of [...mod.manifest.requires, ...mod.manifest.loadAfter])
      if (byId.has(afterId)) visit(byId.get(afterId), stack);
    stack.delete(id);
    done.add(id);
    order.push(mod);
  };
  for (const mod of mods) visit(mod);
  const all = new Map(installed.map((m) => [m.manifest?.id ?? m.id, m]));
  for (const mod of order)
    for (const requiredId of mod.manifest.requires) {
      if (byId.has(requiredId)) continue;
      const there = all.get(requiredId);
      problems.push(
        there
          ? `${mod.manifest.name} needs the mod ${there.manifest?.name || requiredId}, which is off: turn it on in Mods.`
          : `${mod.manifest.name} needs the mod "${requiredId}", which is not installed: get it where you got ${mod.manifest.name}.`,
      );
    }
  return { order: order, problems };
}

// ---- The merge rule ----------------------------------------------------------------------------------------------
// A patch is {add, change, remove} (or {replace} for a whole value). Lists of objects are matched on "id" (or the
// key given). Inside "change", an object merges into the old value, a {"+":[...],"-":[...]} edits a list item by
// item, and anything else replaces the old value.
// True for a plain object (not null, not an array)
const isPlainObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
// A value is a patch only if it has one of add/change/remove/replace and no other keys than those, key and the _comment/_guide notes.
const isPatch = (value) =>
  isPlainObject(value) &&
  ["add", "change", "remove", "replace"].some((key) => key in value) &&
  Object.keys(value).every((key) =>
    [
      "add",
      "change",
      "remove",
      "replace",
      "key",
      "_comment",
      "_guide",
    ].includes(key),
  );
// Ids match as text, so 123 and "123" are the same id
const sameId = (a, b) => String(a) === String(b);
// Applies one "change" to an old value: {"+":[],"-":[]} edits a list, an object merges key by key (null deletes a key), anything else replaces.
export function mergeValue(old, change) {
  if (
    isPlainObject(change) &&
    ("+" in change || "-" in change) &&
    Object.keys(change).every((key) => key === "+" || key === "-")
  ) {
    const list = Array.isArray(old) ? [...old] : [];
    for (const item of change["-"] || []) {
      const i = list.findIndex(
        (entry) => JSON.stringify(entry) === JSON.stringify(item),
      );
      if (i >= 0) list.splice(i, 1);
    }
    return [...list, ...(change["+"] || [])];
  }
  if (isPlainObject(change) && isPlainObject(old)) {
    const merged = { ...old };
    for (const [key, value] of Object.entries(change))
      merged[key] = value === null ? undefined : mergeValue(old[key], value);
    for (const key of Object.keys(merged))
      if (merged[key] === undefined) delete merged[key];
    return merged;
  }
  return change;
}
// Applies a mod patch ({add, change, remove} or {replace}) to a list (items matched on `key`, default "id") or to an object keyed by id.
// A non-patch value replaces the target; undefined leaves it alone.
export function applyPatch(target, patch, key = "id") {
  if (!isPatch(patch)) return patch === undefined ? target : patch;
  if ("replace" in patch) return patch.replace;
  key = patch.key || key;
  if (Array.isArray(target)) {
    let list = [...target];
    // Where a list item with this id sits: objects match on their `key` field, plain values on themselves.
    const index = (id) =>
      list.findIndex((item) =>
        isPlainObject(item) ? sameId(item[key], id) : sameId(item, id),
      );
    for (const id of patch.remove || []) {
      const i = index(isPlainObject(id) ? id[key] : id);
      if (i >= 0) list.splice(i, 1);
    }
    for (const [id, change] of Object.entries(patch.change || {})) {
      const i = index(id);
      if (i >= 0) list[i] = mergeValue(list[i], change);
    }
    for (const item of patch.add || []) {
      const i = isPlainObject(item) ? index(item[key]) : -1;
      if (i >= 0) list[i] = item;
      else list.push(item);
    }
    return list;
  }
  const patched = isPlainObject(target) ? { ...target } : {};
  for (const id of patch.remove || []) delete patched[id];
  for (const [id, change] of Object.entries(patch.change || {}))
    if (id in patched) patched[id] = mergeValue(patched[id], change);
  const added = patch.add;
  if (isPlainObject(added)) Object.assign(patched, added);
  else if (Array.isArray(added))
    for (const item of added)
      if (isPlainObject(item) && item[key] !== undefined)
        patched[item[key]] = item;
  return patched;
}

// What the Mod Manager lists for a mod, from its files alone.
// Results upload (user, 2026-12-08): per-duelist, per-opponent and relic results from modded play stay out of the
// vanilla stats unless every mod only changes looks or words, never a duelist, deck, card, relic, rule or code. Only
// these parts count as that; anything else (or a code file anywhere) makes the mod one that changes play.
// Sleeves, music, summon animations, opponent lines and Duel Looks (mod-cosmetics.js) change looks and sound only.
const LOOKS_ONLY =
    /^(cards\/art\/|(cards\/)?pics\/|assets\/|sound\/|textures\/|ui\/|i18n\/|(sleeves|music|summons|lines|looks)\.json$)/,
  NOTES = /\.(md|txt)$/i;
// True when every file of the mod only changes looks or text (see LOOKS_ONLY), so its results may still count in the normal stats.
export function looksOnly(files, manifest) {
  const icon = String(manifest?.icon || "").replace(/^\.?\//, "");
  return [...files.keys()].every(
    (path) =>
      !CODE_FILE.test(path) &&
      (path === "mod.json" ||
        path === "changes.json" ||
        path === icon ||
        (NOTES.test(path) && !path.includes("/")) ||
        LOOKS_ONLY.test(path)),
  );
}
// Returns the Mod Manager's list of short phrases ("3 new cards", "1 code file") describing what the mod's files change.
export function describeMod(files) {
  // The mod's file paths under a folder
  const pathsIn = (prefix) =>
    [...files.keys()].filter((path) => path.startsWith(prefix));
  // "1 new card" / "3 new cards"; join leaves out the "0 ..." phrases (and the '0 ' placeholders below).
  const count = (amount, one, many) => `${amount} ${amount === 1 ? one : many}`,
    join = (...parts) =>
      parts.filter((part) => !part.startsWith("0 ")).join(", ");
  const out = [];
  const cards = readJSON(files, "cards/cards.json");
  if (cards)
    out.push(
      join(
        count((cards.add || []).length, "new card", "new cards"),
        count(
          Object.keys(cards.change || {}).length,
          "changed card",
          "changed cards",
        ),
      ),
    );
  const packs = readJSON(files, "packs.json");
  if (packs)
    out.push(
      join(
        count((packs.add || []).length, "new pack", "new packs"),
        count(
          Object.keys(packs.change || {}).length,
          "changed pack",
          "changed packs",
        ),
      ),
    );
  const starters = readJSON(files, "starter-decks.json");
  if (starters)
    out.push(
      join(
        count(
          (starters.add || []).length,
          "new starter deck",
          "new starter decks",
        ),
        count(
          Object.keys(starters.change || {}).length,
          "changed starter deck",
          "changed starter decks",
        ),
        count(
          (starters.remove || []).length,
          "removed starter deck",
          "removed starter decks",
        ),
      ),
    );
  const characters = readJSON(files, "characters.json");
  if (characters) {
    const loadouts =
      Object.values(characters.loadouts || {}).reduce(
        (sum, list) => sum + list.length,
        0,
      ) +
      (characters.add || []).reduce(
        (sum, character) => sum + (character.loadouts || []).length,
        0,
      );
    out.push(
      join(
        count((characters.add || []).length, "new duelist", "new duelists"),
        count(
          Object.keys(characters.change || {}).length,
          "changed duelist",
          "changed duelists",
        ),
        count(loadouts, "new loadout", "new loadouts"),
      ) || "roster changes",
    );
  }
  const relics = readJSON(files, "relics.json");
  if (relics)
    out.push(
      join(
        count((relics.add || []).length, "new relic", "new relics"),
        count(
          Object.keys(relics.change || {}).length,
          "changed relic",
          "changed relics",
        ),
        count((relics.remove || []).length, "removed relic", "removed relics"),
      ) || "relic changes",
    );
  const weights = readJSON(files, "weights.json");
  if (weights)
    out.push(
      join(
        count(
          Object.keys(weights.categories || {}).length,
          "weight category",
          "weight categories",
        ),
        count((weights.rules || []).length, "weight rule", "weight rules"),
        count(
          Object.keys(weights.shop_categories || {}).length,
          "shop category",
          "shop categories",
        ),
      ) || "relic weights",
    );
  const run = readJSON(files, "run.json");
  if (run)
    out.push(
      join(
        count((run.rules || []).length, "run rule", "run rules"),
        count(Object.keys(run.duels || {}).length, "duel setup", "duel setups"),
      ) || "run changes",
    );
  const bosses = readJSON(files, "bosses.json");
  if (bosses)
    out.push(
      count(
        Object.keys(bosses).filter((key) => !key.startsWith("_")).length,
        "boss rule",
        "boss rules",
      ),
    );
  const challenges = readJSON(files, "challenges.json");
  if (challenges)
    out.push(
      count(
        Object.keys(challenges.levels || {}).length,
        "Challenge Level change",
        "Challenge Level changes",
      ),
    );
  const curses = readJSON(files, "curses.json");
  if (curses)
    out.push(
      join(
        count((curses.add || []).length, "new curse", "new curses"),
        count(
          Object.keys(curses.change || {}).length,
          "changed curse",
          "changed curses",
        ),
        count((curses.remove || []).length, "removed curse", "removed curses"),
      ) || "curses",
    );
  const randomizer = readJSON(files, "randomizer.json");
  if (randomizer)
    out.push(
      count(
        Object.entries(randomizer)
          .filter(
            ([key, value]) =>
              !key.startsWith("_") && value && typeof value === "object",
          )
          .reduce(
            (sum, [, setting]) =>
              sum +
              Object.keys(setting).filter((key) => !key.startsWith("_")).length,
            0,
          ),
        "card randomizer setting",
        "card randomizer settings",
      ),
    );
  const deckRules = readJSON(files, "deck-rules.json");
  if (deckRules)
    out.push(
      join(
        "deck rules",
        count(
          Object.keys(deckRules.banlists || {}).length,
          "banlist",
          "banlists",
        ),
      ),
    );
  const achievements = readJSON(files, "achievements.json");
  if (achievements)
    out.push(
      count(
        (achievements.add || []).length,
        "new achievement",
        "new achievements",
      ),
    );
  const modes = readJSON(files, "modes.json");
  if (modes)
    out.push(
      join(
        count((modes.modes || []).length, "new mode", "new modes"),
        modes.easy ? "Easy mode changes" : "0 ",
        modes.endless ? "Endless Mode changes" : "0 ",
      ) || "modes",
    );
  // Run timelines (timeline.json, 2026-12-13): "2 run timelines (12 and 5 duels)".
  const timeline = readJSON(files, "timeline.json");
  if (timeline) {
    const t = (timeline.timelines || []).filter(
        (x) => x && typeof x === "object",
      ),
      duels = t.map(
        (x) =>
          (x.stops || []).filter((s) => s && (s.type || "duel") === "duel")
            .length,
      );
    out.push(
      t.length
        ? `${count(t.length, "run timeline", "run timelines")} (${duels.join(" and ")} duels)`
        : "run timeline",
    );
  }
  const events = readJSON(files, "events.json");
  if (events)
    out.push(
      join(
        count((events.events || []).length, "event", "events"),
        count((events.emotes || []).length, "emote", "emotes"),
      ) || "events",
    );
  const cpu = readJSON(files, "cpu.json");
  if (cpu)
    out.push(
      join(
        count(Object.keys(cpu.cards || {}).length, "CPU hint", "CPU hints"),
        count((cpu.combos || []).length, "CPU combo", "CPU combos"),
      ) || "CPU hints",
    );
  const menus = readJSON(files, "menus.json");
  if (menus)
    out.push(
      join(
        count(
          Object.keys(menus.menus || {}).filter((key) => !key.startsWith("_"))
            .length,
          "menu",
          "menus",
        ),
        count(
          (menus.main || []).length,
          "main-menu entry",
          "main-menu entries",
        ),
      ) || "menus",
    );
  // Sleeves, music, opponent lines and Duel Looks (mod-cosmetics.js).
  const sleeves = readJSON(files, "sleeves.json");
  if (sleeves)
    out.push(
      join(
        count((sleeves.add || []).length, "new sleeve", "new sleeves"),
        count(
          Object.keys(sleeves.change || {}).length,
          "changed sleeve",
          "changed sleeves",
        ),
        count(
          (sleeves.remove || []).length,
          "removed sleeve",
          "removed sleeves",
        ),
      ) || "sleeves",
    );
  const music = readJSON(files, "music.json");
  if (music)
    out.push(
      join(
        count((music.tracks || []).length, "music track", "music tracks"),
        count(
          ["screens", "opponents", "bosses", "characters", "monsters"].reduce(
            (sum, key) => sum + Object.keys(music[key] || {}).length,
            0,
          ),
          "music choice",
          "music choices",
        ),
      ) || "music",
    );
  const summons = readJSON(files, "summons.json");
  if (summons)
    out.push(
      count(
        Object.keys(summons.monsters || {}).length,
        "summon animation",
        "summon animations",
      ) || "summon animations",
    );
  const lines = readJSON(files, "lines.json");
  if (lines)
    out.push(
      count(
        Object.keys(lines.opponents || {}).length,
        "opponent with lines",
        "opponents with lines",
      ),
    );
  const looks = readJSON(files, "looks.json");
  if (looks)
    out.push(count((looks.add || []).length, "Duel Look", "Duel Looks"));
  const art = pathsIn("cards/art/");
  if (art.length) out.push(count(art.length, "card picture", "card pictures"));
  const dataFiles = pathsIn("data/").filter((path) => path.endsWith(".json"));
  if (dataFiles.length)
    out.push(
      count(
        dataFiles.length,
        "game data file changed",
        "game data files changed",
      ),
    );
  const decks = [...pathsIn("decks/"), ...pathsIn("data/decks/")].filter(
    (path) => path.endsWith(".ydk"),
  );
  if (decks.length) out.push(count(decks.length, "deck", "decks"));
  const assets = [
    ...pathsIn("assets/"),
    ...pathsIn("sound/"),
    ...pathsIn("textures/"),
  ];
  if (assets.length)
    out.push(count(assets.length, "picture or sound", "pictures and sounds"));
  const ui = pathsIn("ui/");
  if (ui.length) out.push("screen style changes");
  const languages = pathsIn("i18n/");
  if (languages.length)
    out.push(`texts in ${count(languages.length, "language", "languages")}`);
  const code = [...files.keys()].filter((path) => CODE_FILE.test(path));
  if (code.length) out.push(count(code.length, "code file", "code files"));
  return out.filter(Boolean);
}
