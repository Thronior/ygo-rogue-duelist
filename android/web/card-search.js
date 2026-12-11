// The card search window ("effect search") and the deck editors' shared layout helpers: effect/Type/Level/card-kind
// filters, the split Deck / Extra Deck / Collection panes and their scroll memory. Used by mobile.js, tag-ui.js,
// draft-ui.js, collector-ui.js, deck-editor-view.js, cpu-deck-editor.js, cpu-viewer.js and card-inspection.js.
import { GENRES, TYPES, CARD_GENRES } from './card-genres.js';
import { pagedGrid } from './deck-paging.js';
import { isRandomId } from './collector-rules.js';
import { cardMark } from './card-marks.js';
import { cardMatchesQuery } from './i18n.js';
// Every monster Type in the game's card pool (50K survey, Dec 10: Plant and Reptile looked missing because the list only
// held Types the player already owned). Types a mod adds still join from the cards given.
// Engine Type names; a Type outside this list (a mod's) is added from the cards when the window opens.
const MONSTER_RACES = [
  'Aqua',
  'Beast',
  'Beast-Warrior',
  'Dinosaur',
  'Divine-Beast',
  'Dragon',
  'Fairy',
  'Fiend',
  'Fish',
  'Insect',
  'Machine',
  'Plant',
  'Pyro',
  'Reptile',
  'Rock',
  'Sea Serpent',
  'Spellcaster',
  'Thunder',
  'Warrior',
  'Winged Beast',
  'Zombie'
];
export { GENRES, TYPES };
const escape = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const tests = GENRES.map(g => [g, g.pattern ? new RegExp(g.pattern, 'i') : null]);
// Every Fusion Monster is tagged Fusion support and every Equip Spell Equip cards from its type bits (user, 2026-11-24),
// whatever the hand list or the (maybe translated) text says, so custom and randomized cards can't miss them.
// Type bits: 0x40 Fusion, 0x40000 Equip (plus Spell 2); 17 is Monster 1 + Normal 0x10.
const FUSION = 1 | 0x40,
  EQUIP = 2 | 0x40000,
  byType = t => ((t & FUSION) === FUSION ? 'fusion-material' : (t & EQUIP) === EQUIP ? 'equip' : '');
// The effect categories ("genres", from card-genres.js) a card has: from the hand-made CARD_GENRES list when the card
// is in it, else from its type flag or by matching its text. Normal Monsters (type bits 1 + 16) have none.
export function genres(c) {
  if (!c || (c.data?.type & 17) === 17) return [];
  const t = c.data?.type | 0,
    own = byType(t),
    ids = CARD_GENRES[c.id];
  if (ids) return GENRES.filter(g => g.id === own || ids.includes(g.id));
  return tests.filter(([g, re]) => g.id === own || (g.flag ? !!(t & g.flag) : re.test(c.desc || ''))).map(([g]) => g);
}
// The monster's Type icon (assets/icons/yugipedia), or '' for Spells, Traps and unknown Types.
export function typeIcon(c) {
  const file = TYPES[String(c.race || '').replace(/[^a-z]/gi, '')];
  return c.data?.type & 1 && file
    ? `<img class="genre-icon" src="assets/icons/yugipedia/${file}" alt="" title="${escape(c.race)}">`
    : '';
}
// The row of effect-category icons for every category genres() finds in the card.
export function genreIcons(c) {
  return `<div class="effect-icons" aria-label="Effect categories">${genres(c)
    .map(
      g =>
        `<img class="genre-icon" src="assets/icons/yugipedia/${g.icon}" alt="${escape(g.name)}" title="${escape(g.name)}">`
    )
    .join('')}</div>`;
}
// Level filter: single Levels plus ranges by Tribute count ("1-4" none, "5-6" one, "7-8" and "9-12" two or more).
// Values are "N" or "lo-hi"; monsters only, like the single Levels.
export const LEVEL_RANGES = [
  [1, 4],
  [5, 6],
  [7, 8],
  [9, 12]
];
export const LEVEL_FILTERS = [
  ...LEVEL_RANGES.map(([a, b]) => [`${a}-${b}`, `Levels ${a}-${b}`]),
  ...Array.from({ length: 12 }, (_, i) => [String(i + 1), `Level ${i + 1}`])
];
// Cache of "lo-hi" strings already split into numbers.
const levelBounds = new Map();
// True when a monster's Level fits the filter value: one Level ("4") or a range ("5-6").
export function inLevel(c, value) {
  if (!(c.data.type & 1)) return false;
  let b = levelBounds.get(value);
  if (!b) {
    const [lo, hi = lo] = String(value).split('-').map(Number);
    levelBounds.set(value, (b = [lo, hi]));
  }
  return c.level >= b[0] && c.level <= b[1];
}
// Card type filter (Discord Dec 10, Sigma: Field Spells, Quick-Play, Continuous, only Effect or only Normal Monsters):
// one value per printed card type, read from the type bits. Effect Monster means a Main Deck one (no Fusion or Ritual
// Monsters); Normal Spell and Normal Trap have no other Spell or Trap type. Labels are existing translated terms.
// Engine TYPE_* bits: MON 1, SPELL 2, TRAP 4, NORMAL 0x10, EFFECT 0x20, RITUAL 0x80, TOKEN 0x4000, QUICK 0x10000,
// CONT 0x20000, EQUIP 0x40000, FIELD 0x80000, COUNTER 0x100000.
const MON = 1,
  SPELL = 2,
  TRAP = 4,
  NORMAL = 0x10,
  EFFECT = 0x20,
  FUSION_T = 0x40,
  RITUAL = 0x80,
  TOKEN = 0x4000,
  QUICK = 0x10000,
  CONT = 0x20000,
  EQUIP_T = 0x40000,
  FIELD = 0x80000,
  COUNTER = 0x100000,
  EXTRA_T = 0x40 | 0x2000 | 0x800000 | 0x4000000;
// True when every bit of `whole` is set, (if `bits` is given) one of them is, and none of `none`.
const kindOf = (t, whole, bits, none = 0) => (t & whole) === whole && (!bits || !!(t & bits)) && !(t & none);
export const CARD_KINDS = [
  ['monster', 'Monster', t => kindOf(t, MON, 0, TOKEN)],
  ['normal-monster', 'Normal Monster', t => kindOf(t, MON | NORMAL, 0, TOKEN)],
  ['effect-monster', 'Effect Monster', t => kindOf(t, MON | EFFECT, 0, EXTRA_T | RITUAL | TOKEN)],
  ['fusion-monster', 'Fusion Monster', t => kindOf(t, MON | FUSION_T)],
  ['ritual-monster', 'Ritual Monster', t => kindOf(t, MON | RITUAL)],
  ['spell', 'Spell Card', t => kindOf(t, SPELL)],
  ['normal-spell', 'Normal Spell', t => kindOf(t, SPELL, 0, QUICK | CONT | EQUIP_T | FIELD | RITUAL)],
  ['quick-play-spell', 'Quick-Play Spell', t => kindOf(t, SPELL | QUICK)],
  ['continuous-spell', 'Continuous Spell', t => kindOf(t, SPELL | CONT)],
  ['equip-spell', 'Equip Spell', t => kindOf(t, SPELL | EQUIP_T)],
  ['field-spell', 'Field Spell', t => kindOf(t, SPELL | FIELD)],
  ['ritual-spell', 'Ritual Spell', t => kindOf(t, SPELL | RITUAL)],
  ['trap', 'Trap Card', t => kindOf(t, TRAP)],
  ['normal-trap', 'Normal Trap', t => kindOf(t, TRAP, 0, CONT | COUNTER)],
  ['continuous-trap', 'Continuous Trap', t => kindOf(t, TRAP | CONT)],
  ['counter-trap', 'Counter Trap', t => kindOf(t, TRAP | COUNTER)]
];
const KIND_TESTS = new Map(CARD_KINDS.map(([v, , test]) => [v, test]));
// True when the card's type bits match a CARD_KINDS filter value ('normal-trap', 'field-spell' ...).
export const isCardKind = (c, value) => !!KIND_TESTS.get(value)?.(c?.data?.type | 0);
// Active filters per search key (one per deck editor): { q, race, attribute, level, kind, effects[], all, marked, random }.
export const searches = {};
// ★ and ? in the search window (user, 2026-11-20, for CITYDRIVER's Favourites and Nori's randomized-cards asks): cards
// marked ★ Yes, and randomized (rainbow) cards. Marks live in a run, so a deck editor names its run with searchMarks.
const markRuns = {};
// Tells search `key` how to find its run (`run` is a function returning it), whose ★ marks the ★ filter reads.
export function searchMarks(key, run) {
  markRuns[key] = run;
}
// [flag, symbol, label] of the ★ and ? toggle buttons in the search window.
const FLAGS = [
  ['marked', '★', 'Marked Yes'],
  ['random', '?', 'Randomized only']
];
// True when card `c` passes every active filter of search `key` (effects: all of them when s.all, otherwise any).
export function matchesSearch(c, key) {
  const s = searches[key] || {};
  if (!c) return false;
  if (s.random && !isRandomId(c.id)) return false;
  if (s.marked && cardMark(markRuns[key]?.(), c.id) !== 1) return false;
  if (s.q && !cardMatchesQuery(c, s.q)) return false;
  if (s.race && c.race !== s.race) return false;
  if (s.attribute && c.attribute !== s.attribute) return false;
  if (s.level && !inLevel(c, s.level)) return false;
  if (s.kind && !isCardKind(c, s.kind)) return false;
  if (!s.effects?.length) return true;
  const tags = genres(c).map(g => g.id);
  return s.all ? s.effects.every(id => tags.includes(id)) : s.effects.some(id => tags.includes(id));
}
// While filters are on, a clear button sits next to the search button so one tap resets them.
// n counts the active filters for the button's label.
export function searchButton(key) {
  const s = searches[key],
    n = s
      ? (s.effects?.length || 0) + !!s.q + !!s.race + !!s.attribute + !!s.level + !!s.kind + !!s.marked + !!s.random
      : 0;
  return `<button type="button" data-effect-search="${key}" title="Search card text and effects" aria-label="Search card text and effects${n ? ', ' + n + ' filters active' : ''}"><img class="genre-icon" src="assets/icons/yugipedia/genres-search-deck.png" alt="">${n ? `<small>${n}</small>` : ''}</button>${n ? `<button type="button" class="effect-search-clear" data-effect-search-clear="${key}" title="Clear filters" aria-label="Clear filters">×</button>` : ''}`;
}
// Drops every filter of search `key`.
export function clearSearch(key) {
  delete searches[key];
}
// Deck editors (solo and Tag) share the deck-status dropdown, the Deselect icon and the reset button.
export const DECK_STATUS_OPTIONS = [
  ['Any', 'Any card'],
  ['In', 'In deck'],
  ['Out', 'Not in deck'],
  ['First', 'Deck first'],
  ['Marked', 'Marked first']
];
// Marked first (user, 2026-11-17): ★ cards, then unmarked ones, then ✕, each group in the chosen sort. Draft Duels have
// no marks, so their editor leaves it out.
export const deselectIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="6" y="3" width="12" height="17" rx="1.6"/><path d="M9 8.5l6 6M15 8.5l-6 6"/></svg>';
// Wide deck editors (2026-11-06): when Auto Deck Card Size would fit 18+ cards per row, solo and Tag split into a Deck pane
// (8 per row) and a Collection pane. Shared by mobile.js and tag-ui.js.
export const DECK_SPLIT_COLUMNS = 18;
// Cards per row Auto fits across `area`, measured with an empty probe grid in `host`; auto-fill keeps empty tracks.
export function autoColumnsAcross(host, area) {
  if (!host || !area) return 0;
  const probe = document.createElement('div');
  probe.className = 'cardgrid';
  probe.style.cssText = `position:absolute;visibility:hidden;height:0;width:${area.clientWidth}px`;
  host.append(probe);
  const n = getComputedStyle(probe).gridTemplateColumns.split(' ').filter(Boolean).length;
  probe.remove();
  return n;
}
// The Split Deck Editor setting (2026-11-06) also splits smaller editors, from 10 cards per row.
export const DECK_SPLIT_MIN = 10,
  DECK_SPLIT_TABLET = 6;
// Cards per row the editor would show if it split, or 0 to keep one grid. Auto splits from 18 by itself; the setting
// splits any editor showing 10 or more, whether that count is the fixed Deck Card Size or what Auto fits.
export function deckSplitColumns(host, area, auto) {
  const html = document.documentElement,
    fixed = html.hasAttribute('data-deck-columns'),
    total = fixed
      ? Number(html.style?.getPropertyValue('--deck-columns')) || 0
      : (auto ?? autoColumnsAcross(host, area)),
    chosen = html.hasAttribute('data-deck-split');
  // Tablets (short side 600px+) fit fewer, bigger cards: with the setting on they split from DECK_SPLIT_TABLET per row
  // (Jilly, Discord 2026-11-27: the split never turned on on an iPad). Phones keep DECK_SPLIT_MIN.
  const tablet = typeof innerWidth === 'number' && Math.min(innerWidth, innerHeight) >= 600,
    min = tablet ? DECK_SPLIT_TABLET : DECK_SPLIT_MIN;
  return (chosen && total >= min) || (!fixed && total >= DECK_SPLIT_COLUMNS) ? total : 0;
}
// The Deck side shows 5 per row (8 from 18) and the Collection side the rest, so cards are the same size in both panes.
// Tablet splits under DECK_SPLIT_MIN share the row evenly, so the Collection side never shrinks to one card.
export function splitStyle(total) {
  const deck = total >= DECK_SPLIT_COLUMNS ? 8 : total >= DECK_SPLIT_MIN ? 5 : Math.max(2, Math.floor(total / 2)),
    rest = Math.max(1, total - deck);
  return `style="grid-template-columns:minmax(0,${deck}fr) minmax(0,${rest}fr);--split-deck:${deck};--split-rest:${rest}" data-split-deck="${deck}"`;
}
// `page` ({id, key, after}) draws each pane in pages (deck-paging.js).
// counts: the real card counts when stacks fold copies into one tile (Discord, 2026-11-17: "Deck 10" for 12 cards).
// Discord Dec 1 (firehills; user: "only toggle on if your screen can show 3 or more columns"): the Extra Deck pane folds
// to its heading so a phone sees another row of the Deck. Remembered per device. The Hide/Show button shows only while
// the Deck side has 3 or more columns (data-split-deck from splitStyle; CSS hides it, and the fold, below that).
// localStorage key (save data, keep the name): '1' when the Extra Deck pane is folded.
const EXTRA_HIDDEN_KEY = 'ygo-deck-extra-hidden';
// True when this device folded the Extra Deck pane.
export function extraPaneHidden() {
  try {
    return localStorage.getItem(EXTRA_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}
// Remembers the Extra Deck pane fold on this device.
export function setExtraPaneHidden(on) {
  try {
    localStorage.setItem(EXTRA_HIDDEN_KEY, on ? '1' : '0');
  } catch {}
}
// The Hide/Show Extra Deck button in the pane heading; the capture listener below handles its clicks.
export const extraToggle = hidden =>
  `<button type="button" class="deck-extra-toggle" data-extra-toggle aria-expanded="${!hidden}" aria-label="${hidden ? 'Show Extra Deck' : 'Hide Extra Deck'}">${hidden ? 'Show' : 'Hide'}</button>`;
// One capture listener for every editor: folding needs no redraw, and the editors' own card taps never see the click.
if (typeof document !== 'undefined' && document.addEventListener)
  document.addEventListener(
    'click',
    e => {
      const b = e.target?.closest?.('[data-extra-toggle]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      const side = b.closest('.deck-split-side');
      if (!side) return;
      const hide = !side.classList.contains('extra-hidden');
      side.classList.toggle('extra-hidden', hide);
      setExtraPaneHidden(hide);
      b.outerHTML = extraToggle(hide);
    },
    true
  );
// deck / rest are the card lists of the two sides; extraTab is true while the Extra Deck tab is open; page, counts and
// isExtra are optional (paging, real counts for folded stacks, a test for Extra Deck cards).
export function splitDeckMarkup(deck, rest, cardMarkup, extraTab, page = null, counts = null, isExtra = null) {
  // A pane's tiles, in pages when `page` is given.
  const tiles = (kind, list) =>
    page ? pagedGrid(`${page.id}-${kind}`, page.key, list, cardMarkup, page.after) : list.map(cardMarkup).join('');
  const hidden = extraPaneHidden();
  const pane = (kind, title, list, empty) =>
    `<section class="deck-split-pane ${kind}"><h3>${title} <span>${counts?.[kind] ?? list.length}</span>${kind === 'deck-extra-pane' ? extraToggle(hidden) : ''}</h3><div class="deck-split-scroll"><div class="cardgrid">${tiles(kind, list) || `<p class="muted">${empty}</p>`}</div></div></section>`;
  const collection = pane(
    'collection-pane',
    'Collection',
    rest,
    extraTab ? 'No Extra Deck cards to add.' : 'Every card is in your deck.'
  );
  // The Extra Deck in its own pane under the Deck (Nori, user 2026-11-24), while any Extra Deck card is shown.
  const extra = isExtra ? deck.filter(isExtra) : [];
  if (!isExtra || (!extra.length && !rest.some(isExtra)))
    return pane('deck-pane', 'Deck', deck, 'Tap a card in your collection to add it.') + collection;
  return (
    `<div class="deck-split-side${hidden ? ' extra-hidden' : ''}">${pane(
      'deck-pane',
      'Deck',
      deck.filter(i => !isExtra(i)),
      'Tap a card in your collection to add it.'
    )}${pane('deck-extra-pane', 'Extra Deck', extra, 'Tap a Fusion Monster in your collection to add it.')}</div>` +
    collection
  );
}
// Fusion, Synchro, Xyz and Link: the cards the split's Extra Deck pane holds.
// EXTRA_T above is the same mask (Fusion 0x40, Synchro 0x2000, Xyz 0x800000, Link 0x4000000).
export const EXTRA_DECK_TYPES = 0x40 | 0x2000 | 0x800000 | 0x4000000;
export const isExtraDeckCard = c => !!((c?.data?.type | 0) & EXTRA_DECK_TYPES);
// Real counts per pane when stacks fold copies into one tile; `deck` and `rest` are the unfolded lists.
export function splitCounts(deck, rest, isExtra) {
  let n = 0;
  for (const i of deck) if (isExtra(i)) n++;
  return { 'deck-pane': deck.length - n, 'deck-extra-pane': n, 'collection-pane': rest.length };
}
// Scroll positions of every deck scroller in `root` (one grid, or both split panes), so a redraw can put them back.
const deckScrollers = root =>
  [...(root?.querySelectorAll('.deck-split-scroll') || [])].concat(
    root?.querySelector('.draft-card-scroll:not(.deck-split)') || []
  );
// Keyed by pane, so the Extra Deck pane coming or going doesn't hand one pane's position to another.
const scrollKeys = list => {
  const seen = {};
  return list.map(s => {
    const k = s.closest?.('.deck-split-pane')?.classList?.[1] || 'grid';
    seen[k] = (seen[k] || 0) + 1;
    return k + '#' + seen[k];
  });
};
// [pane key, scrollTop] pairs that restoreDeckScroll puts back after a redraw.
export const saveDeckScroll = root => {
  const list = deckScrollers(root),
    keys = scrollKeys(list);
  return list.map((s, k) => [keys[k], s.scrollTop]);
};
// Puts back the positions saveDeckScroll took, matching each scroller by its pane key.
export function restoreDeckScroll(root, saved) {
  if (!saved?.length) return;
  const at = new Map(saved),
    list = deckScrollers(root),
    keys = scrollKeys(list);
  list.forEach((s, k) => {
    const top = at.get(keys[k]);
    if (top !== undefined) s.scrollTop = top;
  });
}
// The × also shows when tab, sort or deck status differ from the default; its handler resets those too.
export function deckSearchButtons(key, filtered) {
  const search = searchButton(key);
  return search.includes('effect-search-clear') || !filtered
    ? search
    : search +
        `<button type="button" class="effect-search-clear" data-effect-search-clear="${key}" title="Reset filters" aria-label="Reset filters">×</button>`;
}
// Delay before the cards behind the open window follow what is typed.
export const LIVE_SEARCH_MS = 300;
// Opens the search window for `key` over `cards`; onApply() redraws the editor when the filters change.
export function openSearch(key, cards, onApply) {
  const s = structuredClone(searches[key] || { effects: [] }),
    d = document.createElement('dialog');
  d.className = 'effect-search';
  const options = (values, value) =>
    '<option value="">—</option>' +
    values.map(v => `<option value="${escape(v)}" ${v === value ? 'selected' : ''}>${escape(v)}</option>`).join('');
  d.innerHTML = `<form method="dialog"><header><input name="q" aria-label="Search names and effect text" placeholder="Search names / effect text" value="${escape(s.q)}"><button value="cancel" aria-label="Close">×</button></header><div class="search-fields"><select name="kind" title="Card type" aria-label="Card type"><option value="">—</option>${CARD_KINDS.map(([v, label]) => `<option value="${v}" ${v === s.kind ? 'selected' : ''}>${label}</option>`).join('')}</select><select name="race" title="Monster Type" aria-label="Monster Type">${options([...new Set([...MONSTER_RACES, ...cards.filter(c => c.data.type & 1).map(c => c.race)])].filter(Boolean).sort(), s.race)}</select><select name="attribute" title="Attribute" aria-label="Attribute">${options(['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK', 'DIVINE'], s.attribute)}</select><select name="level" title="Level" aria-label="Level"><option value="">—</option>${LEVEL_FILTERS.map(([v, label]) => `<option value="${v}" ${v === s.level ? 'selected' : ''}>${label}</option>`).join('')}</select><select name="match" aria-label="Match effect categories"><option value="any">Any selected</option><option value="all" ${s.all ? 'selected' : ''}>All selected</option></select></div><div class="effect-icon-grid">${FLAGS.filter(
    ([f]) => s[f] || (f === 'marked' ? !!markRuns[key]?.() : cards.some(c => isRandomId(c.id)))
  )
    .map(
      ([f, sym, label]) =>
        `<button type="button" class="search-flag" data-search-flag="${f}" title="${label}" aria-label="${label}" aria-pressed="${!!s[f]}"><span aria-hidden="true">${sym}</span></button>`
    )
    .join(
      ''
    )}${GENRES.map(g => `<button type="button" data-genre="${g.id}" title="${escape(g.name)}" aria-label="${escape(g.name)}" aria-pressed="${s.effects.includes(g.id)}"><img src="assets/icons/yugipedia/${g.icon}" alt=""></button>`).join('')}</div><footer><output></output><button type="button" data-reset>Reset</button><button value="apply">Apply</button></footer></form>`;
  const form = d.querySelector('form');
  // The form's current filters, in the shape stored in `searches`.
  const read = () => ({
    ...Object.fromEntries(new FormData(form)),
    all: form.elements.match.value === 'all',
    effects: [...s.effects],
    marked: !!s.marked,
    random: !!s.random
  });
  // Live search (CITYDRIVER, user 2026-11-24): the cards behind the window follow it as you type or tap, LIVE_SEARCH_MS
  // after the last change so a big collection is not filtered and drawn on every letter. Closing it any way keeps what
  // is shown; an unchanged search draws nothing.
  let live = 0,
    shown = '';
  const apply = () => {
    clearTimeout(live);
    live = 0;
    const next = read(),
      text = JSON.stringify(next);
    if (text === shown) return;
    shown = text;
    searches[key] = next;
    onApply();
  };
  // Shows how many cards the form would match without applying it; once a search was applied, the live apply follows.
  const count = () => {
    const old = searches[key];
    searches[key] = read();
    d.querySelector('output').textContent = cards.filter(c => matchesSearch(c, key)).length + ' cards';
    searches[key] = old;
    if (shown) {
      clearTimeout(live);
      live = setTimeout(apply, LIVE_SEARCH_MS);
    }
  };
  d.addEventListener('click', e => {
    const flag = e.target.closest('[data-search-flag]');
    if (flag) {
      const f = flag.dataset.searchFlag;
      s[f] = !s[f];
      flag.setAttribute('aria-pressed', String(s[f]));
      count();
    }
    const b = e.target.closest('[data-genre]');
    if (b) {
      const id = b.dataset.genre;
      s.effects = s.effects.includes(id) ? s.effects.filter(x => x !== id) : [...s.effects, id];
      b.setAttribute('aria-pressed', String(s.effects.includes(id)));
      count();
    }
    if (e.target.closest('[data-reset]')) {
      form.reset();
      for (const k of ['q', 'kind', 'race', 'attribute', 'level']) form.elements[k].value = '';
      form.elements.match.value = 'any';
      s.effects = [];
      s.marked = s.random = false;
      d.querySelectorAll('[data-genre],[data-search-flag]').forEach(b => b.setAttribute('aria-pressed', 'false'));
      count();
    }
  });
  // Enter in the text box applies the search (user, 2026-11-18). Without this the form's first button, the × close,
  // took the Enter and closed the window without applying. Not while an IME is still composing (Japanese, Chinese, Korean).
  form.elements.q.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      d.close('apply');
    }
  });
  form.addEventListener('input', e => {
    if (!e.isComposing) count();
  });
  d.addEventListener('close', () => {
    apply();
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  count();
  shown = JSON.stringify(read());
}
