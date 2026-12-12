// The installed apps' "mods" folder (user 2026-12-07): ZIPs put there are installed when the game starts, before the
// mod loader reads the installed mods, so they load on that same start. The folder and its README.txt are made by the
// app (Windows/Linux launcher: ShadowDesktop.modsFolder/readModFile/openModsFolder; Android: ShadowNative.modsFolderList
// and readModFile). Each ZIP is installed once per name, size and date: removing the mod in the Mods window keeps it
// removed until the ZIP changes, and deleting the ZIP does not uninstall the mod. The webapp has no folder.
// Players choose the folder (user, Dec 10: "allow players to choose in which directory their mods are installed"):
// "Change mods folder…" in the Mods window opens the app's folder picker (Windows launcher build 8, Linux build 4:
// ShadowDesktop.chooseModsFolder/resetModsFolder; Android: ShadowNative.modsFolderChoose/modsFolderReset, which answers
// through globalThis.__modsFolderPicked as its system picker returns later). The list says {custom: true} then.
// Imported by mod-loader.js and mod-manager.js.
import { readZip } from './mod-zip.js';
import { inspectMod } from './mod-format.js';
import { getMod, installMod } from './mod-store.js';

// localStorage 'ygo-mods-folder-v1' = {zipName: "<size>:<modified>"}: the ZIPs already handled, so each is installed once
// (key must stay). A ZIP over MAX_BYTES is left to the Mods window.
const SEEN = 'ygo-mods-folder-v1',
  MAX_BYTES = 64 * 1024 * 1024;

// Android's picker answers later, through this callback (MainActivity onActivityResult): {path} or null.
let androidPick = null;
globalThis.__modsFolderPicked = value => {
  const done = androidPick;
  androidPick = null;
  done?.(value && typeof value === 'object' ? value : null);
};
// The native side the app offers (desktop launcher ShadowDesktop or Android ShadowNative) as one shape
// {list, read, open, choose, reset}; null in the webapp. open/choose/reset are null when the app is too old for them.
function bridge() {
  const desktop = globalThis.ShadowDesktop,
    android = globalThis.ShadowNative;
  if (typeof desktop?.modsFolder === 'function')
    return {
      list: () => desktop.modsFolder(),
      read: name => desktop.readModFile(name),
      open: typeof desktop.openModsFolder === 'function' ? () => desktop.openModsFolder() : null,
      choose: typeof desktop.chooseModsFolder === 'function' ? () => desktop.chooseModsFolder() : null,
      reset: typeof desktop.resetModsFolder === 'function' ? () => desktop.resetModsFolder() : null
    };
  if (typeof android?.modsFolderList === 'function')
    return {
      list: async () => JSON.parse(android.modsFolderList() || 'null'),
      read: async name => android.readModFile(name),
      open: null,
      choose:
        typeof android.modsFolderChoose === 'function'
          ? () =>
              new Promise(resolve => {
                androidPick?.(null);
                androidPick = resolve;
                if (!android.modsFolderChoose()) {
                  androidPick = null;
                  resolve(null);
                }
              })
          : null,
      reset:
        typeof android.modsFolderReset === 'function'
          ? async () => JSON.parse(android.modsFolderReset() || 'null')
          : null
    };
  return null;
}
// True in the installed apps (they have a mods folder).
export const hasModsFolder = () => !!bridge();
// True when the app can open the folder in the file manager.
export const canOpenModsFolder = () => !!bridge()?.open;
// Opens the folder in the system file manager; false when not possible.
export async function openModsFolder() {
  const native = bridge();
  if (!native?.open) return false;
  return !!(await native.open());
}
// The folder's path as text, or '' when unknown.
export async function modsFolderPath() {
  try {
    return (await bridge()?.list())?.path || '';
  } catch {
    return '';
  }
}
// True when the app has a folder picker (newer launchers).
export const canChooseModsFolder = () => !!bridge()?.choose;
// {path, custom} of the folder in use, or null when it can't be read.
export async function modsFolderInfo() {
  try {
    const folder = await bridge()?.list();
    return folder ? { path: String(folder.path || ''), custom: !!folder.custom } : null;
  } catch {
    return null;
  }
}
// The app's folder picker: the chosen folder's path, or '' when cancelled. Its ZIPs are installed by the caller (syncModsFolder).
export async function chooseModsFolder() {
  const native = bridge();
  if (!native?.choose) return '';
  const chosen = await native.choose();
  return chosen?.path ? String(chosen.path) : '';
}
// Back to the app's own folder: its path.
export async function resetModsFolder() {
  const native = bridge();
  if (!native?.reset) return '';
  const folder = await native.reset();
  return folder?.path ? String(folder.path) : '';
}

// Decodes the base64 text the native side sends back for a file.
function bytesOf(base64) {
  const text = atob(String(base64 || '')),
    bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

// Returns {installed:[names], problems:[text]}. Never throws: a folder that can't be read only skips this step.
export async function syncModsFolder() {
  const out = { installed: [], problems: [] },
    native = bridge();
  if (!native) return out;
  let folder;
  try {
    folder = await native.list();
  } catch {
    return out;
  }
  const files = Array.isArray(folder?.files)
    ? folder.files.filter(file => /\.(zip|ygomod)$/i.test(String(file?.name || '')))
    : [];
  let seen = {};
  try {
    seen = JSON.parse(localStorage.getItem(SEEN) || '{}') || {};
  } catch {}
  const next = {};
  for (const file of files) {
    const name = String(file.name),
      mark = `${Number(file.size) || 0}:${Number(file.modified) || 0}`;
    next[name] = mark;
    if (seen[name] === mark) continue;
    try {
      if (Number(file.size) > MAX_BYTES) throw Error('larger than 64 MB. Install it from the Mods window instead.');
      const files = await readZip(bytesOf(await native.read(name))),
        info = await inspectMod(files);
      // `old.hash` is the mod's content hash (mod-format.js inspectMod).
      const old = await getMod(info.manifest.id);
      // The same version already installed (from the Mods window): nothing to do.
      if (!(old && old.hash === info.hash)) {
        await installMod({ files, ...info });
        out.installed.push(
          info.code.length ? `${info.manifest.name} (has code: open Mods to trust it)` : info.manifest.name
        );
      }
    } catch (error) {
      out.problems.push(`Mods folder: ${name} was not installed: ${error?.message || error}`);
    }
  }
  try {
    localStorage.setItem(SEEN, JSON.stringify(next));
  } catch {}
  return out;
}
