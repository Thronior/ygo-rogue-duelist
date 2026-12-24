// The mod's pictures and sounds (project.assets, a map of mod path -> {bytes, type}; store.js saves it and exports
// it into the ZIP under the same paths): previews, adding, moving and removing. Used by app.js, form.js, card-studio.js,
// card-picker.js, pack-pick.js, duelist-grid.js, edopro.js, schemas.js and the pages.
import { project, mimeOf } from "./store.js";

// path -> blob: URL made for previews, kept so one picture is not copied again on every redraw.
const urls = new Map();
// A blob: URL to show the asset stored at `path` (null if the mod has no such file). Cached until the asset changes.
export const assetURL = (path) => {
  const a = path && project.assets[path];
  if (!a) return null;
  if (!urls.has(path))
    urls.set(path, URL.createObjectURL(new Blob([a.bytes], { type: a.type })));
  return urls.get(path);
};
// Frees every cached preview URL (called when a mod is opened, cleared or imported, app.js).
export const forgetURLs = () => {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
};
// Stores a File as a mod asset: project.assets[path] = {bytes, type}. These bytes are written into the exported ZIP at the same path.
export async function addAsset(path, fileObj) {
  project.assets[path] = {
    bytes: new Uint8Array(await fileObj.arrayBuffer()),
    type: fileObj.type || mimeOf(path),
  };
  drop(path);
}
// Deletes the asset at `path` and returns it (so a caller can put it back for undo).
export function removeAsset(path) {
  const a = project.assets[path];
  delete project.assets[path];
  drop(path);
  return a;
}
// Renames an asset (e.g. when a card id or key changes) and refreshes its preview URL.
export function moveAsset(from, to) {
  if (from === to || !project.assets[from]) return;
  project.assets[to] = project.assets[from];
  removeAsset(from);
  drop(to);
}
// Forgets the cached preview URL of one path (it is stale once the bytes change).
function drop(path) {
  const u = urls.get(path);
  if (u) URL.revokeObjectURL(u);
  urls.delete(path);
}
// File extension to store an upload under: from its MIME type, else from the file name (default "bin").
export const extOf = (fileObj) =>
  ({
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
  })[fileObj.type] || (fileObj.name.split(".").pop() || "bin").toLowerCase();
// Extension checks used to pick image or audio previews and to filter file pickers.
export const isImage = (path) =>
    /\.(png|jpe?g|webp|gif|svg)$/i.test(path || ""),
  isAudio = (path) => /\.(mp3|wav|ogg|m4a)$/i.test(path || "");
// Where an uploaded file goes when the maker does not say: by kind.
export const FOLDERS = [
  ["assets/sfx/", "Sounds"],
  ["assets/music/", "Music"],
  ["assets/characters/", "Duelist pictures"],
  ["assets/relics/", "Relic pictures"],
  ["assets/menu/", "Main menu cards"],
  ["assets/events/", "Event pictures"],
  ["assets/emotes/", "Emotes"],
  ["assets/packs/", "Pack pictures"],
  ["cards/art/", "Card pictures"],
  ["assets/", "Other"],
];
// A picture cropped to a square (the middle of it) and scaled down to `max` pixels: relic pictures and mod icons are 1:1.
export async function squareImage(fileObj, max = 512) {
  const bitmap = await createImageBitmap(fileObj),
    side = Math.min(bitmap.width, bitmap.height),
    out = Math.min(side, max),
    cropped = bitmap.width !== bitmap.height;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = out;
  canvas
    .getContext("2d")
    .drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      out,
      out,
    );
  bitmap.close?.();
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  return {
    file: new File([blob], fileObj.name.replace(/\.\w+$/, "") + ".png", {
      type: "image/png",
    }),
    cropped,
  };
}
