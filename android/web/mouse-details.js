// Hover tooltips and card grow-on-hover for desktop mouse users.
import { pageRect, pageWidth, pageHeight } from './ui-zoom.js';

const HOVER_DELAY_MS = 160; // steady hover before the tooltip appears
const SCREEN_MARGIN = 8; // the tooltip keeps this far from the screen edges
// Delegated pointer events keep touch taps/dragging and existing click handlers unchanged.
// showTip can turn the tooltip off while the hovered card still grows.
// `root` is the screen container, `describe(element)` returns the tooltip HTML for a hovered element (or nothing), and
// `showTip(element)` can veto the tooltip. Mouse only (pointerType "mouse"); returns the clear function. Imported by mobile.js.
export function installMouseDetails(root, describe, showTip = () => true) {
  // growSelector: cards that also grow on hover (.mouse-card-hover); selector adds packs, curses and relics that only get a tooltip.
  const growSelector =
    '.draft-scroll .cardbtn,.cde-card>button[data-id],.cardbtn[data-collector="toggle"],.shop-product .product-art';
  const selector =
    growSelector + ',[data-pack],img[src^="assets/packs/"],[data-curse],.duel [data-relic],.duel [data-enemy-relic]';
  let active = null,
    timer = null,
    tip = null;
  function clear() {
    observer.disconnect();
    clearTimeout(timer);
    timer = null;
    active?.classList.remove('mouse-card-hover');
    active = null;
    tip?.remove();
    tip = null;
  }
  root.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse' || event.buttons) return;
    const hovered = event.target.closest(growSelector) || event.target.closest(selector);
    if (!hovered || hovered === active) return;
    clear();
    const info = describe(hovered);
    if (!info) return;
    active = hovered;
    observer.observe(root, { childList: true, subtree: true });
    if (hovered.matches(growSelector)) hovered.classList.add('mouse-card-hover');
    timer = setTimeout(() => {
      if (active !== hovered || !hovered.isConnected) return clear();
      if (!showTip(hovered)) return;
      tip = document.createElement('aside');
      tip.className = 'mouse-details';
      tip.setAttribute('role', 'tooltip');
      tip.innerHTML = info;
      document.body.append(tip);
      // In style pixels: UI Scale zooms the page (ui-zoom.js). Placed again once its images load: a fusion hint's relic art
      // made the tip taller after placing it, so its last line went below the screen (.venxm., Discord 2026-11-27).
      const place = () => {
        if (!tip) return;
        const anchor = pageRect(hovered),
          gap = 12,
          viewWidth = pageWidth(),
          viewHeight = pageHeight();
        tip.style.maxHeight = viewHeight - 16 + 'px'; // SCREEN_MARGIN above and below
        const tipRect = pageRect(tip);
        let left = anchor.right + gap;
        if (left + tipRect.width > viewWidth - SCREEN_MARGIN) left = anchor.left - tipRect.width - gap;
        tip.style.left = Math.max(SCREEN_MARGIN, Math.min(left, viewWidth - tipRect.width - SCREEN_MARGIN)) + 'px';
        tip.style.top =
          Math.max(SCREEN_MARGIN, Math.min(anchor.top, viewHeight - tipRect.height - SCREEN_MARGIN)) + 'px';
      };
      place();
      for (const img of tip.querySelectorAll('img'))
        if (!img.complete) img.addEventListener('load', place, { once: true });
    }, HOVER_DELAY_MS);
  });
  root.addEventListener('pointerout', e => {
    if (active && active.contains(e.target) && !active.contains(e.relatedTarget)) clear();
  });
  document.addEventListener('pointerdown', clear, true);
  document.addEventListener('scroll', clear, true);
  document.addEventListener('keydown', clear, true);
  window.addEventListener('blur', clear);
  window.addEventListener('resize', clear);
  document.addEventListener('visibilitychange', clear);
  const observer = new MutationObserver(() => {
    if ((active && !active.isConnected) || (tip && document.querySelector('dialog[open]'))) clear();
  });
  // Observe only while a mouse hover is active; touch-only play needs no DOM watcher.
  return clear;
}
