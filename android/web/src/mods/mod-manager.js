// Mod Manager (docs/modding/DESIGN.md, 2026-12-01): opened from the Mods icon under the Discord icon on the main menu.
// Install (ZIP), turn on/off, load order, export, remove. Changes apply after a restart, because mods are merged into
// the game's files while it starts (mod-loader.js).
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

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
// "Make a mod" opens the Mod Maker outside the game (user 2026-12-09: "a 'make a mod' button that sends to the mod maker
// (in a new tab)", in every version). A clicked target="_blank" https link is what each version sends to the browser:
// a new tab on the web, the default browser in the Windows app (launcher build 5+; older launchers get the link copied by
// mobile.js) and the Linux app, and an outside app on Android (MainActivity lets this host out, like discord.gg).
export const MOD_MAKER_URL = "https://mod-maker.ygo-rogue.pages.dev/";
function openModMaker() {
  const a = document.createElement("a");
  a.href = MOD_MAKER_URL;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
}
const button = (label, act, id = "", cls = "") =>
  `<button class="${cls}" data-mod-do="${act}"${id ? ` data-mod="${esc(id)}"` : ""}>${esc(label)}</button>`;
const size = (n) =>
  n > 1048576
    ? (n / 1048576).toFixed(1) + " MB"
    : Math.max(1, Math.round(n / 1024)) + " kB";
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
    toast = (text) => ui?.toast(text),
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

// game: {dialog(title, html), toast(text), close()}
export async function openModManager(game) {
  ui = game;
  await render();
}

async function render() {
  freeIcons();
  const info = modsInfo(),
    mods = await listMods({ repair: true }).catch((error) => {
      ui.toast(error.message);
      return [];
    });
  const loaded = new Set(info.mods.map((m) => m.id));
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
  for (const p of info.problems)
    notes.push(`<p class="mod-note warn">${esc(p)}</p>`);
  if (changed)
    notes.push(
      `<p class="mod-note">Restart the game to apply your changes.</p>`,
    );
  if (info.test)
    notes.push(
      `<p class="mod-note">Testing ${esc(info.test.name)} from the Mod Maker.</p>`,
    );
  const rows = mods
    .map((m, i) => {
      const off = !m.enabled,
        blocked = m.code.length && !m.trusted,
        status = blocked
          ? "Needs your trust"
          : off
            ? "Off"
            : loaded.has(m.id)
              ? "On"
              : "On after restart";
      return `<li class="mod-row${off ? " off" : ""}">${icon(null, m.manifest, m.icon)}<div class="mod-main"><b>${esc(m.manifest.name)}</b> <small>v${esc(m.manifest.version)}${m.manifest.author ? " · " + esc(m.manifest.author) : ""} · ${size(m.size)}</small>
   ${m.manifest.description ? `<p>${esc(m.manifest.description)}</p>` : ""}
   <p class="muted">${esc((m.changes || []).join(" · ") || "No changes found.")}</p>
   ${m.code.length ? `<p class="mod-code">Contains code (${m.code.length} file${m.code.length > 1 ? "s" : ""}).</p>` : ""}
   ${m.looksOnly ? "" : `<p class="muted mod-save"><span>${usesOwnSave(m) ? "Plays on a separate save for this mod." : "Plays on your normal save."}</span> ${button("Change save…", "save-choice", m.id)}</p>`}
   <small class="mod-status">${esc(status)}</small>${updateRowMarkup(m, button)}</div>
   <div class="mod-actions">${blocked ? button("Trust…", "trust", m.id) : button(off ? "Turn on" : "Turn off", "toggle", m.id)}
   ${button("▲", "up", m.id, i === 0 ? "hidden" : "")}${button("▼", "down", m.id, i === mods.length - 1 ? "hidden" : "")}
   ${m.manifest.options?.length ? button("Options…", "options", m.id) : ""}${button("Export", "export", m.id)}${button("Remove", "remove", m.id, "danger")}</div></li>`;
    })
    .join("");
  ui.dialog(
    "Mods",
    `<div class="mod-manager">${notes.join("")}
  <p class="muted">Select a mod's .zip file to install it.</p>
  <div class="actions">${button("Install a mod…", "import", "", "primary")}${button("Save copies…", "backups")}${canOpenModsFolder() ? button("Open mods folder", "folder") : ""}${canChooseModsFolder() ? button("Change mods folder…", "folder-choose") : ""}${folderInfo?.custom ? button("Default mods folder", "folder-reset") : ""}${mods.some((m) => m.manifest.updateUrl) ? button("Check for updates", "check-updates") : ""}${button("Make a mod", "maker")}${button("Restart game", "restart")}</div>
  ${linkRowMarkup(button)}
  <input id="mod-file" type="file" accept=".zip,.ygomod,application/zip" hidden>
  ${mods.length ? `<ol class="mod-list">${rows}</ol>` : '<p class="muted">No mods installed yet.</p>'}</div>`,
  );
}

function confirmInstall({ manifest, code, size: bytes }, files, old) {
  const changes = describeMod(files);
  freeIcons();
  ui.dialog(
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
  ui.dialog(
    "Which save should this mod use?",
    `<div class="mod-manager"><p class="mod-head">${icon(mod.files, mod.manifest, mod.icon)}<span><b>${esc(mod.manifest.name)}</b> v${esc(mod.manifest.version)}</span></p>
  <p class="muted"><b>A separate save</b>: <span>Starts fresh. Your normal save stays as it is.</span></p>
  <p class="muted"><b>My normal save</b>: <span>Keeps your progress. What you earn with the mod stays in it.</span></p>
  <div class="actions">${button("A separate save", "save-own", mod.id, own ? "primary" : "")}${button("My normal save", "save-normal", mod.id, own ? "" : "primary")}${button(then === "toggle" ? "Cancel" : "Back", "back")}</div></div>`,
  );
}

// Installing from a GitHub link (mod-link.js): the download opens the same install window as a .zip file.
async function installFromLink(url) {
  if (!String(url || "").trim())
    throw Error("Paste a mod's GitHub link first.");
  checkLink(url);
  ui.toast("Downloading the mod…");
  const { files, info } = await downloadFromLink(url);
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

// A large mod takes a while to read, save or remove: the window says what it is doing and, while it reads, how many
// files are done, or the closed file picker looks like nothing happened (BabblesBaffoon on Discord, Dec 12: "Whenever I
// click install then pick the zip the window closes and nothing happens"; tKwNw: Remove "seems to do nothing").
const LARGE = 8 * 1048576;
function busy(title, text) {
  freeIcons();
  ui.dialog(
    title,
    `<div class="mod-manager"><p>${esc(text)}</p><p class="muted" id="mod-progress" role="status" aria-live="polite"></p></div>`,
  );
}
function showProgress(done, total) {
  const line = document.getElementById("mod-progress");
  if (!line) return;
  line.textContent =
    done < total
      ? `${done.toLocaleString("en")} of ${total.toLocaleString("en")} files read`
      : "Checking the mod…";
}

async function importFile(file) {
  if (/\.rar$/i.test(file.name))
    throw Error(
      "RAR mods cannot be read yet. Ask the mod maker for the ZIP version.",
    );
  const large = file.size > LARGE;
  if (large)
    busy(
      "Install mod",
      `Reading ${file.name} (${size(file.size)}). Large mods take a minute…`,
    );
  const files = await readZip(file, {
      onProgress: large ? showProgress : null,
    }),
    info = await inspectMod(files);
  pending = { files, info };
  confirmInstall(info, files, await getModInfo(info.manifest.id));
}

async function exportMod(id) {
  const mod = await getMod(id);
  if (!mod) return;
  const blob = await writeZip(mod.files),
    name = `${mod.manifest.id}-${mod.manifest.version}.zip`;
  if (globalThis.ShadowNative?.saveModFile) {
    const data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1]);
      r.onerror = () => reject(Error("Could not prepare the mod file."));
      r.readAsDataURL(blob);
    });
    if (!ShadowNative.saveModFile(name, data))
      throw Error(
        "Could not open the save window. Finish any open save window and try again.",
      );
    return;
  }
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  ui.toast("Mod download started.");
}

document.addEventListener(
  "click",
  async (e) => {
    const el = e.target?.closest?.("[data-mod-do]");
    if (!el || !ui) return;
    e.preventDefault();
    e.stopPropagation();
    const act = el.dataset.modDo,
      id = el.dataset.mod;
    try {
      if (act === "import") {
        document.querySelector("#mod-file")?.click();
        return;
      }
      if (act === "maker") {
        openModMaker();
        return;
      }
      if (act === "restart") {
        location.reload();
        return;
      }
      if (act === "folder") {
        if (!(await openModsFolder()))
          ui.toast("Could not open the mods folder.");
        return;
      }
      // A chosen folder (user, Dec 10): its ZIPs are installed now, as at a start.
      if (act === "folder-choose" || act === "folder-reset") {
        const path =
          act === "folder-choose"
            ? await chooseModsFolder()
            : await resetModsFolder();
        if (!path) return;
        const got = await syncModsFolder();
        if (got.installed.length) changed = true;
        ui.toast(
          `Mods folder: ${path}${got.installed.length ? ` · installed ${got.installed.join(", ")}` : ""}`,
        );
        for (const p of got.problems) ui.toast(p);
        await render();
        return;
      }
      if (act === "back") {
        pending = null;
        saveFor = null;
        await render();
        return;
      }
      if (act === "backups") {
        ui.dialog(
          "Save copies",
          backupsMarkup(await listBackups().catch(() => []), { esc, button }),
        );
        return;
      }
      if (act === "backup-restore") {
        ui.dialog(
          "Restore a save copy",
          '<div class="mod-manager"><p>Put your save back to this copy? Your current save is kept as a copy too. The game restarts.</p>' +
            `<div class="actions">${button("Restore", "backup-restore-confirm", id, "primary")}${button("Back", "backups")}</div></div>`,
        );
        return;
      }
      if (act === "backup-restore-confirm") {
        requestRestore(id);
        location.reload();
        return;
      }
      if (act === "link-go") {
        await installFromLink(document.querySelector("#mod-link")?.value);
        return;
      }
      if (act === "install-confirm" && pending) {
        const { files, info, update } = pending;
        pending = null;
        const old = await getModInfo(info.manifest.id);
        if (info.size > LARGE)
          busy("Install mod", `Saving ${info.manifest.name}…`);
        await installMod({ files, ...info }, { trusted: info.code.length > 0 });
        if (update) updateInstalled(update);
        changed = true;
        ui.toast(`${info.manifest.name} installed.`);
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
      if ((act === "save-own" || act === "save-normal") && saveFor?.id === id) {
        const { then } = saveFor;
        saveFor = null;
        const choice = act === "save-own" ? "own" : "normal";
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
        if (then === "change") ui.toast("Restart the game to use this save.");
        await render();
        return;
      }
      if (act === "save-choice") {
        const mod = await getModInfo(id);
        if (mod) chooseSave(mod, "change");
        return;
      }
      // Updates (mod-updates.js): the offered ZIP goes through the same window as a ZIP the player picks.
      if (act === "update") {
        ui.toast("Downloading the update…");
        const { files, info, old } = await downloadUpdate(id);
        pending = { files, info, update: id };
        confirmInstall(info, files, old);
        return;
      }
      if (act === "auto-update") {
        const mod = await getModInfo(id);
        if (!mod) {
          await render();
          return;
        }
        await setAutoUpdate(id, !mod.autoUpdate);
        await render();
        return;
      }
      if (act === "check-updates") {
        ui.toast("Checking for updates…");
        const result = await checkModUpdates({ force: true });
        for (const p of result.problems) ui.toast(p);
        for (const n of result.installed)
          ui.toast(`${n} installed. Restart the game to use it.`);
        if (result.installed.length) changed = true;
        if (!result.problems.length && !Object.keys(result.offers).length)
          ui.toast("Your mods are up to date.");
        await render();
        return;
      }
      if (act === "toggle") {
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
      if (act === "trust") {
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
      if (act === "up" || act === "down") {
        await moveMod(id, act === "up" ? -1 : 1);
        changed = true;
        await render();
        return;
      }
      if (act === "export") {
        await exportMod(id);
        return;
      }
      // The mod's options (mod.json "options", mod-options.js): saved on its record, used from the next start.
      if (act === "options") {
        const mod = await getModInfo(id);
        if (!mod) return;
        freeIcons();
        ui.dialog(
          `${mod.manifest.name}: options`,
          `<div class="mod-manager">${optionsMarkup(mod, esc)}<div class="mod-actions">${button("Save", "options-save", id)}${button("Back", "back")}</div></div>`,
        );
        return;
      }
      if (act === "options-save") {
        const mod = await getModInfo(id);
        if (!mod) return;
        await updateMod(id, {
          options: readOptionInputs(
            el.closest(".mod-manager") || document,
            mod,
          ),
        });
        changed = true;
        ui.toast("Options saved. Restart the game to use them.");
        await render();
        return;
      }
      // Asked in the game's own window: native confirm() is blocked in some WebViews and browsers.
      // Mods that need it are named (Dec 13): they stay installed, and the start says they miss it (mod-format.js loadOrder).
      if (act === "remove") {
        const mod = await getModInfo(id);
        if (!mod) {
          ui.toast("This mod is no longer installed.");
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
        ui.dialog(
          "Remove mod",
          `<div class="mod-manager"><p class="mod-head">${icon(null, mod.manifest, mod.icon)}<span>Remove <b>${esc(mod.manifest.name)}</b> v${esc(mod.manifest.version)}?</span></p>${needers.length ? `<p class="muted">${esc(needers.join(", "))} ${needers.length > 1 ? "need" : "needs"} it and will not load without it.</p>` : ""}${mod.from ? `<p class="muted">It came from ${esc(mod.from)} in the mods folder. It stays removed while that ZIP is unchanged; delete the ZIP there too if you no longer want it.</p>` : ""}<div class="actions">${button("Remove", "remove-confirm", mod.id, "danger")}${button("Cancel", "back")}</div></div>`,
        );
        return;
      }
      // The mod's ZIP in the mods folder stays out while unchanged (mod-folder.js keepRemoved), and the removal is checked:
      // a mod still listed afterwards says so instead of looking removed (Discord, Dec 13).
      if (act === "remove-confirm") {
        const mod = await getModInfo(id);
        if (mod?.size > LARGE)
          busy("Remove mod", `Removing ${mod.manifest.name}…`);
        if (mod) keepRemoved(mod);
        await deleteMod(mod?.id ?? id);
        changed = true;
        if (await getModInfo(id).catch(() => null))
          ui.toast(
            "The mod could not be removed. Restart the game and try again.",
          );
        else if (mod) ui.toast(`${mod.manifest.name} removed.`);
        await render();
        return;
      }
    } catch (error) {
      console.error(error);
      ui.toast(error.message || String(error));
      if (document.getElementById("mod-progress"))
        await render().catch(() => {});
    }
  },
  true,
);

document.addEventListener("change", async (e) => {
  if (e.target?.id !== "mod-file" || !ui) return;
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    await importFile(file);
  } catch (error) {
    console.error(error);
    ui.toast(error.message || String(error));
    if (document.getElementById("mod-progress")) await render().catch(() => {});
  }
});
