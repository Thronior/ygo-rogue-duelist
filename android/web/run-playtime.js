// Active playtime of the run in progress (Discord 2026-12-08, thewildlink: the run card said 119 hours, because "Run time"
// was the wall clock from the run's start to its end, nights and work days included). It counts like the device's
// "Active hours played" (global-stats.js): only while the page is visible and the player touched, clicked or typed in the
// last 2 minutes (a controller press counts too). The seconds wait in localStorage under the run's id and go to the campaign with each finished duel
// (mobile.js 'finish'), which adds them to run.active_seconds; the run card shows that. One timer every 15 seconds.
// KEY is localStorage {id, seconds}: the run's waiting seconds (save data, keep the name). TICK = timer period in ms; IDLE = ms without input before time stops counting.
const KEY = 'ygo-run-active-seconds-v1',
  TICK = 15000,
  IDLE = 120000;
// The stored {id, seconds} entry, or null when missing or damaged.
const read = storage => {
  try {
    const entry = JSON.parse(storage.getItem(KEY) || 'null');
    return entry && typeof entry.id === 'string' && Number.isFinite(entry.seconds) ? entry : null;
  } catch {
    return null;
  }
};
// The run's id: when it started, and its save slot.
export const runPlayId = run => (run?.started_at ? `${run.started_at}:${run._save_slot ?? ''}` : null);
// Seconds one tick adds: the time since the previous tick (at most one tick and a little), only while visible and recently used.
export function tickSeconds({ now, previous, input, hidden }) {
  if (hidden || now - input >= IDLE) return 0;
  return Math.max(0, Math.min((TICK * 2) / 1000, Math.floor((now - previous) / 1000)));
}
// Adds seconds to the waiting total of run `id` (starts over when the stored id is another run).
export function addRunSeconds(id, seconds, storage = localStorage) {
  if (!id || !(seconds > 0)) return;
  const entry = read(storage);
  try {
    storage.setItem(KEY, JSON.stringify({ id, seconds: (entry?.id === id ? entry.seconds : 0) + seconds }));
  } catch {}
}
// Whole seconds waiting for run `id` (0 for another run).
export function pendingRunSeconds(id, storage = localStorage) {
  const entry = read(storage);
  return id && entry?.id === id ? Math.floor(entry.seconds) : 0;
}
// After the campaign took `seconds`, only what was counted since stays waiting.
export function clearRunSeconds(id, seconds, storage = localStorage) {
  const entry = read(storage);
  if (!id || entry?.id !== id) return;
  try {
    storage.setItem(KEY, JSON.stringify({ id, seconds: Math.max(0, entry.seconds - seconds) }));
  } catch {}
}
// currentRun() gives the id of the run being played, or null (title screen, finished run, tutorial, sandbox).
let started = false;
// Starts the counter once; called by mobile.js at startup.
export function startRunPlaytime(currentRun) {
  if (started || typeof document === 'undefined') return;
  started = true;
  let lastTick = Date.now(),
    input = Date.now();
  document.addEventListener('visibilitychange', () => {
    lastTick = Date.now();
    if (!document.hidden) input = Date.now();
  });
  // click also catches controller presses (gamepad.js clicks the focused button).
  for (const event of ['pointerdown', 'keydown', 'touchstart', 'click'])
    document.addEventListener(
      event,
      () => {
        input = Date.now();
      },
      { passive: true, capture: true }
    );
  setInterval(() => {
    const now = Date.now(),
      previous = lastTick;
    lastTick = now;
    let id = null;
    try {
      id = currentRun();
    } catch {}
    if (!id) return;
    addRunSeconds(id, tickSeconds({ now, previous, input, hidden: document.hidden }));
  }, TICK);
}
