// Paged deck grids (Nori, 2026-11-16): long loop runs reach 9,000+ cards, and drawing every tile made the browser
// grind on each tap, sort or search. A grid draws PAGE tiles first. The shown range survives redraws (a tap rebuilds
// stacks and split panes) and goes back to the first PAGE when the order changes (type tab, sort, Deck status, search or
// a new card). Used by the solo deck editor (mobile.js) and the Tag and Draft Duels editors (deck-editor-view.js).
//
// Windowing (Nori, Discord 2026-11-20: scrolling a huge collection got slower and slower, because every page drawn
// stayed in the page). Only rows near the view are drawn: rows come in CHUNK rows at a time as they get within NEAR px
// of the view, and go once they are more than FAR px away. A spacer (.deck-gap) holds the height of the rows released
// above, so the scroll position and the cards on screen don't move; rows are added and released whole (a multiple of
// the grid's columns), so no card on screen changes column. The selected card (keyboard or gamepad) is never released.
// One rAF-batched pass per scroll; nothing runs without a big grid on the page.
// Tiles drawn per page; a grid with more items than this gets the spacer/marker windowing described above.
export const PAGE = 300;
// NEAR, FAR: pixel distances from the view for drawing and releasing rows; CHUNK: rows drawn per step.
const NEAR = 900,
  FAR = 2400,
  CHUNK = 6;
// Per grid id: { key, start, count, gap, items, markup, after }. start is the first drawn item, count the end (not
// included), gap the pixel height of the released rows above, after(nodes) a hook run on newly drawn tiles.
const grids = new Map();
const MAX_UP_STEPS = 30; // most row chunks restored above in one pass
const MAX_DOWN_STEPS = 40; // most row chunks drawn below in one pass
const MIN_RELEASE_ROWS = 4; // rows released at least at once, so small scrolls don't churn
const SCROLL_FIX_MIN_PX = 0.5; // smaller shifts are left alone

// Markup for the shown tiles of `items`, plus a spacer for released rows and an end marker. `id` names the grid, `key`
// its order.
export function pagedGrid(id, key, items, markup, after = null) {
  let state = grids.get(id);
  if (!state || state.key !== key) state = { key, start: 0, count: PAGE, gap: 0 };
  Object.assign(state, { id, items, markup, after });
  grids.set(id, state);
  if (state.start >= items.length) Object.assign(state, { start: 0, gap: 0 });
  const isBig = items.length > PAGE,
    start = state.start,
    drawnEnd = Math.min(items.length, Math.max(state.count, start + PAGE));
  state.count = drawnEnd;
  if (isBig) schedule();
  return (
    gapMarkup(id, start ? state.gap : 0) +
    items.slice(start, drawnEnd).map(markup).join('') +
    (isBig ? marker(id, items.length - drawnEnd) : '')
  );
}
const gapMarkup = (id, height) =>
  height > 0
    ? `<div class="deck-gap" data-deck-gap="${id}" aria-hidden="true" style="grid-column:1/-1;height:${height}px"></div>`
    : '';
// Big grids always end with the marker (hidden once the last tile is drawn), so the pass can find the grid.
const marker = (id, rest) =>
  `<div class="deck-more" data-deck-more="${id}" aria-hidden="true"${rest > 0 ? '' : ' hidden'}>+${Math.max(0, rest)}</div>`;

// The nearest ancestor that really scrolls, or null when the page itself scrolls.
function scroller(element) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const overflowY = getComputedStyle(parent).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}
// Parses markup into a DocumentFragment through a <template>.
const make = html => {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
};
const top = element => element.getBoundingClientRect().top;
// The tile holding the selection: the gamepad's (data-pad-focus) or the keyboard's.
function held(grid) {
  let tile =
    grid.querySelector('[data-pad-focus]') || (grid.contains(document.activeElement) ? document.activeElement : null);
  while (tile && tile.parentElement !== grid) tile = tile.parentElement;
  return tile;
}

// Brings every big grid's drawn rows in line with its view.
function fill() {
  queued = false;
  for (const endMarker of document.querySelectorAll('[data-deck-more]')) {
    const state = grids.get(endMarker.dataset.deckMore),
      grid = endMarker.parentElement;
    if (!state || !grid) {
      endMarker.remove();
      continue;
    }
    try {
      windowGrid(state, grid, endMarker);
    } catch (e) {
      console.warn('deck-paging', e);
    }
  }
}

// One windowing pass for one grid: fixes a mid-row start, jumps for a dragged scrollbar, then draws rows near the view
// and releases rows far from it, keeping the cards on screen where they were (keep()).
function windowGrid(state, grid, endMarker) {
  const scrollBox = scroller(grid),
    gridStyle = getComputedStyle(grid);
  const view = scrollBox ? scrollBox.getBoundingClientRect() : { top: 0, bottom: innerHeight };
  const columns = Math.max(1, gridStyle.gridTemplateColumns.split(' ').filter(Boolean).length),
    rowGap = parseFloat(gridStyle.rowGap) || 0;
  let gap = grid.querySelector(':scope>[data-deck-gap]');
  // The drawn tiles, without the top spacer and the end marker.
  const tiles = () => [...grid.children].filter(el => el !== gap && el !== endMarker);
  // Tiles `from`..`to` as a fragment, plus its nodes for g.after.
  const draw = (from, to) => {
    const frag = make(state.items.slice(from, to).map(state.markup).join('')),
      nodes = [...frag.children];
    return { frag, nodes };
  };
  // Lets the host finish newly drawn tiles (g.after).
  const done = nodes => {
    if (nodes.length) state.after?.(nodes);
  };
  // The spacer that stands in for released rows above the drawn ones (none while drawing starts at the first tile).
  const setGap = height => {
    state.gap = state.start ? Math.max(0, Math.round(height)) : 0;
    if (!state.gap) {
      gap?.remove();
      gap = null;
      return;
    }
    if (!gap) {
      gap = make(gapMarkup(state.id, state.gap)).firstElementChild;
      grid.prepend(gap);
    } else gap.style.height = state.gap + 'px';
  };
  // The end marker shows how many tiles are not drawn yet.
  const setEnd = () => {
    const rest = state.items.length - state.count;
    endMarker.hidden = rest <= 0;
    endMarker.textContent = '+' + Math.max(0, rest);
  };
  // Puts `anchor` back where it was on screen after rows above it changed (browsers without scroll anchoring).
  const keep = (anchor, anchorTop) => {
    if (!scrollBox || !anchor.isConnected) return;
    const offset = top(anchor) - anchorTop;
    if (Math.abs(offset) >= SCROLL_FIX_MIN_PX) scrollBox.scrollTop += offset;
  };
  let list = tiles();
  if (!list.length) {
    state.start = 0;
    setGap(0);
    return;
  }

  // After a column change the first drawn tile may sit mid-row: draw the rest of that row first.
  if (state.start % columns) {
    const firstTile = list[0],
      anchorTop = top(firstTile),
      from = state.start - (state.start % columns),
      { frag, nodes } = draw(from, state.start);
    firstTile.before(frag);
    const height = anchorTop - top(nodes[0]);
    state.start = from;
    setGap(state.gap - height);
    done(nodes);
    keep(firstTile, anchorTop);
    list = tiles();
  }

  // Where the view is inside the spacer (a jump: back to the top after a redraw, or a dragged scrollbar), estimated from
  // the released rows' average height. Far from the drawn rows, draw a fresh PAGE there instead of everything between.
  let target = state.start;
  if (gap && state.start > 0 && gap.getBoundingClientRect().bottom > view.top - NEAR) {
    const pitch = (state.gap + rowGap) / (state.start / columns);
    target = Math.min(
      state.start,
      Math.floor(Math.max(0, view.top - NEAR - gap.getBoundingClientRect().top) / Math.max(1, pitch)) * columns
    );
    if (target + PAGE < state.start) {
      list.forEach(el => el.remove());
      state.start = target;
      state.count = Math.min(state.items.length, target + PAGE);
      const { frag, nodes } = draw(target, state.count);
      endMarker.before(frag);
      setGap((target / columns) * pitch - rowGap);
      setEnd();
      done(nodes);
      list = tiles();
    }
  }
  // Restore rows above as the view nears the first drawn row.
  for (let guard = 0; guard < MAX_UP_STEPS && state.start > 0; guard++) {
    const first = list[0],
      anchorTop = top(first);
    if (anchorTop < view.top - NEAR && target >= state.start) break;
    const from = Math.max(0, Math.min(target, state.start - CHUNK * columns)),
      { frag, nodes } = draw(from, state.start);
    first.before(frag);
    const height = anchorTop - top(nodes[0]);
    state.start = from;
    setGap(state.gap - height);
    done(nodes);
    keep(first, anchorTop);
    target = Math.min(target, state.start);
    list = tiles();
  }

  // Draw rows below as the view nears the end.
  for (let guard = 0; guard < MAX_DOWN_STEPS && state.count < state.items.length; guard++) {
    const last = list[list.length - 1];
    if (last.getBoundingClientRect().bottom > view.bottom + NEAR) break;
    const from = state.count;
    state.count = Math.min(state.items.length, from + CHUNK * columns);
    const { frag, nodes } = draw(from, state.count);
    endMarker.before(frag);
    setEnd();
    done(nodes);
    list = tiles();
  }

  const hold = held(grid),
    holdAt = hold ? list.indexOf(hold) : -1;
  // Release whole rows far above the view (MIN_RELEASE_ROWS at least).
  {
    let cut = 0;
    const limit = view.top - FAR;
    while (cut < list.length && list[cut].getBoundingClientRect().bottom < limit) cut += columns;
    cut = Math.min(cut, list.length - 1);
    cut -= cut % columns;
    if (holdAt >= 0) cut = Math.min(cut, holdAt - (holdAt % columns));
    if (cut >= columns * MIN_RELEASE_ROWS) {
      const anchor = list[cut],
        anchorTop = top(anchor),
        height = anchorTop - top(list[0]),
        hadGap = !!gap;
      for (let k = 0; k < cut; k++) list[k].remove();
      state.start += cut;
      setGap(hadGap ? state.gap + height : height - rowGap);
      keep(anchor, anchorTop);
      list = tiles();
    }
  }
  // Release rows far below the view; they come back on the way down.
  {
    const limit = view.bottom + FAR;
    let cut = list.length;
    while (cut > 0 && top(list[cut - 1]) > limit) cut--;
    if (holdAt >= 0) cut = Math.max(cut, holdAt + 1);
    if (list.length - cut >= columns * MIN_RELEASE_ROWS) {
      for (let k = cut; k < list.length; k++) list[k].remove();
      state.count = state.start + cut;
      setEnd();
    }
  }
}
// True while a requestAnimationFrame pass is waiting.
let queued = false;
// One windowing pass on the next frame, however many scroll or resize events come before it.
function schedule() {
  if (queued || typeof requestAnimationFrame !== 'function') return;
  queued = true;
  requestAnimationFrame(fill);
}
// Scroll events don't bubble, so one capturing listener sees every scroller. Nothing runs without a marker.
// (Guarded so Node tests can import the deck editor modules with a stub document.)
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener(
    'scroll',
    () => {
      if (!queued && document.querySelector('[data-deck-more]')) schedule();
    },
    { capture: true, passive: true }
  );
  globalThis.addEventListener?.(
    'resize',
    () => {
      if (document.querySelector('[data-deck-more]')) schedule();
    },
    { passive: true }
  );
}
