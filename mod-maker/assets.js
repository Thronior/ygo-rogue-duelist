// The mod's pictures and sounds (project.assets): previews, adding, moving and removing.
import { project, mimeOf } from "./store.js";

const urls = new Map();
export const assetURL = (path) => {
  const a = path && project.assets[path];
  if (!a) return null;
  if (!urls.has(path))
    urls.set(path, URL.createObjectURL(new Blob([a.bytes], { type: a.type })));
  return urls.get(path);
};
export const forgetURLs = () => {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
};
export async function addAsset(path, fileObj) {
  project.assets[path] = {
    bytes: new Uint8Array(await fileObj.arrayBuffer()),
    type: fileObj.type || mimeOf(path),
  };
  drop(path);
}
export function removeAsset(path) {
  const a = project.assets[path];
  delete project.assets[path];
  drop(path);
  return a;
}
export function moveAsset(from, to) {
  if (from === to || !project.assets[from]) return;
  project.assets[to] = project.assets[from];
  removeAsset(from);
  drop(to);
}
function drop(path) {
  const u = urls.get(path);
  if (u) URL.revokeObjectURL(u);
  urls.delete(path);
}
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
