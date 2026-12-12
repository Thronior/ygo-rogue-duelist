// Card marks (minotalen thread; user, 2026-11-16), shared by the solo (mobile.js) and Tag (tag-ui.js) deck editors.
// A round button top-left on each tile, below any MISPRINT banner: a tap cycles Maybe → Yes → No for that card in
// this run. No tiles are greyed and sort last. The marks live in run.card_marks ({id: 1 or -1}) and only feed the
// weighting (relic_affinity.deck_cards: Yes = 2 more copies, No = none). A tile keeps its place until the order next
// refreshes, like a tap.
// mark value -> [CSS class, symbol, label]: 1 = Yes, -1 = No, 0 = unmarked.
export const MARKS = { 1: ['yes', '★', 'Marked Yes'], '-1': ['no', '✕', 'Marked No'], 0: ['', '☆', 'Mark this card'] };
// 1, -1 or 0 for the card id in this run.
export const cardMark = (run, id) => Number(run?.card_marks?.[id] || 0);
// Tap order: unmarked -> Yes -> No -> unmarked.
export const nextMark = mark => (mark === 0 ? 1 : mark === 1 ? -1 : 0);
// A string that changes when any mark changes (lets editors skip redraws when nothing changed).
export const cardMarkVersion = run =>
  Object.entries(run?.card_marks || {})
    .sort()
    .join(';');
// Adds the mark to a card button's markup (and greys a No card).
export function markTile(html, run, id) {
  const mark = cardMark(run, id),
    [className, symbol, label] = MARKS[mark];
  return html
    .replace(
      /<\/button>\s*$/,
      `<i class="card-mark ${className}" role="button" data-card-mark="${id}" title="${label}" aria-label="${label}">${symbol}</i></button>`
    )
    .replace('class="cardbtn', `class="cardbtn${mark === -1 ? ' marked-no' : ''}`);
}
// Repaints every tile of one card after its mark changed, without redrawing the grid.
export function paintMarks(root, run, id) {
  const mark = cardMark(run, id),
    [className, symbol, label] = MARKS[mark];
  for (const markElement of root.querySelectorAll(`[data-card-mark="${id}"]`)) {
    markElement.className = `card-mark ${className}`;
    markElement.textContent = symbol;
    markElement.title = label;
    markElement.setAttribute('aria-label', label);
    markElement.closest('.cardbtn')?.classList.toggle('marked-no', mark === -1);
  }
}
// Puts No cards last, keeping the order otherwise.
export function noMarksLast(order, run, idOf) {
  if (!run?.card_marks) return order;
  const no = entry => cardMark(run, idOf(entry)) === -1;
  return [...order.filter(entry => !no(entry)), ...order.filter(no)];
}
// Marked first: Yes cards before the rest, keeping the order otherwise (No cards are already last).
export function yesMarksFirst(order, run, idOf) {
  if (!run?.card_marks) return order;
  const yes = entry => cardMark(run, idOf(entry)) === 1;
  return [...order.filter(yes), ...order.filter(entry => !yes(entry))];
}
// The mark sits inside the card's button: its taps are caught before the deck editors' own handlers see them.
let onTap = null;
// The deck editors register one handler here; it receives the tapped [data-card-mark] element.
export function onMarkTap(handler) {
  onTap = handler;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener(
    'pointerdown',
    event => {
      if (event.target.closest?.('[data-card-mark]')) event.stopPropagation();
    },
    true
  );
  document.addEventListener(
    'pointerup',
    event => {
      const markElement = event.target.closest?.('[data-card-mark]');
      if (!markElement) return;
      event.stopPropagation();
      if (event.button === 0) onTap?.(markElement);
    },
    true
  );
  document.addEventListener(
    'click',
    event => {
      if (event.target.closest?.('[data-card-mark]')) {
        event.stopPropagation();
        event.preventDefault();
      }
    },
    true
  );
}
