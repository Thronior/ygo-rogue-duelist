import { setPixelArt } from "../cosmetics/pixel-art.js";
// Settings → Display. Must load before any module that asks about reduced motion.
// Reduce Motion stands in for the device setting, so the existing motion checks in code and CSS need no second path.
// Only the game's own Reduce Motion setting counts (user, 2026-11-21): many players had a Windows or phone animation
// toggle off without knowing, and got calm animations they couldn't turn back on from the game.
const REDUCED = /prefers-reduced-motion:\s*reduce/,
  deviceMatchMedia = window.matchMedia.bind(window),
  original = new WeakMap();
let reduceMotion = false;
window.matchMedia = (query) => {
  const device = deviceMatchMedia(query);
  if (!REDUCED.test(query)) return device;
  return {
    media: device.media,
    get matches() {
      return reduceMotion;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  };
};
// Every @media (prefers-reduced-motion: reduce) block in the game's stylesheets: always on with the setting, never
// without it, whatever the device says.
function applyReducedCSS() {
  for (const sheet of document.styleSheets) {
    let rules = [];
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSMediaRule)) continue;
      const text = original.get(rule) ?? rule.media.mediaText;
      if (!REDUCED.test(text)) continue;
      original.set(rule, text);
      rule.media.mediaText = reduceMotion ? "all" : "not all";
    }
  }
}
applyReducedCSS();
// Stylesheets added later (a <link> that loads after boot, or a module's own <style>) get the same treatment.
new MutationObserver((records) => {
  for (const r of records)
    for (const node of r.addedNodes) {
      if (node.nodeName === "STYLE") applyReducedCSS();
      else if (node.nodeName === "LINK" && node.rel === "stylesheet")
        node.addEventListener("load", applyReducedCSS, { once: true });
    }
}).observe(document.head, { childList: true });
addEventListener("load", applyReducedCSS, { once: true });
// Settings → Text Size (2026-11-09) scales every font-size in the game's stylesheets, not a short list. The first
// time it leaves 100% each rule's own size becomes calc(size * --text-scale), so moving the slider only changes the
// variable; back at 100% the original values return, so the default look is untouched. The stylesheets are walked
// once per session (about 0.1 s on a PC) and never per render. Text that is already large (18px and up at its
// smallest) and text drawn inside fixed boxes (card zones, portraits, price badges) stays put. Layouts that need room
// to grow get it in mobile.css under html.text-scaled.
const LARGE_TEXT = 18,
  FIXED_TEXT =
    /\.turn\b|\.zone \.(power|count)|\.portrait span|\.reveal-cost|\.shop-reroll|\.shop-buy|\.shop-product small|\.shop-layout h3|header h2|\.deck-card-stats|\.new-card-marker|\.card-counter|\.chain-control|\.tag-next-label|\.keeper-bubble/,
  SCALABLE = /\d(px|vw|vh|vmin|vmax|dvh|svh|lvh|cq\w)/;
let textScaled = false,
  textRules = null;
// [style, property, original value, priority] for every size that scales; a fixed line height in the same rule
// grows too, or the larger lines would overlap.
function findTextRules(rules, out) {
  for (const rule of rules) {
    if (rule instanceof CSSKeyframesRule) continue;
    const style = rule.style,
      size = style?.getPropertyValue("font-size");
    if (
      size &&
      SCALABLE.test(size) &&
      !FIXED_TEXT.test(rule.selectorText || "")
    ) {
      const px = [...size.matchAll(/([\d.]+)px/g)].map((m) => +m[1]);
      if (!(px.length && Math.min(...px) >= LARGE_TEXT)) {
        out.push([
          style,
          "font-size",
          size,
          style.getPropertyPriority("font-size"),
        ]);
        const line = style.getPropertyValue("line-height");
        if (/\dpx/.test(line))
          out.push([
            style,
            "line-height",
            line,
            style.getPropertyPriority("line-height"),
          ]);
      }
    }
    if (rule.cssRules?.length) findTextRules(rule.cssRules, out);
  }
  return out;
}
function collectText() {
  const out = [];
  for (const sheet of document.styleSheets) {
    try {
      findTextRules(sheet.cssRules, out);
    } catch {}
  }
  return out;
}
function scaleText(on) {
  if (on === textScaled) return;
  textScaled = on;
  if (on && !textRules) textRules = collectText();
  restyle();
}
// Settings → UI Scale (2026-11-15, Discord: the game looks small on 4K screens) zooms the whole page with CSS zoom.
// Chromium and newer Firefox zoom viewport units too, so a 100dvh screen would grow past the window: the first time the
// scale leaves 100% (and a probe shows the browser does that), every vh/vw/dvh/vmin... in the stylesheets becomes
// calc(value / --ui-scale), the same one-time walk as Text Size. Auto keeps 100% up to a 2600-pixel-wide window and
// grows with wider ones (a 4K screen at 100% Windows scaling gets 200%).
export const UI_SCALE_MIN = 50,
  UI_SCALE_MAX = 200;
export const autoUiScale = () =>
  innerWidth <= 2600 || innerHeight <= 1300
    ? 100
    : Math.min(
        UI_SCALE_MAX,
        Math.max(
          100,
          Math.floor(Math.min(innerWidth / 1920, innerHeight / 1080) * 20) * 5,
        ),
      );
export const uiScaleValue = (value) =>
  Number(value) >= UI_SCALE_MIN
    ? Math.min(UI_SCALE_MAX, Math.round(Number(value) / 5) * 5)
    : 0;
const VIEWPORT = /(-?\d*\.?\d+)(dvh|svh|lvh|vh|dvw|svw|lvw|vw|vmin|vmax)\b/g,
  VIEWPORT_TEST = /\d(dvh|svh|lvh|vh|dvw|svw|lvw|vw|vmin|vmax)\b/;
let viewportFixed = false,
  viewportRules = null,
  zoomsViewport = null,
  uiAuto = false,
  appliedScale = 1;
const fitViewport = (value) =>
  viewportFixed
    ? value.replace(VIEWPORT, "calc($1$2 / var(--ui-scale,1))")
    : value;
// Every other declaration with a viewport unit; font sizes that Text Size scales are already in textRules.
function findViewportRules(rules, out, skip) {
  for (const rule of rules) {
    const style = rule.style;
    if (style)
      for (let i = 0; i < style.length; i++) {
        const prop = style[i],
          value = style.getPropertyValue(prop);
        if (VIEWPORT_TEST.test(value) && !skip.get(style)?.has(prop))
          out.push([style, prop, value, style.getPropertyPriority(prop)]);
      }
    if (rule.cssRules?.length) findViewportRules(rule.cssRules, out, skip);
  }
  return out;
}
function restyle() {
  for (const [style, prop, value, priority] of textRules || []) {
    const v = fitViewport(value);
    style.setProperty(
      prop,
      textScaled ? `calc(${v} * var(--text-scale,1))` : v,
      priority,
    );
  }
  for (const [style, prop, value, priority] of viewportRules || [])
    style.setProperty(prop, fitViewport(value), priority);
}
function fixViewport(on) {
  if (on === viewportFixed) return;
  viewportFixed = on;
  if (on && !viewportRules) {
    textRules ??= collectText();
    const skip = new WeakMap();
    for (const [style, prop] of textRules) {
      if (!skip.has(style)) skip.set(style, new Set());
      skip.get(style).add(prop);
    }
    viewportRules = [];
    for (const sheet of document.styleSheets) {
      try {
        findViewportRules(sheet.cssRules, viewportRules, skip);
      } catch {}
    }
  }
  restyle();
}
// Does zoom stretch a 100vh box in this browser? Measured once, with the page unzoomed.
function zoomStretchesViewport() {
  if (zoomsViewport !== null) return zoomsViewport;
  if (!document.body) return true;
  const html = document.documentElement,
    before = html.style.zoom,
    probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;left:0;top:0;width:1px;height:100vh;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  html.style.zoom = "";
  const plain = probe.getBoundingClientRect().height;
  html.style.zoom = "2";
  const zoomed = probe.getBoundingClientRect().height;
  html.style.zoom = before;
  probe.remove();
  return (zoomsViewport = plain > 0 && zoomed > plain * 1.5);
}
function applyUiScale(setting) {
  const value = uiScaleValue(setting);
  uiAuto = !value;
  const scale = (value || autoUiScale()) / 100,
    html = document.documentElement;
  html.style.setProperty("--ui-scale", scale);
  html.style.zoom = scale === 1 ? "" : String(scale);
  fixViewport(scale !== 1 && zoomStretchesViewport());
  // mobile.js sizes the page and windows from the window in zoomed pixels (sizeModalViewport).
  if (scale !== appliedScale) {
    appliedScale = scale;
    dispatchEvent(new Event("ygo-ui-scale"));
  }
}
addEventListener("resize", () => {
  if (uiAuto) applyUiScale(0);
});
export const DECK_COLUMNS_MIN = 3,
  DECK_COLUMNS_MAX = 20;
// '' is the default look; storage.py keeps the same list.
export const DUEL_THEMES = [
  ["", "Default"],
  ["duel-disk", "Duel Disk"],
  ["shadow-realm", "Shadow Realm"],
  ["clean-tournament", "Clean Tournament"],
  ["millennium-stone", "Millennium Stone"],
  ["kaiba-hologram", "Kaiba Hologram"],
  ["pixel-art", "Pixel Art"],
  ["paper", "Paper & Ink"],
];
// Duel Looks from mods (looks.json, mod-cosmetics-ui.js): "mod:<mod>:<look>" ids after the game's. Each starts from one of
// the game's Looks (base) and sets its own colours and pictures when chosen (apply) and takes them off again (remove).
const MOD_LOOKS = new Map();
let modLookOn = null;
export function registerDuelLook(id, name, look) {
  if (MOD_LOOKS.has(id)) return;
  MOD_LOOKS.set(id, look);
  DUEL_THEMES.push([id, name]);
}
// A mod Look without a picture of its own shows its base Look's.
export const duelLookPreview = (id) => {
  const look = MOD_LOOKS.get(id);
  return (
    look?.preview ||
    `assets/ui/duel-looks/${(look ? look.base : id) || "default"}.webp`
  );
};
export function applyDisplayOptions({
  reduceMotion: reduce = false,
  textSize = 100,
  uiScale = 0,
  deckColumns = 0,
  deckSplit = false,
  duelTheme = "",
  fpsCap = 120,
  notchSpace = true,
} = {}) {
  globalThis.frameCap?.set(fpsCap);
  // Notch Space off (Discord 2026-11-29, Hambone): mobile.css reads the safe-area insets through --safe-*, which this zeroes.
  document.documentElement.classList.toggle(
    "no-notch-space",
    notchSpace === false,
  );
  reduceMotion = !!reduce;
  applyReducedCSS();
  const html = document.documentElement;
  html.classList.toggle("text-scaled", textSize !== 100);
  html.style.setProperty("--text-scale", textSize / 100);
  scaleText(textSize !== 100);
  applyUiScale(uiScale);
  const modLook = MOD_LOOKS.get(duelTheme) || null;
  if (modLook !== modLookOn) {
    modLookOn?.remove();
    modLook?.apply();
    modLookOn = modLook;
  }
  // A mod Look that is not installed any more is the default look.
  const theme = modLook
    ? modLook.base
    : /^mod:/.test(duelTheme)
      ? ""
      : duelTheme;
  if (theme) html.dataset.duelTheme = theme;
  else delete html.dataset.duelTheme;
  setPixelArt(theme === "pixel-art");
  // 0 keeps each screen's own automatic grid.
  html.toggleAttribute("data-deck-columns", deckColumns >= DECK_COLUMNS_MIN);
  html.toggleAttribute("data-deck-split", !!deckSplit);
  html.style.setProperty("--deck-columns", deckColumns || "");
}
