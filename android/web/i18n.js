// Imported by mobile.js, mod-loader.js, run-card.js, patch-notes.js, card-search.js and many other screens, and by the tools under tools/i18n.
// It has no static imports, so tests can load it on its own.
// Interface languages (2026-11-08). The game is written in English; another language is applied where text meets the
// screen: a MutationObserver rewrites text nodes and title/aria-label/placeholder attributes from a dictionary, so game
// logic keeps comparing English names and no template has to change. Card names and texts come from the official
// database of that language (data/i18n/cards), everything else from data/i18n/ui/<lang>.json (tools/i18n/README.md).
// English installs no observer and costs nothing.
// [code, name shown in the language menu, BCP 47 locale]. Mods may append entries (addLanguage).
export const LANGUAGES = [
  ['en', 'English', 'en-US'],
  ['de', 'Deutsch', 'de-DE'],
  ['es', 'Español', 'es-ES'],
  ['fr', 'Français', 'fr-FR'],
  ['it', 'Italiano', 'it-IT'],
  ['pt', 'Português', 'pt-BR'],
  ['ja', '日本語', 'ja-JP'],
  ['ko', '한국어', 'ko-KR'],
  ['zh', '简体中文', 'zh-CN'],
  ['zh-tw', '繁體中文', 'zh-TW'],
  ['ar', 'العربية', 'ar']
];
// KEY: localStorage key holding the chosen language code (save data, keep the name). codes: every known code.
const KEY = 'ygo-language',
  codes = new Set(LANGUAGES.map(l => l[0]));
// Languages a mod adds (user 2026-12-07; mod-loader.js, i18n/<code>.json with "language": {"name", "locale", "flag"}).
// They have no official card database: cards stay English unless the mod translates them. Their flag is the mod's
// picture or a badge with the code.
const BUILT_IN = new Set(codes),
  modFlags = new Map();
// Registers a language from a mod. Returns false for a bad code or one that already exists.
export function addLanguage(code, name, locale, flag) {
  code = String(code || '').toLowerCase();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code) || codes.has(code)) return false;
  LANGUAGES.push([code, String(name || code.toUpperCase()), String(locale || code)]);
  codes.add(code);
  if (flag) modFlags.set(code, flag);
  return true;
}
// True for a language a mod added (not one of the built-in ten).
export const isModLanguage = code => codes.has(code) && !BUILT_IN.has(code);
// The language the player picked earlier, or null.
export function savedLanguage() {
  try {
    const v = localStorage.getItem(KEY);
    return codes.has(v) ? v : null;
  } catch {
    return null;
  }
}
// The browser's preferred languages pick the default. Traditional Chinese (zh-Hant, Taiwan, Hong Kong, Macau) gets
// zh-tw (冷到零度 C's translation, Discord 2026-12-11); every other Chinese variant Simplified Chinese.
export function browserLanguage() {
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language || 'en']) {
    const full = String(tag).toLowerCase().replace(/_/g, '-');
    if (/^zh-(hant|tw|hk|mo)\b/.test(full)) return 'zh-tw';
    const code = full.split('-')[0];
    if (codes.has(code)) return code;
  }
  return 'en';
}
// Module state. lang/locale: the active language. ui: exact English text -> translation. patterns: the "{0}" entries.
// cards: this language's official card names and texts, by card id. cardMaps: English card text -> translation (see buildCardMaps).
// memo: cache of lookups. observer: the MutationObserver. content: game content. cleanText: gives a card's displayed English text.
let lang = 'en',
  locale = 'en-US',
  ui = new Map(),
  patterns = [],
  cards = null,
  cardMaps = null,
  memo = new Map(),
  observer = null,
  content = null,
  cleanText = s => s;
// The active language code ('en', 'de', 'zh-tw' ...).
export const currentLanguage = () => lang;
let arabicStylesheet = null;
// Sets <html lang> from LANGUAGES and adds arabic.css the first time Arabic is chosen (disabled in other languages).
function setDocumentLanguage(code) {
  document.documentElement.lang = LANGUAGES.find(l => l[0] === code)[2];
  // The layout stays left-to-right in every language, including Arabic; arabic.css turns the text itself RTL.
  document.documentElement.dir = 'ltr';
  if (
    code === 'ar' &&
    !arabicStylesheet &&
    typeof document.createElement === 'function' &&
    document.head?.appendChild
  ) {
    arabicStylesheet = document.createElement('link');
    arabicStylesheet.rel = 'stylesheet';
    arabicStylesheet.href = 'arabic.css';
    arabicStylesheet.id = 'i18n-arabic-stylesheet';
    document.head.appendChild(arabicStylesheet);
  }
  if (arabicStylesheet) arabicStylesheet.disabled = code !== 'ar';
}
// Original Japanese duelist names (character-names.js): checked before the dictionary while the setting is on. In
// English the observer then runs for them alone; with the setting off English still installs nothing.
let japanese = false,
  names = new Map(),
  namesFor = () => new Map();
// The translator only runs for a non-English language, or while Japanese duelist names are on.
const active = () => lang !== 'en' || names.size > 0;
// `table(lang)` (character-names.js japaneseNames) is passed in so this module keeps no imports.
// on: show the original Japanese duelist names; `table(lang)` returns the English -> name map.
export function setJapaneseNames(on, table = namesFor) {
  japanese = !!on;
  namesFor = table;
  names = japanese ? namesFor(lang) : new Map();
  memo.clear();
  observe();
}
// The BCP 47 locale of the language (en-US for English), for dates drawn on canvas (run card).
export const currentLocale = () => locale;
// Text runs are compared with whitespace collapsed.
const norm = s => String(s).replace(/\s+/g, ' ').trim();
const LETTER = /[A-Za-z]/;

// Patterns ("Select {0}") match whole text runs; captured values are translated too (card names, labels).
// Turns a "{0}" entry of the dictionary into a regular expression. `anchor` is the longest literal word (a cheap
// check before running the regex), `weight` the literal length, so more specific patterns are tried first.
function compile(en, local) {
  const parts = en.split(/(\{\d+\})/),
    order = [];
  let source = '^';
  for (const p of parts) {
    const m = /^\{(\d+)\}$/.exec(p);
    if (m) {
      order.push(+m[1]);
      source += '(.*?)';
    } else source += p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  const literal = parts.filter(p => !/^\{\d+\}$/.test(p)).join('');
  return {
    re: new RegExp(source + '$'),
    order,
    local,
    anchor: literal.split(/\{\d+\}| /).sort((a, b) => b.length - a.length)[0] || '',
    weight: literal.length
  };
}
// Direct dictionary hit: Japanese names, then the ui dictionary, then card names/texts; undefined when there is none.
function exact(s) {
  const n = names.get(s);
  if (n !== undefined) return n;
  const v = ui.get(s);
  if (v !== undefined) return v;
  if (cardMaps) {
    const c = cardMaps.get(s);
    if (c !== undefined) return c;
  }
  return undefined;
}
// Randomized cards' effect texts are never translated piece by piece by the dictionary (Discord 2026-11-22, German:
// "…declares an attack: Eig. opponent shuffles…": the "Name: text" fallback and the "Your {0}" pattern translated one
// word of an English effect). random-cards.js registers each text and each of its lines. They are translated as a whole
// (a real card's own text) or clause by clause from the randomized-card table (random-text.js, 2026-11-29), where a
// sentence the table cannot fully translate stays English. The table (i18n/random/<lang>.json) loads only once a
// randomized card is registered, so runs without them never fetch it.
const keptEnglish = new Set(),
  keptLines = new Map(); // keptLines: a text with line breaks, as the screen reads it -> as written
let randomTable = null,
  randomLoading = null,
  translateRandom = null;
const randomListeners = new Set();
// Registers a randomized card's text (and each of its lines) so it is translated as a whole, never word by word.
export function keepEnglish(text) {
  const s = String(text ?? '');
  if (!s) return;
  // a lookup made before the text was registered (the dictionary's partial guess) must not be reused
  keptEnglish.add(norm(s));
  memo.delete(norm(s));
  if (/\n/.test(s.trim())) keptLines.set(norm(s), s);
  for (const line of s.split(/\r?\n/))
    if (LETTER.test(line)) {
      keptEnglish.add(norm(line));
      memo.delete(norm(line));
    }
  if (lang !== 'en' && !randomTable) loadRandomTable();
}
// Loads i18n/random/<lang>.json and random-text.js once per language, then re-translates the page.
function loadRandomTable() {
  const code = lang;
  if (randomLoading?.code === code) return;
  // random-text.js comes with the table, so this module keeps no static imports (tests load it from a data: URL)
  const job = Promise.all([
    fetch(`i18n/random/${code}.json`)
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null),
    translateRandom
      ? null
      : import('./random-text.js')
          .then(m => {
            translateRandom = m.translateText;
          })
          .catch(() => {})
  ]).then(([table]) => {
    if (lang !== code || randomLoading !== job) return;
    randomTable = table?.units && translateRandom ? table : { units: {} };
    memo.clear();
    searchMemo.clear();
    if (globalThis.document?.body) translateTree(document.body);
    randomChanged();
  });
  job.code = code;
  randomLoading = job;
}
// Tells the listeners that the randomized-card table changed.
const randomChanged = () => {
  for (const fn of randomListeners)
    try {
      fn();
    } catch (error) {
      console.warn(error);
    }
};
// Randomized card pictures carry their name and text (random-cards.js): told when the language or its table changes.
export function onRandomText(fn) {
  randomListeners.add(fn);
  return () => randomListeners.delete(fn);
}
// Resolves once the current language's table has loaded (or failed); at once when none is loading. For tests.
export const randomTextReady = () => randomLoading ?? Promise.resolve();
// Clauses the table lacked, logged once each (at most 500) at debug level.
const randomMisses = new Set();
// Clause-by-clause translation of a randomized card text, or undefined when there is no table yet.
function randomText(s) {
  if (!randomTable || !translateRandom) return undefined;
  // A Fusion Monster's materials line and its effect are separate lines: cut at the line break, not across it.
  s = keptLines.get(s) ?? s;
  return translateRandom(
    s,
    randomTable,
    name => exact(norm(name)),
    key => {
      if (randomMisses.size < 500 && !randomMisses.has(key)) {
        randomMisses.add(key);
        console.debug('Randomized card clause without a translation:', key);
      }
    }
  );
}
// A randomized card's text in the current language, for code that draws it itself (the card picture).
// Translated randomized card text (or the original).
export function randomCardText(text) {
  if (!active() || text == null) return text;
  const s = String(text);
  if (!LETTER.test(s)) return s;
  const whole = exact(norm(s));
  if (whole !== undefined) return whole;
  return randomText(s) ?? s;
}
// Translates one text run; returns undefined when nothing applies.
// The translation of one whitespace-normalized text run, or undefined. Order: exact entry, the " — " tail rule,
// the "{0}" patterns (heaviest first), then fallback(). Results are memoized (cleared past 20,000 entries).
function lookup(s) {
  if (keptEnglish.has(s)) {
    // a whole translation (a real card's own text), or the randomized-card table; never a partial one
    if (memo.has(s)) return memo.get(s);
    const out = exact(s) ?? randomText(s);
    if (randomTable || out !== undefined) memo.set(s, out);
    return out;
  }
  if (memo.has(s)) return memo.get(s);
  let out = exact(s);
  // "Senju of the Thousand Hands — revealed cards": the tail has its own entry, so the generic "{0} cards" pattern must
  // not take the title first ("千手神 — revealed 张卡", Discord 2026-12-02, joelyusj).
  const dash = out === undefined ? s.indexOf(' — ') : -1;
  if (dash > 0) {
    const tail = exact(s.slice(dash + 1));
    if (tail !== undefined) {
      const head = s.slice(0, dash);
      out = (lookup(head) ?? head) + ' ' + tail;
    }
  }
  if (out === undefined) {
    for (const p of patterns) {
      if (p.anchor && !s.includes(p.anchor)) continue;
      const m = p.re.exec(s);
      if (!m) continue;
      out = p.local.replace(/\{(\d+)\}/g, (x, n) => {
        const v = (m[p.order.indexOf(+n) + 1] ?? '').trim();
        return v === 's' ? '' : v === s ? v : (lookup(v) ?? v);
      });
      break;
    }
  }
  if (out === undefined) out = fallback(s);
  if (memo.size > 20000) memo.clear();
  memo.set(s, out);
  return out;
}
// Only for text the dictionary has no entry for (Discord 2026-11-09):
// - a line built from parts joined by " · ", like the card info's "Effect Monster · Fiend ·" or the deck editor count,
//   is translated part by part (also a run starting with the separator, like the subtype line's "· Effect");
// - an ALL-CAPS label such as the shop's BUY or REROLL uses its normal-case entry, written in capitals.
// " · " between parts, with or without surrounding spaces.
const SEPARATOR = /((?:^| )·(?: |$))/;
// Last-resort rules for text with no dictionary entry (see the list above).
function fallback(s) {
  if (SEPARATOR.test(s)) {
    let changed = false;
    const out = s
      .split(SEPARATOR)
      .map((part, i) => {
        if (i % 2 || !LETTER.test(part)) return part;
        const v = lookup(part.trim());
        if (v === undefined || v === part.trim()) return part;
        changed = true;
        return v;
      })
      .join('');
    return changed ? out : undefined;
  }
  // A list of labels joined by " / " where every label has an entry, like two Attributes after Light and Earth Surgery
  // ("LIGHT / EARTH", Discord 2026-12-03, joelyusj). Anything with a part the dictionary lacks stays as it is.
  if (s.includes(' / ')) {
    const parts = s.split(' / ');
    if (parts.every(p => LETTER.test(p))) {
      const out = parts.map(p => exact(p.trim()));
      if (out.every(v => v !== undefined)) return out.join(' / ');
    }
  }
  // A numbered effect option ("1: Gain 1200 Life Points.") keeps its number and translates the card's own string
  // (itch.io, a Chinese player, 2026-11-18: Yu-Jo Friendship and Poison of the Old Man options stayed English).
  const numbered = /^(\d+: )(.+)$/.exec(s);
  if (numbered) {
    const v = lookup(numbered[2]);
    return v === undefined ? undefined : numbered[1] + v;
  }
  // A chain or activation choice names the card, then its effect string: "Poison of the Old Man — Gain 1200 Life
  // Points." (2026-11-18). Each side is translated on its own; a side without an entry stays as it is.
  if (s.includes(' — ')) {
    const parts = s.split(' — '),
      out = parts.map(p => (LETTER.test(p) ? lookup(p.trim()) : undefined));
    return out.some(v => v !== undefined) ? parts.map((p, i) => out[i] ?? p).join(' — ') : undefined;
  }
  // "Name: text", like a draft relic tile's hover text "Diamond Ankh: When acquired, …" (2026-11-18). The text must
  // translate; the name keeps its English form when it has no entry.
  const labelled = /^([^:]{1,80}): (.+)$/.exec(s);
  if (labelled && LETTER.test(labelled[2])) {
    const v = lookup(labelled[2]);
    if (v !== undefined) return (lookup(labelled[1]) ?? labelled[1]) + ': ' + v;
  }
  if (/[A-Z]{2}/.test(s) && !/[a-z]/.test(s)) {
    const lower = s.toLowerCase();
    for (const c of [
      lower[0].toUpperCase() + lower.slice(1),
      lower.replace(/(^|\s)\S/g, x => x.toUpperCase()),
      lower
    ]) {
      const v = exact(c);
      if (v !== undefined) return v.toLocaleUpperCase(locale);
    }
  }
  return undefined;
}
// For code that draws text itself (canvas images, native confirm dialogs).
export function t(text) {
  if (!active() || text == null) return text;
  const s = norm(text);
  if (!s || !LETTER.test(s)) return text;
  return lookup(s) ?? text;
}

// Elements whose text is never translated.
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'NOSCRIPT']);
// Attributes translated along with text nodes.
const ATTRS = ['title', 'aria-label', 'placeholder'];
// Text this module wrote is never translated again (Discord 2026-11-16: German froze on Settings → Display). The
// observer sees every write, and German "Auto (100 %)" matched "Auto ({0}%)" again with "100 " captured, giving a
// different spacing each pass, so the page rewrote one label forever. A chain like Traps → Fallen → Gefallen stops too.
const written = new WeakMap();
// Translates one text node, keeping its leading and trailing spaces. Skips anything inside [data-no-i18n].
function translateTextNode(node) {
  const value = node.nodeValue;
  if (!value || !LETTER.test(value) || written.get(node) === value) return;
  const parent = node.parentElement;
  if (!parent || SKIP.has(parent.tagName) || parent.closest('[data-no-i18n]')) return;
  const s = norm(value),
    out = lookup(s);
  if (out !== undefined && norm(out) !== s) {
    const lead = /^\s*/.exec(value)[0],
      trail = /\s*$/.exec(value)[0];
    node.nodeValue = lead + out + trail;
    written.set(node, node.nodeValue);
  }
}
// Translates title, aria-label and placeholder of one element.
function translateAttributes(el) {
  if (el.closest('[data-no-i18n]')) return;
  let mine = written.get(el);
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && LETTER.test(v) && mine?.[a] !== v) {
      const out = lookup(norm(v));
      if (out !== undefined && norm(out) !== norm(v)) {
        el.setAttribute(a, out);
        if (!mine) written.set(el, (mine = {}));
        mine[a] = el.getAttribute(a);
      }
    }
  }
}
// Translates a node and everything below it.
export function translateTree(root) {
  if (!active() || !root) return;
  if (root.nodeType === 3) {
    translateTextNode(root);
    return;
  }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) translateTextNode(n);
  if (root.nodeType === 1) translateAttributes(root);
  for (const el of root.querySelectorAll?.('[title],[aria-label],[placeholder]') || []) translateAttributes(el);
}
// Starts (or stops, for English) the MutationObserver on the whole document and translates what is on screen.
function observe() {
  observer?.disconnect();
  if (!active()) return;
  observer = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'childList') for (const n of r.addedNodes) translateTree(n);
      else if (r.type === 'characterData') translateTextNode(r.target);
      else if (r.type === 'attributes') translateAttributes(r.target);
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS
  });
  translateTree(document.body);
  document.title = t(document.title);
}

// Card names, texts and effect labels: English (as shown) → this language, for display only.
// Builds cardMaps from the game content and the loaded language: names, texts and effect strings of every card and token,
// and archetype names. Entries the ui dictionary already has win.
function buildCardMaps() {
  searchMemo.clear();
  if (!cards || !content) {
    cardMaps = null;
    return;
  }
  const map = new Map(),
    add = (en, local) => {
      const k = norm(en);
      if (k && local && !map.has(k) && !ui.has(k)) map.set(k, local);
    };
  for (const c of [...(content.cards || []), ...(content.tokenCards || [])]) {
    const local = cards[c.id];
    if (!local) continue;
    add(c.name, local[0]);
    // A card whose game text differs from the official one (pre-errata, custom) is translated in the ui dictionary.
    const en = cleanText(c.desc);
    if (!ui.has(norm(en))) add(en, local[1]);
    (c.strings || []).forEach((s, i) => {
      if (s && local[2]?.[i]) add(s, local[2][i]);
    });
  }
  for (const a of content.archetypes || []) {
    const local = cards.setnames?.[a.setcode];
    if (local) add(a.name, local);
  }
  cardMaps = map;
  memo.clear();
}
// A card's name and text in the current language, as the inspect panel shows them (localized-cards.js draws them on the
// card picture). Null in English or when the language has no entry for the card.
export function localCardText(c) {
  if (lang === 'en' || !cards || !c) return null;
  const local = cards[c.id];
  if (!local) return null;
  const own = ui.get(norm(cleanText(c.desc || '')));
  return { name: local[0], desc: own ?? local[1] ?? c.desc };
}
// Card search (Kyky, Discord 2026-11-21): a card matches its English name and text and, in another language, also its
// translated name and text; case and accents are ignored. Built per card on first use, dropped when the language changes.
const searchMemo = new Map();
// Lower-cased text without accents, so a search for "e" also finds "é".
export const foldSearch = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
// Lowercased, accent-free search text of a card (English plus the current language), cached per card.
export function cardSearchText(c) {
  if (!c) return '';
  const hit = searchMemo.get(c.id);
  if (hit && hit[0] === c.desc && hit[1] === c.name) return hit[2];
  const local =
      lang === 'en'
        ? null
        : c.randomized
          ? { name: exact(norm(c.name)) ?? '', desc: randomCardText(c.desc || '') }
          : localCardText(c),
    text = foldSearch(c.name + ' ' + (c.desc || '') + (local ? ' ' + local.name + ' ' + local.desc : ''));
  searchMemo.set(c.id, [c.desc, c.name, text]);
  return text;
}
// Every word of the query must appear (in either language).
// True when every word of `query` is in the card's search text.
export function cardMatchesQuery(c, query) {
  const words = foldSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = cardSearchText(c);
  return words.every(w => text.includes(w));
}
// Relic search (X0dia, Discord 2026-12-01): a relic matches its name and effect text the same way, in English and, in
// another language, as the UI shows them translated ("Dark Magician" finds every relic that supports it). Shadow relics
// also match their benefit and drawback lines. Callers decide which relics may be searched (undiscovered fused relics stay
// out of the Collection's list).
// Search text of a relic: its name, text and parts (English plus the current language), cached per relic.
export function relicSearchText(id) {
  const a = content?.artifacts?.[id];
  if (!a) return '';
  const key = 'relic:' + id,
    hit = searchMemo.get(key);
  if (hit && hit[0] === a) return hit[2];
  const name = a[0] || '',
    text = a[2] || '',
    parts = content.artifactInfo?.[id]?.parts || [],
    all = [name, text, ...parts];
  const folded = foldSearch(all.join(' ') + (lang === 'en' ? '' : ' ' + all.map(x => t(x)).join(' ')));
  searchMemo.set(key, [a, null, folded]);
  return folded;
}
// Same word test as cardMatchesQuery.
export function relicMatchesQuery(id, query) {
  const words = foldSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = relicSearchText(id);
  return words.every(w => text.includes(w));
}
// Gives the module the game content (card list) and an optional function that returns a card's displayed English text.
export function attachContent(c, displayCardText) {
  content = c;
  if (displayCardText) cleanText = displayCardText;
  buildCardMaps();
}

// Loads a language bundle (android/web/i18n/<code>.json) and starts translating the page.
// Switches language. remember: store the choice in localStorage. Rejects when the language file cannot be fetched.
export async function setLanguage(code, { remember = true } = {}) {
  if (!codes.has(code)) code = 'en';
  if (remember) {
    try {
      localStorage.setItem(KEY, code);
    } catch {}
  }
  setDocumentLanguage(code);
  randomTable = null;
  randomLoading = null;
  if (code === 'en') {
    lang = 'en';
    locale = 'en-US';
    ui = new Map();
    patterns = [];
    cards = null;
    cardMaps = null;
    names = japanese ? namesFor('en') : new Map();
    memo.clear();
    searchMemo.clear();
    observe();
    randomChanged();
    return;
  }
  const bundle = await fetch(`i18n/${code}.json`).then(r => {
    if (!r.ok) throw Error(`Language file missing (${r.status})`);
    return r.json();
  });
  const nextUi = new Map(),
    nextPatterns = [];
  for (const [en, local] of Object.entries(bundle.ui || {})) {
    if (/\{\d+\}/.test(en)) nextPatterns.push(compile(en, local));
    else nextUi.set(en, local);
  }
  nextPatterns.sort((a, b) => b.weight - a.weight);
  lang = code;
  locale = LANGUAGES.find(l => l[0] === code)[2];
  ui = nextUi;
  patterns = nextPatterns;
  cards = bundle.cards || null;
  if (cards && bundle.setnames) cards.setnames = bundle.setnames;
  names = japanese ? namesFor(code) : new Map();
  memo.clear();
  buildCardMaps();
  observe();
  if (keptEnglish.size) loadRandomTable();
  randomChanged();
}
// Native dialogs cannot be observed, so their message is translated on the way in.
if (globalThis.window)
  for (const name of ['alert', 'confirm']) {
    const native = window[name]?.bind(window);
    if (native) window[name] = message => native(t(message));
  }

// Language flags (2026-11-10): one bundled SVG per language in assets/i18n/flags, from lipis/flag-icons (MIT; see
// its README). English and Portuguese are split composites (UK/US, Portugal/Brazil).
// HTML for the flag icon: a mod language's own picture, a code badge for a mod language without one, or the bundled SVG.
export const flagSvg = code => {
  if (modFlags.has(code))
    return `<img class="language-flag" src="${modFlags.get(code)}" alt="" aria-hidden="true" draggable="false">`;
  if (codes.has(code) && !BUILT_IN.has(code))
    return `<svg class="language-flag" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#bcdff6"/><text x="15" y="14" text-anchor="middle" font-size="${code.length > 2 ? 8 : 10}" font-weight="700" font-family="sans-serif" fill="#10243a">${code.toUpperCase().slice(0, 5)}</text></svg>`;
  return `<img class="language-flag" src="assets/i18n/flags/${codes.has(code) ? code : 'en'}.svg" alt="" aria-hidden="true" draggable="false">`;
};
