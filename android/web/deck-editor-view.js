// Deck editor pieces shared by Tag (tag-ui.js) and Draft Duels (draft-ui.js), with the same behaviour as solo
// (mobile.js renderDraft): type tabs, effect search, Deck status, Sort, Deselect, ATK/DEF on monsters, and the
// wide-screen Deck + Collection split. The editor object holds its state in deckFilter, deckSort, deckStatus,
// deckSplit, deckOrder and deckOrderKey; Sort and Deck status are remembered per device (deck-sort-preference.js).
// Imported by collector-ui.js, draft-ui.js and tag-ui.js.
import { frameLevelName, deckCardMarkup, deckStats, attributeOrder, statOrder, deckStatsKey } from './feedback-ui.js';
import {
  searches,
  matchesSearch,
  openSearch,
  clearSearch,
  DECK_STATUS_OPTIONS,
  deselectIcon,
  deckSearchButtons,
  splitDeckMarkup,
  splitStyle,
  deckSplitColumns,
  isExtraDeckCard,
  splitCounts
} from './card-search.js';
import { DEFAULT_DECK_SORT, DEFAULT_DECK_STATUS, rememberDeckSort } from './deck-sort-preference.js';
import { stacksOn, groupStacks, stackButton } from './deck-stacks.js';
import { pagedGrid } from './deck-paging.js';
import { cardMarkVersion, noMarksLast, yesMarksFirst } from './card-marks.js';
const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Type tabs above the card grid; each is also a data-filter value on the tab buttons.
export const DECK_TYPE_TABS = ['All', 'Monster', 'Spell', 'Trap', 'Extra'];
// Card type bits (EDOPro TYPE_MONSTER 1, SPELL 2, TRAP 4, FUSION 0x40) matched by each tab; the Extra tab matches Fusion.
const TYPE_BITS = { Monster: 1, Spell: 2, Trap: 4, Extra: 64 };
// EDOPro TYPE_MONSTER, TYPE_SPELL and TYPE_TRAP bits, for the Type and Level sorts.
const TYPE_MONSTER = 1,
  TYPE_SPELL = 2,
  TYPE_TRAP = 4;
// The FNV-1a 32-bit prime: mixes each pool id into the pool's fingerprint.
const FNV_PRIME = 16777619;

// True when anything differs from the defaults (type tab, Sort, Deck status), so the reset button shows.
export const deckFiltered = ed =>
  ed.deckFilter !== 'All' || ed.deckSort !== DEFAULT_DECK_SORT || ed.deckStatus !== DEFAULT_DECK_STATUS;
// After a duel only the type tab and the search reset; the reset button (all) also restores the default Sort and Deck status.
export function resetDeckFilters(ed, searchKey, all = true) {
  ed.deckFilter = 'All';
  clearSearch(searchKey);
  if (all) {
    ed.deckSort = DEFAULT_DECK_SORT;
    ed.deckStatus = DEFAULT_DECK_STATUS;
    rememberDeckSort({ sort: ed.deckSort, status: ed.deckStatus });
  }
}

// Pool indices in display order. A tap keeps every card in place; the order refreshes only when type, sort, status,
// search, the pool or the split changes.
// ed: the editor state object. pool: card ids (an index into it identifies one owned copy); selected: pool indexes in the
// deck; lookup(id) gives the card data. The result is cached on ed (deckOrder, deckOrderKey, deckOrderContents).
export function deckOrder(ed, { pool, selected, lookup, run, info, searchKey }) {
  // Checked first, so a tap on a 9,000-card collection doesn't filter and sort it all again.
  // Card marks (card-marks.js) reorder the cards but keep the page count (deck-paging.js), so they key only the order.
  const base = JSON.stringify([
      ed.deckFilter,
      ed.deckSort,
      ed.deckStatus,
      searches[searchKey] || null,
      pool.length,
      !!ed.deckSplit
    ]),
    key = base + '|' + cardMarkVersion(run);
  ed.deckPageKey = base;
  // The split's Extra Deck pane (deckCardsArea) reads the pool through this.
  ed.deckIsExtra = i => isExtraDeckCard(lookup(pool[i]));
  // The pool's contents and the relics (ATK/DEF sorts read relic-adjusted stats) are part of the cache too: Draft rebuilds
  // its pool at the same size, and a new relic moves cards, which left just-added cards unsorted at the bottom (Nori,
  // 2026-11-21). One pass over the ids (hosts rebuild the array each render, so identity can't be used); still far cheaper
  // than filtering and sorting again.
  let poolHash = pool.length | 0;
  for (const id of pool) poolHash = Math.imul(poolHash ^ (Number(id) | 0), FNV_PRIME);
  // deckStatsKey: everything else the shown ATK/DEF depends on (a relic swap, the Relic Seal pick, misprints, ...).
  const contents = poolHash + '|' + deckStatsKey(run);
  if (ed.deckOrder && ed.deckOrderKey === key && ed.deckOrderContents === contents)
    return ed.deckOrder.filter(i => i < pool.length);
  let order = pool.map((_, i) => i).filter(i => matchesSearch(lookup(pool[i]), searchKey));
  const inDeck = new Set(selected);
  // The split shows both groups side by side, so In/Out only filter the single grid.
  if (!ed.deckSplit && (ed.deckStatus === 'In' || ed.deckStatus === 'Out'))
    order = order.filter(i => inDeck.has(i) === (ed.deckStatus === 'In'));
  if (ed.deckFilter !== 'All') order = order.filter(i => lookup(pool[i])?.data.type & (TYPE_BITS[ed.deckFilter] || 0));
  const name = i => lookup(pool[i])?.name || '';
  if (ed.deckSort === 'Default') order.sort((a, b) => frameLevelName(lookup(pool[a]), lookup(pool[b])) || a - b);
  else if (ed.deckSort === 'Name') order.sort((a, b) => name(a).localeCompare(name(b)));
  // As solo's Type sort (mobile.js draftSortedFresh): Monsters, Spells, Traps, then by Type (Spell/Trap: their kind) and name.
  // Tag had no Type sort (bug report, 2026-11-25).
  else if (ed.deckSort === 'Type') {
    // 0 Monster, 1 Spell, 2 Trap, 3 anything else.
    const typeGroup = card =>
        card?.data.type & TYPE_MONSTER ? 0 : card?.data.type & TYPE_SPELL ? 1 : card?.data.type & TYPE_TRAP ? 2 : 3,
      subType = card => String(card?.race || '');
    order.sort((a, b) => {
      const cardA = lookup(pool[a]),
        cardB = lookup(pool[b]);
      return (
        typeGroup(cardA) - typeGroup(cardB) ||
        subType(cardA).localeCompare(subType(cardB)) ||
        name(a).toLowerCase().localeCompare(name(b).toLowerCase()) ||
        a - b
      );
    });
  } else if (ed.deckSort === 'Attribute') attributeOrder(order, pool, lookup, run);
  // The value on the tile, as solo (DEF used the printed DEF here, so relics and misprints put cards out of order).
  else if (ed.deckSort === 'ATK' || ed.deckSort === 'DEF')
    statOrder(order, pool, lookup, run, info, ed.deckSort === 'DEF' ? 1 : 0);
  // Same Level: highest ATK first (Septarium, 2026-11-16).
  else if (ed.deckSort === 'Level') {
    // ATK as the tile shows it (relics and misprints included); -1 for Spells and Traps so they sort last.
    const shownAttack = i => {
        const card = lookup(pool[i]);
        return card?.data.type & TYPE_MONSTER ? deckStats(card, run, i, info)[0] : -1;
      },
      attacks = new Map(order.map(i => [i, shownAttack(i)]));
    order.sort(
      (a, b) =>
        (lookup(pool[b])?.level || 0) - (lookup(pool[a])?.level || 0) ||
        attacks.get(b) - attacks.get(a) ||
        name(a).localeCompare(name(b)) ||
        a - b
    );
  } else if (ed.deckSort === 'Newest') order.reverse();
  order = noMarksLast(order, run, i => pool[i]);
  // Deck first keeps the chosen sort inside each group.
  if (ed.deckStatus === 'First') order = [...order.filter(i => inDeck.has(i)), ...order.filter(i => !inDeck.has(i))];
  else if (ed.deckStatus === 'Marked') order = yesMarksFirst(order, run, i => pool[i]);
  ed.deckOrderKey = key;
  ed.deckOrder = order;
  ed.deckOrderContents = contents;
  return order;
}

// Type tabs, search, Deck status, Sort and Deselect. `action(label, name, attrs)` makes a button for the host UI.
// Returns the toolbar HTML. sorts: Sort names offered; action(...) builds each tab button; idPrefix keeps the select ids unique per screen.
export function deckToolbar(ed, { searchKey, sorts, action, idPrefix }) {
  return `<div class="draft-tabs deck-filter-row">${deckSearchButtons(searchKey, deckFiltered(ed))}${DECK_TYPE_TABS.map(tab => action(tab === 'Extra' ? 'Extra Deck' : tab, 'deck-filter', `data-filter="${tab}" class="${ed.deckFilter === tab ? 'active' : ''}"`)).join('')}<select id="${idPrefix}-deck-status" data-draft-deck aria-label="Deck status">${DECK_STATUS_OPTIONS.filter(
    ([value]) => value !== 'Marked' || !ed.isDraft
  )
    .map(([value, label]) => `<option value="${value}" ${ed.deckStatus === value ? 'selected' : ''}>${label}</option>`)
    .join(
      ''
    )}</select><select id="${idPrefix}-deck-sort" data-draft-sort aria-label="Sort cards">${sorts.map(sortName => `<option value="${sortName}" ${ed.deckSort === sortName ? 'selected' : ''}>${sortName === 'Default' ? 'Card frame' : sortName}</option>`).join('')}</select>${action(deselectIcon, 'deselect-all', 'class="deck-deselect" aria-label="Deselect all" title="Deselect all"')}<span class="deck-filter-break" aria-hidden="true"></span></div>`;
}

// The card area: one grid, or Deck and Collection panes when the screen is wide enough.
// `stack` ({run, attr, extra, locked}) collapses copies when the player stacks them (deck-stacks.js).
// Returns the card grid HTML for the editor; cardMarkup(poolIndex) draws one card.
export function deckCardsArea(ed, order, selected, cardMarkup, stack = null) {
  // Big collections draw in pages (deck-paging.js); the page count holds while the order does.
  const inDeck = new Set(selected),
    stacking = stack && stacksOn(),
    page = { id: 'shared-editor', key: `${ed.deckPageKey ?? ed.deckOrderKey}|${!!stacking}` };
  if (ed.deckSplit) {
    let deckSide = order.filter(i => inDeck.has(i)),
      rest = order.filter(i => !inDeck.has(i)),
      markup = cardMarkup;
    const isExtra = ed.deckIsExtra || null,
      counts = isExtra
        ? splitCounts(deckSide, rest, isExtra)
        : { 'deck-pane': deckSide.length, 'collection-pane': rest.length };
    if (stacking) {
      const deckStacks = groupStacks(deckSide, stack.run, selected, stack.limit),
        restStacks = groupStacks(rest, stack.run, selected, stack.limit);
      deckSide = deckStacks.order;
      rest = restStacks.order;
      markup = i =>
        stackButton(cardMarkup(i), deckStacks.stack(i) || restStacks.stack(i), {
          ...stack,
          pane: inDeck.has(i) ? 'deck' : 'collection'
        });
    }
    return `<div class="draft-card-scroll deck-split" ${splitStyle(ed.deckSplit)}>${splitDeckMarkup(deckSide, rest, markup, ed.deckFilter === 'Extra', page, counts, isExtra)}</div>`;
  }
  let cards;
  if (stacking) {
    const stacks = groupStacks(order, stack.run, selected, stack.limit);
    cards = pagedGrid(page.id, page.key, stacks.order, i => stackButton(cardMarkup(i), stacks.stack(i), stack));
  } else cards = pagedGrid(page.id, page.key, order, cardMarkup);
  return `<div class="draft-card-scroll"><div class="cardgrid">${cards || (ed.deckFilter === 'Extra' ? '<p class="muted">No Extra Deck cards yet. Fusion Monsters you get will appear here.</p>' : '')}</div></div>`;
}

// One card button with its ATK/DEF (relic-aware, like solo) and NEW marker. `attrs` carries the host's tap action.
// data-index is the pool index, data-id the card id, aria-pressed whether it is in the deck.
export function deckCardButton({ id, index, card, run, info, image, selected, attrs, extra = '' }) {
  return deckCardMarkup(
    `<button class="cardbtn ${selected ? 'selected' : ''}" ${attrs} data-index="${index}" data-id="${id}" aria-pressed="${selected}"><img src="${image(id)}" draggable="false" loading="lazy" alt=""><span>${esc(card?.name || '')}</span>${extra}</button>`,
    card,
    run,
    index,
    info
  );
}

// Attaches the search, reset and the two menus (Sort, Deck status) inside `root`; render() redraws the editor.
export function wireDeckToolbar(root, ed, { searchKey, cards, idPrefix, render }) {
  const search = root.querySelector(`[data-effect-search="${searchKey}"]`);
  if (search) search.onclick = () => openSearch(searchKey, cards(), render);
  const clear = root.querySelector(`[data-effect-search-clear="${searchKey}"]`);
  if (clear)
    clear.onclick = () => {
      resetDeckFilters(ed, searchKey);
      render();
    };
  const sort = root.querySelector(`#${idPrefix}-deck-sort`);
  if (sort)
    sort.onchange = () => {
      ed.deckSort = sort.value;
      rememberDeckSort({ sort: ed.deckSort });
      render();
    };
  const status = root.querySelector(`#${idPrefix}-deck-status`);
  if (status)
    status.onchange = () => {
      ed.deckStatus = status.value;
      rememberDeckSort({ status: ed.deckStatus });
      render();
    };
}

// Wide screens split into Deck and Collection panes, like solo (mobile.js checkDraftSplit). Returns true when the
// split changed and the caller must redraw.
export function updateDeckSplit(ed, host) {
  const area = host?.querySelector('.draft-card-scroll');
  if (!area) return false;
  const total = deckSplitColumns(host, area);
  if (total === (ed.deckSplit || 0)) return false;
  ed.deckSplit = total;
  return true;
}
