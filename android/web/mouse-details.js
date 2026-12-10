// Hover tooltips and card grow-on-hover for desktop mouse users.
import { pageRect, pageWidth, pageHeight } from './ui-zoom.js';
// Delegated pointer events keep touch taps/dragging and existing click handlers unchanged.
// showTip can turn the tooltip off while the hovered card still grows.
// `root` is the screen container, `describe(el)` returns the tooltip HTML for a hovered element (or nothing), and
// `showTip(el)` can veto the tooltip. Mouse only (pointerType "mouse"); returns the clear function. Imported by mobile.js.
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
    const el = event.target.closest(growSelector) || event.target.closest(selector);
    if (!el || el === active) return;
    clear();
    const info = describe(el);
    if (!info) return;
    active = el;
    observer.observe(root, { childList: true, subtree: true });
    if (el.matches(growSelector)) el.classList.add('mouse-card-hover');
    // The tooltip appears after 160 ms of steady hover.
    timer = setTimeout(() => {
      if (active !== el || !el.isConnected) return clear();
      if (!showTip(el)) return;
      tip = document.createElement('aside');
      tip.className = 'mouse-details';
      tip.setAttribute('role', 'tooltip');
      tip.innerHTML = info;
      document.body.append(tip);
      // In style pixels: UI Scale zooms the page (ui-zoom.js). Placed again once its images load: a fusion hint's relic art
      // made the tip taller after placing it, so its last line went below the screen (.venxm., Discord 2026-11-27).
      const place = () => {
        if (!tip) return;
        const r = pageRect(el),
          gap = 12,
          vw = pageWidth(),
          vh = pageHeight();
        tip.style.maxHeight = vh - 16 + 'px';
        const t = pageRect(tip);
        let x = r.right + gap;
        if (x + t.width > vw - 8) x = r.left - t.width - gap;
        tip.style.left = Math.max(8, Math.min(x, vw - t.width - 8)) + 'px';
        tip.style.top = Math.max(8, Math.min(r.top, vh - t.height - 8)) + 'px';
      };
      place();
      for (const img of tip.querySelectorAll('img'))
        if (!img.complete) img.addEventListener('load', place, { once: true });
    }, 160);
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
