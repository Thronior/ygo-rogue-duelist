// The Duel log window: turns the engine's text log into tappable rows. A row whose text names cards shows their
// thumbnails and opens those cards. Imported by mobile.js (the "Duel log" dialog) and tested by test_effect_options.mjs.
// Classes used by mobile.css: duel-log, log-turn, log-action, log-event, log-you, log-opponent, log-thumbs, log-text.
// Resolve only card names already present in the player-visible log text.
// Never consult hidden engine zones to enrich an entry.
// Per card list: the name->id map and the name regex, built once because logs are re-read on every open.
const indexes = new WeakMap();
const MAX_THUMBS = 3;
// Escapes regex characters so a card name can be matched literally.
const escapePattern = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// Ids of the cards whose names appear in one log line. Names match only as whole words (letters/digits around them
// do not count) and the longest name wins, so "Dark Magician Girl" is not read as "Dark Magician".
export function logCards(text, cards) {
  let index = indexes.get(cards);
  if (!index) {
    const names = new Map();
    for (const card of cards) if (card.name && !names.has(card.name)) names.set(card.name, card.id);
    index = {
      names,
      pattern: new RegExp(
        '(^|[^\\p{L}\\p{N}])(' +
          [...names.keys()]
            .sort((a, b) => b.length - a.length)
            .map(escapePattern)
            .join('|') +
          ')(?=$|[^\\p{L}\\p{N}])',
        'gu'
      )
    };
    indexes.set(cards, index);
  }
  index.pattern.lastIndex = 0;
  return [...new Set([...String(text).matchAll(index.pattern)].map(match => index.names.get(match[2])))];
}
// CSS class for who acted, from the line's first word ("You ..." or "Opponent ...").
const side = text => (/^You\b/.test(text) ? ' log-you' : /^Opponent\b/.test(text) ? ' log-opponent' : '');
// Up to three card pictures for a log row.
const thumbs = (ids, image) =>
  `<span class="log-thumbs">${ids
    .slice(0, MAX_THUMBS)
    .map(id => `<img src="${image(id)}" alt="" loading="lazy" decoding="async">`)
    .join('')}</span>`;
// HTML of the whole log. Lines like "Turn 3 · ..." become headings. `image(id)` gives a card picture URL, or null for
// no thumbnails. Rows with cards are buttons (data-do="log-action", data-cards="id,id") handled in mobile.js.
export function duelLogMarkup(logs, cards, image = null) {
  return `<div class="duel-log"><p class="log-help">Tap a highlighted action to read the cards involved.</p>${
    logs
      .map(text => {
        if (/^Turn \d+ · /.test(text)) return `<h4 class="log-turn">${esc(text)}</h4>`;
        const ids = logCards(text, cards);
        return ids.length
          ? `<button class="log-action${side(text)}" data-do="log-action" data-cards="${ids.join(',')}">${image ? thumbs(ids, image) : ''}<span class="log-text">${esc(text)}</span><small>›</small></button>`
          : `<p class="log-event${side(text)}">${esc(text)}</p>`;
      })
      .join('') || '<p>No actions yet.</p>'
  }</div>`;
}
