// Relic details on hover on the opponent screen (user, 2026-12-23: "show relic details on hover in the next opponent
// screen"). Pointing a mouse at a relic chip (the shop relic beside each Shop boost) shows the same details as tapping
// it: picture, price, effect and fusion hint, in a small card beside the chip. Touch screens keep the tap window.
// Cheap: one element, filled only when the pointer moves onto another chip; no listeners on the chips themselves.
import { pageHeight, pageRect, pageWidth } from "../ui/ui-zoom.js";

const CHIP = ".route-relic-chip[data-relic]";

export function installRouteRelicHover({ active, detail }) {
  let tip = null,
    shown = null;
  const hide = () => {
    shown = null;
    if (tip) tip.hidden = true;
  };
  const place = (chip) => {
    const r = pageRect(chip),
      b = pageRect(tip),
      W = pageWidth(),
      H = pageHeight(),
      gap = 10;
    // Beside the chip where there is room (right, then left), else below or above it; always inside the window.
    let x = r.right + gap,
      y = r.top + r.height / 2 - b.height / 2;
    if (x + b.width > W - 8) x = r.left - gap - b.width;
    if (x < 8) {
      x = Math.min(
        Math.max(8, r.left + r.width / 2 - b.width / 2),
        W - b.width - 8,
      );
      y = r.bottom + gap;
      if (y + b.height > H - 8) y = r.top - gap - b.height;
    }
    y = Math.min(Math.max(8, y), H - b.height - 8);
    tip.style.left = Math.round(x) + "px";
    tip.style.top = Math.round(y) + "px";
  };
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType && e.pointerType !== "mouse") return;
    const chip = e.target.closest?.(CHIP);
    if (!chip || !active()) return hide();
    if (shown === chip) return;
    const html = detail(chip.dataset.relic);
    if (!html) return hide();
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "route-relic-hover";
      tip.setAttribute("role", "tooltip");
      document.body.append(tip);
    }
    shown = chip;
    tip.innerHTML = html;
    tip.hidden = false;
    place(chip);
  });
  for (const name of ["pointerdown", "scroll", "resize"])
    addEventListener(name, hide, { capture: true, passive: true });
  return { hide };
}
