// Used by mobile.js for the main menu's card carousel (the elements marked data-menu). Position is a fractional index:
// 0.0 is the first card centred, and the carousel wraps around. Everything here runs per frame while it moves, so the
// code is kept cheap; only paint() touches styles.
// Continuous, cyclic menu movement shared by touch, mouse, arrows and keyboard.
import { snapToClock } from './ambient-clock.js';
// root holds the [data-menu] cards; count is how many; initial the centred card; onSelect(index) is called whenever
// the carousel settles on a card. Returns { open(card, onOpen), select(index), step(direction), destroy() }.
// With 5 cards or fewer, inert clones (data-menu-duplicate) one lap before and after fill the empty sides.
export function mountMenuMotion(root, count, initial, onSelect) {
  const cards = [...root.querySelectorAll('[data-menu]')];
  const duplicates =
    cards.length <= 5
      ? cards.flatMap(card =>
          [-1, 1].map(copy => {
            const clone = card.cloneNode(true);
            clone.removeAttribute('data-menu');
            clone.removeAttribute('hidden');
            clone.dataset.menuDuplicate = '';
            clone.dataset.copy = String(copy);
            clone.setAttribute('aria-hidden', 'true');
            clone.tabIndex = -1;
            clone.disabled = true;
            clone.style.pointerEvents = 'none';
            root.append(clone);
            return { node: clone, index: Number(card.dataset.menu), copy };
          })
        )
      : [];
  // Reduced motion jumps straight to the target instead of animating.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Compatibility mode drops the per-frame brightness filter that some GPU stacks flicker on.
  const compatibility = () => document.documentElement.classList.contains('compatibility-mode');
  let position = initial,
    target = initial,
    velocity = 0,
    frame = 0,
    last = 0,
    drag = null,
    suppressUntil = 0,
    opening = false,
    destroyed = false,
    twirl = null,
    back = null,
    backAnimation = null;
  // Wraps n into 0..count-1.
  const wrap = n => ((n % count) + count) % count;
  const portrait = () => matchMedia('(orientation:portrait)').matches;
  const cardSize = () => {
    const c = cards.find(c => !c.hidden) || cards[0];
    return portrait() ? c.offsetHeight : c.offsetWidth;
  };
  // Spacing between cards. In portrait the cards are stacked vertically and overlap a little (negative gap).
  const gap = () => (portrait() ? -cardSize() * 0.22 : Math.max(10, root.clientWidth * 0.012));
  const spacing = () => Math.max(1, cardSize() * 0.86 + gap());
  // Battery (2026-11-07): the idle drift steps on the shared 50 ms clock (mobile.css menu-drift, ambient-clock.js).
  // A card coming into view starts on the clock by itself; a drag pauses the drift, and resuming moves it off the
  // ticks, so every card is put back on them when the carousel comes to rest.
  // The idle drift animation (CSS keyframes 'menu-drift') steps on the shared 50 ms clock; see the battery note above.
  function alignDrift() {
    if (!document.timeline) return;
    for (const node of [...cards, ...duplicates.map(d => d.node)])
      for (const a of node.getAnimations()) if (a.animationName === 'menu-drift') snapToClock(a);
  }
  // Lays out every card from `position`: cards more than 2.6 slots away are hidden; closer ones are placed, scaled,
  // darkened and faded by their distance. A clone is laid out as the card one lap away.
  function paint() {
    const vertical = portrait(),
      size = cardSize(),
      space = vertical ? -size * 0.22 : Math.max(10, root.clientWidth * 0.012);
    let shown = false;
    for (const card of cards) {
      const i = Number(card.dataset.menu);
      const d = wrap(i - position + count / 2) - count / 2,
        dist = Math.abs(d);
      if (card.hidden && dist <= 2.6) shown = true;
      card.hidden = dist > 2.6;
      card.dataset.distance = String(dist);
      card.style.setProperty('--menu-offset', d);
      const near = Math.min(dist, 1),
        offset = Math.sign(d) * (size * (0.72 * dist + 0.28 * (near - (near * near) / 2)) + space * dist);
      card.style.left = vertical ? '50%' : `calc(50% + ${offset}px)`;
      const focus = 1 - Math.min(dist, 1);
      card.style.top = vertical ? `calc(50% + ${offset}px)` : `calc(50% + ${focus * 14}px)`;
      card.style.scale = 'none';
      card.style.transform = `translate(-50%,-50%) scale(${1 - 0.28 * Math.min(dist, 1)})`;
      card.style.filter = compatibility() ? 'none' : `brightness(${1 - 0.42 * Math.min(dist, 1)})`;
      card.style.opacity = String(Math.min(1, Math.max(0, 2.6 - dist)));
      card.style.zIndex = String(100 - Math.round(dist * 10));
    }
    for (const { node, index, copy } of duplicates) {
      const d = wrap(index - position + count / 2) - count / 2 + copy * count,
        dist = Math.abs(d),
        near = Math.min(dist, 1),
        offset = Math.sign(d) * (size * (0.72 * dist + 0.28 * (near - (near * near) / 2)) + space * dist),
        focus = 1 - Math.min(dist, 1);
      if (node.hidden && dist <= 2.6) shown = true;
      node.hidden = dist > 2.6;
      node.dataset.distance = String(dist);
      node.style.setProperty('--menu-offset', d);
      node.style.left = vertical ? '50%' : `calc(50% + ${offset}px)`;
      node.style.top = vertical ? `calc(50% + ${offset}px)` : `calc(50% + ${focus * 14}px)`;
      node.style.scale = 'none';
      node.style.transform = `translate(-50%,-50%) scale(${1 - 0.28 * Math.min(dist, 1)})`;
      node.style.filter = compatibility() ? 'none' : `brightness(${1 - 0.42 * Math.min(dist, 1)})`;
      node.style.opacity = String(Math.min(1, Math.max(0, 2.6 - dist)));
      node.style.zIndex = String(100 - Math.round(dist * 10));
    }
    if (shown) alignDrift();
  }
  // One animation frame of a spring toward `target` (stiffness 100, damping 16); dt is capped at 32 ms.
  function tick(now) {
    const dt = Math.min((now - last) / 1000 || 1 / 60, 0.032) / 1.2;
    last = now;
    velocity += (target - position) * 100 * dt;
    velocity *= Math.exp(-16 * dt);
    position += velocity * dt;
    if (Math.abs(target - position) < 0.001 && Math.abs(velocity) < 0.01) {
      position = target;
      velocity = 0;
      frame = 0;
      paint();
      alignDrift();
      return;
    }
    paint();
    frame = requestAnimationFrame(tick);
  }
  // Moves toward card `next` (any integer; wrapped for onSelect).
  function settle(next) {
    if (opening || destroyed) return;
    target = next;
    onSelect(wrap(next));
    if (reduced.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      position = target;
      velocity = 0;
      paint();
    } else if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  function down(e) {
    if (opening || destroyed || !e.isPrimary || e.button !== 0) return;
    cancelAnimationFrame(frame);
    frame = 0;
    drag = {
      id: e.pointerId,
      start: portrait() ? e.clientY : e.clientX,
      position,
      last: performance.now(),
      point: portrait() ? e.clientY : e.clientX,
      moved: false,
      vertical: portrait()
    };
    velocity = 0;
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const point = drag.vertical ? e.clientY : e.clientX,
      now = performance.now();
    if (!drag.moved && Math.abs(point - drag.start) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      root.setPointerCapture(e.pointerId);
      root.classList.add('dragging');
    }
    position = drag.position - (point - drag.start) / spacing();
    const dt = now - drag.last;
    if (dt > 0) velocity = 0.35 * velocity + (((0.65 * (drag.point - point)) / spacing()) * 1000) / dt;
    drag.point = point;
    drag.last = now;
    paint();
    e.preventDefault();
  }
  // Ends a drag. A fling is projected a little further from its release speed (at most 0.65 of a card) and rounded to a
  // card; a drag past 0.18 of a card always moves at least one card.
  function up(e) {
    // Touch starts with implicit capture on the card. Its bubbled loss during
    // transfer to the carousel is not the end of the carousel's drag.
    if (e.type === 'lostpointercapture' && (e.target !== root || root.hasPointerCapture(e.pointerId))) return;
    if (!drag || e.pointerId !== drag.id) return;
    const previous = drag;
    drag = null;
    root.classList.remove('dragging');
    if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    if (previous.moved) {
      suppressUntil = performance.now() + 400;
      if (performance.now() - previous.last > 100 || e.type === 'pointercancel') velocity = 0;
      const travel = position - previous.position,
        projected = position + Math.max(-0.65, Math.min(0.65, velocity * 0.13));
      settle(
        Math.abs(travel) > 0.18
          ? travel > 0
            ? Math.max(Math.round(projected), Math.floor(previous.position) + 1)
            : Math.min(Math.round(projected), Math.ceil(previous.position) - 1)
          : Math.round(projected)
      );
    } else settle(target);
  }
  // A click right after a drag (400 ms) is swallowed so releasing a drag does not open a card.
  function click(e) {
    if (opening || performance.now() < suppressUntil) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  function resize() {
    if (drag) {
      drag = null;
      root.classList.remove('dragging');
    }
    velocity = 0;
    settle(Math.round(target));
    paint();
  }
  const wheelRoot = root.closest('.title') || root;
  let wheelTotal = 0,
    wheelLast = 0,
    wheelStep = -Infinity;
  // Mouse wheel / trackpad: needs 40 units of movement for one step, at most one step per 160 ms.
  function wheel(e) {
    if (e.ctrlKey || opening || destroyed || drag || document.querySelector('dialog[open]')) return;
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!raw) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelStep < 160) return;
    if (now - wheelLast > 180 || Math.sign(raw) !== Math.sign(wheelTotal)) wheelTotal = 0;
    wheelLast = now;
    wheelTotal += raw * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1);
    if (Math.abs(wheelTotal) >= 40) {
      settle(Math.round(target) + Math.sign(wheelTotal));
      wheelTotal = 0;
      wheelStep = now;
    }
  }
  wheelRoot.addEventListener('wheel', wheel, { passive: false });
  root.classList.add('smooth-menu');
  paint();
  alignDrift();
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', up);
  root.addEventListener('lostpointercapture', up);
  root.addEventListener('click', click, true);
  root.addEventListener('dragstart', prevent);
  window.addEventListener('resize', resize);
  function prevent(e) {
    e.preventDefault();
  }
  return {
    // Flips the card over (280 ms, or a quick fade with reduced motion) and then runs onOpen().
    async open(card, onOpen) {
      if (opening || destroyed || !cards.includes(card)) return;
      opening = true;
      cancelAnimationFrame(frame);
      frame = 0;
      drag = null;
      velocity = 0;
      root.classList.remove('dragging');
      root.setAttribute('aria-busy', 'true');
      const base = card.style.transform;
      try {
        if (!reduced.matches) {
          back = document.createElement('img');
          back.className = 'menu-twirl-back';
          back.src = 'assets/card-back.jpg';
          back.alt = '';
          Object.assign(back.style, {
            position: 'absolute',
            inset: '0',
            width: '100%',
            height: '100%',
            maxWidth: 'none',
            maxHeight: 'none',
            objectFit: 'fill',
            borderRadius: 'inherit',
            pointerEvents: 'none',
            zIndex: '20'
          });
          card.append(back);
          backAnimation = back.animate(
            [
              { opacity: 0 },
              { opacity: 0, offset: 0.249 },
              { opacity: 1, offset: 0.25 },
              { opacity: 1, offset: 0.75 },
              { opacity: 0, offset: 0.751 },
              { opacity: 0 }
            ],
            { duration: 280, easing: 'linear' }
          );
        }
        twirl = card.animate(
          reduced.matches
            ? [{ opacity: 1 }, { opacity: 0.65 }, { opacity: 1 }]
            : [
                { transform: base + ' perspective(900px) rotateY(0deg) rotateZ(0deg)' },
                { transform: base + ' perspective(900px) rotateY(180deg) rotateZ(8deg)', offset: 0.5 },
                { transform: base + ' perspective(900px) rotateY(360deg) rotateZ(0deg)' }
              ],
          { duration: reduced.matches ? 100 : 280, easing: 'linear' }
        );
        await twirl.finished;
        if (!destroyed && root.isConnected) await onOpen();
      } catch (error) {
        if (error.name !== 'AbortError') throw error;
      } finally {
        backAnimation?.cancel();
        backAnimation = null;
        back?.remove();
        back = null;
        twirl?.cancel();
        twirl = null;
        opening = false;
        root.removeAttribute('aria-busy');
      }
    },
    select(index) {
      settle(target + wrap(index - wrap(target) + count / 2) - count / 2);
    },
    step(direction) {
      settle(target + direction);
    },
    destroy() {
      wheelRoot.removeEventListener('wheel', wheel);
      destroyed = true;
      backAnimation?.cancel();
      back?.remove();
      back = null;
      twirl?.cancel();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      for (const [name, fn] of [
        ['pointerdown', down],
        ['pointermove', move],
        ['pointerup', up],
        ['pointercancel', up],
        ['lostpointercapture', up],
        ['dragstart', prevent]
      ])
        root.removeEventListener(name, fn);
      root.removeEventListener('click', click, true);
    }
  };
}
