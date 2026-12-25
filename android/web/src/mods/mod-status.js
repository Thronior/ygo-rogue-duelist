// Mod work in the Mods window (player on Discord, Dec 25: "would be nice if the mod menu had a section with mod-related
// messages and download progress bars, currently you get a tiny message in the grayed out main menu behind it"). Every
// install, update, link download, update check and card picture download is a task here, with its step and a bar: real
// byte or file counts where the code has them, a moving bar where it does not. Finished and failed work leaves a message
// that stays until the player dismisses it or closes the Mods window.
// While the Mods window is closed, messages go to the game's toast instead (setFallbackToast), and nothing is kept.
// Nothing runs while no mod work is running: no timer, no listener; one animation frame redraws after a change.
// Imported by mod-manager.js (renders statusMarkup into every Mods window), mod-updates.js and mod-loader.js.

// The step names the tasks report (shown as written).
export const STEP = {
  download: "Downloading",
  read: "Reading the ZIP",
  check: "Checking",
  install: "Installing",
  pictures: "Downloading missing card pictures",
  updates: "Checking for updates",
};
// The id of the status area in the Mods window.
export const STATUS_ID = "mod-work";
// Bytes in a megabyte (1024 * 1024).
const BYTES_PER_MB = 1048576;

const tasks = new Map(),
  messages = [];
let nextId = 1,
  frame = 0,
  fallbackToast = null;

const esc = (text) =>
  String(text ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );

// The game's toast (mobile.js), used for messages while the Mods window is closed.
export function setFallbackToast(toast) {
  fallbackToast = toast;
}
// Whether the Mods window (any of its screens) is on screen right now.
export function modsWindowOpen() {
  const area = globalThis.document?.getElementById(STATUS_ID);
  return !!area?.closest("dialog[open]");
}

// Starts a task: {label: the mod's name or what is worked on, step, unit: 'files' | 'bytes' | 'cards'}. Returns
// {progress(done, total), step(name, unit), rename(label), stepName(), finish(text?, options), fail(text)}.
// total 0 or unknown draws a moving bar.
export function startTask({ label, step, unit = "" }) {
  const task = { id: nextId++, label, step, unit, done: 0, total: 0 };
  tasks.set(task.id, task);
  redraw();
  const end = () => {
    tasks.delete(task.id);
    redraw();
  };
  return {
    progress(done, total = task.total) {
      task.done = done;
      task.total = total;
      redraw();
    },
    step(name, unit = "") {
      Object.assign(task, { step: name, unit, done: 0, total: 0 });
      redraw();
    },
    rename(label) {
      task.label = label;
      redraw();
    },
    stepName: () => task.step,
    finish(text, options) {
      end();
      if (text) notify(text, options);
    },
    fail(text) {
      end();
      notify(text, { kind: "error" });
    },
  };
}
// "big.zip: reading the ZIP failed. The file is damaged." from a task's label, its step and an error.
export function failureText(label, step, error) {
  const reason = String(error?.message || error || "").trim(),
    sentence = reason
      ? ` ${reason[0].toUpperCase()}${reason.slice(1)}${/[.!?]$/.test(reason) ? "" : "."}`
      : "";
  return `${label}: ${step[0].toLowerCase()}${step.slice(1)} failed.${sentence}`;
}
// Runs work(task) as a task; its error fails the task with a message naming the step, and is thrown again (marked
// reported, so the caller does not show it twice).
export async function withTask(options, work) {
  const task = startTask(options);
  try {
    const result = await work(task);
    task.finish();
    return result;
  } catch (error) {
    task.fail(failureText(options.label, task.stepName(), error));
    if (error && typeof error === "object") error.reported = true;
    throw error;
  }
}

// A message about mod work. kind: 'done' | 'error' | 'info'; restart: true adds a Restart game button.
// Kept in the Mods window while it is open, a toast while it is closed (quiet: nothing while closed).
export function notify(
  text,
  { kind = "info", restart = false, quiet = false } = {},
) {
  const message = String(text ?? "");
  if (!message) return;
  if (!modsWindowOpen()) {
    if (!quiet) fallbackToast?.(message);
    return;
  }
  if (messages.some((m) => m.text === message)) return;
  messages.push({ id: nextId++, text: message, kind, restart });
  redraw();
}
// Removes one message (the × button), or every message when id is omitted.
export function dismiss(id) {
  if (id === undefined) messages.length = 0;
  else {
    const at = messages.findIndex((m) => String(m.id) === String(id));
    if (at >= 0) messages.splice(at, 1);
  }
  redraw();
}
// A fresh Mods window starts without the messages of the last one; running tasks stay.
export const clearMessages = () => void (messages.length = 0);
// What is shown, for tests: {tasks, messages}.
export const statusState = () => ({
  tasks: [...tasks.values()].map((task) => ({ ...task })),
  messages: messages.map((message) => ({ ...message })),
});

// "3.4 of 12.0 MB", "120 of 1,359 files", or "3.4 MB" when the total is unknown.
function amount({ done, total, unit }) {
  if (!unit) return "";
  const number =
    unit === "bytes"
      ? (n) => (n / BYTES_PER_MB).toFixed(1)
      : (n) => Math.round(n).toLocaleString("en");
  const word = unit === "bytes" ? "MB" : unit;
  if (!total) return done ? `${number(done)} ${word}` : "";
  return `${number(Math.min(done, total))} of ${number(total)} ${word}`;
}
function taskMarkup(task) {
  const known = task.total > 0,
    percent = known ? Math.min(100, (100 * task.done) / task.total) : 0,
    count = amount(task);
  return `<li class="mod-work-task"><p><b>${esc(task.label)}</b> <span>${esc(task.step)}…</span>${count ? ` <small>${esc(count)}</small>` : ""}</p>
  <div class="mod-work-bar${known ? "" : " unknown"}" role="progressbar" aria-label="${esc(task.step)}…"${known ? ` aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}"` : ""}><i${known ? ` style="width:${percent.toFixed(1)}%"` : ""}></i></div></li>`;
}
function messageMarkup(message) {
  return `<li class="mod-work-message ${message.kind}"><span>${esc(message.text)}</span>${message.restart ? '<button data-mod-do="restart">Restart game</button>' : ""}<button class="mod-work-dismiss" data-mod-do="status-dismiss" data-mod="${message.id}" aria-label="Dismiss">×</button></li>`;
}
// The inside of the status area: empty (and hidden by CSS) while there is nothing to show.
export function statusInner() {
  if (!tasks.size && !messages.length) return "";
  return `<ul>${[...tasks.values()].map(taskMarkup).join("")}${messages.map(messageMarkup).join("")}</ul>${messages.length > 1 ? '<button class="mod-work-clear" data-mod-do="status-dismiss">Dismiss all</button>' : ""}`;
}
// The status area, put at the top of each Mods window screen by mod-manager.js.
export const statusMarkup = () =>
  `<section id="${STATUS_ID}" class="mod-work" role="status" aria-live="polite">${statusInner()}</section>`;

// Redraws the status area once per frame at most; nothing when the Mods window is closed.
function redraw() {
  if (frame || !globalThis.document) return;
  const draw = () => {
    frame = 0;
    const area = document.getElementById(STATUS_ID);
    if (area) area.innerHTML = statusInner();
  };
  if (typeof requestAnimationFrame === "function")
    frame = requestAnimationFrame(draw);
  else draw();
}
