// Imported by mobile.js, mod-loader.js, run-card.js, patch-notes.js, card-search.js and many other screens, and by the tools under tools/i18n.
// It has no static imports, so tests can load it on its own.
// Interface languages (2026-11-08). The game is written in English; another language is applied where text meets the
// screen: a MutationObserver rewrites text nodes and title/aria-label/placeholder attributes from a dictionary, so game
// logic keeps comparing English names and no template has to change. Card names and texts come from the official
// database of that language (data/i18n/cards), everything else from data/i18n/ui/<lang>.json (tools/i18n/README.md).
// English installs no observer and costs nothing.
// [code, name shown in the language menu, BCP 47 locale]. Mods may append entries (addLanguage).
export const LANGUAGES = [
  ["en", "English", "en-US"],
  ["de", "Deutsch", "de-DE"],
  ["es", "Español", "es-ES"],
  ["fr", "Français", "fr-FR"],
  ["id", "Bahasa Indonesia", "id-ID"],
  ["it", "Italiano", "it-IT"],
  ["pt", "Português", "pt-BR"],
  ["tr", "Türkçe", "tr-TR"],
  ["ja", "日本語", "ja-JP"],
  ["ko", "한국어", "ko-KR"],
  ["zh", "简体中文", "zh-CN"],
  ["zh-tw", "繁體中文", "zh-TW"],
  ["ar", "العربية", "ar"],
];
// KEY: localStorage key holding the chosen language code (save data, keep the name). codes: every known code.
const KEY = "ygo-language",
  codes = new Set(LANGUAGES.map((language) => language[0]));
// Languages a mod adds (user 2026-12-07; mod-loader.js, i18n/<code>.json with "language": {"name", "locale", "flag"}).
// They have no official card database: cards stay English unless the mod translates them. Their flag is the mod's
// picture or a badge with the code.
const BUILT_IN = new Set(codes),
  modFlags = new Map();
// Registers a language from a mod. Returns false for a bad code or one that already exists.
export function addLanguage(code, name, locale, flag) {
  code = String(code || "").toLowerCase();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code) || codes.has(code))
    return false;
  LANGUAGES.push([
    code,
    String(name || code.toUpperCase()),
    String(locale || code),
  ]);
  codes.add(code);
  if (flag) modFlags.set(code, flag);
  return true;
}
// True for a language a mod added (not one of the built-in ten).
export const isModLanguage = (code) => codes.has(code) && !BUILT_IN.has(code);
// The language the player picked earlier, or null.
export function savedLanguage() {
  try {
    const code = localStorage.getItem(KEY);
    return codes.has(code) ? code : null;
  } catch {
    return null;
  }
}
// The browser's preferred languages pick the default. Traditional Chinese (zh-Hant, Taiwan, Hong Kong, Macau) gets
// zh-tw (冷到零度 C's translation, Discord 2026-12-11); every other Chinese variant Simplified Chinese.
export function browserLanguage() {
  for (const tag of navigator.languages?.length
    ? navigator.languages
    : [navigator.language || "en"]) {
    const full = String(tag).toLowerCase().replace(/_/g, "-");
    if (/^zh-(hant|tw|hk|mo)\b/.test(full)) return "zh-tw";
    // "in" is the old code for Indonesian that some Android versions still report.
    const code = full.split("-")[0].replace(/^in$/, "id");
    if (codes.has(code)) return code;
  }
  return "en";
}
// Module state. lang/locale: the active language. ui: exact English text -> translation. patterns: the "{0}" entries.
// cards: this language's official card names and texts, by card id. cardMaps: English card text -> translation (see buildCardMaps).
// memo: cache of lookups. observer: the MutationObserver. content: game content. cleanText: gives a card's displayed English text.
let lang = "en",
  locale = "en-US",
  ui = new Map(),
  patterns = [],
  cards = null,
  cardMaps = null,
  memo = new Map(),
  observer = null,
  content = null,
  cleanText = (text) => text;
// The active language code ('en', 'de', 'zh-tw' ...).
export const currentLanguage = () => lang;
let arabicStylesheet = null;
// Sets <html lang> from LANGUAGES and adds arabic.css the first time Arabic is chosen (disabled in other languages).
function setDocumentLanguage(code) {
  document.documentElement.lang = LANGUAGES.find(
    (language) => language[0] === code,
  )[2];
  // The layout stays left-to-right in every language, including Arabic; arabic.css turns the text itself RTL.
  document.documentElement.dir = "ltr";
  if (
    code === "ar" &&
    !arabicStylesheet &&
    typeof document.createElement === "function" &&
    document.head?.appendChild
  ) {
    arabicStylesheet = document.createElement("link");
    arabicStylesheet.rel = "stylesheet";
    arabicStylesheet.href = "arabic.css";
    arabicStylesheet.id = "i18n-arabic-stylesheet";
    document.head.appendChild(arabicStylesheet);
  }
  if (arabicStylesheet) arabicStylesheet.disabled = code !== "ar";
}
// Original Japanese duelist names (character-names.js): checked before the dictionary while the setting is on. In
// English the observer then runs for them alone; with the setting off English still installs nothing.
let japanese = false,
  names = new Map(),
  namesFor = () => new Map();
// The translator only runs for a non-English language, or while Japanese duelist names are on.
const active = () => lang !== "en" || names.size > 0;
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
const norm = (text) => String(text).replace(/\s+/g, " ").trim();
const LETTER = /[A-Za-z]/;

// Patterns ("Select {0}") match whole text runs; captured values are translated too (card names, labels).
// Turns a "{0}" entry of the dictionary into a regular expression. `anchor` is the longest literal word (a cheap
// check before running the regex), `weight` the literal length, so more specific patterns are tried first.
// The lookup cache is cleared once it holds more than this many entries.
const MEMO_LIMIT = 20000;
// At most this many missing randomized-card clauses are logged.
const LOGGED_MISSES_LIMIT = 500;
function compile(en, local) {
  const parts = en.split(/(\{\d+\})/),
    order = [];
  let source = "^";
  for (const part of parts) {
    const placeholder = /^\{(\d+)\}$/.exec(part);
    if (placeholder) {
      order.push(+placeholder[1]);
      source += "(.*?)";
    } else source += part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  const literal = parts.filter((part) => !/^\{\d+\}$/.test(part)).join("");
  return {
    re: new RegExp(source + "$"),
    order,
    local,
    anchor:
      literal.split(/\{\d+\}| /).sort((a, b) => b.length - a.length)[0] || "",
    weight: literal.length,
  };
}
// Direct dictionary hit: Japanese names, then the ui dictionary, then card names/texts; undefined when there is none.
function exact(text) {
  const name = names.get(text);
  if (name !== undefined) return name;
  const translation = ui.get(text);
  if (translation !== undefined) return translation;
  if (cardMaps) {
    const cardTranslation = cardMaps.get(text);
    if (cardTranslation !== undefined) return cardTranslation;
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
  const fullText = String(text ?? "");
  if (!fullText) return;
  // a lookup made before the text was registered (the dictionary's partial guess) must not be reused
  keptEnglish.add(norm(fullText));
  memo.delete(norm(fullText));
  if (/\n/.test(fullText.trim())) keptLines.set(norm(fullText), fullText);
  for (const line of fullText.split(/\r?\n/))
    if (LETTER.test(line)) {
      keptEnglish.add(norm(line));
      memo.delete(norm(line));
    }
  if (lang !== "en" && !randomTable) loadRandomTable();
}
// Loads i18n/random/<lang>.json and random-text.js once per language, then re-translates the page.
function loadRandomTable() {
  const code = lang;
  if (randomLoading?.code === code) return;
  // random-text.js comes with the table, so this module keeps no static imports (tests load it from a data: URL)
  const job = Promise.all([
    fetch(`i18n/random/${code}.json`)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null),
    translateRandom
      ? null
      : import("../cards/random-text.js")
          .then((module) => {
            translateRandom = module.translateText;
          })
          .catch(() => {}),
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
  for (const listener of randomListeners)
    try {
      listener();
    } catch (error) {
      console.warn(error);
    }
};
// Randomized card pictures carry their name and text (random-cards.js): told when the language or its table changes.
export function onRandomText(listener) {
  randomListeners.add(listener);
  return () => randomListeners.delete(listener);
}
// Resolves once the current language's table has loaded (or failed); at once when none is loading. For tests.
export const randomTextReady = () => randomLoading ?? Promise.resolve();
// Clauses the table lacked, logged once each (at most 500) at debug level.
const randomMisses = new Set();
// Clause-by-clause translation of a randomized card text, or undefined when there is no table yet.
function randomText(text) {
  if (!randomTable || !translateRandom) return undefined;
  // A Fusion Monster's materials line and its effect are separate lines: cut at the line break, not across it.
  text = keptLines.get(text) ?? text;
  return translateRandom(
    text,
    randomTable,
    (name) => exact(norm(name)),
    (key) => {
      if (randomMisses.size < LOGGED_MISSES_LIMIT && !randomMisses.has(key)) {
        randomMisses.add(key);
        console.debug("Randomized card clause without a translation:", key);
      }
    },
  );
}
// A randomized card's text in the current language (or the original), for code that draws it itself (the card picture).
export function randomCardText(text) {
  if (!active() || text == null) return text;
  const fullText = String(text);
  if (!LETTER.test(fullText)) return fullText;
  const whole = exact(norm(fullText));
  if (whole !== undefined) return whole;
  return randomText(fullText) ?? fullText;
}
// The translation of one whitespace-normalized text run, or undefined. Order: exact entry, the " — " tail rule,
// the "{0}" patterns (heaviest first), then fallback(). Results are memoized (cleared past 20,000 entries).
function lookup(text) {
  if (keptEnglish.has(text)) {
    // a whole translation (a real card's own text), or the randomized-card table; never a partial one
    if (memo.has(text)) return memo.get(text);
    const translation = exact(text) ?? randomText(text);
    if (randomTable || translation !== undefined) memo.set(text, translation);
    return translation;
  }
  if (memo.has(text)) return memo.get(text);
  let translation = exact(text);
  // "Senju of the Thousand Hands — revealed cards": the tail has its own entry, so the generic "{0} cards" pattern must
  // not take the title first ("千手神 — revealed 张卡", Discord 2026-12-02, joelyusj).
  const dash = translation === undefined ? text.indexOf(" — ") : -1;
  if (dash > 0) {
    const tail = exact(text.slice(dash + 1));
    if (tail !== undefined) {
      const head = text.slice(0, dash);
      translation = (lookup(head) ?? head) + " " + tail;
    }
  }
  if (translation === undefined) {
    for (const pattern of patterns) {
      if (pattern.anchor && !text.includes(pattern.anchor)) continue;
      const match = pattern.re.exec(text);
      if (!match) continue;
      translation = pattern.local.replace(/\{(\d+)\}/g, (_, number) => {
        const value = (match[pattern.order.indexOf(+number) + 1] ?? "").trim();
        return value === "s"
          ? ""
          : value === text
            ? value
            : (lookup(value) ?? value);
      });
      break;
    }
  }
  if (translation === undefined) translation = fallback(text);
  translation = originalNamesInside(text, translation);
  if (memo.size > MEMO_LIMIT) memo.clear();
  memo.set(text, translation);
  return translation;
}
// Dec 24 (Discord snezhinkas): with Japanese names on, a sentence naming a duelist ("Win a run with Bonz") kept the dub
// name, as names only replaced whole text runs. A duelist named inside a non-card text now gets the original name: the
// dub name, as this language writes it (its own dictionary entry), is swapped in the translation (or the English text).
// "Seeker" is also a word of a card name (Dragon Seeker), and English has no card dictionary to tell them apart.
const NOT_INSIDE = new Set(["Seeker"]);
const escapeName = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wholeName = (s, flags) =>
  new RegExp(`(?<![\\p{L}])(?:${s})(?![\\p{L}])`, flags);
let nameSearch = null;
function originalNamesInside(text, translation) {
  if (!names.size || names.has(text) || keptEnglish.has(text))
    return translation;
  if (cardMaps?.get(text) !== undefined) return translation;
  if (nameSearch?.names !== names) {
    const keys = [...names.keys()]
      .filter((key) => !NOT_INSIDE.has(key))
      .sort((a, b) => b.length - a.length);
    nameSearch = {
      names,
      re: keys.length ? wholeName(keys.map(escapeName).join("|"), "gu") : null,
    };
  }
  const found = nameSearch.re && text.match(nameSearch.re);
  if (!found) return translation;
  let out = translation ?? text;
  for (const en of new Set(found)) {
    const dub = (lang === "en" ? undefined : ui.get(en)) ?? en;
    out = /[A-Za-z]/.test(dub)
      ? out.replace(wholeName(escapeName(dub), "gu"), names.get(en))
      : out.split(dub).join(names.get(en));
  }
  return out === (translation ?? text) ? translation : out;
}
// Only for text the dictionary has no entry for (Discord 2026-11-09):
// - a line built from parts joined by " · ", like the card info's "Effect Monster · Fiend ·" or the deck editor count,
//   is translated part by part (also a run starting with the separator, like the subtype line's "· Effect");
// - an ALL-CAPS label such as the shop's BUY or REROLL uses its normal-case entry, written in capitals.
// " · " between parts, with or without surrounding spaces.
const SEPARATOR = /((?:^| )·(?: |$))/;
// Last-resort rules for text with no dictionary entry (see the list above).
function fallback(text) {
  if (SEPARATOR.test(text)) {
    let changed = false;
    const out = text
      .split(SEPARATOR)
      .map((part, i) => {
        if (i % 2 || !LETTER.test(part)) return part;
        const translation = lookup(part.trim());
        if (translation === undefined || translation === part.trim())
          return part;
        changed = true;
        return translation;
      })
      .join("");
    return changed ? out : undefined;
  }
  // A list of labels joined by " / " where every label has an entry, like two Attributes after Light and Earth Surgery
  // ("LIGHT / EARTH", Discord 2026-12-03, joelyusj). Anything with a part the dictionary lacks stays as it is.
  if (text.includes(" / ")) {
    const parts = text.split(" / ");
    if (parts.every((part) => LETTER.test(part))) {
      const out = parts.map((part) => exact(part.trim()));
      if (out.every((translation) => translation !== undefined))
        return out.join(" / ");
    }
  }
  // A numbered effect option ("1: Gain 1200 Life Points.") keeps its number and translates the card's own string
  // (itch.io, a Chinese player, 2026-11-18: Yu-Jo Friendship and Poison of the Old Man options stayed English).
  const numbered = /^(\d+: )(.+)$/.exec(text);
  if (numbered) {
    const translation = lookup(numbered[2]);
    return translation === undefined ? undefined : numbered[1] + translation;
  }
  // A chain or activation choice names the card, then its effect string: "Poison of the Old Man — Gain 1200 Life
  // Points." (2026-11-18). Each side is translated on its own; a side without an entry stays as it is.
  if (text.includes(" — ")) {
    const parts = text.split(" — "),
      out = parts.map((part) =>
        LETTER.test(part) ? lookup(part.trim()) : undefined,
      );
    return out.some((translation) => translation !== undefined)
      ? parts.map((part, i) => out[i] ?? part).join(" — ")
      : undefined;
  }
  // "Name: text", like a draft relic tile's hover text "Diamond Ankh: When acquired, …" (2026-11-18). The text must
  // translate; the name keeps its English form when it has no entry.
  const labelled = /^([^:]{1,80}): (.+)$/.exec(text);
  if (labelled && LETTER.test(labelled[2])) {
    const translation = lookup(labelled[2]);
    if (translation !== undefined)
      return (lookup(labelled[1]) ?? labelled[1]) + ": " + translation;
  }
  if (/[A-Z]{2}/.test(text) && !/[a-z]/.test(text)) {
    const lower = text.toLowerCase();
    for (const candidate of [
      lower[0].toUpperCase() + lower.slice(1),
      lower.replace(/(^|\s)\S/g, (letter) => letter.toUpperCase()),
      lower,
    ]) {
      const translation = exact(candidate);
      if (translation !== undefined)
        return translation.toLocaleUpperCase(locale);
    }
  }
  return undefined;
}
// For code that draws text itself (canvas images, native confirm dialogs).
export function t(text) {
  if (!active() || text == null) return text;
  const normalized = norm(text);
  if (!normalized || !LETTER.test(normalized)) return text;
  return lookup(normalized) ?? text;
}

// Elements whose text is never translated.
const SKIP = new Set([
  "SCRIPT",
  "STYLE",
  "TEXTAREA",
  "INPUT",
  "CODE",
  "NOSCRIPT",
]);
// Attributes translated along with text nodes.
const ATTRS = ["title", "aria-label", "placeholder"];
// Text this module wrote is never translated again (Discord 2026-11-16: German froze on Settings → Display). The
// observer sees every write, and German "Auto (100 %)" matched "Auto ({0}%)" again with "100 " captured, giving a
// different spacing each pass, so the page rewrote one label forever. A chain like Traps → Fallen → Gefallen stops too.
const written = new WeakMap();
// Translates one text node, keeping its leading and trailing spaces. Skips anything inside [data-no-i18n].
function translateTextNode(node) {
  const value = node.nodeValue;
  if (!value || !LETTER.test(value) || written.get(node) === value) return;
  const parent = node.parentElement;
  if (!parent || SKIP.has(parent.tagName) || parent.closest("[data-no-i18n]"))
    return;
  const normalized = norm(value),
    translation = lookup(normalized);
  if (translation !== undefined && norm(translation) !== normalized) {
    const lead = /^\s*/.exec(value)[0],
      trail = /\s*$/.exec(value)[0];
    node.nodeValue = lead + translation + trail;
    written.set(node, node.nodeValue);
  }
}
// Translates title, aria-label and placeholder of one element.
function translateAttributes(element) {
  if (element.closest("[data-no-i18n]")) return;
  let writtenValues = written.get(element);
  for (const attribute of ATTRS) {
    const value = element.getAttribute(attribute);
    if (value && LETTER.test(value) && writtenValues?.[attribute] !== value) {
      const translation = lookup(norm(value));
      if (translation !== undefined && norm(translation) !== norm(value)) {
        element.setAttribute(attribute, translation);
        if (!writtenValues) written.set(element, (writtenValues = {}));
        writtenValues[attribute] = element.getAttribute(attribute);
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
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)
    return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    translateTextNode(node);
  if (root.nodeType === 1) translateAttributes(root);
  for (const element of root.querySelectorAll?.(
    "[title],[aria-label],[placeholder]",
  ) || [])
    translateAttributes(element);
}
// Starts (or stops, for English) the MutationObserver on the whole document and translates what is on screen.
function observe() {
  observer?.disconnect();
  if (!active()) return;
  observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "childList")
        for (const node of record.addedNodes) translateTree(node);
      else if (record.type === "characterData")
        translateTextNode(record.target);
      else if (record.type === "attributes") translateAttributes(record.target);
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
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
      const key = norm(en);
      if (key && local && !map.has(key) && !ui.has(key)) map.set(key, local);
    };
  for (const card of [
    ...(content.cards || []),
    ...(content.tokenCards || []),
  ]) {
    const local = cards[card.id];
    if (!local) continue;
    add(card.name, local[0]);
    // A card whose game text differs from the official one (pre-errata, custom) is translated in the ui dictionary.
    const en = cleanText(card.desc);
    if (!ui.has(norm(en))) add(en, local[1]);
    (card.strings || []).forEach((effectString, i) => {
      if (effectString && local[2]?.[i]) add(effectString, local[2][i]);
    });
  }
  for (const archetype of content.archetypes || []) {
    const local = cards.setnames?.[archetype.setcode];
    if (local) add(archetype.name, local);
  }
  cardMaps = map;
  memo.clear();
}
// A card's name and text in the current language, as the inspect panel shows them (localized-cards.js draws them on the
// card picture). Null in English or when the language has no entry for the card.
export function localCardText(card) {
  if (lang === "en" || !cards || !card) return null;
  const local = cards[card.id];
  if (!local) return null;
  const own = ui.get(norm(cleanText(card.desc || "")));
  return { name: local[0], desc: own ?? local[1] ?? card.desc };
}
// Card search (Kyky, Discord 2026-11-21): a card matches its English name and text and, in another language, also its
// translated name and text; case and accents are ignored. Built per card on first use, dropped when the language changes.
const searchMemo = new Map();
// Lower-cased text without accents, so a search for "e" also finds "é".
export const foldSearch = (text) => {
  const folded = String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return lang === "tr" ? folded.replace(/ı/g, "i") : folded;
};
// Lowercased, accent-free search text of a card (English plus the current language), cached per card.
export function cardSearchText(card) {
  if (!card) return "";
  const hit = searchMemo.get(card.id);
  if (hit && hit[0] === card.desc && hit[1] === card.name) return hit[2];
  const local =
      lang === "en"
        ? null
        : card.randomized
          ? {
              name: exact(norm(card.name)) ?? "",
              desc: randomCardText(card.desc || ""),
            }
          : localCardText(card),
    text = foldSearch(
      card.name +
        " " +
        (card.desc || "") +
        (local ? " " + local.name + " " + local.desc : ""),
    );
  searchMemo.set(card.id, [card.desc, card.name, text]);
  return text;
}
// True when every word of `query` is in the card's search text (in either language).
export function cardMatchesQuery(card, query) {
  const words = foldSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = cardSearchText(card);
  return words.every((word) => text.includes(word));
}
// Relic search (X0dia, Discord 2026-12-01): a relic matches its name and effect text the same way, in English and, in
// another language, as the UI shows them translated ("Dark Magician" finds every relic that supports it). Shadow relics
// also match their benefit and drawback lines. Callers decide which relics may be searched (undiscovered fused relics stay
// out of the Collection's list).
// Search text of a relic: its name, text and parts (English plus the current language), cached per relic.
export function relicSearchText(id) {
  const relic = content?.artifacts?.[id];
  if (!relic) return "";
  const key = "relic:" + id,
    hit = searchMemo.get(key);
  if (hit && hit[0] === relic) return hit[2];
  const name = relic[0] || "",
    text = relic[2] || "",
    parts = content.artifactInfo?.[id]?.parts || [],
    all = [name, text, ...parts];
  const folded = foldSearch(
    all.join(" ") +
      (lang === "en" ? "" : " " + all.map((part) => t(part)).join(" ")),
  );
  searchMemo.set(key, [relic, null, folded]);
  return folded;
}
// Same word test as cardMatchesQuery.
export function relicMatchesQuery(id, query) {
  const words = foldSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = relicSearchText(id);
  return words.every((word) => text.includes(word));
}
// Gives the module the game content (card list) and an optional function that returns a card's displayed English text.
export function attachContent(gameContent, displayCardText) {
  content = gameContent;
  if (displayCardText) cleanText = displayCardText;
  buildCardMaps();
}

// Loads a language bundle (android/web/i18n/<code>.json) and starts translating the page.
// Switches language. remember: store the choice in localStorage. Rejects when the language file cannot be fetched.
export async function setLanguage(code, { remember = true } = {}) {
  if (!codes.has(code)) code = "en";
  if (remember) {
    try {
      localStorage.setItem(KEY, code);
    } catch {}
  }
  setDocumentLanguage(code);
  randomTable = null;
  randomLoading = null;
  if (code === "en") {
    lang = "en";
    locale = "en-US";
    ui = new Map();
    patterns = [];
    cards = null;
    cardMaps = null;
    names = japanese ? namesFor("en") : new Map();
    memo.clear();
    searchMemo.clear();
    observe();
    randomChanged();
    return;
  }
  const bundle = await fetch(`i18n/${code}.json`).then((response) => {
    if (!response.ok) throw Error(`Language file missing (${response.status})`);
    return response.json();
  });
  const nextUi = new Map(),
    nextPatterns = [];
  for (const [en, local] of Object.entries(bundle.ui || {})) {
    if (/\{\d+\}/.test(en)) nextPatterns.push(compile(en, local));
    else nextUi.set(en, local);
  }
  nextPatterns.sort((a, b) => b.weight - a.weight);
  lang = code;
  locale = LANGUAGES.find((language) => language[0] === code)[2];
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
  for (const name of ["alert", "confirm"]) {
    const native = window[name]?.bind(window);
    if (native) window[name] = (message) => native(t(message));
  }

// Language flags (2026-11-10): one bundled SVG per language in assets/i18n/flags, from lipis/flag-icons (MIT; see
// its README). English and Portuguese are split composites (UK/US, Portugal/Brazil).
// HTML for the flag icon: a mod language's own picture, a code badge for a mod language without one, or the bundled SVG.
export const flagSvg = (code) => {
  if (modFlags.has(code))
    return `<img class="language-flag" src="${modFlags.get(code)}" alt="" aria-hidden="true" draggable="false">`;
  if (codes.has(code) && !BUILT_IN.has(code))
    return `<svg class="language-flag" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#bcdff6"/><text x="15" y="14" text-anchor="middle" font-size="${code.length > 2 ? 8 : 10}" font-weight="700" font-family="sans-serif" fill="#10243a">${code.toUpperCase().slice(0, 5)}</text></svg>`;
  return `<img class="language-flag" src="assets/i18n/flags/${codes.has(code) ? code : "en"}.svg" alt="" aria-hidden="true" draggable="false">`;
};
