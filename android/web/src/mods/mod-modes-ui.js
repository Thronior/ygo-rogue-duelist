// Modes from mods (modes.json, mod_modes.py; user 2026-12-09): the New run window's mode buttons, Tag's mode list, and
// Easy / Endless texts that follow a mod's tuning. content.modModes comes from Python (mod_hooks.ui_content_json); with
// no mod it is missing and every function here gives the game's own markup and texts, so their translations still apply.
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const info = (content) => content?.modModes || null;
export const modModes = (content) => info(content)?.modes || [];
export const modeInfo = (content, id) =>
  modModes(content).find((m) => m.id === id) || null;

// The Easy row of the New run window: the game's own markup unless a mod renames, retunes or hides Easy.
export function easyRowMarkup(content) {
  const e = info(content)?.easy;
  if (e?.hidden) return "";
  const name = e?.changed ? e.name : "Easy mode",
    warn =
      e?.changed && e.unlocks ? "" : "Disables all unlocks and achievements";
  return `<div class="difficulty-easy-row"><button class="difficulty-easy" data-do="difficulty-easy">${esc(name)}</button>${warn ? `<small class="difficulty-warn">${esc(warn)}</small>` : ""}</div>`;
}
// One row per mode a mod adds, under Easy.
export function modeRowsMarkup(content) {
  return modModes(content)
    .map(
      (m) =>
        `<div class="difficulty-easy-row difficulty-mode-row"><button class="difficulty-easy difficulty-mode" data-do="difficulty-mode" data-mode="${esc(m.id)}">${esc(m.name)}</button><small class="difficulty-warn">${esc(m.challenge_level != null ? `Challenge Level ${m.challenge_level}` : "Your Challenge Level")}${m.unlocks ? "" : " · no unlocks or achievements"}</small></div>`,
    )
    .join("");
}
// The window before a mode's run starts (the game's dialog; never a native confirm()).
export function confirmModeRun(content, id, { dialog, btn }) {
  const m = modeInfo(content, id);
  if (!m) return;
  dialog(
    m.name,
    `<p class="difficulty-confirm">${esc(m.description || `Start a run in ${m.name}.`)}</p>${m.unlocks ? "" : '<p class="difficulty-confirm muted">Unlocks and achievements are disabled in this mode.</p>'}<div class="difficulty-confirm-actions">${btn("Back", "new")}${btn("Continue", "difficulty", `data-easy="0" data-mode="${esc(m.id)}"`, "primary")}</div>`,
  );
}
// Tag's host level list: one option per mode ("mode:<id>").
export function tagModeOptions(content, selected) {
  return modModes(content)
    .map(
      (m) =>
        `<option value="mode:${esc(m.id)}" ${selected === m.id ? "selected" : ""}>${esc(m.name)}</option>`,
    )
    .join("");
}

export function canSkipShadow(run, content) {
  if (run?.mode) return !!modeInfo(content, run.mode)?.skip_shadow;
  if (run?.easy) return info(content)?.easy?.skip_shadow ?? true;
  return false;
}
export const endlessAllowed = (run, content) =>
  !run?.mode || modeInfo(content, run.mode)?.endless !== false;
// The run end's Endless line, with a mod's loop numbers (endless.LOOP); the game's own sentence otherwise.
export function endlessLoopText(content) {
  const e = info(content)?.endless;
  if (!e || (e.attack === 100 && e.defense === 100 && e.lp === 2000))
    return "Each loop adds 100 enemy ATK/DEF and 2,000 enemy LP.";
  const n = (v) => Number(v || 0).toLocaleString("en-US"),
    stats =
      e.attack === e.defense
        ? `${n(e.attack)} enemy ATK/DEF`
        : `${n(e.attack)} enemy ATK, ${n(e.defense)} enemy DEF`;
  return `Each loop adds ${stats} and ${n(e.lp)} enemy LP.`;
}
export const runModeName = (run, content) =>
  run?.mode
    ? modeInfo(content, run.mode)?.name || run.mode
    : run?.easy
      ? info(content)?.easy?.name || "Easy mode"
      : "";
