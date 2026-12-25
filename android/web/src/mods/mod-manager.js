// Mod Manager (docs/modding/DESIGN.md, 2026-12-01): opened from the Mods icon under the Discord icon on the main menu.
// Install (ZIP), turn on/off, load order, export, remove. Changes apply after a restart, because mods are merged into
// the game's files while it starts (mod-loader.js).
// Imported by mobile.js (the Mods button).
import { readZip, writeZip } from "./mod-zip.js";
import { inspectMod, describeMod, modIcon } from "./mod-format.js";
import {
  listMods,
  installMod,
  updateMod,
  deleteMod,
  moveMod,
  getMod,
  getModInfo,
} from "./mod-store.js";
import { modsInfo, usesOwnSave } from "./mod-loader.js";
import { optionsMarkup, readOptionInputs } from "./mod-options.js";
import {
  canOpenModsFolder,
  openModsFolder,
  canChooseModsFolder,
  chooseModsFolder,
  resetModsFolder,
  modsFolderInfo,
  syncModsFolder,
  keepRemoved,
} from "./mod-folder.js";
import {
  updateRowMarkup,
  updateNotesMarkup,
  downloadUpdate,
  checkModUpdates,
  setAutoUpdate,
  updateInstalled,
} from "./mod-updates.js";
import {
  listBackups,
  requestRestore,
  backupsMarkup,
} from "./mod-save-backup.js";
import { downloadFromLink, checkLink, linkRowMarkup } from "./mod-link.js";
import {
  queueRemoval,
  removalDone,
  askRecovery,
  removeAllMods,
} from "./mod-recovery.js";
import {
  withTask,
  notify,
  dismiss,
  clearMessages,
  setFallbackToast,
  statusMarkup,
  STEP,
} from "./mod-status.js";

const esc = (text) =>
  String(text ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
// "Make a mod" opens the Mod Maker outside the game (user 2026-12-09: "a 'make a mod' button that sends to the mod maker
// (in a new tab)", in every version). A clicked target="_blank" https link is what each version sends to the browser:
// a new tab on the web, the default browser in the Windows app (launcher build 5+; older launchers get the link copied by
// mobile.js) and the Linux app, and an outside app on Android (MainActivity lets this host out, like discord.gg).
// Bytes in a megabyte (1024 * 1024).
const BYTES_PER_MB = 1048576;
// Milliseconds an exported mod's download URL stays valid before it is freed.
const EXPORT_URL_LIFETIME = 30000;
export const MOD_MAKER_URL = "https://mod-maker.ygo-rogue.pages.dev/";
// Opens MOD_MAKER_URL through a throwaway link click (see the note above).
function openModMaker() {
  const link = document.createElement("a");
  link.href = MOD_MAKER_URL;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}
// Markup of a manager button; clicks are handled by the delegated listener at the bottom via data-mod-do and data-mod.
const button = (label, action, id = "", className = "") =>
  `<button class="${className}" data-mod-do="${action}"${id ? ` data-mod="${esc(id)}"` : ""}>${esc(label)}</button>`;
// Human size: kB below 1 MB, else MB.
const size = (bytes) =>
  bytes > BYTES_PER_MB
    ? (bytes / BYTES_PER_MB).toFixed(1) + " MB"
    : Math.max(1, Math.round(bytes / 1024)) + " kB";
// ui: the game's window helpers (set by openModManager). pending: a mod ZIP read but not yet confirmed by the player
// ({files, info, update?}). changed: something needs a restart (shows the note). iconURLs: object URLs to free on re-render.
// saveFor: {id, then} while the 'which save' window is open (then = 'install' | 'toggle' | 'change').
let ui = null,
  pending = null,
  changed = false,
  iconURLs = [],
  saveFor = null;
// The mod's icon on the left of its row (the Mods button's plus when it has none). URLs are freed at the next render.
const PIECE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/></svg>';
// A mod in the list (mod-store.js listMods, getModInfo) has no files: its icon is kept as a picture (meta record).
function icon(files, manifest, stored = null) {
  const blob = files ? modIcon(files, manifest) : stored;
  if (!blob) return `<span class="mod-icon none">${PIECE}</span>`;
  const url = URL.createObjectURL(blob);
  iconURLs.push(url);
  return `<img class="mod-icon" src="${url}" alt="">`;
}
// Releases the blob: URLs of the icons drawn last time.
function freeIcons() {
  for (const url of iconURLs) URL.revokeObjectURL(url);
  iconURLs = [];
}

// Required mods (mod.json "requires", the Mod Maker's "Required mods") turn on with the mod that needs them, and
// the mods those need (user, 2026-12-12: "forces the other mod as well if players try to turn it on"). They play on
// the save the mod plays on. A required mod that is not installed, or has code the player has not trusted, is named.
export async function turnOnRequired(
  mod,
  {
    info = getModInfo,
    update = updateMod,
    toast = (text) => notify(text),
  } = {},
) {
  const seen = new Set([mod.id]),
    turned = [],
    missing = [],
    untrusted = [];
  const visit = async (needer) => {
    for (const dep of needer.manifest?.requires || []) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      const required = await info(dep);
      if (!required) {
        missing.push(`"${dep}"`);
        continue;
      }
      if (!required.enabled) {
        await update(dep, {
          enabled: true,
          ...(!required.saveChoice && mod.saveChoice
            ? { saveChoice: mod.saveChoice }
            : {}),
        });
        turned.push(required.manifest.name);
      }
      if (required.code?.length && !required.trusted)
        untrusted.push(required.manifest.name);
      await visit(required);
    }
  };
  await visit(mod);
  const name = mod.manifest.name,
    list = (names) =>
      names.length > 1
        ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
        : names[0];
  if (turned.length)
    toast(
      `${name} needs ${list(turned)}, so ${turned.length > 1 ? "they are" : "it is"} on too.`,
    );
  if (missing.length)
    toast(
      `${name} needs ${list(missing)}, which ${missing.length > 1 ? "are" : "is"} not installed: get ${missing.length > 1 ? "them" : "it"} where you got ${name}.`,
    );
  if (untrusted.length)
    toast(
      `${list(untrusted)} ${untrusted.length > 1 ? "have" : "has"} code: choose Trust… on ${untrusted.length > 1 ? "them" : "it"} to use ${name}.`,
    );
  return { turned, missing, untrusted };
}

// Whether a mod is loaded in this start (its files and code in use).
const loadedNow = (id) =>
  modsInfo().mods.some((m) => String(m.id) === String(id));
// game: {dialog(title, html), toast(text), close()}
export async function openModManager(game) {
  ui = game;
  setFallbackToast(game.toast);
  clearMessages();
  await render();
}
// Opens one screen of the Mods window, with the status area of running mod work and its messages on top (mod-status.js).
const show = (title, html) => ui.dialog(title, statusMarkup() + html);

// Draws the Mods window: notes, install buttons and one row per installed mod, in load order.
async function render() {
  freeIcons();
  const info = modsInfo(),
    mods = await listMods({ repair: true }).catch((error) => {
      notify(error.message, { kind: "error" });
      return [];
    });
  const loaded = new Set(info.mods.map((mod) => mod.id));
  const folderInfo = canChooseModsFolder() ? await modsFolderInfo() : null; // a chosen folder adds "Default mods folder"
  const notes = [];
  if (info.restored)
    notes.push(
      `<p class="mod-note">Your save was put back to the copy from ${esc(new Date(info.restored.at).toLocaleString())}.</p>`,
    );
  if (info.skipped)
    notes.push(
      `<p class="mod-note warn">Skipped after a failed start: ${esc(info.skipped.join(", "))}.</p>`,
    );
  for (const problem of info.problems)
    notes.push(`<p class="mod-note warn">${esc(problem)}</p>`);
  if (changed)
    notes.push(
      `<p class="mod-note">Restart the game to apply your changes.</p>`,
    );
  if (info.test)
    notes.push(
      `<p class="mod-note">Testing ${esc(info.test.name)} from the Mod Maker.</p>`,
    );
  const rows = mods
    .map((mod, i) => {
      const off = !mod.enabled,
        blocked = mod.code.length && !mod.trusted,
        status = blocked
          ? "Needs your trust"
          : off
            ? "Off"
            : loaded.has(mod.id)
              ? "On"
              : "On after restart";
      return `<li class="mod-row${off ? " off" : ""}">${icon(null, mod.manifest, mod.icon)}<div class="mod-main"><b>${esc(mod.manifest.name)}</b> <small>v${esc(mod.manifest.version)}${mod.manifest.author ? " · " + esc(mod.manifest.author) : ""} · ${size(mod.size)}</small>
   ${mod.manifest.description ? `<p>${esc(mod.manifest.description)}</p>` : ""}
   <p class="muted">${esc((mod.changes || []).join(" · ") || "No changes found.")}</p>
   ${mod.code.length ? `<p class="mod-code">Contains code (${mod.code.length} file${mod.code.length > 1 ? "s" : ""}).</p>` : ""}
   ${mod.looksOnly ? "" : `<p class="muted mod-save"><span>${usesOwnSave(mod) ? "Plays on a separate save for this mod." : "Plays on your normal save."}</span> ${button("Change save…", "save-choice", mod.id)}</p>`}
   <small class="mod-status">${esc(status)}</small>${updateRowMarkup(mod, button)}</div>
   <div class="mod-actions">${blocked ? button("Trust…", "trust", mod.id) : button(off ? "Turn on" : "Turn off", "toggle", mod.id)}
   ${button("▲", "up", mod.id, i === 0 ? "hidden" : "")}${button("▼", "down", mod.id, i === mods.length - 1 ? "hidden" : "")}
   ${mod.manifest.options?.length ? button("Options…", "options", mod.id) : ""}${button("Export", "export", mod.id)}${button("Remove", "remove", mod.id, "danger")}</div></li>`;
    })
    .join("");
  show(
    "Mods",
    `<div class="mod-manager">${notes.join("")}
  <p class="muted">Select a mod's .zip file to install it.</p>
  <div class="actions">${button("Install a mod…", "import", "", "primary")}${button("Save copies…", "backups")}${canOpenModsFolder() ? button("Open mods folder", "folder") : ""}${canChooseModsFolder() ? button("Change mods folder…", "folder-choose") : ""}${folderInfo?.custom ? button("Default mods folder", "folder-reset") : ""}${mods.some((mod) => mod.manifest.updateUrl) ? button("Check for updates", "check-updates") : ""}${button("Make a mod", "maker")}${mods.length ? button("Remove all mods…", "remove-all") : ""}${button("Restart game", "restart")}</div>
  ${linkRowMarkup(button)}
  <input id="mod-file" type="file" accept=".zip,.ygomod,application/zip" hidden>
  ${mods.length ? `<ol class="mod-list">${rows}</ol>` : '<p class="muted">No mods installed yet.</p>'}</div>`,
  );
}

// The install/update confirmation window. `old` is the installed record being replaced, if any. Mods with code ask for trust.
function confirmInstall({ manifest, code, size: bytes }, files, old) {
  const changes = describeMod(files);
  freeIcons();
  show(
    "Install mod",
    `<div class="mod-manager"><p class="mod-head">${icon(files, manifest)}<span><b>${esc(manifest.name)}</b> v${esc(manifest.version)}${manifest.author ? " by " + esc(manifest.author) : ""} · ${size(bytes)}</span></p>
  ${old ? `<p class="muted">Replaces the installed v${esc(old.manifest.version)}.</p>${updateNotesMarkup(files, manifest, old.manifest.version)}` : ""}
  ${manifest.description ? `<p>${esc(manifest.description)}</p>` : ""}
  <p class="muted">${esc(changes.join(" · ") || "No changes found.")}</p>
  ${code.length ? `<div class="mod-warning"><b>This mod contains code.</b><p>Only install it if you trust its maker.</p></div>` : ""}
  <div class="actions">${button(code.length ? "Trust and install" : "Install", "install-confirm", "", "primary")}${button("Cancel", "back")}</div></div>`,
  );
}

// Which save a mod plays on (user, Dec 10: "allow player to decide if they want to make a new save for a mod or not"),
// asked when a mod that changes the game is installed or turned on, and from "Change save…". Looks-only mods (sleeves,
// music...) never ask. The choice is kept on the mod's record (mod-store.js) and used from the next start
// (mod-loader.js usesOwnSave); nothing is copied or deleted, so either save is still there when the player switches back.
function chooseSave(mod, then) {
  saveFor = { id: mod.id, then };
  freeIcons();
  const own = usesOwnSave(mod);
  show(
    "Which save should this mod use?",
    `<div class="mod-manager"><p class="mod-head">${icon(mod.files, mod.manifest, mod.icon)}<span><b>${esc(mod.manifest.name)}</b> v${esc(mod.manifest.version)}</span></p>
  <p class="muted"><b>A separate save</b>: <span>Starts fresh. Your normal save stays as it is.</span></p>
  <p class="muted"><b>My normal save</b>: <span>Keeps your progress. What you earn with the mod stays in it.</span></p>
  <div class="actions">${button("A separate save", "save-own", mod.id, own ? "primary" : "")}${button("My normal save", "save-normal", mod.id, own ? "" : "primary")}${button(then === "toggle" ? "Cancel" : "Back", "back")}</div></div>`,
  );
}

// Installing from a GitHub link (mod-link.js): the download opens the same install window as a .zip file.
// Downloads a mod from a pasted GitHub link and opens the install confirmation.
async function installFromLink(url) {
  if (!String(url || "").trim())
    throw Error("Paste a mod's GitHub link first.");
  const source = checkLink(url);
  const { files, info } = await withTask(
    { label: source.label, step: STEP.download, unit: "bytes" },
    (task) => downloadFromLink(url, task),
  );
  pending = { files, info };
  confirmInstall(info, files, await getModInfo(info.manifest.id));
}

// Enter in the link field installs, like the button next to it.
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target?.id === "mod-link") {
    e.preventDefault();
    document.querySelector('[data-mod-do="link-go"]')?.click();
  }
});

// A large mod takes a while to remove: the window says what it is doing, or it looks like nothing happened (tKwNw on
// Discord, Dec 12: Remove "seems to do nothing"). Reading and installing show in the status area instead (mod-status.js).
const LARGE = 8 * 1048576;
function busy(title, text) {
  freeIcons();
  show(title, `<div class="mod-manager mod-busy"><p>${esc(text)}</p></div>`);
}

// Reads a picked ZIP, checks it (inspectMod) and opens the confirmation window. The status area shows the files read
// (BabblesBaffoon on Discord, Dec 12: "Whenever I click install then pick the zip the window closes and nothing happens").
async function importFile(file) {
  if (/\.rar$/i.test(file.name))
    throw Error(
      "RAR mods cannot be read yet. Ask the mod maker for the ZIP version.",
    );
  const { files, info } = await withTask(
    {
      label: `${file.name} (${size(file.size)})`,
      step: STEP.read,
      unit: "files",
    },
    async (task) => {
      const files = await readZip(file, {
        onProgress: (done, total) => task.progress(done, total),
      });
      task.step(STEP.check);
      return { files, info: await inspectMod(files) };
    },
  );
  pending = { files, info };
  confirmInstall(info, files, await getModInfo(info.manifest.id));
}

// Saves the installed mod as <id>-<version>.zip: through the Android bridge when present, else a download link.
async function exportMod(id) {
  const mod = await getMod(id);
  if (!mod) return;
  const blob = await writeZip(mod.files),
    name = `${mod.manifest.id}-${mod.manifest.version}.zip`;
  if (globalThis.ShadowNative?.saveModFile) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(Error("Could not prepare the mod file."));
      reader.readAsDataURL(blob);
    });
    if (!ShadowNative.saveModFile(name, data))
      throw Error(
        "Could not open the save window. Finish any open save window and try again.",
      );
    return;
  }
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), EXPORT_URL_LIFETIME);
  notify("Mod download started.");
}

// One capturing click handler for every [data-mod-do] button in the Mods windows (capture, so other handlers never see them).
document.addEventListener(
  "click",
  async (e) => {
    const clicked = e.target?.closest?.("[data-mod-do]");
    if (!clicked || !ui) return;
    e.preventDefault();
    e.stopPropagation();
    const action = clicked.dataset.modDo,
      id = clicked.dataset.mod;
    try {
      if (action === "import") {
        document.querySelector("#mod-file")?.click();
        return;
      }
      if (action === "maker") {
        openModMaker();
        return;
      }
      if (action === "status-dismiss") {
        dismiss(id);
        return;
      }
      if (action === "restart") {
        location.reload();
        return;
      }
      if (action === "folder") {
        if (!(await openModsFolder()))
          notify("Could not open the mods folder.", { kind: "error" });
        return;
      }
      // A chosen folder (user, Dec 10): its ZIPs are installed now, as at a start.
      if (action === "folder-choose" || action === "folder-reset") {
        const path =
          action === "folder-choose"
            ? await chooseModsFolder()
            : await resetModsFolder();
        if (!path) return;
        const synced = await withTask({ label: path, step: STEP.install }, () =>
          syncModsFolder(),
        );
        if (synced.installed.length) changed = true;
        notify(
          `Mods folder: ${path}${synced.installed.length ? ` · installed ${synced.installed.join(", ")}` : ""}`,
          {
            kind: "done",
            restart: synced.installed.length > 0,
          },
        );
        for (const problem of synced.problems)
          notify(problem, { kind: "error" });
        await render();
        return;
      }
      if (action === "back") {
        pending = null;
        saveFor = null;
        await render();
        return;
      }
      if (action === "backups") {
        show(
          "Save copies",
          backupsMarkup(await listBackups().catch(() => []), { esc, button }),
        );
        return;
      }
      if (action === "backup-restore") {
        show(
          "Restore a save copy",
          '<div class="mod-manager"><p>Put your save back to this copy? Your current save is kept as a copy too. The game restarts.</p>' +
            `<div class="actions">${button("Restore", "backup-restore-confirm", id, "primary")}${button("Back", "backups")}</div></div>`,
        );
        return;
      }
      if (action === "backup-restore-confirm") {
        requestRestore(id);
        location.reload();
        return;
      }
      if (action === "link-go") {
        await installFromLink(document.querySelector("#mod-link")?.value);
        return;
      }
      if (action === "install-confirm" && pending) {
        const { files, info, update } = pending;
        pending = null;
        const old = await getModInfo(info.manifest.id);
        await render();
        await withTask({ label: info.manifest.name, step: STEP.install }, () =>
          installMod({ files, ...info }, { trusted: info.code.length > 0 }),
        );
        if (update) updateInstalled(update);
        changed = true;
        notify(
          `${info.manifest.name} v${info.manifest.version} installed. Restart the game to use it.`,
          { kind: "done", restart: true },
        );
        // A new mod that changes the game asks which save it plays on (an update keeps the choice made before).
        const mod = await getModInfo(info.manifest.id);
        if (mod?.enabled && !old?.saveChoice && !mod.looksOnly) {
          chooseSave(mod, "install");
          return;
        }
        if (mod?.enabled) await turnOnRequired(mod);
        await render();
        return;
      }
      if (
        (action === "save-own" || action === "save-normal") &&
        saveFor?.id === id
      ) {
        const { then } = saveFor;
        saveFor = null;
        const choice = action === "save-own" ? "own" : "normal";
        const mod = await getModInfo(id);
        if (!mod) {
          await render();
          return;
        }
        if (
          then === "toggle" ||
          mod.saveChoice !== choice ||
          usesOwnSave(mod) !== (choice === "own")
        )
          changed = true;
        await updateMod(id, {
          saveChoice: choice,
          ...(then === "toggle" ? { enabled: true } : {}),
        });
        if (then === "toggle" || then === "install")
          await turnOnRequired({ ...mod, saveChoice: choice });
        if (then === "change")
          notify("Restart the game to use this save.", { restart: true });
        await render();
        return;
      }
      if (action === "save-choice") {
        const mod = await getModInfo(id);
        if (mod) chooseSave(mod, "change");
        return;
      }
      // Updates (mod-updates.js): the offered ZIP goes through the same window as a ZIP the player picks.
      if (action === "update") {
        const mod = await getModInfo(id);
        const { files, info, old } = await withTask(
          {
            label: mod?.manifest.name || "Mod update",
            step: STEP.download,
            unit: "bytes",
          },
          (task) => downloadUpdate(id, task),
        );
        pending = { files, info, update: id };
        confirmInstall(info, files, old);
        return;
      }
      if (action === "auto-update") {
        const mod = await getModInfo(id);
        if (!mod) {
          await render();
          return;
        }
        await setAutoUpdate(id, !mod.autoUpdate);
        await render();
        return;
      }
      if (action === "check-updates") {
        const result = await withTask(
          { label: "Your mods", step: STEP.updates, unit: "mods" },
          (task) => checkModUpdates({ force: true, task }),
        );
        for (const problem of result.problems)
          notify(problem, { kind: "error" });
        for (const name of result.installed)
          notify(`${name} installed. Restart the game to use it.`, {
            kind: "done",
            restart: true,
          });
        if (result.installed.length) changed = true;
        const waiting =
          Object.keys(result.offers).length - result.installed.length;
        if (waiting > 0)
          notify(
            `${waiting === 1 ? "An update is" : `${waiting} updates are`} ready: choose Update on the mod.`,
          );
        if (!result.problems.length && !Object.keys(result.offers).length)
          notify("Your mods are up to date.", { kind: "done" });
        await render();
        return;
      }
      if (action === "toggle") {
        const mod = await getModInfo(id);
        if (!mod) {
          await render();
          return;
        }
        if (!mod.enabled && !mod.looksOnly) {
          chooseSave(mod, "toggle");
          return;
        }
        await updateMod(id, { enabled: !mod.enabled });
        if (!mod.enabled) await turnOnRequired(mod);
        changed = true;
        await render();
        return;
      }
      if (action === "trust") {
        const mod = await getMod(id);
        if (!mod) {
          await render();
          return;
        }
        confirmInstall(
          { manifest: mod.manifest, code: mod.code, size: mod.size },
          mod.files,
          null,
        );
        pending = {
          files: mod.files,
          info: {
            manifest: mod.manifest,
            code: mod.code,
            hash: mod.hash,
            size: mod.size,
          },
        };
        return;
      }
      if (action === "up" || action === "down") {
        await moveMod(id, action === "up" ? -1 : 1);
        changed = true;
        await render();
        return;
      }
      if (action === "export") {
        await exportMod(id);
        return;
      }
      // The mod's options (mod.json "options", mod-options.js): saved on its record, used from the next start.
      if (action === "options") {
        const mod = await getModInfo(id);
        if (!mod) return;
        freeIcons();
        show(
          `${mod.manifest.name}: options`,
          `<div class="mod-manager">${optionsMarkup(mod, esc)}<div class="mod-actions">${button("Save", "options-save", id)}${button("Back", "back")}</div></div>`,
        );
        return;
      }
      if (action === "options-save") {
        const mod = await getModInfo(id);
        if (!mod) return;
        await updateMod(id, {
          options: readOptionInputs(
            clicked.closest(".mod-manager") || document,
            mod,
          ),
        });
        changed = true;
        notify("Options saved. Restart the game to use them.", {
          kind: "done",
          restart: true,
        });
        await render();
        return;
      }
      // Asked in the game's own window: native confirm() is blocked in some WebViews and browsers.
      // Mods that need it are named (Dec 13): they stay installed, and the start says they miss it (mod-format.js loadOrder).
      if (action === "remove") {
        const mod = await getModInfo(id);
        if (!mod) {
          notify("This mod is no longer installed.", { kind: "error" });
          await render();
          return;
        }
        const needers = (await listMods().catch(() => []))
          .filter(
            (m) =>
              m.id !== mod.id &&
              (m.manifest.requires || []).includes(String(mod.id)),
          )
          .map((m) => m.manifest.name);
        freeIcons();
        show(
          "Remove mod",
          `<div class="mod-manager"><p class="mod-head">${icon(null, mod.manifest, mod.icon)}<span>Remove <b>${esc(mod.manifest.name)}</b> v${esc(mod.manifest.version)}?</span></p>${needers.length ? `<p class="muted">${esc(needers.join(", "))} ${needers.length > 1 ? "need" : "needs"} it and will not load without it.</p>` : ""}${loadedNow(mod.id) ? '<p class="muted">It is on right now, so the game restarts and removes it before it loads.</p>' : ""}${mod.from ? `<p class="muted">It came from ${esc(mod.from)} in the mods folder. It stays removed while that ZIP is unchanged; delete the ZIP there too if you no longer want it.</p>` : ""}<div class="actions">${button("Remove", "remove-confirm", mod.id, "danger")}${button("Cancel", "back")}</div></div>`,
        );
        return;
      }
      // Every mod at once (Discord Dec 19 #49, mod-recovery.js): asked in its own window, then the game restarts without mods.
      if (action === "remove-all") {
        if ((await askRecovery("menu")) !== "rebuild") return;
        busy("Remove all mods", "Removing every mod…");
        const result = await removeAllMods();
        if (!result.ok) {
          notify(result.problem, { kind: "error" });
          await render();
          return;
        }
        location.reload();
        return;
      }
      // The mod's ZIP in the mods folder stays out while unchanged (mod-folder.js keepRemoved), and the removal is checked:
      // a mod still listed afterwards says so instead of looking removed (Discord, Dec 13).
      if (action === "remove-confirm") {
        const mod = await getModInfo(id);
        if (mod?.size > LARGE)
          busy("Remove mod", `Removing ${mod.manifest.name}…`);
        if (mod) keepRemoved(mod);
        // Discord Dec 19 #49: marked first, so a removal that stops the game is finished at the next start (mod-recovery.js).
        // A mod that is loaded right now (its files and code in use) is removed at the next start, before it loads.
        const key = mod?.id ?? id;
        queueRemoval(key, mod?.manifest?.name);
        if (loadedNow(key)) {
          busy(
            "Remove mod",
            `The game restarts to remove ${mod?.manifest?.name || "the mod"}…`,
          );
          setTimeout(() => location.reload(), 400);
          return;
        }
        await deleteMod(key);
        removalDone(key);
        changed = true;
        if (await getModInfo(id).catch(() => null))
          notify(
            "The mod could not be removed. Restart the game and try again.",
            { kind: "error", restart: true },
          );
        else if (mod) notify(`${mod.manifest.name} removed.`, { kind: "done" });
        await render();
        return;
      }
    } catch (error) {
      reportError(error);
    }
  },
  true,
);

// An error of mod work: a task already reported it (withTask); others become an error message. A busy screen goes back
// to the list, where the message shows.
async function reportError(error) {
  console.error(error);
  if (!error?.reported)
    notify(error?.message || String(error), { kind: "error" });
  if (document.querySelector(".mod-busy")) await render().catch(() => {});
}

// The hidden file input of the Install button: reads the chosen ZIP.
document.addEventListener("change", async (e) => {
  if (e.target?.id !== "mod-file" || !ui) return;
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    await importFile(file);
  } catch (error) {
    await reportError(error);
  }
});
