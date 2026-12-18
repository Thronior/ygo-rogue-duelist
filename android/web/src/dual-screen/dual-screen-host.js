import {
  formatSnapshot,
  PANEL_TEXT,
  localizeSnapshot,
} from "./dual-screen-model.js";

// Main WebView owns all game state. The bridge only transports read-only JSON: on Android DualScreenCompanion.java's
// RogueDualNative, in desktop browsers dual-screen-web.js. Nothing here runs until the companion is active: the event
// listeners, the observer and the 0.5 s sampler start with setActive(true) and stop with setActive(false).
export function installDualScreen({
  read,
  copyText,
  doc = document,
  bridge = window.RogueDualNative,
  translate = (text) => text,
  language = () => "en",
  onActive = () => {},
  onDisplays = () => {},
}) {
  if (!bridge) return null;
  let active = false,
    last = "",
    timer = null,
    sampler = null,
    mode = "other",
    lastContext = null,
    labels = null;
  const root = doc.documentElement;
  const className = "dual-screen-card-reader";
  const events = ["pointerdown", "pointerover", "focusin", "click"];
  // The panel follows the game's language: its own labels, and card names and texts as the game shows them.
  const localized = new WeakMap();
  function panelText() {
    const lang = language();
    if (!lang || lang === "en") return null;
    if (labels?.lang !== lang)
      labels = {
        lang,
        text: Object.fromEntries(
          PANEL_TEXT.map((key) => [key, translate(key)]).filter(
            ([key, value]) =>
              typeof value === "string" && value && value !== key,
          ),
        ),
      };
    return labels;
  }
  function layout(c) {
    root.classList.toggle(
      className,
      !!(
        active &&
        mode === "card" &&
        ["duel", "online-duel"].includes(c?.screen) &&
        c.selected?.name &&
        !doc.querySelector("#modal[open],#dual-screen-export[open]")
      ),
    );
  }
  function update() {
    timer = null;
    if (!active) return;
    try {
      const c = read(false);
      const text = panelText();
      const json = JSON.stringify(
        text
          ? {
              ...localizeSnapshot(c, translate, localized, text.lang),
              lang: text.lang,
              labels: text.text,
            }
          : c,
      );
      if (json.length > 350000)
        throw new Error("Companion state exceeds transport limit");
      lastContext = c;
      layout(c);
      if (json !== last) {
        bridge.publish(json);
        last = json;
      }
    } catch (e) {
      layout(null);
      lastContext = null;
      const unavailable = JSON.stringify({ screen: "unavailable" });
      if (last === unavailable) return;
      last = unavailable;
      bridge.publish(unavailable);
      console.warn("Dual-screen companion unavailable:", e?.message);
    }
  }
  function schedule() {
    if (active && timer === null) timer = setTimeout(update, 120);
  }
  const observer = new MutationObserver(schedule);
  function setActive(value) {
    const next = !!value;
    mode = "other";
    observer.disconnect();
    clearTimeout(timer);
    timer = null;
    last = "";
    lastContext = null;
    if (next !== active) {
      for (const event of events)
        next
          ? doc.addEventListener(event, schedule, true)
          : doc.removeEventListener(event, schedule, true);
      // Some state changes only patch attributes; sample at low cadence and skip identical JSON.
      clearInterval(sampler);
      sampler = next
        ? setInterval(() => {
            if (!doc.hidden) schedule();
          }, 500)
        : null;
    }
    active = next;
    if (active) {
      // Do not watch animation class/style churn. A bounded timer handles status changes.
      const app = doc.querySelector("#app"),
        modal = doc.querySelector("#modal");
      if (app)
        observer.observe(app, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      if (modal)
        observer.observe(modal, {
          attributes: true,
          attributeFilter: ["open"],
        });
      schedule();
    } else layout(null);
    onActive(active);
  }
  function openExport() {
    if (active) {
      showSnapshotExport(read, copyText, doc);
      layout(null);
    }
  }
  const api = Object.freeze({
    setActive,
    setMode(next) {
      const nextMode = next === "card" ? "card" : "other";
      if (mode !== nextMode) {
        mode = nextMode;
        layout(lastContext);
        schedule();
      }
    },
    openExport,
    // Android: a screen was plugged in or removed (DualScreenCompanion.refresh). The web bridge calls it too.
    displaysChanged() {
      onDisplays();
    },
    get active() {
      return active;
    },
  });
  window.RogueDualScreen = api;
  setActive(bridge.available());
  return api;
}

// The player's own copy of what the game shows: opened by the header's Copy snapshot button or the second screen's.
// Its window texts are translated by i18n.js like any other; the copied text itself stays English.
export function showSnapshotExport(read, copyText, doc = document) {
  if (doc.querySelector("#modal[open]")) return;
  // A closed window still waiting for its close event (Back, B) is replaced rather than blocking the next one.
  const old = doc.getElementById("dual-screen-export");
  if (old?.open) return;
  old?.remove();
  let c;
  try {
    c = read(true);
  } catch {
    return;
  }
  if (!["draft", "shop", "routes", "reward", "duel"].includes(c.screen)) return;
  const dialog = doc.createElement("dialog");
  dialog.id = "dual-screen-export";
  dialog.className = "dual-screen-export";
  const heading = doc.createElement("h2");
  heading.textContent = "Copy deck & run snapshot";
  const info = doc.createElement("p");
  info.textContent =
    "Review the text below. Copy it into any chat or notes app. Nothing is sent automatically.";
  const area = doc.createElement("textarea");
  area.readOnly = true;
  area.value = formatSnapshot(c);
  area.setAttribute("aria-label", "Game snapshot");
  const copy = doc.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy";
  const close = doc.createElement("button");
  close.type = "button";
  close.textContent = "Close";
  const status = doc.createElement("p");
  status.setAttribute("role", "status");
  copy.onclick = async () => {
    if (await copyText(area.value)) status.textContent = "Copied to clipboard.";
    else {
      area.focus();
      area.select();
      status.textContent = "Select and copy the text manually.";
    }
  };
  close.onclick = () => dialog.close();
  dialog.addEventListener("close", () => dialog.remove());
  dialog.append(heading, info, area, copy, close, status);
  doc.body.append(dialog);
  dialog.showModal();
  // Keep the original prompt/inspection visible while the user reviews.
}
