// The installed apps' "mods" folder (user 2026-12-07): ZIPs put there are installed when the game starts, before the
// mod loader reads the installed mods, so they load on that same start. The folder and its README.txt are made by the
// app (Windows/Linux launcher: ShadowDesktop.modsFolder/readModFile/openModsFolder; Android: ShadowNative.modsFolderList
// and readModFile). Each ZIP is installed once per name, size and date: removing the mod in the Mods window keeps it
// removed until the ZIP changes, and deleting the ZIP does not uninstall the mod. The webapp has no folder.
// Players choose the folder (user, Dec 10: "allow players to choose in which directory their mods are installed"):
// "Change mods folder…" in the Mods window opens the app's folder picker (Windows launcher build 8, Linux build 4:
// ShadowDesktop.chooseModsFolder/resetModsFolder; Android: ShadowNative.modsFolderChoose/modsFolderReset, which answers
// through globalThis.__modsFolderPicked as its system picker returns later). The list says {custom: true} then.
import { readZip, MAX_MOD_BYTES } from "./mod-zip.js";
import { inspectMod } from "./mod-format.js";
import { getModInfo, installMod } from "./mod-store.js";

const SEEN = "ygo-mods-folder-v1",
  BASE64_BYTES = 64 * 1024 * 1024;
// ZIPs whose mod was removed in the Mods window, by name: {name: mark} (Dec 13). The marks of SEEN are forgotten when a
// ZIP is not listed, so a folder listed empty once (a chosen folder the app lost access to, a ZIP moved out and back)
// installed every removed mod again at the next start ("removed it 1000 times and it still shows", Discord, Dec 13).
// These stay until a ZIP of that name with another mark (a new version) is put there. IDS: {name: mod id} of each ZIP
// read, so a mod installed from the folder before it remembered its ZIP (mod-store.js "from") still finds it.
const REMOVED = "ygo-mods-folder-removed-v1",
  IDS = "ygo-mods-folder-ids-v1";
const readMarks = (key) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};
const writeMarks = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
const markOf = (value) => String(value || "").replace(/^trying \d+ /, "");
// A mod whose stored files the device lost (mod-loader.js storedFilesReadable, Dec 13): its ZIP is installed again at
// the next start, even though the same version is installed. Returns whether the folder still has a ZIP for it.
const AGAIN = "ygo-mods-folder-again-v1";
export function installAgain(mod) {
  const name = mod?.from ? String(mod.from) : "";
  if (!name) return false;
  const seen = readMarks(SEEN);
  if (!seen[name]) return false;
  delete seen[name];
  writeMarks(SEEN, seen);
  const again = readMarks(AGAIN);
  again[name] = 1;
  writeMarks(AGAIN, again);
  return true;
}
// Remove in the Mods window (mod-manager.js): the ZIPs the mod came from stay out of the game while they are unchanged,
// also when an install from the folder was still running (it checks again before it saves).
export function keepRemoved(mod) {
  if (!mod) return;
  const seen = readMarks(SEEN),
    ids = readMarks(IDS),
    removed = readMarks(REMOVED),
    id = String(mod.id ?? mod.manifest?.id ?? "");
  const names = new Set([
    ...(mod.from ? [String(mod.from)] : []),
    ...Object.keys(ids).filter((name) => id && String(ids[name]) === id),
  ]);
  let changed = false;
  for (const name of names) {
    const mark = markOf(seen[name]);
    if (mark) {
      removed[name] = mark;
      changed = true;
    }
  }
  if (changed) writeMarks(REMOVED, removed);
}

// Android's picker answers later, through this callback (MainActivity onActivityResult): {path} or null.
let androidPick = null;
globalThis.__modsFolderPicked = (value) => {
  const done = androidPick;
  androidPick = null;
  done?.(value && typeof value === "object" ? value : null);
};
function bridge() {
  const desktop = globalThis.ShadowDesktop,
    android = globalThis.ShadowNative;
  if (typeof desktop?.modsFolder === "function")
    return {
      list: () => desktop.modsFolder(),
      read: (name) => desktop.readModFile(name),
      open:
        typeof desktop.openModsFolder === "function"
          ? () => desktop.openModsFolder()
          : null,
      choose:
        typeof desktop.chooseModsFolder === "function"
          ? () => desktop.chooseModsFolder()
          : null,
      reset:
        typeof desktop.resetModsFolder === "function"
          ? () => desktop.resetModsFolder()
          : null,
    };
  // Android streams a ZIP (MainActivity modFileResponse, Dec 12): fetched as a Blob, read in slices like a picked file,
  // up to 2 GB. Before, the whole ZIP came as Base64 text, which ran large card mods out of memory ("Java exception was
  // raised during method invocation", tKwNw's Era mods on Discord, Dec 11-12) and stopped at 64 MB.
  const stream =
    typeof android?.modsFolderFileUrl === "function"
      ? async (name) => {
          const url = android.modsFolderFileUrl(name);
          if (!url) throw Error("it could not be found.");
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) throw Error("it could not be read.");
          return response.blob();
        }
      : null;
  if (typeof android?.modsFolderList === "function")
    return {
      list: async () => JSON.parse(android.modsFolderList() || "null"),
      read: async (name) => android.readModFile(name),
      stream,
      open: null,
      choose:
        typeof android.modsFolderChoose === "function"
          ? () =>
              new Promise((resolve) => {
                androidPick?.(null);
                androidPick = resolve;
                if (!android.modsFolderChoose()) {
                  androidPick = null;
                  resolve(null);
                }
              })
          : null,
      reset:
        typeof android.modsFolderReset === "function"
          ? async () => JSON.parse(android.modsFolderReset() || "null")
          : null,
    };
  return null;
}
export const hasModsFolder = () => !!bridge();
export const canOpenModsFolder = () => !!bridge()?.open;
export async function openModsFolder() {
  const b = bridge();
  if (!b?.open) return false;
  return !!(await b.open());
}
export async function modsFolderPath() {
  try {
    return (await bridge()?.list())?.path || "";
  } catch {
    return "";
  }
}
export const canChooseModsFolder = () => !!bridge()?.choose;
// {path, custom} of the folder in use, or null when it can't be read.
export async function modsFolderInfo() {
  try {
    const f = await bridge()?.list();
    return f ? { path: String(f.path || ""), custom: !!f.custom } : null;
  } catch {
    return null;
  }
}
// The app's folder picker: the chosen folder's path, or '' when cancelled. Its ZIPs are installed by the caller (syncModsFolder).
export async function chooseModsFolder() {
  const b = bridge();
  if (!b?.choose) return "";
  const r = await b.choose();
  return r?.path ? String(r.path) : "";
}
// Back to the app's own folder: its path.
export async function resetModsFolder() {
  const b = bridge();
  if (!b?.reset) return "";
  const r = await b.reset();
  return r?.path ? String(r.path) : "";
}

function bytesOf(base64) {
  const text = atob(String(base64 || "")),
    bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

// Returns {installed:[names], problems:[text]}. Never throws: a folder that can't be read only skips this step.
// Each ZIP's mark is saved as soon as it is done, and "trying N" while it is read (Dec 12): before, the marks were saved
// only after the last ZIP, so a start that stopped during a large one (the game closed, or out of memory) tried every
// ZIP again at the next start, and a mod removed in the Mods window came back from its ZIP. A ZIP that stops two
// starts in a row is left for the Mods window's "Install a mod...". onProgress(text) says which ZIP is being read.
export async function syncModsFolder({ onProgress = null } = {}) {
  const out = { installed: [], problems: [] },
    b = bridge();
  if (!b) return out;
  let folder;
  try {
    folder = await b.list();
  } catch {
    return out;
  }
  const files = Array.isArray(folder?.files)
    ? folder.files.filter((f) => /\.(zip|ygomod)$/i.test(String(f?.name || "")))
    : [];
  let seen = {};
  try {
    seen = JSON.parse(localStorage.getItem(SEEN) || "{}") || {};
  } catch {}
  if (!seen || typeof seen !== "object") seen = {};
  // ZIPs no longer in the folder are forgotten; the others keep their marks until they are done.
  const listed = new Set(files.map((f) => String(f.name)));
  for (const name of Object.keys(seen))
    if (!listed.has(name)) delete seen[name];
  const save = () => {
    try {
      localStorage.setItem(SEEN, JSON.stringify(seen));
    } catch {}
  };
  save();
  for (const file of files) {
    const name = String(file.name),
      bytes = Number(file.size) || 0,
      mark = `${bytes}:${Number(file.modified) || 0}`;
    // Removed in the Mods window: stays out while unchanged; a changed ZIP (a new version) installs again.
    const removed = readMarks(REMOVED);
    if (name in removed) {
      if (removed[name] === mark) {
        if (seen[name] !== mark) {
          seen[name] = mark;
          save();
        }
        continue;
      }
      delete removed[name];
      writeMarks(REMOVED, removed);
    }
    if (seen[name] === mark && !readMarks(AGAIN)[name]) continue;
    const tries =
      String(seen[name] || "").startsWith(`trying `) &&
      String(seen[name]).endsWith(` ${mark}`)
        ? Number(String(seen[name]).split(" ")[1]) || 1
        : 0;
    if (tries >= 2) {
      seen[name] = mark;
      save();
      out.problems.push(
        `Mods folder: ${name} stopped the game twice while it was installed, so it was skipped. Install it with "Install a mod…" in the Mods window.`,
      );
      continue;
    }
    seen[name] = `trying ${tries + 1} ${mark}`;
    save();
    try {
      const limit = b.stream ? MAX_MOD_BYTES : BASE64_BYTES;
      if (bytes > limit)
        throw Error(
          `larger than ${Math.round(limit / 1048576)} MB. Install it with "Install a mod…" in the Mods window instead.`,
        );
      onProgress?.(`Installing ${name} from the mods folder…`);
      let zip;
      if (b.stream) zip = await b.stream(name);
      else {
        const text = await b.read(name);
        if (!text) throw Error("it could not be read.");
        zip = bytesOf(text);
      }
      const files = await readZip(zip),
        info = await inspectMod(files);
      {
        const ids = readMarks(IDS);
        ids[name] = info.manifest.id;
        writeMarks(IDS, ids);
      }
      const old = await getModInfo(info.manifest.id);
      // Removed in the Mods window while this ZIP was read (a large one goes on after the game has started): not saved.
      if (readMarks(REMOVED)[name] === mark) {
        seen[name] = mark;
        save();
        continue;
      }
      // The same version already installed (from the Mods window): nothing to do, unless its stored files were lost.
      const again = readMarks(AGAIN);
      if (!(old && old.hash === info.hash) || again[name]) {
        delete again[name];
        writeMarks(AGAIN, again);
        await installMod({ files, ...info }, { from: name });
        out.installed.push(
          info.code.length
            ? `${info.manifest.name} (has code: open Mods to trust it)`
            : info.manifest.name,
        );
      }
    } catch (error) {
      out.problems.push(
        `Mods folder: ${name} was not installed: ${error?.message || error}`,
      );
    }
    seen[name] = mark;
    save();
  }
  return out;
}
