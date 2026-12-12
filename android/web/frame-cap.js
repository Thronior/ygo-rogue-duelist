// Frame rate cap (user, 2026-11-09): never more than 120 frames a second, and lower when the player picks a lower
// cap in Settings (Display, FPS Cap). A page cannot set the display's refresh rate, and the browser draws CSS animations
// on every refresh, so when the display runs faster than the cap the game runs its own clock:
// - every running animation (CSS animations, transitions and element.animate) is paused and moved forward by the
//   real time that passed, only on the cap's ticks, and finished when it reaches its end, so `.finished` and the
//   end events still arrive;
// - requestAnimationFrame callbacks (the menu carousel, counters, effects) run on the same ticks.
// Endless stepped loops (ambient-clock.js) stay with the browser: it moves them on its own drawing thread, about 17
// redraws a second, where moving them from here would cost main-thread style and paint on every step.
// Ticks are evenly spaced (player reports, 2026-11-11: stutter with a cap of 60). A frame can only be shown on a
// display refresh, so when the display is at least 1.5 times faster than the cap the clock ticks on every 2nd, 3rd...
// refresh: the fastest even rate that stays at or below the cap (145 Hz and a cap of 60 give 48, 120 Hz gives 60).
// Averaging the cap exactly there would mix short and long frames (14 and 21 ms), which looks like stutter.
// Only a display less than 1.5 times faster than the cap (145 Hz and 120) keeps the cap's average, by skipping single
// refreshes at even distances.
// When nothing is moving, the clock's own loop stops, so an idle screen costs what it did without a cap.
// A CSS animation paused by a stylesheet rule (animation-play-state) is held while the rule applies.
// On a display at or below the cap nothing is driven and nothing costs anything. The Android app also asks the
// system for a display mode at or below the cap (ShadowNative.setFrameRateCap), which caps the display itself.
// Scrolling, hover and playing videos are drawn by the browser and are not capped here.
(() => {
  const MAX = 120,
    MIN = 30;
  // Animations seen not running are looked at again after this long (ms).
  const FULL_SWEEP_MS = 1000;
  // Frame gaps collected by the clock's loop before the refresh rate is worked out again.
  const GAPS_PER_MEASURE = 60;
  // A display at least this many times faster than the cap ticks on every Nth refresh (see the note above).
  const EVEN_SPACING_RATIO = 1.5;
  // 5% slack over the cap: a display this close to it is treated as at the cap.
  const CAP_SLACK = 1.05;
  // A frame later than this many tick intervals restarts the tick spacing (after an idle stretch).
  const LATE_TICK_INTERVALS = 1.5;
  // Gaps within these fractions of the shortest-quarter gap count towards the average.
  const GAP_LOW = 0.8,
    GAP_HIGH = 1.25;
  // Native frames timed by measure() (31 stamps give 30 gaps), how often it runs while the loop is idle, and the
  // delay after a resize or a return from the background (ms).
  const MEASURE_STAMPS = 31,
    MEASURE_EVERY_MS = 5000,
    REMEASURE_DELAY_MS = 400;
  const nativeRAF = window.requestAnimationFrame.bind(window),
    nativeCancel = window.cancelAnimationFrame.bind(window);
  const proto = Animation.prototype,
    nativePause = proto.pause,
    nativePlay = proto.play,
    nativeFinish = proto.finish;
  const playStateGetter = Object.getOwnPropertyDescriptor(proto, 'playState').get;
  let cap = MAX,
    refresh = 0,
    active = false,
    measuring = false,
    loop = 0,
    nextDue = -1e9;
  // Animations this clock moves: animation -> {held}, held when the game itself paused it.
  const driven = new Map();
  // Game requestAnimationFrame callbacks waiting for the next tick: id -> callback.
  let queue = new Map(),
    nextId = 1e9;

  // New animations to look at on the next frame: from element.animate and play(), and a whole-page look when a CSS
  // animation or transition starts. Animations seen not running (finished ones that keep their end state, ones the
  // game paused) are skipped until the next full look, once a second, so a screen full of finished effects costs nothing.
  const pending = new Set();
  let sweepSoon = true,
    ignored = new WeakSet(),
    lastFullSweep = 0;
  // A stepped animation (steps() on every keyframe) shows a new picture only at its step boundaries: the iteration
  // progress values where one could change, mirrored for alternating directions. null when it moves continuously.
  function stepBoundaries(animation) {
    try {
      const frames = animation.effect.getKeyframes(),
        out = new Set([0, 1]);
      if (frames.length < 2) return null;
      for (let i = 0; i < frames.length - 1; i++) {
        const match = /^steps\((\d+)/.exec(frames[i].easing || '');
        if (!match) return null;
        const from = frames[i].computedOffset,
          to = frames[i + 1].computedOffset,
          stepCount = +match[1];
        for (let step = 0; step <= stepCount; step++) out.add(from + ((to - from) * step) / stepCount);
      }
      if (/alternate/.test(animation.effect.getComputedTiming().direction))
        for (const boundary of [...out]) out.add(1 - boundary);
      return [...out].sort((first, second) => first - second);
    } catch {
      return null;
    }
  }
  let now = 0;
  function take(animation) {
    if (driven.has(animation) || ignored.has(animation)) return;
    if (playStateGetter.call(animation) !== 'running' || animation.timeline !== document.timeline) {
      ignored.add(animation);
      return;
    }
    const timing = animation.effect?.getComputedTiming?.();
    if (!timing) {
      ignored.add(animation);
      return;
    }
    const steps = stepBoundaries(animation);
    if (steps && timing.iterations === Infinity) {
      ignored.add(animation);
      return;
    }
    nativePause.call(animation);
    driven.set(animation, {
      at: now,
      held: false,
      css: typeof CSSAnimation !== 'undefined' && animation instanceof CSSAnimation,
      end: timing.endTime,
      delay: timing.delay,
      duration: Number(timing.duration) || 0,
      steps
    });
  }
  function adopt(time) {
    for (const animation of pending) take(animation);
    pending.clear();
    if (time - lastFullSweep > FULL_SWEEP_MS) {
      ignored = new WeakSet();
      sweepSoon = true;
      lastFullSweep = time;
    }
    if (sweepSoon) {
      sweepSoon = false;
      for (const animation of document.getAnimations()) take(animation);
    }
  }
  const ensureLoop = () => {
    if (active && !loop) loop = nativeRAF(frame);
  };
  const soon = () => {
    if (active) {
      sweepSoon = true;
      ensureLoop();
    }
  };
  document.addEventListener('animationstart', soon, true);
  document.addEventListener('transitionrun', soon, true);
  // A class or style change can start CSS animations. Looking on the next frame, before it is drawn, pauses them
  // before they are ever drawn on their own (document.getAnimations() works out the new styles first).
  const changes = new MutationObserver(soon);
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    const animation = animate.apply(this, args);
    if (active) {
      pending.add(animation);
      ensureLoop();
    }
    return animation;
  };
  // Whether a stylesheet pauses this CSS animation (animation-play-state).
  function cssPaused(animation) {
    const target = animation.effect?.target;
    if (!target) return false;
    const style = getComputedStyle(target, animation.effect.pseudoElement || null),
      names = style.animationName.split(','),
      states = style.animationPlayState.split(',');
    const index = names.findIndex(name => name.trim() === animation.animationName);
    return (states[index < 0 ? 0 : index % states.length] || '').trim() === 'paused';
  }
  // Whether a stepped animation shows a different step at local time `to` than at `from`.
  function stepChanges(entry, from, to) {
    const { delay, duration, steps } = entry;
    if (!(duration > 0)) return true;
    const progress = localTime => Math.max(0, localTime - delay) / duration,
      fromProgress = progress(from),
      toProgress = progress(to);
    if (fromProgress === toProgress) return false;
    const low = Math.min(fromProgress, toProgress),
      high = Math.max(fromProgress, toProgress);
    if (Math.floor(low) !== Math.floor(high)) return true;
    const lowFraction = low - Math.floor(low),
      highFraction = high - Math.floor(low);
    for (const boundary of steps) if (boundary > lowFraction && boundary <= highFraction) return true;
    return false;
  }
  // Each animation moves by the real time since it was last moved, or since it was taken over (until then it ran
  // on its own). Three passes keep the styles from being worked out more than once: find what has to change, read
  // the stylesheet pauses of those, then move them. A stepped animation is only moved when its picture changes,
  // like the browser itself does, so idle screens stay as cheap as before.
  const due = [];
  function advance(time) {
    due.length = 0;
    for (const [animation, entry] of driven) {
      const state = playStateGetter.call(animation);
      if (state === 'idle' || state === 'finished' || !animation.effect) {
        driven.delete(animation);
        continue;
      }
      // reverse() and similar calls set a paused animation running again: pause it, the clock moves it.
      if (state === 'running') nativePause.call(animation);
      if (entry.held) {
        entry.at = time;
        continue;
      }
      const rate = animation.playbackRate,
        from = animation.currentTime || 0,
        to = from + (time - entry.at) * rate;
      if ((rate > 0 && to >= entry.end) || (rate < 0 && to <= 0)) {
        due.push(animation, entry, to, true);
        continue;
      }
      if (entry.steps && !stepChanges(entry, from, to)) continue;
      due.push(animation, entry, to, false);
    }
    for (let index = 0; index < due.length; index += 4)
      due[index + 1].cssHeld = due[index + 1].css && cssPaused(due[index]);
    for (let index = 0; index < due.length; index += 4) {
      const animation = due[index],
        entry = due[index + 1];
      if (entry.cssHeld) {
        entry.at = time;
        continue;
      }
      entry.at = time;
      if (due[index + 3]) {
        driven.delete(animation);
        nativeFinish.call(animation);
      } else animation.currentTime = due[index + 2];
    }
    due.length = 0;
  }
  function release() {
    for (const [animation, entry] of driven) {
      driven.delete(animation);
      if (!entry.held && playStateGetter.call(animation) === 'paused') nativePlay.call(animation);
    }
  }
  function flushQueue(time) {
    const due = queue;
    queue = new Map();
    for (const callback of due.values()) {
      try {
        callback(time);
      } catch (error) {
        setTimeout(() => {
          throw error;
        });
      }
    }
  }
  // Frame gaps seen by the clock's own loop while it runs, to notice a slower display.
  let gaps = [],
    lastFrame = 0;
  function frame(time) {
    loop = 0;
    if (!active) return;
    if (lastFrame) {
      gaps.push(time - lastFrame);
      if (gaps.length >= GAPS_PER_MEASURE) {
        refresh = rateOf(gaps);
        gaps = [];
        update();
        if (!active) {
          lastFrame = 0;
          return;
        }
      }
    }
    lastFrame = time;
    now = time;
    // A tick falls on the first refresh at or after its time (half a refresh of slack for timer noise). Whole-refresh
    // spacing counts on from the refresh that ticked, so a late frame does not shorten the next one. After an idle
    // stretch the first frame ticks at once.
    const period = 1000 / refresh,
      every = spacing(),
      interval = every ? every * period : 1000 / cap;
    let due = false;
    if (time - nextDue > interval * LATE_TICK_INTERVALS) {
      due = true;
      nextDue = time + interval;
    } else if (time >= nextDue - period / 2) {
      due = true;
      nextDue = every ? time + interval : nextDue + interval;
    }
    // On a tick the game's frame callbacks run first; if they changed the page, it is looked over at once, so
    // animations and transitions they start are taken over before they are ever drawn on their own.
    if (due) {
      flushQueue(time);
      if (changes.takeRecords().length) sweepSoon = true;
      adopt(time);
      advance(time);
    } else adopt(time);
    // One loop only (2026-11-12, phones running hot): a game callback above that asks for a frame, or starts or plays
    // an animation, already scheduled the next frame through ensureLoop (loop was 0 while it ran). Scheduling again here
    // started a second loop, every tick that happened, and the loops only ended once nothing moved: after 10 s of a
    // menu carousel or counter about 600 ran side by side, 90,000 callbacks a second instead of the display's 144.
    if (loop) return;
    if (driven.size || queue.size || pending.size || sweepSoon) loop = nativeRAF(frame);
    else lastFrame = 0;
  }
  // How many display refreshes apart the ticks are, or 0 when the display is too close to the cap to divide evenly.
  const spacing = () => (refresh >= cap * EVEN_SPACING_RATIO ? Math.ceil(refresh / (cap * CAP_SLACK)) : 0);
  function update() {
    const want = refresh > cap * CAP_SLACK;
    if (want === active) return;
    active = want;
    if (active) {
      nextDue = -1e9;
      lastFrame = 0;
      gaps = [];
      sweepSoon = true;
      changes.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'style']
      });
      ensureLoop();
    } else {
      changes.disconnect();
      if (loop) nativeCancel(loop);
      loop = 0;
      release();
      const due = queue;
      queue = new Map();
      for (const callback of due.values()) nativeRAF(callback);
    }
  }
  // The display's refresh rate from frame gaps: the average of the gaps near the shortest quarter. A busy page only
  // makes gaps longer, and timer noise makes single gaps shorter, which read alone turned the clock on for displays
  // that run at the cap.
  const rateOf = list => {
    const sorted = [...list].sort((first, second) => first - second),
      gap = sorted[sorted.length >> 2];
    if (!(gap > 0)) return refresh;
    let sum = 0,
      count = 0;
    for (const candidate of sorted)
      if (candidate > gap * GAP_LOW && candidate < gap * GAP_HIGH) {
        sum += candidate;
        count++;
      }
    return count ? (1000 * count) / sum : 1000 / gap;
  };
  // Measured from 30 native frames at startup, every few seconds while the clock's loop is not running (a window can
  // move to a faster display without any event) and when the window resizes or comes back from the background.
  function measure() {
    if (measuring || document.hidden || loop) return;
    measuring = true;
    const times = [];
    const step = time => {
      times.push(time);
      if (times.length < MEASURE_STAMPS) {
        nativeRAF(step);
        return;
      }
      measuring = false;
      refresh = rateOf(times.slice(1).map((stamp, index) => stamp - times[index]));
      update();
    };
    nativeRAF(step);
  }
  setInterval(measure, MEASURE_EVERY_MS);
  let measureTimer = 0;
  const remeasure = () => {
    clearTimeout(measureTimer);
    measureTimer = setTimeout(measure, REMEASURE_DELAY_MS);
  };
  addEventListener('resize', remeasure, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) remeasure();
  });
  matchMedia('(resolution: 1dppx)').addEventListener?.('change', remeasure);

  window.requestAnimationFrame = function (callback) {
    if (!active) return nativeRAF(callback);
    const id = ++nextId;
    queue.set(id, callback);
    ensureLoop();
    return id;
  };
  window.cancelAnimationFrame = function (id) {
    if (queue.delete(id)) return;
    nativeCancel(id);
  };
  // The game pausing or playing an animation this clock moves only changes whether the clock moves it.
  proto.pause = function () {
    const entry = driven.get(this);
    if (entry) {
      entry.held = true;
      return;
    }
    return nativePause.call(this);
  };
  proto.play = function () {
    const entry = driven.get(this);
    if (entry) {
      entry.held = false;
      return;
    }
    ignored.delete(this);
    if (active) {
      pending.add(this);
      ensureLoop();
    }
    return nativePlay.call(this);
  };
  proto.finish = function () {
    driven.delete(this);
    return nativeFinish.call(this);
  };
  Object.defineProperty(proto, 'playState', {
    configurable: true,
    enumerable: true,
    get() {
      const entry = driven.get(this);
      if (entry && playStateGetter.call(this) === 'paused') return entry.held ? 'paused' : 'running';
      return playStateGetter.call(this);
    }
  });

  globalThis.frameCap = {
    MIN,
    MAX,
    // A cap from Settings, 30 to 120 frames a second.
    set(value) {
      cap = Math.max(MIN, Math.min(MAX, Math.round(Number(value)) || MAX));
      try {
        window.ShadowNative?.setFrameRateCap?.(cap);
      } catch {}
      update();
      remeasure();
    },
    get state() {
      return {
        cap,
        refresh: Math.round(refresh),
        active,
        rate: Math.round(active ? (spacing() ? refresh / spacing() : cap) : Math.min(refresh, cap) || 0),
        driven: driven.size,
        queued: queue.size,
        loop: !!loop
      };
    },
    // For tests: what the clock is moving.
    debug() {
      return [...driven].map(([animation, entry]) => ({
        name: animation.animationName || animation.transitionProperty || animation.id || 'animate',
        held: entry.held,
        cssHeld: !!entry.cssHeld,
        time: Math.round(animation.currentTime || 0),
        end: entry.end,
        target: animation.effect?.target?.className?.baseVal ?? animation.effect?.target?.className
      }));
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', measure, { once: true });
  else measure();
})();
