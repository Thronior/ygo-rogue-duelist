// Element.checkVisibility() exists only from Chrome/WebView 105, Firefox 106 and Safari 17.4. Older Android WebViews,
// iOS 17.3 and older and older WebKitGTK lack it, and a boss duel that opened on a prompt stopped with "Duel could not
// start: p.checkVisibility is not a function" (Dec 14). This first-loaded script adds the same checks where it is missing:
// no layout box (not connected, display:none here or above) is hidden; options also test visibility and opacity 0 above.
if (typeof Element !== "undefined" && !Element.prototype.checkVisibility)
  Element.prototype.checkVisibility = function (o) {
    if (!this.isConnected || !this.getClientRects().length) return false;
    if (
      o &&
      (o.visibilityProperty || o.checkVisibilityCSS) &&
      getComputedStyle(this).visibility !== "visible"
    )
      return false;
    if (o && (o.opacityProperty || o.checkOpacity))
      for (let e = this; e; e = e.parentElement)
        if (getComputedStyle(e).opacity === "0") return false;
    return true;
  };
// Presentation timing only. Game clocks and network timeouts remain real-time.
(() => {
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  document.documentElement.classList.toggle("ios-web", ios);
  const scale = 1.2,
    seen = new WeakSet();
  // Effects that must end inside a fixed wall-clock window divide by this.
  globalThis.presentationScale = scale;
  const slow = (animation) => {
    if (!seen.has(animation)) {
      seen.add(animation);
      animation.playbackRate /= scale;
    }
    return animation;
  };
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    return slow(animate.apply(this, args));
  };
  const refresh = () => document.getAnimations().forEach(slow);
  const refreshTarget = (event) => event.target.getAnimations?.().forEach(slow);
  document.addEventListener("animationstart", refreshTarget, true);
  document.addEventListener("transitionrun", refreshTarget, true);
  document.addEventListener("DOMContentLoaded", refresh, { once: true });
})();
