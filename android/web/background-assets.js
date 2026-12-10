// Duel and menu background videos: which file each scene uses, and the cache of preloaded copies. Imported by mobile.js
// and vector-backgrounds.js.
import { downloadBlob } from './asset-download.js';
import { duelScenes } from './opponent-backgrounds.js';
// Fixed set of compressed background files, preloaded once at startup.
// Only the visible scene creates a video decoder; no hidden players are retained.
// loaded: spec key -> blob URL (insertion order = least recently used first). pending: downloads in flight.
const loaded = new Map(),
  pending = new Map();
let activeKey = null;
// File description { key, path, poster, type } for a scene, or null for an unknown scene. "duel"/"spiral" is the shared duel
// spiral; "duel-<name>" are opponent backgrounds; the menu scenes have a portrait and a landscape video.
export function backgroundSpec(scene, portrait = false) {
  if (scene === 'duel' || scene === 'spiral')
    return {
      key: 'spiral',
      path: 'assets/duel-spiral.mp4',
      poster: 'assets/duel-spiral-still.png',
      type: 'video/mp4',
      loopStart: 0
    };
  if (String(scene).startsWith('duel-'))
    return {
      key: scene,
      path: 'assets/backgrounds/' + scene + '.mp4',
      poster: 'assets/backgrounds/' + scene + '.jpg',
      type: 'video/mp4',
      loopStart: 0
    };
  if (!['hex', 'rings', 'crystals', 'gold', 'jade', 'embers', 'vortex-victory', 'vortex-defeat'].includes(scene))
    return null;
  const key = scene + '-' + (portrait ? 'portrait' : 'landscape');
  return {
    key,
    path: 'assets/backgrounds/' + key + '.mp4',
    poster: 'assets/backgrounds/' + key + '.png',
    type: 'video/mp4',
    loopStart: 0
  };
}
// Keeps at most 24 blob URLs in memory, dropping the oldest and never the active one.
function trim() {
  while (loaded.size > 24) {
    const key = [...loaded.keys()].find(k => k !== activeKey);
    if (!key) break;
    URL.revokeObjectURL(loaded.get(key));
    loaded.delete(key);
  }
}
// Marks the scene on screen so trim() never frees it.
export function setActiveBackground(key) {
  activeKey = key;
  trim();
}
// Returns the blob URL for a spec, downloading it once. Checks the file signature (MP4 "ftyp" or WebM header)
// so a broken download is rejected.
export function preloadBackground(spec) {
  if (!spec) return Promise.resolve(null);
  if (loaded.has(spec.key)) {
    const url = loaded.get(spec.key);
    loaded.delete(spec.key);
    loaded.set(spec.key, url);
    return Promise.resolve(url);
  }
  if (pending.has(spec.key)) return pending.get(spec.key);
  const task = (async () => {
    const blob = await downloadBlob(spec.path),
      signature = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const valid =
      spec.type === 'video/webm'
        ? signature.slice(0, 4).join() === '26,69,223,163'
        : String.fromCharCode(...signature.slice(4, 8)) === 'ftyp';
    if (!valid) throw Error('Invalid background video');
    const url = URL.createObjectURL(new Blob([blob], { type: spec.type }));
    loaded.set(spec.key, url);
    trim();
    return url;
  })().finally(() => pending.delete(spec.key));
  pending.set(spec.key, task);
  return task;
}

// Preloads every background at startup, reporting progress as { loaded, total }.
export async function preloadAllBackgrounds(onProgress = () => {}) {
  const scenes = ['hex', 'rings', 'crystals', 'gold', 'jade', 'embers', 'vortex-victory', 'vortex-defeat'];
  const queue = [
    ...duelScenes.map(scene => backgroundSpec(scene)),
    ...scenes.flatMap(scene => [backgroundSpec(scene, true), backgroundSpec(scene, false)])
  ];
  let loadedCount = 0;
  const total = queue.length;
  onProgress({ loaded: 0, total });
  // Three reads at a time avoid competing with the rest of startup on mobile.
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (queue.length) {
        const spec = queue.shift();
        await preloadBackground(spec).catch(() => {});
        onProgress({ loaded: ++loadedCount, total });
      }
    })
  );
}
