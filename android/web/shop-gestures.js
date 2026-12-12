// Shop pointer gestures: selecting never purchases; scrolling cancels both actions.
// Installs the shop's pointer handling on `root` (mobile.js passes document). `tap(index)` runs for a plain tap on an
// element with data-shop-item="<index>", `hold(index)` for a long press (after `delay` ms), a right-click, or the phone's
// native long press (opens the item's info). Moving more than 18 px (touch) or 10 px (mouse), or scrolling the shop,
// cancels the gesture. Listeners are in the capture phase so they run before the buttons' own handlers.
const CLICK_ECHO_MS = 1500; // how long a handled gesture's echo click is swallowed
const MAX_SUPPRESSED_CLICKS = 8; // echo tokens kept at most
const CLICK_ECHO_RADIUS_PX = 24; // an echo click lands this close to the gesture
const TOUCH_MOVE_TOLERANCE_PX = 18; // a finger may drift this far and still tap or hold
const MOUSE_MOVE_TOLERANCE_PX = 10; // the same for a mouse or pen
export function installShopGestures(root, { tap, hold, delay = 500 }) {
  let gesture = null;
  // Taps and holds are handled on pointerup, so the click the browser sends right after must not run the item's
  // handler a second time; these tokens (item index + position, valid 1.5 s) mark such clicks to swallow.
  const suppressedClicks = [];
  // The relic lock (top left of a relic's art) and banish cross and confirm (top right, centre) are their own controls,
  // never a tap on the item.
  const itemFor = target =>
    target?.closest?.('.relic-lock,.relic-banish,.relic-banish-confirm,.relic-banish-request')
      ? null
      : target?.closest?.('[data-shop-item]') || null;
  // Stops a pending hold and marks the gesture as no longer a tap.
  const cancel = () => {
    if (gesture) {
      clearTimeout(gesture.timer);
      gesture.cancelled = true;
    }
  };
  const rememberClick = e => {
    suppressedClicks.push({
      index: gesture.index,
      x: Number.isFinite(e.clientX) ? e.clientX : gesture.x,
      y: Number.isFinite(e.clientY) ? e.clientY : gesture.y,
      until: Date.now() + CLICK_ECHO_MS
    });
    if (suppressedClicks.length > MAX_SUPPRESSED_CLICKS) suppressedClicks.shift();
  };
  // True (and swallows the event) when this click is the echo of a gesture already handled. e.detail 0 is a keyboard or
  // scripted click, which always passes.
  const consumeClick = (e, item) => {
    if (e.detail === 0) return false;
    const now = Date.now();
    for (let i = suppressedClicks.length - 1; i >= 0; i--)
      if (suppressedClicks[i].until < now) suppressedClicks.splice(i, 1);
    const index = item ? Number(item.dataset.shopItem) : NaN;
    const tokenIndex = suppressedClicks.findIndex(
      token =>
        (Number.isFinite(index) && token.index === index) ||
        (Number.isFinite(e.clientX) &&
          Number.isFinite(e.clientY) &&
          Math.hypot(e.clientX - token.x, e.clientY - token.y) <= CLICK_ECHO_RADIUS_PX)
    );
    if (tokenIndex < 0) return false;
    suppressedClicks.splice(tokenIndex, 1);
    e.preventDefault();
    e.stopImmediatePropagation();
    return true;
  };
  root.addEventListener(
    'pointerdown',
    e => {
      cancel();
      gesture = null;
      const itemElement = itemFor(e.target);
      if (!itemElement || e.button !== 0 || e.isPrimary === false) return;
      const started = (gesture = {
        id: e.pointerId,
        el: itemElement,
        index: Number(itemElement.dataset.shopItem),
        x: e.clientX,
        y: e.clientY,
        pointerType: e.pointerType,
        cancelled: false,
        held: false
      });
      started.timer = setTimeout(() => {
        if (started !== gesture || started.cancelled || !itemElement.isConnected) return;
        started.held = true;
        hold(started.index);
      }, delay);
    },
    true
  );
  root.addEventListener(
    'pointermove',
    e => {
      const threshold = gesture?.pointerType === 'touch' ? TOUCH_MOVE_TOLERANCE_PX : MOUSE_MOVE_TOLERANCE_PX;
      if (gesture?.id === e.pointerId && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > threshold) cancel();
    },
    { capture: true, passive: true }
  );
  // Only a shop scroller containing the active card cancels its hold. Viewport and unrelated scrolls are irrelevant.
  root.addEventListener(
    'scroll',
    e => {
      if (!gesture || !e.target || e.target === root) return;
      if (e.target.contains?.(gesture.el)) cancel();
    },
    { capture: true, passive: true }
  );
  root.addEventListener(
    'pointercancel',
    e => {
      if (gesture?.id === e.pointerId) {
        cancel();
        rememberClick(e);
        gesture = null;
      }
    },
    true
  );
  root.addEventListener(
    'pointerup',
    e => {
      if (gesture?.id !== e.pointerId) return;
      const ended = gesture;
      clearTimeout(ended.timer);
      const item = itemFor(e.target),
        sameItem = Number(item?.dataset.shopItem) === ended.index;
      if (sameItem || ended.held) rememberClick(e);
      if (!ended.cancelled && !ended.held && sameItem) tap(ended.index);
      gesture = null;
    },
    true
  );
  root.addEventListener(
    'click',
    e => {
      const itemElement = itemFor(e.target);
      if (consumeClick(e, itemElement)) return;
      if (!itemElement) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const pending = gesture;
      clearTimeout(pending?.timer);
      gesture = null;
      if (
        e.detail === 0 ||
        !pending ||
        (!pending.cancelled && !pending.held && Number(itemElement.dataset.shopItem) === pending.index)
      )
        tap(Number(itemElement.dataset.shopItem));
    },
    true
  );
  // flag Dec 10 (5a614d72, "can no longer hold a card or relic in the shop to see what it does" on a phone): a device whose
  // own touch-and-hold is quicker than `delay` (Android's "short" touch & hold delay, some WebViews) sends contextmenu and
  // then pointercancel before our timer, which cancelled the hold. The native long press of a still finger is now the
  // hold itself; `held` keeps it to one info window.
  root.addEventListener(
    'contextmenu',
    e => {
      const itemElement = itemFor(e.target);
      if (!itemElement) return;
      e.preventDefault();
      const pending = gesture;
      if (pending?.pointerType === 'touch' || e.pointerType === 'touch') {
        if (pending && !pending.cancelled && !pending.held && pending.el === itemElement && itemElement.isConnected) {
          clearTimeout(pending.timer);
          pending.held = true;
          hold(pending.index);
        }
        return;
      }
      if (e.button !== 2) return;
      cancel();
      gesture = null;
      hold(Number(itemElement.dataset.shopItem));
    },
    true
  );
  root.addEventListener(
    'dragstart',
    e => {
      if (itemFor(e.target)) {
        cancel();
        e.preventDefault();
      }
    },
    true
  );
}
