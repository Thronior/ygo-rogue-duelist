// Only one copy of the game writes the save at a time. Imported by mobile.js (persist, the cloud upload guard and the
// start, just before the save is read). Discord Dec 24 (Thronior's promise, after Mike's "just updated ... I cant select
// any cards"): after an update a second copy of the game could run beside the old one (a second app window or browser
// tab), and both wrote the same save, so each one's progress overwrote the other's. Each start now claims the save; a
// copy that sees a newer claim stops saving and asks to be reloaded, which makes it the newest copy again.
// Two ways to see a newer claim, because a paused Android WebView can miss a message: a BroadcastChannel message, and
// the claim kept in localStorage, which active() reads before every save.

// localStorage key of the latest claim ({id, at}) and the BroadcastChannel name. New key, not part of the save.
export const OWNER_KEY = "ygo-save-owner";
// Development pages (two local tabs for an online test) never give up the save.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
// Random id of this copy of the game.
const randomId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Returns {claim(), active()}. claim() marks this copy as the one that saves; active() is false once another copy has
// claimed the save since (onSuperseded runs once then). Options are for tests: storage, Channel, host, id, now.
export function createSingleInstance({
  onSuperseded = () => {},
  storage = globalThis.localStorage,
  Channel = globalThis.BroadcastChannel,
  host = globalThis.location?.hostname || "",
  id = randomId(),
  now = Date.now,
} = {}) {
  const enabled = !LOCAL_HOSTS.has(host);
  let claimed = false,
    superseded = false,
    channel = null;
  const supersede = () => {
    if (superseded) return;
    superseded = true;
    try {
      channel?.close();
    } catch {}
    onSuperseded();
  };
  // The id in localStorage, or "" when there is none (a wiped storage keeps this copy saving).
  const owner = () => {
    try {
      return JSON.parse(storage?.getItem(OWNER_KEY) || "{}")?.id || "";
    } catch {
      return "";
    }
  };
  return {
    claim() {
      if (!enabled || claimed) return;
      claimed = true;
      try {
        storage?.setItem(OWNER_KEY, JSON.stringify({ id, at: now() }));
      } catch {}
      if (typeof Channel !== "function") return;
      try {
        channel = new Channel(OWNER_KEY);
        channel.onmessage = (event) => {
          if (event.data?.id && event.data.id !== id) supersede();
        };
        channel.postMessage({ id, at: now() });
      } catch {}
    },
    active() {
      if (!enabled || !claimed || superseded) return !superseded;
      const current = owner();
      if (current && current !== id) supersede();
      return !superseded;
    },
  };
}

// The notice a superseded copy shows over everything: a <dialog> of its own (the game's #modal is redrawn by every
// screen), which Escape can't close. "Play here" reloads the page, which claims the save again with the latest progress.
export function showSupersededNotice(doc = document) {
  const notice = doc.createElement("dialog");
  notice.className = "single-instance-notice";
  notice.innerHTML =
    '<div class="modal-head"><h2>The game is open somewhere else</h2></div><p>The game was started again in another window or tab, so this one stopped saving. That keeps the two from overwriting each other\'s progress.</p><p>Close this one, or keep playing here: your latest progress is loaded first.</p><div class="settings-actions"><button type="button" class="primary">Play here</button></div>';
  notice.addEventListener("cancel", (event) => event.preventDefault());
  notice
    .querySelector("button")
    .addEventListener("click", () => doc.defaultView?.location.reload());
  doc.body.append(notice);
  try {
    notice.showModal();
  } catch {
    notice.setAttribute("open", "");
  }
  return notice;
}
