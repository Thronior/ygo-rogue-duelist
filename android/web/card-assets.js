// Preloads every card picture at startup. Imported by mobile.js and mod-loader.js. tools/web_artwork_bundles.py rewrites the
// `const cache` and `const ids` lines of preloadCards for the bundled web build, so keep those two declarations
// in their present form.
// card id -> picture path (assets/cards/<id>.jpg) for every card that finished loading.
export const cardImages = new Map();
// Large mods (mod-loader.js): a mod's card picture gets its blob: URL the first time the card is drawn (making 12,700 at
// start took 5 s). A value that is a function is called once for the URL.
const plainGet = Map.prototype.get;
cardImages.get = function (id) {
  const value = plainGet.call(this, id);
  if (typeof value !== 'function') return value;
  const url = value();
  this.set(id, url);
  return url;
};
// A fresh download that is plainly a whole image needs no decode (perf, 2026-12-08: decoding each of ~2,200 images was a
// large part of a first web visit's art step). True only when the bytes prove a complete file: a WebP whose RIFF size
// matches, a JPEG that ends with its end-of-image marker, a PNG that ends with its IEND chunk. Anything else (an HTML
// error page, a cut-off file, an unknown format) gets the full decode as before.
export async function completeImage(blob) {
  if (!blob?.slice || blob.size < 16) return false;
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer()),
    tail = new Uint8Array(await blob.slice(blob.size - 12).arrayBuffer());
  const text = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(head, 0, 4) === 'RIFF' && text(head, 8, 12) === 'WEBP')
    return (head[4] | (head[5] << 8) | (head[6] << 16) | (head[7] << 24)) >>> 0 === blob.size - 8;
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return tail[10] === 0xff && tail[11] === 0xd9;
  if (head[0] === 0x89 && text(head, 1, 4) === 'PNG') return text(tail, 4, 8) === 'IEND';
  return false;
}
// Keep stable URLs, not a second in-memory copy of every card's artwork.
// Installed web builds serve these URLs from the offline service-worker cache.
// Modded play (mod-loader.js sets these): a mod's picture is never stored in the persistent cache under the game's own
// path, and the game's art is not dropped as "retired" while mods hide cards, so a start with mods off is unchanged.
export const artCacheRules = { modsOn: false, modPath: () => false };
const REPORT_INTERVAL_MS = 50; // progress reports at most this often (the last one always goes out)
// Loads all card pictures, reporting { loaded, total, processed, failed, bytes } to onProgress. The options are
// replaceable so tests can run it without a browser. Resolves with { loaded, total }; throws if any picture failed.
// Android (window.ShadowNative) skips reading: the pictures ship inside the APK.
export async function preloadCards(
  cards,
  onProgress,
  {
    fetchImage = fetch,
    validateImage = async url => {
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } finally {
        image.removeAttribute('src');
      }
    },
    makeURL = blob => URL.createObjectURL(blob),
    revokeURL = url => URL.revokeObjectURL(url),
    workers = 4
  } = {}
) {
  // Card IDs identify stable artwork. Keep this cache across game releases.
  // Native Android already serves these files from its installed APK.
  // trusted: running inside the Android app. cache: the browser Cache API store for the web build ("ygo-card-art-v1").
  const trusted = typeof window !== 'undefined' && !!window.ShadowNative;
  const cache =
    typeof window !== 'undefined' && !window.ShadowNative && globalThis.caches
      ? await caches.open('ygo-card-art-v1').catch(() => null)
      : null;
  if (cache) navigator.storage?.persist?.().catch(() => {});
  const ids = [...new Set(cards.map(c => Number(c.id)))];
  let loaded = ids.filter(id => cardImages.has(id)).length,
    processed = loaded,
    next = 0,
    bytes = 0;
  const failed = [];
  // Retired card artwork must not accumulate in the persistent browser cache.
  const activeIds = new Set(ids);
  for (const id of cardImages.keys()) if (!activeIds.has(id)) cardImages.delete(id);
  if (cache && !artCacheRules.modsOn) {
    const requests = await cache.keys().catch(() => []);
    for (const request of requests) {
      const match = new URL(request.url).pathname.match(/\/assets\/cards\/(\d+)\.jpg$/);
      if (match && !activeIds.has(Number(match[1]))) await cache.delete(request).catch(() => false);
    }
  }
  const pending = ids.filter(id => !cardImages.has(id));
  let lastReport = -Infinity;
  const report = () => {
    const now = performance.now();
    if (processed !== ids.length && now - lastReport < REPORT_INTERVAL_MS) return;
    lastReport = now;
    onProgress({ loaded, total: ids.length, processed, failed: failed.length, bytes });
  };
  report();
  // Android serves its artwork from the signed APK, and the WebView sends no Content-Length, so the loop below
  // read every image in full (58 MB at v0.2.26) on each launch only to count its size (2026-11-09). Nothing kept
  // those bytes: screens load the same URLs themselves. Mark them ready without reading them.
  if (trusted) {
    for (const id of pending) cardImages.set(id, `assets/cards/${id}.jpg`);
    loaded = processed = ids.length;
    report();
    return { loaded, total: ids.length };
  }
  // One of `workers` parallel loaders taking the next pending id.
  async function worker() {
    while (next < pending.length) {
      const id = pending[next++];
      let url;
      try {
        const path = `assets/cards/${id}.jpg`;
        let response = cache ? await cache.match(path).catch(() => null) : null;
        const cached = !!response;
        if (!response) response = await fetchImage(path);
        if (!response.ok) throw Error(`Card ${id}: ${response.status}`);
        // Cached artwork was validated when it was stored, and Android's comes from the signed APK:
        // count its size without reading or decoding it again.
        const length = Number(response.headers?.get?.('content-length')) || 0;
        if ((cached || trusted) && length > 0) bytes += length;
        else {
          const retained = !cached && cache ? response.clone() : null;
          const blob = await response.blob();
          bytes += blob.size;
          // Only previously decoded, validated artwork enters the persistent cache.
          if (!cached && !trusted && !(await completeImage(blob))) {
            url = makeURL(blob);
            await validateImage(url);
            revokeURL(url);
            url = null;
          }
          if (retained && !artCacheRules.modPath(path)) await cache.put(path, retained).catch(() => {});
        }
        cardImages.set(id, path);
        loaded++;
      } catch (error) {
        if (url) revokeURL(url);
        failed.push({ id, error: String(error) });
      } finally {
        processed++;
        report();
      }
      // Let the browser paint the counter while processing its local asset cache.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  await Promise.all(Array.from({ length: Math.min(workers, pending.length) }, worker));
  if (failed.length)
    throw Error(`${failed.length} card images could not load (${loaded} / ${ids.length} loaded). Please retry.`);
  return { loaded, total: ids.length };
}
