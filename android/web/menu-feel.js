// Mounted once by mobile.js; `app` is the element that holds the current screen and screenKey(el) names a screen, so
// a re-render of the same screen does not replay the entrance.
// Menu screen entrances and button press depth, shared by solo and online screens.
// Opacity and translate only, input is never blocked, and the duel board keeps its own presentation.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const FADE_MS = 200;
const QUIET_FADE_MS = 140; // reduced motion or Performance mode: the fade only, shorter
const SETTLE_MS = 220;
const PRESS_DEPTH_PX = 5; // how far a pressed button sinks, whatever its size
const MIN_PRESS_SCALE = 0.95; // large tiles barely sink, small icons no more than this
const MAX_PRESS_SCALE = 0.99;
// One fade on the screen root plus translate-only settles: fading children separately promotes
// their scrolling content to new layers, which tripled the first-frame cost of a page in profiling.
const settles = [
  [':scope>header', -8],
  [':scope>.game-logo', -8],
  [':scope>.carousel', 12]
];
// One fade on the screen root plus the header / logo / carousel settles; `progress` (ms) starts them part-way through.
function enter(root, progress) {
  const quiet = reduced.matches || document.documentElement.classList.contains('performance-mode');
  const list = [
    root.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: quiet ? QUIET_FADE_MS : FADE_MS, easing: 'ease-out' })
  ];
  if (!quiet)
    for (const [selector, offsetY] of settles) {
      const element = root.querySelector(selector);
      if (element)
        list.push(
          element.animate([{ translate: `0 ${offsetY}px` }, { translate: '0 0' }], {
            duration: SETTLE_MS,
            easing: 'cubic-bezier(.2,.7,.3,1)'
          })
        );
    }
  if (progress) for (const animation of list) animation.currentTime = progress;
  return list;
}
// Starts the screen-entrance animation (skipped on the duel and loading screens, or while the page is hidden) and the
// button press depth: the --press CSS variable, which mobile.css uses to scale a pressed button.
export function mountMenuFeel(app, screenKey) {
  let root = null,
    key = null,
    running = [];
  new MutationObserver(() => {
    const next = app.firstElementChild;
    if (!next || next === root) return;
    root = next;
    const nextKey = screenKey(next);
    // A re-render during an entrance continues it from its real progress; any other re-render
    // of the same screen stays still.
    const live =
      nextKey === key ? running.filter(animation => animation.pending || animation.playState === 'running') : [];
    const progress = live.length ? Math.max(...live.map(animation => animation.currentTime || 0)) : 0;
    running.forEach(animation => animation.cancel());
    running = [];
    if (nextKey === key && !live.length) return;
    key = nextKey;
    if (document.hidden || next.matches('.duel,.loading')) return;
    running = enter(next, progress);
  }).observe(app, { childList: true });
  // A press sinks about 5 px whatever the size: icons clearly, large tiles barely. Measured once per button.
  addEventListener(
    'pointerdown',
    e => {
      const button = e.target.closest?.('button');
      if (!button || button.disabled || button.style.getPropertyValue('--press') || button.closest('.duel')) return;
      const rect = button.getBoundingClientRect();
      button.style.setProperty(
        '--press',
        Math.min(
          MAX_PRESS_SCALE,
          Math.max(MIN_PRESS_SCALE, 1 - PRESS_DEPTH_PX / Math.max(rect.width, rect.height, 1))
        ).toFixed(3)
      );
    },
    { capture: true, passive: true }
  );
  // iOS Safari applies :active only when a touch listener exists.
  addEventListener('touchstart', () => {}, { passive: true });
}
