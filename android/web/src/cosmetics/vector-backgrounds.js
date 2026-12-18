// All procedural artwork is exported offline under tools/background-export.
// This runtime only owns a static backdrop and one native video player.
import {
  backgroundSpec,
  preloadBackground,
  setActiveBackground,
} from "../core/background-assets.js";
import { pageRect } from "../ui/ui-zoom.js";
let root = null,
  stage = null,
  host = null,
  scene = null,
  observer = null,
  video = null,
  spec = null,
  simpleMode = false,
  loadGeneration = 0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
// Check only when a window/scene changes, never on every animation frame.
function coveredByOpaqueWindow() {
  if (!stage) return false;
  // The stage is measured only when a window could cover it: measuring it right after a re-render forced a layout of
  // the whole new screen in the mutation callback (2026-11-09, about 130 ms at 4x CPU on character select).
  const dialogs = [...document.querySelectorAll("dialog[open]")];
  if (!dialogs.length) return false;
  const bounds = stage.getBoundingClientRect();
  const own = host?.closest("dialog");
  const opaque = (color) => {
    const values = color.match(/[\d.]+/g) || [];
    return (
      color !== "transparent" &&
      (values.length === 3 || Number(values[3]) >= 0.99)
    );
  };
  for (const dialog of dialogs.slice(own ? dialogs.indexOf(own) + 1 : 0)) {
    if (dialog === host || dialog.contains(host)) continue;
    const style = getComputedStyle(dialog);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number(style.opacity) < 0.99
    )
      continue;
    if (dialog.matches(":modal")) {
      const backdrop = getComputedStyle(dialog, "::backdrop");
      if (Number(backdrop.opacity) >= 0.99 && opaque(backdrop.backgroundColor))
        return true;
    }
    const rect = dialog.getBoundingClientRect();
    if (
      opaque(style.backgroundColor) &&
      rect.left <= Math.max(0, bounds.left) + 1 &&
      rect.top <= Math.max(0, bounds.top) + 1 &&
      rect.right >= Math.min(innerWidth, bounds.right) - 1 &&
      rect.bottom >= Math.min(innerHeight, bounds.bottom) - 1
    )
      return true;
  }
  return false;
}
function paused() {
  return (
    document.hidden ||
    reduced.matches ||
    !!document.querySelector("dialog[open] .inspect,.inspection-modal[open]") ||
    coveredByOpaqueWindow()
  );
}
function syncPause() {
  if (!video) return;
  if (paused()) video.pause();
  else if (video.hasAttribute("src") && video.paused)
    video.play().catch(() => {});
}
function clearBackground() {
  loadGeneration++;
  observer?.disconnect();
  observer = null;
  if (video) {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video = null;
  }
  setActiveBackground(null);
  root?.remove();
  host?.classList.remove("game-vector-host");
  root = stage = host = scene = spec = null;
}
function resizeVideo() {
  if (!stage || simpleMode) return;
  const bounds = stage.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const next = backgroundSpec(scene, bounds.height > bounds.width);
  if (!next || next.key === spec?.key) return;
  const previousTime = video?.currentTime || 0,
    hadSource = !!video?.hasAttribute("src");
  spec = next;
  setActiveBackground(next.key);
  const generation = ++loadGeneration;
  if (!video) {
    video = document.createElement("video");
    video.className =
      "background-video" +
      (scene === "duel"
        ? " duel-video duel-spiral"
        : scene.startsWith("duel-")
          ? " duel-video"
          : "");
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("aria-hidden", "true");
    video.addEventListener("ended", () => {
      if (video && spec?.loopStart) {
        video.currentTime = spec.loopStart;
        if (!paused()) video.play().catch(() => {});
      }
    });
    stage.append(video);
  }
  const player = video;
  player.loop = !next.loopStart;
  if (next.poster) player.poster = next.poster;
  else player.removeAttribute("poster");
  preloadBackground(next)
    .then((url) => {
      if (
        generation !== loadGeneration ||
        video !== player ||
        !player.isConnected
      )
        return;
      player.addEventListener(
        "loadedmetadata",
        () => {
          if (generation !== loadGeneration) return;
          if (hadSource && Number.isFinite(player.duration))
            player.currentTime = Math.min(
              Math.max(next.loopStart, previousTime),
              Math.max(next.loopStart, player.duration - 0.05),
            );
          syncPause();
        },
        { once: true },
      );
      player.src = url;
      syncPause();
    })
    .catch(() => {
      /* The static poster/gradient keeps the screen usable offline. */
    });
}
// A duel clip is square and drawn around its centre, so it sits on the board wherever the layout puts it, and
// is sized to still reach every edge of the screen. Measured only when the layout changes.
export function centreOnBoard(player, area, board) {
  // Style pixels: UI Scale zooms the page (ui-zoom.js).
  const bounds = area && pageRect(area),
    box = board && pageRect(board);
  if (!player || !bounds?.width || !box?.width) return;
  const x = box.left + box.width / 2 - bounds.left,
    y = box.top + box.height / 2 - bounds.top,
    size = 2 * Math.max(x, bounds.width - x, y, bounds.height - y);
  Object.assign(player.style, {
    left: x - size / 2 + "px",
    top: y - size / 2 + "px",
    width: size + "px",
    height: size + "px",
  });
}
const placeDuelVideo = () => {
  if (video?.classList.contains("duel-video"))
    centreOnBoard(video, stage, host?.querySelector(".mat"));
};
export function setVectorBackground(target, kind, simple = false) {
  if (kind === scene && simple === simpleMode && root && target) {
    if (target !== host || !root.isConnected) {
      host?.classList.remove("game-vector-host");
      host = target;
      host.classList.add("game-vector-host");
      host.prepend(root);
    }
    return;
  }
  clearBackground();
  simpleMode = simple;
  if (!target || !kind) return;
  host = target;
  scene = kind;
  host.classList.add("game-vector-host");
  root = document.createElement("div");
  root.className = "game-vector-background" + (simple ? " simple" : "");
  root.setAttribute("aria-hidden", "true");
  stage = document.createElement("div");
  stage.className = "bg-stage ready";
  stage.dataset.scene = kind;
  root.append(stage);
  host.prepend(root);
  // A mod's own duel picture ("picture:<url>", opponent-backgrounds.js duelBackgroundOf): a still picture, no video.
  if (kind.startsWith("picture:")) {
    stage.dataset.scene = "picture";
    stage.style.background = `#05080c url(${JSON.stringify(kind.slice(8))}) center/cover no-repeat`;
    return;
  }
  if (!simple) {
    resizeVideo();
    placeDuelVideo();
    observer = new ResizeObserver(() => {
      resizeVideo();
      placeDuelVideo();
    });
    observer.observe(stage);
  }
}
export function installVectorBackgrounds(app, modal, settings = () => ({})) {
  if (!document.querySelector("link[data-vector-backgrounds]")) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL(
      "../../vector-backgrounds.css?v=all-videos-14",
      import.meta.url,
    ).href;
    link.dataset.vectorBackgrounds = "";
    document.head.append(link);
  }
  let frame = 0;
  function refresh() {
    frame = 0;
    const preferences = settings(),
      compatibility =
        preferences.compatibilityMode == null
          ? /firefox/i.test(navigator.userAgent)
          : !!preferences.compatibilityMode,
      simple = !!(
        preferences.simpleBackgrounds ||
        preferences.performanceMode ||
        compatibility
      );
    document.documentElement.classList.toggle(
      "performance-mode",
      !!(preferences.performanceMode || compatibility),
    );
    document.documentElement.classList.toggle("simple-backgrounds", simple);
    const reward = [...document.querySelectorAll("dialog[open]")].find(
      (d) =>
        d.matches(".pack-theatre") ||
        d.querySelector(".reward-screen,.reward-tally"),
    );
    const page = app.firstElementChild;
    let target = reward || page,
      kind = null;
    if (reward) kind = "gold";
    else if (page) {
      const runOutcome =
        page.querySelector("[data-run-outcome]")?.dataset.runOutcome;
      const collectorResult =
        !page.matches(".draft-pvp") && page.querySelector(".collector-result");
      if (runOutcome) kind = "vortex-" + runOutcome;
      else if (collectorResult) {
        target = collectorResult;
        kind = collectorResult.classList.contains("triumph")
          ? "vortex-victory"
          : "vortex-defeat";
      }
      // Join screens with the room list (Tag, Draft Duels, Ultimate Collector) use the animated spell circle (user, 2026-11-27).
      else if (page.querySelector(".tag-join-screen")) kind = "duel-summoning";
      // Deck editors show the polar lights (user, Dec 15); the Paper Look keeps its own blackboard, so no backdrop there.
      else if (
        page.matches(".deck-rework") ||
        page.querySelector(".deck-bar-row,.cde")
      )
        kind =
          document.documentElement.dataset.duelTheme === "paper"
            ? null
            : "duel-aurora";
      else if (page.matches(".duel")) kind = settings().duelScene || "duel";
      else if (page.matches(".title")) kind = "hex";
      // Watch CPU duel tournaments burn on the fire background (user, Dec 10).
      else if (
        page.matches(".boss,.cpu-tournament") ||
        page.querySelector(".boss-banner")
      )
        kind = "embers";
      else if (
        page.matches(".character-select-page") ||
        page.querySelector(".char-layout")
      )
        kind = "crystals";
      else if (
        page.matches(".tutorial-page") ||
        page.querySelector(".collection-nav")
      )
        kind = "jade";
      else if (page.matches(".collector-page")) kind = "rings";
      else if (simple) kind = page.matches(".shop") ? "shop" : "plain";
    }
    setVectorBackground(target, kind, simple);
    syncPause();
    watch();
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }
  // Effects (LP floats, coins, attack beams) are appended to <body> during animations; only dialogs
  // added or removed there can change the scene or its pause state, so other children are ignored.
  const sceneNode = (node) =>
    node instanceof HTMLDialogElement || node === app || node === modal;
  const relevant = (r) =>
    r.target === document.body && r.type === "childList"
      ? [...r.addedNodes, ...r.removedNodes].some(sceneNode)
      : r.target === app ||
        r.target === document.body ||
        r.target === modal ||
        r.target instanceof HTMLDialogElement;
  // A re-render that detaches the backdrop re-attaches it in the same microtask: waiting a frame let the
  // browser pause the detached video, so controller presses restarted the background (2026-11-05).
  const changes = new MutationObserver((records) => {
    if (!records.some(relevant)) return;
    if (root && !root.isConnected) {
      cancelAnimationFrame(frame);
      refresh();
    } else queue();
  });
  // Only these containers can change the active scene or pause state. Avoid
  // observing every card, animation class and counter update in the document.
  const watch = () => {
    changes.disconnect();
    for (const target of new Set([
      document.body,
      app,
      modal,
      ...document.querySelectorAll("dialog"),
    ])) {
      if (target)
        changes.observe(target, {
          childList: true,
          attributes: true,
          attributeFilter: ["open", "class", "style"],
        });
    }
  };
  watch();
  window.addEventListener("resize", queue);
  document.addEventListener("duel-background-change", queue);
  document.addEventListener("visibilitychange", syncPause);
  reduced.addEventListener("change", syncPause);
  const suspend = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    changes.disconnect();
    clearBackground();
  };
  const resume = () => {
    watch();
    queue();
  };
  window.addEventListener("pagehide", suspend);
  window.addEventListener("pageshow", resume);
  queue();
  return () => {
    suspend();
    window.removeEventListener("resize", queue);
    document.removeEventListener("duel-background-change", queue);
    document.removeEventListener("visibilitychange", syncPause);
    reduced.removeEventListener("change", syncPause);
    window.removeEventListener("pagehide", suspend);
    window.removeEventListener("pageshow", resume);
  };
}
