// The installed apps' "mods" folder (user 2026-12-07): ZIPs put there are installed when the game starts, before the
// mod loader reads the installed mods, so they load on that same start. The folder and its README.txt are made by the
// app (Windows/Linux launcher: ShadowDesktop.modsFolder/readModFile/openModsFolder; Android: ShadowNative.modsFolderList
// and readModFile). Each ZIP is installed once per name, size and date: removing the mod in the Mods window keeps it
// removed until the ZIP changes, and deleting the ZIP does not uninstall the mod. The webapp has no folder.
import { readZip } from './mod-zip.js';
import { inspectMod } from './mod-format.js';
import { getMod, installMod } from './mod-store.js';

const SEEN = 'ygo-mods-folder-v1',
  MAX_BYTES = 64 * 1024 * 1024;

function bridge() {
  const desktop = globalThis.ShadowDesktop,
    android = globalThis.ShadowNative;
  if (typeof desktop?.modsFolder === 'function')
    return {
      list: () => desktop.modsFolder(),
      read: name => desktop.readModFile(name),
      open: typeof desktop.openModsFolder === 'function' ? () => desktop.openModsFolder() : null
    };
  if (typeof android?.modsFolderList === 'function')
    return {
      list: async () => JSON.parse(android.modsFolderList() || 'null'),
      read: async name => android.readModFile(name),
      open: null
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
    return (await bridge()?.list())?.path || '';
  } catch {
    return '';
  }
}

function bytesOf(base64) {
  const text = atob(String(base64 || '')),
    bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

// Returns {installed:[names], problems:[text]}. Never throws: a folder that can't be read only skips this step.
export async function syncModsFolder() {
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
    ? folder.files.filter(f => /\.(zip|ygomod)$/i.test(String(f?.name || '')))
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
      const files = await readZip(bytesOf(await b.read(name))),
        info = await inspectMod(files);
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
