// Character settings (itch.io request, user 2026-11-18): each character keeps a list of saved card marks (★ 1, ✕ -1)
// that every new run of that character starts with, and a switch that also saves marks set during a run.
// Opened from the gear on the character select portrait, and from the Character tab of Settings during a duel.
// The data lives in settings.json (storage.character_settings). Since 2026-11-21 (magna98) each character also keeps its own
// favourite packs (row.packs), which replaced the one device-wide settings.favoritePacks list.
import { MARKS } from './card-marks.js';
import { markAllMarkup } from './mark-all.js';
import { cardMatchesQuery } from './i18n.js';

// HTML escaping for the markup built below.
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// Most favourite packs a character keeps; the oldest go first.
const MAX_FAVOURITE_PACKS = 300;
// Cards per page in the card marks editor.
export const PAGE = 48;

// One duelist's saved settings, always in full shape: {marks: {cardId: 1|-1}, keepRunMarks, packs: [pack ids]}.
// `index` is the character's index; rows live in settings.characterSettings keyed by String(index).
export function characterSettings(settings, index) {
  const row = settings?.characterSettings?.[String(index)];
  return {
    marks: { ...(row?.marks || {}) },
    keepRunMarks: !!row?.keepRunMarks,
    packs: Array.isArray(row?.packs) ? row.packs.filter(id => typeof id === 'string') : []
  };
}
// Writes a row back, dropping it (and empty packs) when it holds nothing, so settings.json stays small.
function store(settings, index, row) {
  const all = { ...(settings.characterSettings || {}) };
  if (!row.packs?.length) delete row.packs;
  if (Object.keys(row.marks).length || row.keepRunMarks || row.packs) all[String(index)] = row;
  else delete all[String(index)];
  settings.characterSettings = all;
}
// mark 1 (yes) or -1 (no) saves it; 0 removes it.
export function setSavedMark(settings, index, id, mark) {
  const row = characterSettings(settings, index);
  if (mark) row.marks[String(id)] = mark;
  else delete row.marks[String(id)];
  store(settings, index, row);
}
// The 'Save marks from runs' switch.
export function setKeepRunMarks(settings, index, on) {
  const row = characterSettings(settings, index);
  row.keepRunMarks = !!on;
  store(settings, index, row);
}
// Removes every saved mark of this character.
export function clearSavedMarks(settings, index) {
  const row = characterSettings(settings, index);
  row.marks = {};
  store(settings, index, row);
}
// 1, -1 or 0.
export const savedMark = (settings, index, id) => Number(characterSettings(settings, index).marks[String(id)] || 0);

// Favourite packs per character (magna98, user 2026-11-21).
// This character's favourite pack ids, oldest first (capped at 300 by setPackFavourite).
export const packsFor = (settings, index) => characterSettings(settings, index).packs;
// Adds or removes a favourite pack.
export function setPackFavourite(settings, index, id, on) {
  const row = characterSettings(settings, index),
    has = row.packs.includes(id);
  if (on && !has) row.packs = [...row.packs, id].slice(-MAX_FAVOURITE_PACKS);
  else if (!on && has) row.packs = row.packs.filter(packId => packId !== id);
  else return;
  store(settings, index, row);
}
// Clears one character's favourite packs at once (Discord 2026-12-06, MAGIKYLE; the user: "Good point will do").
export function clearPackFavourites(settings, index) {
  const row = characterSettings(settings, index);
  row.packs = [];
  store(settings, index, row);
}
// Every pack any character has starred (Collection shows a star for these).
export function allFavouritePacks(settings) {
  const out = new Set();
  for (const row of Object.values(settings?.characterSettings || {}))
    for (const id of Array.isArray(row?.packs) ? row.packs : []) if (typeof id === 'string') out.add(id);
  return [...out];
}
// Which of the given characters starred pack `id`.
export const favouriteCharacters = (settings, id, characters) =>
  characters.filter(character => packsFor(settings, character).includes(id));
// Once: the old device-wide stars become every playable character's favourites. Returns true when settings changed.
export function migrateFavouritePacks(settings, characters) {
  const old = Array.isArray(settings?.favoritePacks) ? settings.favoritePacks.filter(id => typeof id === 'string') : [];
  if (!old.length || !characters?.length) return false;
  for (const character of characters) for (const id of old) setPackFavourite(settings, character, id, true);
  settings.favoritePacks = [];
  return true;
}

// The pane shown in the character's settings window and in the duel's Character tab.
// trackTitle (2026-11-27): the name of this duelist's chosen track (settings.characterMusic), shown on its music row.
export function characterPane(settings, index, name, packName = id => id, trackTitle = id => id) {
  const { marks, keepRunMarks, packs } = characterSettings(settings, index),
    values = Object.values(marks);
  const yes = values.filter(mark => mark === 1).length,
    no = values.filter(mark => mark === -1).length;
  return `<div class="character-settings" data-char-index="${index}"><h3>${esc(name)}</h3>
<label class="set-row"><span class="set-text"><b>Save marks from runs</b><small>★ and ✕ you set during a run are also saved for this character's next runs.</small></span><input type="checkbox" class="switch" data-char-keep-marks="${index}" ${keepRunMarks ? 'checked' : ''}></label>
<div class="set-row char-marks-row"><span class="set-text"><b>Saved card marks</b><small>Every new run with this character starts with these marks. You can still change them during the run.</small><small class="char-marks-count"><span class="char-mark-sample yes">★</span> ${yes} <span class="char-mark-sample no">✕</span> ${no}</small></span><span class="char-marks-actions"><button type="button" data-do="char-marks-edit" data-char-index="${index}">Edit card marks</button>${yes || no ? `<button type="button" data-do="char-marks-clear" data-char-index="${index}">Clear</button>` : ''}</span></div>
<div class="set-row char-music-row"><span class="set-text"><b>Your music</b><small>One track that plays in every duel with this duelist, except boss duels.</small><small class="char-music-now">${settings?.characterMusic?.[String(index)] ? esc(trackTitle(settings.characterMusic[String(index)])) : 'None'}</small></span><button type="button" data-do="character-music" data-char-index="${index}">Choose track</button></div>
<div class="set-row char-packs-row"><span class="set-text"><b>Favourite packs</b><small>Packs starred for this character go first on its shop shelf. Star them in the shop or in Collection.</small></span>${packs.length ? `<span class="char-marks-actions char-packs-actions"><span class="char-fav-packs">${packs.map(id => `<img class="char-fav-pack" loading="lazy" src="assets/packs/${esc(id)}.jpg" alt="${esc(packName(id))}" title="${esc(packName(id))}">`).join('')}</span><button type="button" data-do="char-packs-clear" data-char-index="${index}">Clear</button></span>` : '<small class="muted">None yet.</small>'}</div></div>`;
}

// The card marks editor: every card in the game, searchable, filtered by mark, a page at a time.
export function editorCards(cards, settings, index, { query = '', filter = 'all' } = {}) {
  const search = query.trim().toLowerCase(),
    marks = characterSettings(settings, index).marks;
  return cards.filter(card => {
    const mark = Number(marks[String(card.id)] || 0);
    if ((filter === 'yes' && mark !== 1) || (filter === 'no' && mark !== -1) || (filter === 'marked' && !mark))
      return false;
    return !search || cardMatchesQuery(card, search);
  });
}
// One page of the editor: returns {page (clamped), pages, html}; `image(id)` gives a card picture URL.
export function editorGrid(list, settings, index, page, image) {
  const pages = Math.max(1, Math.ceil(list.length / PAGE)),
    pageIndex = Math.min(Math.max(0, page), pages - 1);
  const tiles = list
    .slice(pageIndex * PAGE, pageIndex * PAGE + PAGE)
    .map(card => {
      const mark = savedMark(settings, index, card.id),
        [markClass, symbol, label] = MARKS[mark];
      return `<button type="button" class="char-mark-tile ${mark === -1 ? 'marked-no' : ''}" data-char-mark="${card.id}" aria-label="${esc(card.name)}: ${label}" title="${esc(card.name)}"><img loading="lazy" src="${image(card.id)}" alt=""><i class="card-mark ${markClass}" aria-hidden="true">${symbol}</i><span>${esc(card.name)}</span></button>`;
    })
    .join('');
  return {
    page: pageIndex,
    pages,
    html: `<div class="char-marks-grid">${tiles || '<p class="muted">No cards match.</p>'}</div><div class="char-marks-pager"><button type="button" data-do="char-marks-page" data-step="-1" ${pageIndex ? '' : 'disabled'} aria-label="Previous page">‹</button><span>${pageIndex + 1} / ${pages} · ${list.length.toLocaleString()} cards</span><button type="button" data-do="char-marks-page" data-step="1" ${pageIndex < pages - 1 ? '' : 'disabled'} aria-label="Next page">›</button></div>`
  };
}
// Card source (user, 2026-11-18): the whole collection or one pack, the character's starting packs listed first.
// character: {starting_packs, pack, alternate:{starting_packs}}; packs: [{id,name,common,rare}].
export function packSources(character, packs) {
  const byId = new Map(packs.map(pack => [pack.id, pack]));
  const start = [
    ...new Set(
      [...(character?.starting_packs || []), ...(character?.alternate?.starting_packs || []), character?.pack].filter(
        id => byId.has(id)
      )
    )
  ];
  const rest = packs.filter(pack => !start.includes(pack.id)).sort((a, b) => a.name.localeCompare(b.name));
  return { start: start.map(id => byId.get(id)), rest };
}
// The cards of one pack, by name; ids the card list does not know are skipped.
export function packCards(pack, cardsById) {
  return [...new Set([...(pack?.rare || []), ...(pack?.common || [])])]
    .map(id => cardsById.get(Number(id)))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}
// The editor shell: source pack select, search box, mark filter and the Back button. The body is filled by the caller.
export function editorMarkup(
  index,
  { query = '', filter = 'all', source = 'all' } = {},
  sources = { start: [], rest: [] }
) {
  const option = (value, label) => `<option value="${value}" ${filter === value ? 'selected' : ''}>${label}</option>`;
  const packOption = pack =>
    `<option value="${esc(pack.id)}" ${source === pack.id ? 'selected' : ''}>${esc(pack.name)}</option>`;
  const from = `<select data-char-marks-source aria-label="Cards from"><option value="all" ${source === 'all' ? 'selected' : ''}>Entire collection</option>${sources.start.length ? `<optgroup label="Starting packs">${sources.start.map(packOption).join('')}</optgroup>` : ''}${sources.rest.length ? `<optgroup label="Packs">${sources.rest.map(packOption).join('')}</optgroup>` : ''}</select>`;
  return `<div class="char-marks-editor" data-char-index="${index}"><p class="muted">Tap a card to cycle ☆ → ★ → ✕.</p><div class="char-marks-tools">${from}<input type="search" data-char-marks-search value="${esc(query)}" placeholder="Search cards" aria-label="Search cards"><select data-char-marks-filter aria-label="Show">${option('all', 'All cards')}${option('marked', 'Marked')}${option('yes', '★ only')}${option('no', '✕ only')}</select>${markAllMarkup()}</div><div class="char-marks-body"></div><div class="char-marks-back"><button type="button" data-do="char-marks-back" data-char-index="${index}">Back</button></div></div>`;
}
