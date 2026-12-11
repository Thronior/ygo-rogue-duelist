// Used by mobile.js (the relic-choice windows), plus draft-ui.js, tag-ui.js and sandbox-setup.js through the
// shared markup helpers.
// Prompts for relics that ask for a choice when acquired: Relic Picker, Card Picker, Name Changer and the weighted relics.
// The run holds the pending choice (choice_relics.py); these only draw it. Lists stay short so typing stays smooth.
import { safe } from './experience-ui.js';
import { fusionHint } from './relic-inspect.js';
import { cardMatchesQuery, localCardText, foldSearch } from './i18n.js';
// Randomized cards (Random Pack) are not real cards: the Card Picker never offers them (Discord, 2026-11-17).
import { isRandomId } from './collector-rules.js';

// Card id 190000050 (Ancient Treasure), never offered by the Card Picker. RESULTS is how many cards the picker lists.
const ANCIENT_TREASURE = 190000050,
  RESULTS = 60;
// The Card Picker's current search text, type filter and selected card id (state kept between redraws).
export const cardPick = { q: '', type: 'all', selected: null };
export const namePick = { q: '', selected: null };

// Set It Up (shadow relic) and Lucky Loot (fused), 2026-12-09: a card to pick, as relics_dec9b.pending_choice works it out.
export function pendingCardChoice(r) {
  if (!r || r.challenge_level === -1) return null;
  const chosen = r.set_it_up_cards || [],
    left = (r.artifacts || []).filter(x => x === 'cursed_set_it_up').length - chosen.length;
  if (left > 0) {
    const deck = [
      ...new Set((r.selected || []).map(i => r.pool?.[i]).filter(id => id != null && !chosen.includes(id)))
    ];
    if (deck.length) return { kind: 'set_it_up', cards: deck, left };
  }
  const loot = r.lucky_loot;
  if (loot?.left > 0 && loot.cards?.length) return { kind: 'lucky_loot', cards: loot.cards, left: loot.left };
  return null;
}
// True while the run still owes the player a choice: a relic offer, Card Picks, Name Changer picks or weight picks.
export function pendingRelicChoice(r) {
  return (
    !!r &&
    r.challenge_level !== -1 &&
    (!!r.relic_offer?.options?.length ||
      (r.card_picks || 0) > 0 ||
      (r.name_change_picks || 0) > 0 ||
      (r.weight_picks?.length || 0) > 0)
  );
}

// The face buttons for a weighted coin (Heads 1 / Tails 0) or a weighted die (1-6); data-face carries the value.
export function weightPickMarkup(key, btn) {
  const faces =
    key === 'weighted_coins'
      ? [
          ['Heads', 1],
          ['Tails', 0]
        ]
      : [1, 2, 3, 4, 5, 6].map(n => [n, n]);
  return `<div class="weight-pick"><p>${key === 'weighted_coins' ? 'Choose the face your coins will favour.' : 'Choose the number your dice will favour.'}</p><div class="weight-pick-options">${faces.map(([label, face]) => btn(label, 'weight-pick', `data-face="${face}"`)).join('')}</div></div>`;
}

// The Relic Picker window: offer.options are relic keys, offer.rerolls_left the rerolls remaining.
export function relicOfferMarkup(content, offer, { relicImage, relicArtwork, btn }) {
  return `<div class="relic-offer"><p>Choose 1 relic to keep for this run.</p><div class="relic-offer-options">${offer.options
    .map(key => {
      const [name, price, text] = content.artifacts[key];
      return `<article><h3>${safe(name)}</h3>${relicArtwork(relicImage(content.artifactInfo[key].art))}<p>${safe(text)}</p>${fusionHint(content, key)}<small>Shop price ${price}</small>${btn('Choose relic', 'relic-pick', `data-relic="${safe(key)}"`, 'primary')}</article>`;
    })
    .join(
      ''
    )}</div><footer>${btn('Reroll · Rerolls: ' + offer.rerolls_left, 'relic-pick-reroll', offer.rerolls_left ? '' : 'disabled')}</footer></div>`;
}

const TYPES = [
  ['all', 'All'],
  ['monster', 'Monsters'],
  ['spell', 'Spells'],
  ['trap', 'Traps']
];
// Card Picker type filter from card type bits: 1 is monster, 2 is spell, anything else is trap.
const typeOf = c => (c.data.type & 1 ? 'monster' : c.data.type & 2 ? 'spell' : 'trap');
// The Card Picker window: search box and type filter around the result grid from cardPickResults.
export function cardPickMarkup(btn) {
  return `<div class="name-pick card-pick"><p>Choose any card in the game to add to your card pool.</p><div class="pick-tools"><input id="card-pick-search" type="search" placeholder="Search card name or text" autocomplete="off" value="${safe(cardPick.q)}"><div class="pick-chips" role="group" aria-label="Card type">${TYPES.map(([id, label]) => `<button type="button" class="${cardPick.type === id ? 'active' : ''}" data-do="card-pick-type" data-type="${id}">${label}</button>`).join('')}</div></div><div class="card-pick-results"></div><div class="pick-confirm">${btn('Choose a card', 'card-pick-confirm', 'disabled', 'primary')}</div></div>`;
}
// At most RESULTS cards, filtered by type and search text; the selected card is highlighted via cardButton.
export function cardPickResults(content, { cardButton }) {
  const words = cardPick.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = content.cards.filter(
    c =>
      c.id !== ANCIENT_TREASURE &&
      !isRandomId(c.id) &&
      (cardPick.type === 'all' || typeOf(c) === cardPick.type) &&
      (!words.length || cardMatchesQuery(c, cardPick.q))
  );
  // Name matches first, then alphabetical.
  // Names in the player's language count too (Teq, Discord 2026-11-27: German names found nothing).
  const q = foldSearch(cardPick.q),
    named = c => foldSearch(c.name).includes(q) || foldSearch(localCardText(c)?.name || '').includes(q);
  list.sort((a, b) => named(b) - named(a) || a.name.localeCompare(b.name));
  const shown = list.slice(0, RESULTS);
  return `${shown.length ? `<div class="cardgrid">${shown.map(c => cardButton(c.id, `data-do="card-pick-select" data-code="${c.id}"`, c.id === cardPick.selected)).join('')}</div>` : '<p class="pick-empty">No card matches.</p>'}${list.length > RESULTS ? `<p class="pick-more">Showing ${RESULTS} of ${list.length}. Type to narrow the list.</p>` : ''}`;
}

// The Name Changer window: archetype search around the list from namePickResults.
export function namePickMarkup(btn) {
  return `<div class="name-pick"><p>Choose an archetype. Your monsters are also treated as it for the rest of the run.</p><div class="pick-tools"><input id="name-pick-search" type="search" placeholder="Search archetypes" autocomplete="off" value="${safe(namePick.q)}"></div><div class="name-pick-results"></div><div class="pick-confirm">${btn('Choose an archetype', 'name-pick-confirm', 'disabled', 'primary')}</div></div>`;
}
// Archetypes by setcode (the number the engine knows an archetype by).
export function namePickResults(content) {
  // Only archetypes something in the game checks for (data/archetypes.json name_changer, tools/generate_archetypes.py;
  // Voidmaster94 on itch, user 2026-12-07).
  const q = namePick.q.toLowerCase(),
    list = (content.archetypes || []).filter(a => a.name_changer !== false && (!q || a.name.toLowerCase().includes(q)));
  return list.length
    ? `<div class="name-pick-list">${list.map(a => `<button type="button" class="${a.setcode === namePick.selected ? 'selected' : ''}" data-do="name-pick-select" data-setcode="${a.setcode}"><b>${safe(a.name)}</b><small>${a.monsters} monsters</small></button>`).join('')}</div>`
    : '<p class="pick-empty">No archetype matches.</p>';
}
