// Imported by mobile.js and pack-summary.js (pack-summary uses the archetype test inSet).
// Related cards tab in the card details window (YungHotPockets on Discord, 2026-11-14; Thronior agreed).
// Two groups: cards whose text names this card, and the cards this card's text names. A quoted name that is no
// card's name but is an archetype's ("Archfiend", "Blue-Eyes") stands for every card of that archetype.
// The index is built once, on the first inspect, in one pass over the card texts (a few ms on a low-end phone).
// In a deck editor each related card the player owns gets − / + to take a copy out of or put one into the deck.

import { isRandomId } from './collector-rules.js';

// Card names in a card text are written in quotes ("Dark Magician" or curly quotes); 2 to 60 characters.
const QUOTED = /["“”]([^"“”]{2,60})["“”]/g;
// Names are compared case-insensitively.
const nameKey = text => String(text).trim().toLowerCase();
const html = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );

// EDOPro IsSetCard: the base archetype (low 12 bits, BASE_ARCHETYPE_MASK) must match, and any sub-archetype bits must
// be present.
const BASE_ARCHETYPE_MASK = 0xfff;
export const inSet = (set, code) =>
  (code & BASE_ARCHETYPE_MASK) === (set & BASE_ARCHETYPE_MASK) && (code & set) === set;

let cached = null;
// Builds (and caches for the same `cards` array) the name links between cards: names = card -> cards its text names,
// namedBy = card -> cards whose text names it, canonical(id) = the first card with the same name (so alternate arts are one card).
// `archetypes` is [{ name, setcode }].
export function relatedIndex(cards, archetypes = []) {
  if (cached?.cards === cards) return cached;
  const byName = new Map();
  for (const card of cards) {
    const name = nameKey(card.name);
    if (!byName.has(name)) byName.set(name, card.id);
  }
  const sets = new Map((archetypes || []).map(archetype => [nameKey(archetype.name), archetype.setcode]));
  const members = new Map(),
    archetypeMembers = set => {
      if (!members.has(set))
        members.set(
          set,
          cards.filter(card => (card.data?.setcodes || []).some(code => inSet(set, code))).map(card => card.id)
        );
      return members.get(set);
    };
  const names = new Map(),
    namedBy = new Map(),
    link = (from, to) => {
      if (from === to) return;
      if (!names.has(from)) names.set(from, new Set());
      names.get(from).add(to);
      if (!namedBy.has(to)) namedBy.set(to, new Set());
      namedBy.get(to).add(from);
    };
  const cardsById = new Map(cards.map(card => [card.id, card])),
    canonical = id => byName.get(nameKey(cardsById.get(id)?.name)) ?? id;
  for (const card of cards) {
    const from = canonical(card.id);
    for (const [, quoted] of String(card.desc || '').matchAll(QUOTED)) {
      const name = nameKey(quoted);
      if (byName.has(name)) link(from, byName.get(name));
      else if (sets.has(name)) for (const id of archetypeMembers(sets.get(name))) link(from, canonical(id));
    }
  }
  cached = { cards, names, namedBy, canonical, byName };
  return cached;
}

// The two groups for one card (alternate arts count as one card): { mentionsThis: cards that name it, mentionedByThis: cards it names }, without the card itself.
export function relatedCards(index, id) {
  const own = index.canonical(Number(id)),
    order = ids => [...(ids || [])].filter(other => other !== own);
  return { mentionsThis: order(index.namedBy.get(own)), mentionedByThis: order(index.names.get(own)) };
}
// How many different cards are related in either group.
export const relatedCount = groups => new Set([...groups.mentionsThis, ...groups.mentionedByThis]).size;

// Copies by name in a run: pool indexes owned, in the deck, and owned but out of the deck. Alternate arts count as the
// card; a randomized card never does, even when its made-up name matches (Nori, Discord 2026-11-20: + put the run's
// randomized namesake in the deck). Copies of the exact card shown come first, so + adds that card.
// Returns { owned, inDeck, spare }: run.pool indexes of copies the player owns, those in the deck (run.selected), and those owned
// but out of it. null outside a run.
function counts(run, card, id) {
  if (!run) return null;
  const target = nameKey(card(id)?.name),
    selected = new Set(run.selected || []),
    owned = [],
    inDeck = [];
  (run.pool || []).forEach((code, poolIndex) => {
    if (!isRandomId(code) && nameKey(card(code)?.name) === target) {
      owned.push(poolIndex);
      if (selected.has(poolIndex)) inDeck.push(poolIndex);
    }
  });
  // Copies of the very card (same id) sort before other printings of the same name.
  const exact = poolIndex => (Number(run.pool[poolIndex]) === Number(id) ? 0 : 1);
  owned.sort((a, b) => exact(a) - exact(b) || a - b);
  return { owned, inDeck, spare: owned.filter(poolIndex => !selected.has(poolIndex)) };
}

// One related card: picture, and either − / + buttons (editable deck) or an owned / in-deck status line.
function tile(id, { card, image, deck }) {
  const info = card(id);
  if (!info) return '';
  const copies = counts(deck?.run, card, id);
  const step =
    copies && deck.editable && copies.owned.length
      ? `<span class="related-step"><button type="button" class="related-remove" data-related-remove="${id}" aria-label="Remove ${html(info.name)} from deck" title="Remove from deck" ${copies.inDeck.length ? '' : 'disabled'}>−</button><b aria-label="${copies.inDeck.length} in deck">${copies.inDeck.length}/${copies.owned.length}</b><button type="button" class="related-add" data-related-add="${id}" aria-label="Add ${html(info.name)} to deck" title="Add to deck" ${copies.spare.length ? '' : 'disabled'}>+</button></span>`
      : '';
  const status =
    copies && !step
      ? `<small class="related-status">${copies.owned.length ? `${copies.owned.length} owned · ${copies.inDeck.length} in deck` : 'Not owned'}</small>`
      : '';
  return `<div class="related-card${copies?.inDeck.length ? ' in-deck' : ''}${copies && !copies.owned.length ? ' not-owned' : ''}" data-related-card="${id}"><button type="button" class="related-art" data-related-inspect="${id}" aria-label="${html(info.name)}"><img loading="lazy" decoding="async" src="${html(image(id))}" alt=""></button><span class="related-name">${html(info.name)}</span>${step || status}</div>`;
}

// Markup of both groups, or a short message when the card has no relations.
export function relatedMarkup(groups, opts) {
  // One group: a heading with its count and the card tiles.
  const section = (title, ids) =>
    `<h4>${title} <span class="related-total">${ids.length}</span></h4>${ids.length ? `<div class="related-grid">${ids.map(id => tile(id, opts)).join('')}</div>` : '<p class="muted">None</p>'}`;
  if (!relatedCount(groups))
    return '<p class="related-empty muted">No other card names this card, and its text names no other card.</p>';
  return `${section('Mentions this card', groups.mentionsThis)}${section('Mentioned by this card', groups.mentionedByThis)}`;
}

// Fills the panel and keeps it in step with the deck. opts: {cards, archetypes, card, image, inspect, deck():{run,editable,toggle}|null}
// Click handling is bound once per panel (data-related-bound). Buttons: data-related-inspect opens the card, data-related-add and
// data-related-remove put a spare copy into or take the last copy out of the deck through deck.toggle(poolIndex).
export function mountRelated(panel, id, opts) {
  const index = relatedIndex(opts.cards, opts.archetypes),
    groups = relatedCards(index, id);
  // Redraws the panel, keeping its scroll position (deck changes call it through panel.relatedState).
  const draw = () => {
    if (!panel.isConnected) return;
    const scroll = panel.scrollTop;
    panel.innerHTML = relatedMarkup(groups, { card: opts.card, image: opts.image, deck: opts.deck() });
    panel.scrollTop = scroll;
  };
  panel.relatedState = { opts, draw };
  draw();
  if (panel.dataset.relatedBound) return;
  panel.dataset.relatedBound = '1';
  panel.addEventListener('click', async event => {
    const { opts, draw } = panel.relatedState;
    const button = event.target.closest('[data-related-inspect],[data-related-add],[data-related-remove]');
    if (!button || !panel.contains(button)) return;
    event.stopPropagation();
    event.preventDefault();
    if (button.dataset.relatedInspect) {
      opts.inspect(Number(button.dataset.relatedInspect));
      return;
    }
    const deck = opts.deck();
    if (!deck?.editable || button.disabled) return;
    const copies = counts(deck.run, opts.card, Number(button.dataset.relatedAdd || button.dataset.relatedRemove));
    if (!copies) return;
    const pick = button.dataset.relatedAdd ? copies.spare[0] : copies.inDeck[copies.inDeck.length - 1];
    if (pick === undefined) return;
    button.disabled = true;
    try {
      await deck.toggle(pick);
    } catch (error) {
      opts.error?.(error);
    }
    draw();
  });
}
