// Dual screens in desktop browsers (Dec 15 2026): with two or more monitors (Window Management API, Chrome and Edge),
// the second-screen page opens in a popup window on the other monitor. This object stands in for Android's
// RogueDualNative (DualScreenCompanion.java), so dual-screen-host.js and dual-screen-panel.js work the same way;
// messages go by postMessage, to and from this origin only, and are checked before use.
// On one monitor, in Firefox or Safari (no API), in an embedded page (itch.io) or in the Windows app, whose launcher
// blocks popups and permissions, supported() is false and Settings shows no switch. Nothing else runs then: the screen
// change listener only notices a monitor being plugged in.
export const PANEL_URL = "dual-screen-panel.html",
  WINDOW_NAME = "rogue-dual-screen",
  MAX_JSON = 350000;
const FROM_PANEL = new Set(["loaded", "setMode", "exportSnapshot", "closed"]);

/** The cheap check: an extended desktop and the API to place a window on it. */
export function webScreensSupported(win = globalThis.window) {
  if (!win || win.RogueDualNative) return false;
  try {
    if (win.top !== win) return false;
  } catch {
    return false;
  }
  // The Windows app (launcher) denies new windows and permissions; a future launcher may say it allows them.
  if (win.ShadowDesktop && !win.ShadowDesktop.secondScreen) return false;
  return (
    win.screen?.isExtended === true &&
    typeof win.getScreenDetails === "function" &&
    typeof win.open === "function"
  );
}

/** A message from the panel window, or null when it is not one. */
export function panelMessage(data) {
  if (
    !data ||
    typeof data !== "object" ||
    data.rogueDual !== 1 ||
    !FROM_PANEL.has(data.op)
  )
    return null;
  if (data.op === "setMode")
    return data.mode === "card" || data.mode === "other"
      ? { op: "setMode", mode: data.mode }
      : null;
  return { op: data.op };
}

/** The screen to fill: any screen but the game's, the primary one first when the game is not on it. */
export function pickOtherScreen(details) {
  const screens = Array.isArray(details?.screens) ? details.screens : [];
  const current = details?.currentScreen;
  const others = screens.filter(
    (s) =>
      s &&
      s !== current &&
      !(
        current &&
        s.left === current.left &&
        s.top === current.top &&
        s.width === current.width &&
        s.height === current.height
      ),
  );
  return others.find((s) => s.isPrimary) || others[0] || null;
}
export function placement(screen) {
  if (!screen) return null;
  const n = (v, d) => (Number.isFinite(v) ? Math.round(v) : d);
  return {
    left: n(screen.availLeft, n(screen.left, 0)),
    top: n(screen.availTop, n(screen.top, 0)),
    width: Math.max(320, n(screen.availWidth, n(screen.width, 800))),
    height: Math.max(240, n(screen.availHeight, n(screen.height, 600))),
  };
}

/**
 * win: the game window. load/save: the remembered switch (state.settings). notify(text): a short message (toast).
 * changed(): the switch or the window's state changed (Settings redraws its row).
 */
export function createWebBridge({
  win = globalThis.window,
  load = () => false,
  save = () => {},
  notify = () => {},
  changed = () => {},
} = {}) {
  let popup = null,
    ready = false,
    place = null,
    pinger = null,
    listening = false,
    closedNoticeShown = false;
  const origin = win.location.origin;
  const hooks = () => win.RogueDualScreen;
  const send = (message) => {
    try {
      popup?.postMessage({ rogueDual: 1, ...message }, origin);
    } catch {}
  };
  // A window of this origin showing the panel page, opened by this game window (also after the game reloaded).
  const isPanelWindow = (source) => {
    try {
      return (
        !!source &&
        source !== win &&
        source.opener === win &&
        source.location.origin === origin &&
        source.location.pathname.endsWith("/" + PANEL_URL)
      );
    } catch {
      return false;
    }
  };
  function adopt(w) {
    popup = w;
    ready = false;
    clearInterval(pinger);
    // Every 2 s while a window is open: notice it being closed, and tell it the game is still here.
    pinger = setInterval(() => {
      if (!popup || popup.closed) detach(true);
      else if (ready) send({ op: "ping" });
    }, 2000);
  }
  function detach(byPlayer = false) {
    const was = ready;
    clearInterval(pinger);
    pinger = null;
    popup = null;
    ready = false;
    if (was) hooks()?.setActive(false);
    if (byPlayer && load() && !closedNoticeShown) {
      closedNoticeShown = true;
      notify("closed");
    }
    changed();
  }
  function onMessage(e) {
    if (e.origin !== origin) return;
    const m = panelMessage(e.data);
    if (!m) return;
    if (e.source !== popup) {
      // A panel left open while the game reloaded says hello again; take it back if the switch is still on.
      if (m.op !== "loaded" || !load() || !isPanelWindow(e.source)) return;
      adopt(e.source);
    }
    if (m.op === "loaded") {
      // Also a panel that heard nothing for a while: setActive starts a fresh full update for it.
      const was = ready;
      ready = true;
      closedNoticeShown = false;
      hooks()?.setActive(true);
      if (!was) changed();
    } else if (m.op === "closed") {
      // The panel page is going away: the player closing its window, or a reload of it. Stop sending; the 2 s check
      // then tells the two apart (a closed window gets the notice, a reloaded one says hello again).
      if (ready) {
        ready = false;
        hooks()?.setActive(false);
        changed();
      }
    } else if (!ready) return;
    else if (m.op === "setMode") hooks()?.setMode(m.mode);
    else if (m.op === "exportSnapshot") hooks()?.openExport();
  }
  function listen() {
    if (listening) return;
    listening = true;
    // The panel closes itself once the game window is gone (dual-screen-panel.js); a reload keeps it, and it comes back.
    win.addEventListener("message", onMessage);
  }
  async function placeOnOtherScreen(w) {
    try {
      const target = pickOtherScreen(await win.getScreenDetails());
      if (!target) return;
      place = placement(target);
      if (w && !w.closed) {
        w.moveTo(place.left, place.top);
        w.resizeTo(place.width, place.height);
      }
    } catch {
      // Permission refused or not asked: the window opened beside the game; the player can drag it over.
      notify("denied");
    }
  }
  /** Opens (or focuses) the panel window. Needs a click or key press: browsers block popups otherwise. */
  function open({ quiet = false } = {}) {
    listen();
    if (popup && !popup.closed) {
      try {
        popup.focus();
      } catch {}
      return true;
    }
    const p = place,
      features =
        "popup" +
        (p
          ? `,left=${p.left},top=${p.top},width=${p.width},height=${p.height}`
          : ",width=960,height=720");
    let w = null;
    try {
      w = win.open(PANEL_URL, WINDOW_NAME, features);
    } catch {
      w = null;
    }
    if (!w) {
      if (!quiet) notify("blocked");
      return false;
    }
    adopt(w);
    placeOnOtherScreen(w);
    changed();
    return true;
  }
  function close() {
    const w = popup;
    detach(false);
    try {
      if (w && !w.closed) w.close();
    } catch {}
  }
  // Monitors plugged in or removed (the switch shows or hides); only a listener, nothing polls.
  try {
    win.screen?.addEventListener?.("change", () => {
      hooks()?.displaysChanged();
    });
  } catch {}
  // A panel left open by an earlier page may say hello; only listen when the switch is on.
  if (load() && webScreensSupported(win)) listen();
  return {
    web: true,
    supported: () => webScreensSupported(win),
    enabled: () => !!load(),
    available: () => ready && !!popup && !popup.closed,
    /** The window is open (connected or still loading). */
    open: () => !!popup && !popup.closed,
    setEnabled(value) {
      save(!!value);
      if (value) open();
      else close();
      changed();
    },
    reopen: (options) => open(options),
    publish(json) {
      if (!ready || typeof json !== "string" || json.length > MAX_JSON) return;
      if (!popup || popup.closed) {
        detach(true);
        return;
      }
      send({ op: "render", json });
    },
  };
}
