// Presentation timing only. Game clocks and network timeouts remain real-time.
// Loaded as a plain script from index.html before the modules (it patches Element.prototype.animate once).
// Every Web Animation and CSS animation/transition is slowed by `scale` (playbackRate / 1.2); the same number is
// published as globalThis.presentationScale for code that must still end inside a fixed wall-clock time
// (duel-motion.js wallMs, ambient-clock.js screenTick, mobile.js).
(() => {
  // iPadOS reports itself as a Mac, so touch support tells it apart. The ios-web class is used by CSS.
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  document.documentElement.classList.toggle('ios-web', ios);
  const scale = 1.2,
    seen = new WeakSet();
  // Effects that must end inside a fixed wall-clock window divide by this.
  globalThis.presentationScale = scale;
  const slow = animation => {
    if (!seen.has(animation)) {
      seen.add(animation);
      animation.playbackRate /= scale;
    }
    return animation;
  };
  // Script-made animations are slowed when created.
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    return slow(animate.apply(this, args));
  };
  // CSS animations and transitions are slowed when they start; the first refresh catches ones already running.
  const refresh = () => document.getAnimations().forEach(slow);
  const refreshTarget = event => event.target.getAnimations?.().forEach(slow);
  document.addEventListener('animationstart', refreshTarget, true);
  document.addEventListener('transitionrun', refreshTarget, true);
  document.addEventListener('DOMContentLoaded', refresh, { once: true });
})();
