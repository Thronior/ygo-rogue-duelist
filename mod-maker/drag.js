// Pointer dragging shared by the Maker's lists (the Cards page's folders, a pack's Common/Rare lists). Not the browser's
// drag and drop: that cannot start on a button in Firefox, works badly with a finger, and the mouse wheel does nothing
// while it runs (user, Dec 15: "allow for scrolling while dragging cards in the card menu"). Here the wheel scrolls as
// usual, and holding the card near the top or bottom edge of its list (or of the window) scrolls it, faster nearer
// the edge. A mouse starts dragging after a few pixels; a finger holds the item a moment first.
//
// pointerDrag(item, {targetAt(x, y) -> drop target or null, onDrop(target), ghost(item) -> element, className})
// The target under the pointer gets the "drop-here" class; the item gets "dragging" and document.body "mm-dragging".
const EDGE = 56,
  MAX_SPEED = 1300; // pixels a second at the very edge, the same on 60 Hz and 144 Hz screens

const scrolls = (el) => {
  const cs = getComputedStyle(el);
  return (
    /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1
  );
};
function scrollParents(el) {
  const out = [];
  for (
    let n = el;
    n && n !== document.body && n !== document.documentElement;
    n = n.parentElement
  )
    if (scrolls(n)) out.push(n);
  return out;
}

// Scrolls the first list (under the pointer, then the dragged item's own lists, then the page) whose top or bottom
// edge the pointer is near and that can still scroll that way. Returns whether anything scrolled.
function edgeScroll(x, y, item, dt) {
  const under = document.elementFromPoint(x, y);
  const boxes = [
    ...new Set([
      ...(under ? scrollParents(under) : []),
      ...scrollParents(item),
    ]),
  ];
  const page = document.scrollingElement || document.documentElement;
  const speed = (d) =>
    Math.max(
      1,
      Math.round((MAX_SPEED * Math.min(1, (EDGE - d) / EDGE) * dt) / 1000),
    );
  for (const box of boxes) {
    const r = box.getBoundingClientRect();
    if (x < r.left || x > r.right) continue;
    const top = Math.max(r.top, 0),
      bottom = Math.min(r.bottom, innerHeight);
    if (y < top + EDGE && box.scrollTop > 0) {
      box.scrollTop -= speed(Math.max(0, y - top));
      return true;
    }
    if (
      y > bottom - EDGE &&
      box.scrollTop + box.clientHeight < box.scrollHeight - 1
    ) {
      box.scrollTop += speed(Math.max(0, bottom - y));
      return true;
    }
  }
  if (y < EDGE && page.scrollTop > 0) {
    page.scrollTop -= speed(Math.max(0, y));
    return true;
  }
  if (
    y > innerHeight - EDGE &&
    page.scrollTop + innerHeight < page.scrollHeight - 1
  ) {
    page.scrollTop += speed(Math.max(0, innerHeight - y));
    return true;
  }
  return false;
}

export function pointerDrag(
  item,
  { targetAt, onDrop, ghost: makeGhost, className = "mm-ghost" },
) {
  item.classList.add("mm-drag");
  // A finger that held the item drags it instead of scrolling the page.
  item.addEventListener(
    "touchmove",
    (e) => {
      if (item.classList.contains("dragging")) e.preventDefault();
    },
    { passive: false },
  );
  item.addEventListener("pointerdown", (down) => {
    if (down.button !== 0) return;
    const touch = down.pointerType !== "mouse";
    let ghost = null,
      lit = null,
      timer = null,
      live = false,
      frame = 0,
      last = 0,
      px = down.clientX,
      py = down.clientY;
    const light = () => {
      const t = targetAt(px, py);
      if (lit !== t) {
        lit?.classList.remove("drop-here");
        lit = t || null;
        lit?.classList.add("drop-here");
      }
    };
    const place = () => {
      ghost.style.transform = `translate(${px - ghost.offsetWidth / 2}px,${py - ghost.offsetHeight / 3}px)`;
      light();
    };
    // Each frame: scroll near an edge; the list moved under a still pointer, so the lit target is found again.
    const tick = (now) => {
      if (!live) return;
      const dt = Math.min(100, last ? now - last : 16);
      last = now;
      if (edgeScroll(px, py, item, dt)) light();
      frame = requestAnimationFrame(tick);
    };
    const begin = () => {
      live = true;
      item.classList.add("dragging");
      document.body.classList.add("mm-dragging");
      const r = item.getBoundingClientRect();
      ghost = makeGhost ? makeGhost(item) : item.cloneNode(true);
      ghost.classList.add(className);
      ghost.style.width = r.width + "px";
      document.body.append(ghost);
      place();
      try {
        item.setPointerCapture(down.pointerId);
      } catch {}
      frame = requestAnimationFrame(tick);
    };
    const onMove = (e) => {
      px = e.clientX;
      py = e.clientY;
      if (!live) {
        const far = Math.hypot(px - down.clientX, py - down.clientY);
        if (touch) {
          if (far > 8) stop();
        } else if (far > 6) begin();
      }
      if (live) {
        e.preventDefault();
        place();
      }
    };
    // The mouse wheel scrolls the list as usual; what is under the pointer changes with it.
    const onScroll = () => {
      if (live) light();
    };
    const stop = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", stop);
      removeEventListener("scroll", onScroll, true);
      ghost?.remove();
      lit?.classList.remove("drop-here");
      item.classList.remove("dragging");
      document.body.classList.remove("mm-dragging");
    };
    const onUp = (e) => {
      px = e.clientX;
      py = e.clientY;
      const was = live,
        target = was ? targetAt(px, py) : null;
      live = false;
      stop();
      if (!was) return;
      // The click after a drag would act on the item (select it, take it out): swallowed once.
      const eat = (c) => {
        c.stopPropagation();
        c.preventDefault();
      };
      item.addEventListener("click", eat, { capture: true, once: true });
      setTimeout(
        () => item.removeEventListener("click", eat, { capture: true }),
        400,
      );
      if (target) onDrop(target);
    };
    if (touch)
      timer = setTimeout(() => {
        begin();
        navigator.vibrate?.(15);
      }, 350);
    addEventListener("pointermove", onMove, { passive: false });
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", stop);
    addEventListener("scroll", onScroll, true);
  });
  return item;
}
