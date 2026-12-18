import { downloadBlob } from "./asset-download.js";
import { modAssetURL } from "../mods/mod-loader.js";
// Retain compressed audio and relic artwork; never allocate a player for every song.
const assetURLs = new Map(),
  originalPaths = new Map();
// A mod's replacement (mod-loader.js) wins, also for music that plays straight from the device.
export const assetURL = (path) =>
  modAssetURL(path) || assetURLs.get(decodeURIComponent(path)) || path;
export const originalAssetPath = (url) => originalPaths.get(url) || url;
// The Linux app serves files over ygo:// without a Content-Type, so their blobs had none (GitHub #2); media blobs get
// their type from the file extension.
const MEDIA_TYPES = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
};
export const mediaType = (path) =>
  MEDIA_TYPES[
    /\.([a-z0-9]+)(?:[?#]|$)/i.exec(String(path))?.[1].toLowerCase()
  ] || "";
const typedBlob = (blob, path) =>
  blob.type || !mediaType(path)
    ? blob
    : new Blob([blob], { type: mediaType(path) });
// Linux app (GitHub #2): WebKitGTK plays no <audio> from the app's own ygo:// scheme (WebKit bug 146351), so music
// never played. There a media file that was not preloaded is read with fetch() and played from a blob: URL
// (audio-balance.js). Songs are ~5 MB, so only the most recent ones stay in memory; a URL an element still uses
// (inUse) is never revoked.
const fetchedMedia = new Map(),
  FETCHED_MEDIA_BYTES = 48 * 1048576;
export function fetchedMediaURL(
  url,
  path,
  inUse = () => false,
  makeURL = (b) => URL.createObjectURL(b),
) {
  let entry = fetchedMedia.get(url);
  if (entry) {
    fetchedMedia.delete(url);
    fetchedMedia.set(url, entry);
    return entry.pending;
  }
  entry = { url: "", size: 0 };
  fetchedMedia.set(url, entry);
  entry.pending = fetch(url)
    .then((r) => {
      if (!r.ok) throw Error("Media " + r.status);
      return r.blob();
    })
    .then(
      (blob) => {
        entry.size = blob.size;
        entry.url = makeURL(typedBlob(blob, path));
        originalPaths.set(entry.url, path);
        let total = 0;
        for (const e of fetchedMedia.values()) total += e.size;
        for (const [key, e] of fetchedMedia) {
          if (total <= FETCHED_MEDIA_BYTES) break;
          if (e === entry || !e.url || inUse(e.url)) continue;
          fetchedMedia.delete(key);
          total -= e.size;
          originalPaths.delete(e.url);
          URL.revokeObjectURL(e.url);
        }
        return entry.url;
      },
      (error) => {
        if (fetchedMedia.get(url) === entry) fetchedMedia.delete(url);
        throw error;
      },
    );
  return entry.pending;
}
export async function preloadStartupAssets(
  onProgress = () => {},
  options = {},
) {
  const request = options.fetchAsset || fetch,
    makeURL = options.makeURL || ((b) => URL.createObjectURL(b));
  const response = await request("startup-assets.json");
  if (!response.ok)
    throw Error("Could not read startup assets. Retry loading.");
  // Files already on this device (options.local) play straight from it, so only sound effects,
  // which are decoded up front, are loaded; music and artwork are not copied into memory.
  const manifest = await response.json(),
    audio = manifest.audio.filter(
      (path) =>
        (options.music !== false && !options.local) ||
        !path.startsWith("assets/music/"),
    ),
    paths = [
      ...new Set([
        ...audio,
        ...(options.images === false || options.local ? [] : manifest.images),
      ]),
    ];
  let next = 0,
    loaded = 0,
    bytes = 0,
    last = 0;
  const failures = [];
  const report = () => {
    const now = Date.now();
    if (loaded === paths.length || now - last > 100) {
      last = now;
      onProgress({ loaded, total: paths.length, bytes });
    }
  };
  report();
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < paths.length) {
        const path = paths[next++];
        try {
          if (!assetURLs.has(path)) {
            const blob = await downloadBlob(path, {
              request,
              ...options.downloadOptions,
            });
            bytes += blob.size;
            if (
              manifest.audio.includes(path) ||
              path.startsWith("assets/relics/")
            ) {
              const url = makeURL(typedBlob(blob, path));
              assetURLs.set(path, url);
              originalPaths.set(url, path);
            }
          }
        } catch (error) {
          failures.push(path);
          console.warn(String(error));
        }
        loaded++;
        report();
      }
    }),
  );
  const soundFailures = failures.filter((path) =>
    manifest.audio.includes(path),
  );
  if (soundFailures.length)
    throw Error(
      soundFailures.length +
        " sound files could not load: " +
        soundFailures.join(", ") +
        ". Check your connection and retry.",
    );
  // Optional artwork can retry naturally when its screen opens.
  options.onFailures?.(failures);
  return manifest.audio.filter((path) => !path.startsWith("assets/music/"));
}
