// Card pictures in the player's language (user, 2026-11-20). The scans are English prints; in another language each
// card is redrawn once with its translated name and text (localized-card-art.js) and kept in Cache Storage, so a device
// draws a card once per language. Until a card's picture is ready the English scan shows, and the picture replaces it
// on screen when it lands. English does nothing here: localizedImage returns undefined at once.
// Cost: drawing waits for idle time, one card at a time; cards asked for by a screen come before the run's deck.
// Imported by mobile.js, which asks localizedImage(id) wherever a card picture is drawn.
import { drawLocalizedCard } from './localized-card-art.js';
import { cardFacesReady } from './randomized-card-art.js';
import { currentLanguage, currentLocale, localCardText, t } from './i18n.js';

const RENDER = 3; // raise when the drawing changes, so cached pictures are drawn again  (3: card typefaces, 2026-12-10)
const SCALE = 1.5; // 432x630 from the 288x420 scans: sharper text than the scan's, half the bytes of 2x
const QUALITY = 0.85; // JPEG quality of the drawn pictures
const CACHE_PREFIX = 'ygo-card-text-';
const MAX_CACHED = 900; // pictures kept per language (~45 MB at most)
const MAX_URLS = 300; // blob URLs held in memory
const FIRST_NON_CARD_ID = 100000000; // ids from here up are not real cards (tokens, generated cards)
const URGENT_WAIT_MS = 1200; // a card a screen shows waits at most this long for idle time
const IDLE_FALLBACK_MS = 60; // the wait where requestIdleCallback is missing
const TRIM_EVERY_PUTS = 50; // the cache is trimmed after this many new pictures
const MAX_RELEASED = 2000; // revoked blob URLs remembered for the error listener
// Engine TYPE_* flags read by infoFor.
const TYPE_MONSTER = 0x1;
const TYPE_EFFECT = 0x20;
const TYPE_FUSION = 0x40;
const TYPE_RITUAL = 0x80;
const TYPE_FUSION_OR_RITUAL = 0xc0; // TYPE_FUSION | TYPE_RITUAL
const TYPE_SPIRIT = 0x200;
const TYPE_UNION = 0x400;
const TYPE_TOKEN = 0x4000;
const TYPE_FLIP = 0x200000;
const TYPE_TOON = 0x400000;
const FNV_OFFSET_BASIS = 0x811c9dc5; // FNV-1a 32-bit start value
const FNV_PRIME = 0x01000193; // FNV-1a 32-bit prime

// lang: language of the pictures held; generation: bumps on each language change so a picture drawn for the old
// language is thrown away; cardOf(id): card data lookup; cache: Cache Storage for this language ('ygo-card-text-<lang>').
let lang = 'en',
  generation = 0,
  cardOf = () => null,
  cache = null,
  cacheReady = null,
  puts = 0,
  fontsReady = null;
const urls = new Map(); // id -> blob URL for the current language (insertion order = age)
// failed: cards that cannot be drawn (not retried). urgent: wanted by a screen. later: the run's deck, drawn in idle time.
const failed = new Set(),
  urgent = new Set(),
  later = new Set();
// running: a card is being drawn; scheduled: an idle callback is already waiting.
let running = false,
  scheduled = false;

// mobile.js passes {card}: a function that returns a card's data by id.
export function setupLocalizedCards({ card }) {
  cardOf = card;
}

// Called after every language change (and at boot). English: drop everything. Another language: keep only its cache.
export function resetLocalizedCards() {
  const next = currentLanguage();
  if (next === lang && generation) return;
  generation++;
  lang = next;
  for (const [id, url] of urls) release(url, id);
  urls.clear();
  failed.clear();
  urgent.clear();
  later.clear();
  cache = null;
  fontsReady = null;
  priority = 0;
  cacheReady = globalThis.caches
    ? caches
        .keys()
        .then(async names => {
          for (const name of names)
            if (name.startsWith(CACHE_PREFIX) && name !== CACHE_PREFIX + lang)
              await caches.delete(name).catch(() => {});
          if (lang !== 'en') cache = await caches.open(CACHE_PREFIX + lang);
        })
        .catch(() => {
          cache = null;
        })
    : Promise.resolve();
}

let busy = 0; // the card being drawn now, so a screen asking again does not queue it twice
let priority = 0; // the card the player just inspected: draw it before the collection's queue
// Real cards only (ids under FIRST_NON_CARD_ID), not English, not failed, not the one being drawn now.
const eligible = id => lang !== 'en' && id > 0 && id < FIRST_NON_CARD_ID && !failed.has(id) && id !== busy;

// The picture for a card, or undefined (the caller shows the English scan); schedules the picture when it is missing.
export function localizedImage(id) {
  if (lang === 'en') return undefined;
  const url = urls.get(id);
  if (url) return url;
  if (eligible(id) && !urgent.has(id)) {
    later.delete(id);
    urgent.add(id);
    schedule();
  }
  return undefined;
}
// The inspect window just opened this card: draw it before the collection queue, even if many cards are waiting.
export function prioritizeLocalizedCard(id) {
  id = Number(id);
  if (lang === 'en' || !eligible(id) || urls.has(id)) return;
  later.delete(id);
  urgent.add(id);
  priority = id;
  schedule();
}
// The run's cards, drawn in spare time so the deck editor and the duel find them ready.
export function warmLocalizedCards(ids) {
  if (lang === 'en' || !ids) return;
  for (const raw of ids) {
    const id = Number(raw);
    if (eligible(id) && !urls.has(id) && !urgent.has(id)) later.add(id);
  }
  if (later.size) schedule();
}

// Cards a screen shows wait at most 1.2 s for idle time; the deck's warm-up waits for true idle time (a phone takes
// up to ~150 ms per card, which must not land on a duel animation).
const idle = globalThis.requestIdleCallback
  ? (callback, timeout) => requestIdleCallback(callback, timeout ? { timeout } : undefined)
  : callback => setTimeout(callback, IDLE_FALLBACK_MS);
// Starts the draw loop when idle. A card the player is inspecting runs at once; screen cards within 1.2 s.
function schedule() {
  if (scheduled || running) return;
  scheduled = true;
  idle(step, priority ? 0 : urgent.size ? URGENT_WAIT_MS : 0);
}
// Draws one card: the inspected one, else the next urgent one, else the next of the run's deck.
async function step() {
  scheduled = false;
  if (running) return;
  const from = urgent.size ? urgent : later;
  const id = priority || from.values().next().value;
  priority = 0;
  if (id === undefined) return;
  from.delete(id);
  running = true;
  busy = id;
  try {
    await make(id);
  } catch (error) {
    failed.add(id);
    console.warn('Card picture', id, error?.message || error);
  } finally {
    running = false;
    busy = 0;
    if (urgent.size || later.size) schedule();
  }
}

// What goes on the card: translated name and text, and the type line in the same language.
function infoFor(card) {
  const local = localCardText(card);
  if (!local) return null;
  const type = Number(card.data?.type) || 0;
  if (card.type === 'Spell Card' || card.type === 'Trap Card')
    return {
      kind: card.type === 'Spell Card' ? 'spell' : 'trap',
      name: local.name,
      desc: local.desc,
      line: t(card.type),
      icon: card.race && card.race !== 'Normal'
    };
  if (type & TYPE_TOKEN || !(type & TYPE_MONSTER)) return null; // tokens and anything unexpected keep their scan
  const parts = [t(card.race)];
  for (const [bit, word] of [
    [TYPE_FUSION, 'Fusion'],
    [TYPE_RITUAL, 'Ritual'],
    [TYPE_TOON, 'Toon'],
    [TYPE_SPIRIT, 'Spirit'],
    [TYPE_UNION, 'Union'],
    [TYPE_FLIP, 'Flip']
  ])
    if (type & bit) parts.push(t(word));
  if (type & TYPE_EFFECT) parts.push(t('Effect'));
  else if (parts.length === 1) parts.push(t('Normal'));
  // Japanese and Chinese join the type words with a full-width slash.
  const cjk = ['ja', 'zh', 'zh-tw'].includes(lang);
  return {
    kind: 'monster',
    name: local.name,
    desc: local.desc,
    line: parts.join(cjk ? '／' : '/'),
    // Normal monsters (no effect, not Fusion/Ritual) print their text as italic flavor text.
    flavor: !(type & TYPE_EFFECT) && parts.length === 2 && !(type & TYPE_FUSION_OR_RITUAL)
  };
}
// FNV-1a: a changed translation gets a new cache entry instead of the old picture.
function hash(text) {
  let hashValue = FNV_OFFSET_BASIS;
  for (let i = 0; i < text.length; i++) {
    hashValue ^= text.charCodeAt(i);
    hashValue = Math.imul(hashValue, FNV_PRIME);
  }
  return (hashValue >>> 0).toString(36);
}

// Loads an image and resolves with it once decoded.
const loadImage = src =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(Error('Could not load ' + src));
    image.src = src;
  });

// Produces the picture for one card: from Cache Storage when present, else drawn on a canvas over the English scan
// (assets/cards/<id>.jpg), saved to the cache and swapped into every <img> already showing the scan.
async function make(id) {
  if (urls.has(id)) return;
  const started = generation,
    card = cardOf(id),
    info = card && infoFor(card);
  if (!info) {
    failed.add(id);
    return;
  }
  await cacheReady;
  // The key includes a hash of the text, so a corrected translation is drawn again.
  const key = `card-text/${lang}/${id}-${hash([RENDER, SCALE, info.name, info.desc, info.line].join('|'))}.jpg`;
  let blob = null;
  if (cache)
    blob = await cache
      .match(key)
      .then(response => response?.blob())
      .catch(() => null);
  if (!blob) {
    fontsReady ??= (async () => {
      if (!document.fonts) return;
      const load = spec => document.fonts.load(spec).catch(() => {});
      await Promise.all([load('600 20px "YGO Card Name"'), load('500 20px "YGO Card Text"'), cardFacesReady(lang)]);
      // Arabic cards are drawn with the bundled Naskh font; load it before the first canvas draw.
      if (lang === 'ar')
        await Promise.all([load('700 20px "Noto Naskh Arabic"'), load('500 20px "Noto Naskh Arabic"')]);
      try {
        await document.fonts.ready;
      } catch {}
    })().catch(() => {});
    await fontsReady;
    const scan = await loadImage(`assets/cards/${id}.jpg`);
    if (started !== generation) return;
    const canvas = drawLocalizedCard(document.createElement('canvas'), scan, info, {
      lang,
      scale: SCALE,
      locale: currentLocale()
    });
    blob = await new Promise((resolve, reject) =>
      canvas.toBlob(encoded => (encoded ? resolve(encoded) : reject(Error('encode'))), 'image/jpeg', QUALITY)
    );
    canvas.width = canvas.height = 0;
    if (started !== generation) return;
    if (cache) {
      await cache.put(key, new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } })).catch(() => {});
      if (++puts % TRIM_EVERY_PUTS === 0) trim(cache);
    }
  }
  if (started !== generation) return;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  forget(id);
  // Pictures already on screen change over now; later renders get the new URL from localizedImage.
  for (const img of document.querySelectorAll(`img[src="assets/cards/${id}.jpg"]`)) img.src = url;
}

// Oldest cache entries go once a language holds more than MAX_CACHED pictures (keys come back oldest first).
// Every TRIM_EVERY_PUTS new pictures the cache is trimmed (see `puts`).
async function trim(store) {
  const keys = await store.keys().catch(() => []);
  for (const request of keys.slice(0, Math.max(0, keys.length - MAX_CACHED)))
    await store.delete(request).catch(() => {});
}
// Blob URLs beyond MAX_URLS are released unless a picture on screen still uses them (the cache keeps the bytes).
// `keep` is the card just drawn, whose URL is not on screen yet. Releasing it broke the card's pictures (Discord,
// magna98, 2026-11-22: no art in the card window, Italian): the split deck editor shows 300+ localized cards at once,
// so every older URL was on screen and the loop reached the new one, revoked it, and then put the dead URL on screen;
// asking again drew and revoked it again. With that many on screen the cap is exceeded instead. One pass over
// document.images, not a selector per URL.
function forget(keep) {
  if (urls.size <= MAX_URLS) return;
  const shown = new Set();
  for (const img of document.images) shown.add(img.getAttribute('src'));
  for (const [id, url] of urls) {
    if (urls.size <= MAX_URLS) break;
    if (id === keep || shown.has(url)) continue;
    urls.delete(id);
    release(url, id);
  }
}
// A released URL that still reaches a picture (a window drawn before a language change, say) shows the scan instead
// of a broken image. Only image errors run this.
// Revoked blob URL -> card id (at most MAX_RELEASED are remembered).
const released = new Map();
// Revokes a blob URL and remembers it for the error listener below.
function release(url, id) {
  URL.revokeObjectURL(url);
  if (released.size > MAX_RELEASED) released.clear();
  released.set(url, id);
}
globalThis.document?.addEventListener(
  'error',
  event => {
    const img = event.target,
      id = img?.tagName === 'IMG' && released.get(img.getAttribute('src'));
    if (id) img.src = urls.get(id) || `assets/cards/${id}.jpg`;
  },
  true
);
