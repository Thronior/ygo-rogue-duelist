// In-game patch notes (CITYDRIVER on Discord; user, 2026-11-16). Each release's notes are the same sheet as the
// Discord image, drawn here from a small HTML fragment per language (tools/patch_notes.py writes patch-notes/) with
// the game's own art, so an update downloads a few KB of text instead of images. After an update the new version's
// sheet opens once on the main menu; the bell beside the Discord button shows every sheet, newest first, back to the
// first one added to the game (v0.2.36). Fragments are already in the player's language, so i18n.js skips them.
import { currentLanguage } from "./i18n.js";
import { replayVersion } from "../generated/replay-version.js";
import { surveyBanner50k } from "../survey/survey-50k.js";
import {
  surveyBanner150k,
  maybeShowSurvey150k,
  queueSurvey150k,
} from "../survey/survey-150k.js";
// localStorage: the last version whose notes the player closed; the name must stay.
const SEEN_KEY = "ygo-patch-notes-seen";
// The sheets are laid out 1400 px wide, like the image; the window zooms them to fit.
const SHEET_WIDTH = 1400;
let index = null;

// patch-notes/index.json: {versions: [{version, languages}]}, newest first; cached after the first load.
async function loadIndex() {
  if (index) return index;
  try {
    const response = await fetch("patch-notes/index.json", {
      cache: "no-cache",
    });
    index = response.ok ? await response.json() : { versions: [] };
  } catch {
    index = { versions: [] };
  }
  if (!Array.isArray(index.versions)) index = { versions: [] };
  return index;
}
// itch.io builds pack every sheet into patch-notes/sheets.json ({"0.2.55/en": html}, index.bundled): itch refuses ZIPs
// with 1,000+ entries and each version's 10 sheets plus folder counted (user, 2026-12-08: "keep the itch apps under 1000 files").
let bundled = null;
// The HTML fragment of one version in the player's language (English if that version lacks it), or '' if missing.
async function sheet(entry) {
  const lang = entry.languages?.includes(currentLanguage())
    ? currentLanguage()
    : "en";
  if (index?.bundled) {
    bundled ??= fetch("patch-notes/sheets.json")
      .then((response) => (response.ok ? response.json() : {}))
      .catch(() => ({}));
    return (await bundled)[`${entry.version}/${lang}`] || "";
  }
  try {
    const response = await fetch(`patch-notes/${entry.version}/${lang}.html`);
    if (response.ok) return response.text();
  } catch {}
  return "";
}
// Zooms each sheet down to the window width (sheets are laid out at SHEET_WIDTH).
function fit(box) {
  const width = box.clientWidth;
  if (!width) return;
  for (const sheetElement of box.querySelectorAll(".patch-notes-sheet"))
    sheetElement.style.zoom = String(Math.min(1, width / SHEET_WIDTH));
}

// Opens the window with the given entries (newest first). `dialog(title, html)` is mobile.js's window.
// `onClosed` runs when the player closes this window, not when another window replaces it.
async function show(dialog, entries, title, onClosed = null) {
  const parts = (await Promise.all(entries.map(sheet))).filter(Boolean);
  const notes = (html) => `<div class="patch-notes" data-no-i18n>${html}</div>`;
  // The 150K Christmas poll card (survey-150k.js) sits at the very top, above the newest notes, until it is sent (user,
  // 2026-12-10, for the 50K survey: "put the survey at the top of the patchnotes thing, not under the latest patchnotes
  // image"); the 50K survey's results card follows it. Both are translated, so Arabic gets them too.
  const top = surveyBanner150k() + surveyBanner50k();
  dialog(
    title,
    parts.length
      ? top +
          notes(parts[0]) +
          (parts.length > 1 ? notes(parts.slice(1).join("")) : "")
      : top +
          '<p class="muted patch-notes">No patch notes yet. They start with the next update.</p>',
  );
  const first = document.querySelector(
    "#modal .patch-notes, dialog[open] .patch-notes",
  );
  if (!first) return;
  const modal = first.closest?.("dialog"),
    scope = modal || document,
    boxes =
      typeof scope.querySelectorAll === "function"
        ? [...scope.querySelectorAll(".patch-notes")]
        : [first];
  modal?.classList.add("patch-notes-modal");
  const fitAll = () => boxes.forEach(fit);
  fitAll();
  const resizeObserver = new ResizeObserver(fitAll);
  boxes.forEach((box) => resizeObserver.observe(box));
  modal?.addEventListener(
    "close",
    () => {
      resizeObserver.disconnect();
      modal.classList.remove("patch-notes-modal");
      if (first.isConnected) onClosed?.();
    },
    { once: true },
  );
}

// The bell button: shows every sheet. `dialog` is mobile.js's window function.
export async function openPatchNotes(dialog) {
  const { versions } = await loadIndex();
  // The Arabic edition translates the sheets it has; older sheets stay English upstream, so Arabic shows just the
  // translated release notes.
  const arabic = currentLanguage() === "ar";
  const entries = arabic
    ? versions.filter((entry) => entry.languages?.includes("ar"))
    : [];
  await show(dialog, entries.length ? entries : versions, "Patch notes", null);
}

// On the main menu, when this version has notes and nothing else is open. It counts as seen only once the player
// closes it (user, 2026-11-17): if the game is quit or another window takes its place first, it opens again at the
// next start.
let showing = false;
// `canShow()` says whether the main menu is free of other windows.
export async function maybeShowNewPatchNotes(dialog, canShow) {
  let seen = null;
  try {
    seen = localStorage.getItem(SEEN_KEY);
  } catch {}
  if (showing) return;
  // The 150K poll opens once too: on its own when the notes were seen, else once they are closed (survey-150k.js waits
  // for the windows queued behind them).
  if (seen === replayVersion) {
    maybeShowSurvey150k(canShow);
    return;
  }
  const { versions } = await loadIndex(),
    entry = versions.find((candidate) => candidate.version === replayVersion);
  if (!entry) {
    maybeShowSurvey150k(canShow);
    return;
  }
  if (showing || !canShow()) return;
  showing = true;
  queueSurvey150k(canShow);
  await show(dialog, [entry], `What's new in v${replayVersion}`, () => {
    try {
      localStorage.setItem(SEEN_KEY, replayVersion);
    } catch {}
    showing = false;
  });
}
