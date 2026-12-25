// Pictures of real cards a mod adds without one (user, Dec 21: "the modmaker already has an import option for pictures
// and cards, can you just make the game use that same import function for the card images the first time the mod is
// loaded"). Mod Studio mods such as Sairox's GX Expansion leave the pictures out and let their launcher download them.
//
// The game asks the Mod Maker's own picture relay (mod-maker/_worker.js: YGOPRODeck's full-size picture, edge-cached for
// 30 days), the same one the Maker's import uses. Each picture is kept on this device in IndexedDB, so it is
// downloaded once, as YGOPRODeck asks, and later starts show it at once. Until it arrives the card keeps its drawn
// stand-in (mod-card-picture.js). The pictures are not mod files: the mods' hash, and so online pairing, is unchanged.
//
// Each picture is scaled to the game's own card size (288x420 JPEG, as the Maker's import does): YGOPRODeck's 421x614
// pictures are ~140 KB, which for a mod like GX (1,359 pictures) would take ~190 MB of the phone's storage. Two
// downloads at a time, after the game has started; a browser without OffscreenCanvas keeps the picture as it came.
const RELAY = "https://mod-maker.ygo-rogue.pages.dev/card-pic/";
const DB = "ygo-mod-card-pictures",
  STORE = "pictures";
// A card the relay has no picture for is asked again after a week.
const RETRY_MISSING = 7 * 24 * 3600 * 1000;
// Real cards only: the mods' own IDs (191,000,000 and up) have no picture to download.
export const downloadable = (id) =>
  Number.isInteger(id) && id > 0 && id < 191000000;

let database = null;
function open() {
  return (database ??= new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(Error("no IndexedDB"));
      return;
    }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => {
      database = null;
      reject(r.error);
    };
    r.onblocked = () => {
      database = null;
      reject(Error("blocked"));
    };
  }));
}

// The kept pictures of these cards: Map id -> Blob. Cards without one (or a recent "no picture") are left out.
export async function keptPictures(ids) {
  const out = new Map();
  if (!ids.length) return out;
  let db;
  try {
    db = await open();
  } catch {
    return out;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly"),
      store = tx.objectStore(STORE);
    for (const id of ids) {
      const r = store.get(id);
      r.onsuccess = () => {
        if (r.result instanceof Blob) out.set(id, r.result);
      };
    }
    tx.oncomplete = () => resolve(out);
    tx.onerror = tx.onabort = () => resolve(out);
  });
}
async function skipped(ids) {
  const out = new Set();
  let db;
  try {
    db = await open();
  } catch {
    return out;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly"),
      store = tx.objectStore(STORE);
    for (const id of ids) {
      const r = store.get(id);
      r.onsuccess = () => {
        const v = r.result;
        if (
          v &&
          !(v instanceof Blob) &&
          Date.now() - Number(v.missing || 0) < RETRY_MISSING
        )
          out.add(id);
      };
    }
    tx.oncomplete = () => resolve(out);
    tx.onerror = tx.onabort = () => resolve(out);
  });
}
async function keep(id, value) {
  try {
    const db = await open();
    await new Promise((ok, fail) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, id);
      tx.oncomplete = ok;
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } catch (error) {
    if (globalThis.indexedDB)
      console.warn("Mod card pictures: could not keep", id, error);
  }
}

async function smaller(blob) {
  if (
    typeof OffscreenCanvas !== "function" ||
    typeof createImageBitmap !== "function"
  )
    return blob;
  try {
    const img = await createImageBitmap(blob, {
      resizeWidth: 288,
      resizeHeight: 420,
      resizeQuality: "high",
    });
    const canvas = new OffscreenCanvas(288, 420);
    canvas.getContext("2d").drawImage(img, 0, 0);
    img.close?.();
    const out = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: 0.9,
    });
    return out.size && out.size < blob.size ? out : blob;
  } catch {
    return blob;
  }
}
// Downloads the pictures of these cards in the background and calls got(id, blob) for each one that arrives. Stops after
// a few failed connections in a row (offline, relay down): the rest are tried at the next start.
// onProgress(done, total) is told after each card tried (the Mods window's bar, mod-status.js).
export async function downloadPictures(
  ids,
  got,
  { fetchImpl = globalThis.fetch, parallel = 2, onProgress = null } = {},
) {
  if (globalThis.navigator?.onLine === false)
    return { got: 0, missing: 0, left: ids.length };
  const skip = await skipped(ids),
    queue = ids.filter((id) => !skip.has(id));
  let fetched = 0,
    missing = 0,
    failures = 0,
    tried = 0;
  const total = queue.length;
  const one = async (id) => {
    const r = await fetchImpl(RELAY + id + ".jpg").catch(() => null);
    if (!r || r.status >= 500) {
      failures++;
      return;
    }
    failures = 0;
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !type.startsWith("image/")) {
      missing++;
      await keep(id, { missing: Date.now() });
      return;
    }
    const raw = await r.blob().catch(() => null);
    if (!raw?.size) {
      failures++;
      return;
    }
    const blob = await smaller(raw);
    await keep(id, blob);
    fetched++;
    got(id, blob);
  };
  const worker = async () => {
    while (queue.length && failures < 5) {
      await one(queue.shift());
      onProgress?.(++tried, total);
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  return { got: fetched, missing, left: queue.length };
}
// The Mods window's message after the picture downloads (two fixed shapes, so the i18n patterns match them).
export function pictureResultText({ got, missing, left }) {
  if (!got && !missing && !left) return "";
  const count = (n) => n.toLocaleString("en");
  return missing || left
    ? `Card pictures: ${count(got)} downloaded, ${count(missing)} not found, ${count(left)} left for the next start.`
    : `Card pictures: ${count(got)} downloaded.`;
}
