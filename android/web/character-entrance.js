// The character entrance: the picked duelist's portrait grows from its spot to a big centred portrait over a dark
// backdrop, then enter() draws the next screen and its .pack-theatre fades in. Imported by mobile.js and tag-ui.js.
import { pageZoom, pageWidth, pageHeight } from './ui-zoom.js';
// One finite entrance at a time; cancellation never leaves an input blocker behind.
let active, finishHidden;
// Stops the running entrance, if any; enter() is not called when it has not run yet.
export function cancelCharacterEntrance() {
  active?.();
}
// Snapshots a portrait and its position before the screen redraws, for a later characterEntrance (Tag rooms).
export function captureCharacterEntrance(source) {
  return source?.isConnected ? { portrait: source.cloneNode(), rect: source.getBoundingClientRect() } : null;
}
// `source` is a portrait <img> or a captureCharacterEntrance snapshot. With neither, or with the tab hidden, enter()
// runs at once.
export async function characterEntrance(source, enter) {
  cancelCharacterEntrance();
  if (!(source?.portrait || source?.isConnected) || document.hidden) {
    enter();
    return;
  }
  // Style pixels: UI Scale zooms the page, so the measured rect and the window are divided by its zoom (ui-zoom.js).
  const z = pageZoom(),
    measured = source.rect || source.getBoundingClientRect(),
    rect = { x: measured.x / z, y: measured.y / z, width: measured.width / z, height: measured.height / z },
    innerWidth = pageWidth(),
    innerHeight = pageHeight(),
    reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const overlay = document.createElement('div'),
    portrait = source.portrait || source.cloneNode();
  overlay.className = 'character-entrance';
  overlay.setAttribute('aria-hidden', 'true');
  portrait.removeAttribute('loading');
  overlay.append(portrait);
  Object.assign(portrait.style, {
    left: rect.x + 'px',
    top: rect.y + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px'
  });
  document.body.append(overlay);
  const animations = [];
  let cancelled = false,
    target,
    entered = false;
  const enterOnce = () => {
    if (!entered) {
      entered = true;
      enter();
    }
  };
  const cleanup = () => {
    for (const a of animations) a.cancel();
    overlay.remove();
    if (target) target.inert = false;
    if (active === cancel) active = null;
    if (finishHidden === hidden) finishHidden = null;
  };
  const cancel = () => {
    cancelled = true;
    cleanup();
  };
  // Tab hidden mid-entrance: drop the animation but still go to the next screen.
  const hidden = () => {
    cancel();
    enterOnce();
  };
  active = cancel;
  finishHidden = hidden;
  // Runs a Web Animation that cleanup() can cancel; resolves when it finishes.
  const animate = (el, frames, options) => {
    const a = el.animate(frames, options);
    animations.push(a);
    return a.finished;
  };
  try {
    if (!reduced) {
      const width = Math.min(innerWidth * 0.88, innerHeight * 0.95),
        height = innerHeight * 0.84;
      await Promise.all([
        animate(overlay, [{ backgroundColor: 'rgba(3,8,20,0)' }, { backgroundColor: 'rgba(3,8,20,.9)' }], {
          duration: 240,
          fill: 'forwards'
        }),
        animate(
          portrait,
          [
            { left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px', height: rect.height + 'px' },
            {
              left: (innerWidth - width) / 2 + 'px',
              top: (innerHeight - height) / 2 + 'px',
              width: width + 'px',
              height: height + 'px',
              filter: 'drop-shadow(0 0 24px #e8cc8177)',
              offset: 0.72
            },
            {
              left: (innerWidth - width * 1.04) / 2 + 'px',
              top: (innerHeight - height * 1.04) / 2 + 'px',
              width: width * 1.04 + 'px',
              height: height * 1.04 + 'px',
              filter: 'drop-shadow(0 0 30px #e8cc8166)'
            }
          ],
          { duration: 620, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }
        )
      ]);
    }
    if (cancelled) return;
    // Detach the cancellation hook before the intentional navigation.
    active = null;
    enterOnce();
    overlay.remove();
    target = document.querySelector('.pack-theatre');
    if (target) {
      target.inert = true;
      active = cancel;
      await animate(
        target,
        [
          { opacity: 0, transform: reduced ? 'none' : 'translateY(10px)' },
          { opacity: 1, transform: 'none' }
        ],
        { duration: reduced ? 100 : 200, easing: 'ease-out' }
      );
    }
  } catch (error) {
    if (!cancelled && error.name !== 'AbortError') throw error;
  } finally {
    cleanup();
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) finishHidden?.();
});
