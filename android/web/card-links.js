// Imported by mobile.js. Builds the HTML for linked effect text (cardTextHtml) and for the pack summary (packSummaryHtml);
// the click handling for a.card-link (data-card-link / data-pack-term) lives in mobile.js.
// Clickable card text (user's idea, 2026-11-16). In the inspection window, the effect text's monster Types, Attributes,
// "Level N" and quoted names become links while a deck editor or the Collection is behind the window. A tap closes the
// window and sets that screen's search (card-search.js) to the link. Links only get a dotted underline: keyword
// highlights in card text were turned down on 2026-11-03.
// i18n.js translates whole text nodes and links split them, so the text is translated here and marked data-no-i18n.
// Terms are matched in the shown language; the search always gets the English value it filters by.
import { t, currentLanguage } from './i18n.js';
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Escapes a string for use inside a RegExp.
const reEsc = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ATTRIBUTES = ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK', 'DIVINE'];
// Quote pairs used by the 9 languages' card texts.
const QUOTES = [
  ['"', '"'],
  ['“', '”'],
  ['„', '“'],
  ['«', '»'],
  ['「', '」'],
  ['『', '』']
];
let cache = null;

// Builds (and caches per language and content) one big regex over quoted names, "Level N" and the Type/Attribute words,
// plus the maps from shown words back to the English values the search filters by. The regex groups are: 1 = a quoted
// name (with one inner group per quote style), then the Level number, then the Type/Attribute word, which is why
// cardTextHtml reads match[2 + quotes] and match[3 + quotes].
function build(content) {
  const lang = currentLanguage();
  if (cache?.lang === lang && cache.content === content) return cache;
  const races = [...new Set(content.cards.filter(card => card.data?.type & 1 && card.race).map(card => card.race))];
  const terms = new Map();
  for (const race of races) terms.set(t(race), ['race', race]);
  for (const attribute of ATTRIBUTES) terms.set(t(attribute), ['attribute', attribute]);
  // Quoted names map back to the English card or archetype name the search reads.
  const names = new Map();
  for (const card of content.cards) names.set(t(card.name), card.name);
  for (const archetype of content.archetypes || [])
    if (!names.has(t(archetype.name))) names.set(t(archetype.name), archetype.name);
  // Chinese, Japanese and Korean words run together, so those languages match without word edges.
  const cjk = ['ja', 'ko', 'zh', 'zh-tw'].includes(lang),
    before = cjk ? '' : '(?<![\\p{L}\\p{N}-])',
    after = cjk ? '' : '(?![\\p{L}\\p{N}])';
  const words = [...terms.keys()]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(reEsc)
    .join('|');
  const quoted = QUOTES.map(
    ([open, close]) => `${reEsc(open)}\\s?([^${reEsc(close)}${reEsc(open)}\\n]{2,60}?)\\s?${reEsc(close)}`
  ).join('|');
  const re = new RegExp(
    `(${quoted})|${before}${reEsc(t('Level'))}\\s?(\\d{1,2})${after}|${before}(${words})${after}`,
    'gu'
  );
  return (cache = { lang, content, terms, names, re, quotes: QUOTES.length });
}

// Effect text as HTML: translated, escaped, with links. `linked` false gives the plain translated text.
export function cardTextHtml(text, content, linked) {
  const shown = t(text);
  if (!linked || !content?.cards) return esc(shown);
  const { terms, names, re, quotes } = build(content);
  let out = '',
    last = 0;
  for (const match of shown.matchAll(re)) {
    let kind,
      value,
      label = match[0];
    if (match[1] !== undefined) {
      const name = match.slice(2, 2 + quotes).find(group => group !== undefined);
      kind = 'name';
      value = names.get(name) ?? name;
    } else if (match[2 + quotes] !== undefined) {
      kind = 'level';
      value = match[2 + quotes];
    } else {
      [kind, value] = terms.get(match[3 + quotes]) || [];
      if (!kind) continue;
    }
    out +=
      esc(shown.slice(last, match.index)) +
      `<a href="#" class="card-link" data-card-link="${kind}" data-value="${esc(value)}">${esc(label)}</a>`;
    last = match.index + label.length;
  }
  return out + esc(shown.slice(last));
}

// The search a link sets: only that filter, replacing any other.
export const linkSearch = ({ cardLink, value }) => ({
  effects: [],
  ...(cardLink === 'name' ? { q: value } : { [cardLink]: value })
});

// Pack details window (CITYDRIVER on Discord, 2026-11-19): the summary (experience-ui.js packSummary, from
// pack-summary.js parts) with each Type, Attribute, archetype and Support theme a link. A link carries the English
// term in data-value, so the pack filter works in every language. Translated here as one run per piece, built the way
// tools/i18n/add_nov18_pack_summary_terms.mjs composes the whole sentence; mark the host data-no-i18n.
// `base` is a Millennium Puzzle pack's own sentence (pack-inspection.js), shown before its archetype list.
export function packSummaryHtml(parts, base = '') {
  if (!parts) return '';
  const cjk = ['ja', 'zh', 'zh-tw'].includes(currentLanguage()),
    sep = cjk ? '、' : ', ',
    end = cjk ? '。' : '. ';
  // A translated label followed by a space (a CJK label ending in a full-width colon needs none).
  const label = english => {
      const text = t(english);
      return esc(text.endsWith('：') ? text : text + ' ');
    },
    tip = esc(t('Show only these cards from this pack'));
  // One filter link: data-pack-term names the filter (race, attribute, series ...), data-value the English term.
  const link = (kind, value) =>
    `<a href="#" role="button" class="card-link pack-term" data-pack-term="${kind}" data-value="${esc(value)}" title="${tip}" aria-pressed="false">${esc(t(value))}</a>`;
  const list = (kind, values) => values.map(value => link(kind, value)).join(sep);
  if (base)
    return `<span>${esc(t(base))}</span>${parts.series.length ? ` ${label('Archetypes:')}${list('series', parts.series)}` : ''}`;
  let out = '';
  if (parts.attributes.length) {
    // One whole sentence ("Attributes: LIGHT, DARK."), its Attribute words then turned into links.
    let sentence = esc(t(`Attributes: ${parts.attributes.join(', ')}.`));
    let from = 0;
    for (const attribute of parts.attributes) {
      const word = esc(t(attribute)),
        at = sentence.indexOf(word, from);
      if (at < 0) continue;
      const html = link('attribute', attribute);
      sentence = sentence.slice(0, at) + html + sentence.slice(at + word.length);
      from = at + html.length;
    }
    out += sentence + (cjk ? '' : ' ');
  }
  if (parts.types.length) out += label('Main monster types:') + list('race', parts.types) + end;
  if (parts.series.length) out += label('Archetypes:') + list('series', parts.series) + end;
  out +=
    label('Support:') +
    (parts.themes.length ? list('theme', parts.themes) : esc(t('mixed monsters, Spells and Traps')));
  out += translateWith('. {0} different cards. Click to inspect.', parts.count);
  // The rest of the pack's Types, each a filter link too (CITYDRIVER, 2026-11-26).
  if (parts.otherTypes?.length)
    out += `<br><span class="pack-other-types">${label('Other monster types:')}${list('race', parts.otherTypes)}</span>`;
  return out;
}

// A "{0}" pattern translated through i18n.js, then filled with HTML (already escaped) or a number.
// Each slot travels as a word no dictionary holds, so the pattern still matches and the slot comes back unchanged.
export function translateWith(en, ...values) {
  const slot = index => `Xpackslot${index}x`;
  let html = esc(t(en.replace(/\{(\d+)\}/g, (_, index) => slot(index))));
  values.forEach((value, index) => {
    html = html.split(slot(index)).join(String(value));
  });
  return html;
}
