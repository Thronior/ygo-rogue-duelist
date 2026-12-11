// Smooth counting for the LP numbers and bars, monster ATK/DEF and the shop's coin balance. Imported by mobile.js and
// tag-ui.js.

import { counterTick, stopCounterAudio } from './counter-audio.js';
import { coinLabel } from './coin-label.js';
import { lpDanger, lpGhost, statPop, defeatVoice } from './juice.js';
// The LP count shows ∞ once a player reaches the 10,000,000 LP cap (lp-cap.js, 2026-11-23).
import { lpText } from './lp-cap.js';
// ATK and DEF show ∞ at the 1,000,000 cap (stat-cap.js, 2026-12-01).
import { statText, STAT_CAP } from './stat-cap.js';
// Finite, shared animation scheduler; detached nodes never retain a frame loop.
// jobs: element -> running count-up {state, from, to, paint, start, duration, sound}; duels: duel screen -> the numbers
// last shown (so a number counts from what the player saw, not from zero).
const jobs = new Map(),
  duels = new WeakMap();
let frame = 0,
  shopKey,
  shopValue;
// Players who ask for less motion get the final number at once.
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// One animation frame for all jobs: eased (cubic) count at most every 32 ms, with a counter tick sound per whole step.
function tick(now) {
  frame = 0;
  for (const [el, j] of jobs) {
    if (!el.isConnected) {
      jobs.delete(el);
      continue;
    }
    if (now - (j.lastPaint || 0) < 32 && now < j.start + j.duration) continue;
    j.lastPaint = now;
    const t = Math.min(1, (now - j.start) / j.duration),
      v = j.from + (j.to - j.from) * (1 - (1 - t) ** 3);
    if (j.sound && Math.round(v) !== Math.round(j.state.value)) counterTick(j.sound);
    j.state.value = v;
    j.paint(v);
    if (t === 1) jobs.delete(el);
  }
  if (jobs.size) frame = requestAnimationFrame(tick);
  else stopCounterAudio();
}
// Counts `state.value` to `target` in `duration` ms, calling paint(value) each frame. Jumps straight there when the
// page is hidden, motion is reduced or nothing changes. A repeat call for the same target keeps the running timing.
function count(el, state, target, paint, duration = 440, sound) {
  if (!el) return;
  let previous;
  for (const [node, j] of jobs)
    if (j.state === state) {
      previous = j;
      jobs.delete(node);
    }
  const from = state.value;
  if (document.hidden || reduced() || from === target) {
    state.value = target;
    paint(target);
    return;
  }
  const now = performance.now();
  if (previous?.to === target) duration = Math.max(1, previous.start + previous.duration - now);
  paint(from);
  jobs.set(
    el,
    previous?.to === target ? { ...previous, paint } : { state, from, to: target, paint, start: now, duration, sound }
  );
  if (!frame) frame = requestAnimationFrame(tick);
}
// Counts the shop's coin balance to `gold`; `key` identifies the shop visit so a new visit starts from the new value.
export function polishShop(root, key, gold) {
  if (key !== shopKey) {
    shopKey = key;
    shopValue = { value: gold };
  }
  count(
    root.querySelector('.shop-balance strong'),
    shopValue,
    gold,
    v => {
      const el = root.querySelector('.shop-balance strong');
      if (el) el.textContent = coinLabel(Math.round(v));
    },
    560,
    'coins'
  );
}
// The LP bar is full at 8,000 LP; the extra bar shows LP above that (full at 16,000).
const LP_BAR = 8000;
// Called on each duel render. `owner` holds presentationDuel (which duel this is), `s` is the duel state (s.lp = both
// players' LP) and lookup(code) gives card data. Counts the LP and stat numbers, animates the LP bars and marks
// boosted or reduced ATK/DEF (stat-up / stat-down classes).
export function polishDuel(root, owner, s, lookup) {
  let d = duels.get(owner);
  const fresh = !d || d.duel !== owner.presentationDuel;
  if (!d || d.duel !== owner.presentationDuel) {
    if (d)
      for (const [el, j] of jobs)
        if (d.lp.includes(j.state) || [...d.stats.values()].includes(j.state)) jobs.delete(el);
    d = {
      duel: owner.presentationDuel,
      lp: s.lp.map(value => ({ value, target: value, max: Math.max(1, value) })),
      stats: new Map()
    };
    duels.set(owner, d);
  }
  root.querySelectorAll('.life').forEach((el, i) => {
    const state = d.lp[i],
      target = s.lp[i],
      changed = state.target !== target,
      healed = target > state.value;
    state.max = Math.max(state.max, target);
    state.target = target;
    const number = el.querySelector('strong');
    let meter = el.querySelector('.life-meter');
    if (!meter) {
      meter = document.createElement('span');
      meter.className = 'life-meter';
      meter.setAttribute('aria-hidden', 'true');
      el.prepend(meter);
      el.classList.add('has-life-meter');
    }
    // The bar always reads LP out of 8,000; LP above 8,000 fills a second bar of another colour over it (Ace39, Discord
    // 2026-11-28). Over 16,000 the over bar stays full.
    let over = el.querySelector('.life-meter-over');
    if (!over) {
      over = document.createElement('span');
      over.className = 'life-meter-over';
      over.setAttribute('aria-hidden', 'true');
      meter.after(over);
    }
    // bar: how full the 8,000 LP bar is (0..1); extra: how full the second bar for LP over 8,000 is.
    const bar = v => Math.max(0, Math.min(1, v / LP_BAR)),
      extra = v => Math.max(0, Math.min(1, (v - LP_BAR) / LP_BAR));
    const from = bar(state.value),
      to = bar(target),
      overFrom = extra(state.value),
      overTo = extra(target);
    count(
      el,
      state,
      target,
      v => {
        const text = lpText(Math.round(v));
        if (number.textContent !== text) number.textContent = text;
      },
      620,
      healed ? 'lp-heal' : 'lp-damage'
    );
    // Keep the bar on the compositor: no inherited CSS variable updates per frame.
    if (fresh || changed || !meter.dataset.target) {
      meter.getAnimations().forEach(a => a.cancel());
      meter.style.transform = `scaleX(${to})`;
      meter.dataset.target = String(target);
      over.getAnimations().forEach(a => a.cancel());
      over.style.transform = `scaleX(${overTo})`;
      const job = jobs.get(el),
        remaining = job ? Math.max(0, job.start + job.duration - performance.now()) : 0;
      if (!reduced() && from !== to && remaining)
        meter.animate([{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], {
          duration: remaining,
          easing: 'cubic-bezier(.22,.61,.36,1)'
        });
      if (!reduced() && overFrom !== overTo && remaining)
        over.animate([{ transform: `scaleX(${overFrom})` }, { transform: `scaleX(${overTo})` }], {
          duration: remaining,
          easing: 'cubic-bezier(.22,.61,.36,1)'
        });
      // Damage leaves a pale ghost of the old length that drains a beat later.
      if (!fresh && changed) lpGhost(el, from, to);
    }
    if (changed && !reduced()) {
      const portrait = root.querySelector(i ? '.field-character:not(.own)' : '.field-character.own');
      portrait?.animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 480 });
    }
  });
  // Each side of the field reddens as that player's LP drains, against the most LP they have had.
  lpDanger(
    root.querySelector('.duel-main'),
    s.lp,
    d.lp.map(x => x.max)
  );
  const live = new Set();
  root.querySelectorAll('.zone[data-code] .power [data-stat]').forEach(el => {
    const zone = el.closest('.zone'),
      code = Number(zone.dataset.code),
      stat = el.dataset.stat,
      key = zone.dataset.zone + ':' + code + ':' + stat,
      target = Number(el.dataset.value);
    // ATK/DEF printed on the card, to tell whether the shown value is boosted or lowered.
    const base = Number(lookup(code)?.[stat === 'attack' ? 'atk' : 'defense']),
      knownBase = Number.isFinite(base) && base >= 0;
    el.classList.toggle('stat-up', knownBase && target > base);
    el.classList.toggle('stat-down', knownBase && target < base);
    live.add(key);
    let state = d.stats.get(key);
    if (!state) {
      state = { value: knownBase ? base : target, target };
      d.stats.set(key, state);
    }
    // A change to a monster already on the field pops over it, sized by the change.
    else if (stat === 'attack' && state.target !== target) statPop(zone, target - state.target);
    state.target = target;
    // To or from the 1,000,000 cap the value jumps straight to its text: counting through seven-digit numbers overflowed
    // the card's stat line for a moment.
    if (target >= STAT_CAP || state.value >= STAT_CAP) state.value = target;
    count(
      el,
      state,
      target,
      v => (el.textContent = statText(Math.round(v))),
      130,
      target > state.value ? 'stat-boost' : 'stat-nerf'
    );
  });
  for (const key of d.stats.keys()) if (!live.has(key)) d.stats.delete(key);
}
// The defeat overlay promise while it plays, so a second call shares it.
let defeatPresentation = null;
// Plays the "DEFEAT" overlay when the CPU/opponent (winner 1) wins; nothing when the player wins. `settled` is a promise
// to wait for first (other end-of-duel animations). The overlay uses the .duel-defeat-transition classes in mobile.css.
export async function duelFinish(winner, reason = 0, settled = Promise.resolve()) {
  await settled;
  if (winner !== 1) return;
  if (defeatPresentation) return defeatPresentation;
  const board = document.querySelector('.duel');
  if (!board) return;
  const overlay = document.createElement('div');
  overlay.className = 'duel-defeat-transition';
  overlay.setAttribute('role', 'status');
  overlay.innerHTML =
    '<div class="defeat-rays" aria-hidden="true"></div><div class="defeat-title"><span>DUEL LOST</span><div class="defeat-rule" aria-hidden="true"></div><strong>DEFEAT</strong><div class="defeat-rule" aria-hidden="true"></div></div>';
  board.append(overlay);
  defeatVoice();
  defeatPresentation = (async () => {
    try {
      const animation = overlay.animate([{ opacity: 0 }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], {
        duration: reduced() ? 300 : 1400,
        fill: 'forwards',
        easing: 'ease-out'
      });
      await animation.finished.catch(() => {});
      await new Promise(resolve => setTimeout(resolve, 150));
    } finally {
      overlay.remove();
      defeatPresentation = null;
    }
  })();
  return defeatPresentation;
}

// Finish counters when backgrounded instead of retaining detached views in a suspended RAF.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    for (const [el, j] of jobs) {
      j.state.value = j.to;
      if (el.isConnected) j.paint(j.to);
    }
    jobs.clear();
    stopCounterAudio();
  }
});
