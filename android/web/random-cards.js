// Randomized cards on the client (user, 2026-11-15): the run's cards come from random_cards.py, join the card list
// and the duel engine, and get their picture drawn the first time it is needed (behind the hat animation, hatLoading),
// then kept for the rest of the session so nothing is drawn twice. Until then a card shows its art donor's scan.
// Used by mobile.js, collector-ui.js, draft-ui.js and tag-ui.js.
import { drawRandomizedCard, donorsFor, cardFacesReady } from './randomized-card-art.js';
import { keepEnglish, onRandomText, randomCardText, currentLanguage, currentLocale, t } from './i18n.js';

// The pseudo pack the shop and packs window show for Random Pack; its cards are not in data/packs.json (they are made per run).
export const RANDOM_PACK = {
  id: 'RANDOM-PACK',
  name: 'Random Pack',
  region: 'EN',
  code: 'RANDOM',
  common: [],
  rare: [],
  size: 9,
  rarities: {},
  rare_display: [],
  randomized: true
};
export const RANDOM_PACK_TEXT =
  'Nine randomized cards: new names, art, stats and effects, made for you when you open it. Randomized cards last for this run only.';
// Randomized card ids live in 191,000,000-200,999,999 (random_cards.py): run cards below 199,000,000, Draft Duels cards above.
const RANDOM_ID_FIRST = 191000000;
const RANDOM_ID_END = 201000000;
const DRAFT_RANDOM_ID_FIRST = 199000000;
// Ids below this are real cards (art donors); above are made-up ones.
const REAL_CARD_ID_END = 100000000;
// JPEG quality of a drawn randomized card picture.
const CARD_JPEG_QUALITY = 0.9;
// Background drawing: cards per batch, the wait (ms) between batches and before the first.
const BACKGROUND_BATCH = 3;
const BACKGROUND_STEP_MS = 120;
const BACKGROUND_FIRST_MS = 400;
// The hat loader's fade-out (ms) before it is removed (its CSS transition is .2s).
const HAT_FADE_MS = 220;
export const isRandomCard = id => {
  const numericId = Number(id);
  return numericId >= RANDOM_ID_FIRST && numericId < RANDOM_ID_END;
};
// Draft Duels' Random Pack cards (199,000,000 and up, collector-rules.js randomBlock) belong to the match, not to a run:
// switching runs never clears them (addDraftRandomCards).
const isDraftCard = id => Number(id) >= DRAFT_RANDOM_ID_FIRST && isRandomCard(id);
// A run's randomized card (not a Draft Duels one).
const isRunCard = id => isRandomCard(id) && !isDraftCard(id);

const entries = new Map(); // id -> {card, script}
const drawn = new Set(); // ids whose picture is ready in cardImages
const pending = new Map(); // id -> promise of its drawing
let loadedKey = '',
  runKey = '',
  generation = 0,
  cardTables = null,
  realCards = null,
  fontsReady = null;

// content, cardsById and cardImages are mobile.js's shared card tables.
export function setupRandomCards(context) {
  cardTables = context;
}

// Called after every command: when the run's randomized cards changed, fetch them (fetchCards bypasses the command queue).
// Every run numbers its randomized cards from the same first id, so a different run (another save slot, a new run)
// starts from a clean slate: a picture drawn for the old run's card must never show on the new run's card with that id
// (user, 2026-11-15: the art said "Toon World", the card was "Phantom Ghost").
export async function syncRandomCards(wanted, fetchCards) {
  wanted = wanted || '';
  if (wanted === loadedKey || !cardTables) return false;
  const run = wanted.split(':')[0];
  if (!wanted || run !== runKey) clearRandomCards();
  if (!wanted) return true;
  const result = await fetchCards();
  if ((result?.key || wanted).split(':')[0] !== run) return true;
  installRandomCards(result?.cards || []);
  loadedKey = result?.key || wanted;
  runKey = run;
  return true;
}

// Removes the run's randomized cards from the content, the card index and the pictures; Draft cards stay.
function clearRandomCards() {
  const { content, cardsById, cardImages } = cardTables;
  generation++;
  backgroundQueue = [];
  content.cards = content.cards.filter(card => !isRunCard(card.id));
  for (const id of [...entries.keys()]) {
    if (isDraftCard(id)) continue;
    cardsById.delete(id);
    if (drawn.has(id)) URL.revokeObjectURL(cardImages.get(id));
    cardImages.delete(id);
    entries.delete(id);
    drawn.delete(id);
    pending.delete(id);
  }
  loadedKey = '';
  runKey = '';
}

// Swaps the run's randomized cards into content.cards, cardsById and cardImages (donor art until drawn).
function installRandomCards(list) {
  const { content, cardsById, cardImages } = cardTables;
  realCards ??= content.cards.filter(card => card.id < REAL_CARD_ID_END);
  const fresh = new Set(list.map(entry => entry.card.id));
  // A different run's cards go; cards already drawn for this run keep their picture.
  for (const id of [...entries.keys()])
    if (isRunCard(id) && !fresh.has(id)) {
      cardsById.delete(id);
      if (drawn.has(id)) URL.revokeObjectURL(cardImages.get(id));
      cardImages.delete(id);
      entries.delete(id);
      drawn.delete(id);
      pending.delete(id);
    }
  content.cards = content.cards.filter(card => !isRunCard(card.id) || fresh.has(card.id));
  const known = new Set(content.cards.map(card => card.id));
  for (const entry of list) {
    const id = entry.card.id;
    entries.set(id, entry);
    cardsById.set(id, entry.card);
    keepEnglish(entry.card.desc); // never partly translated
    if (entry.card.randomized?.bootleg) keepEnglish(entry.card.name); // bootleg names stay as written in every language (Discord Dec 11)
    if (!known.has(id)) content.cards.push(entry.card);
    if (!drawn.has(id)) cardImages.set(id, `assets/cards/${entry.card.randomized.art_from}.jpg`);
  }
}

// Draft Duels and Tag (2026-11-16): Random Pack cards built from shared seeds (random_cards.draft_cards).
// Adds or replaces them; a card drawn before keeps its picture unless its data changed (a new match reuses ids).
export function addDraftRandomCards(list) {
  if (!cardTables) return;
  const { content, cardsById, cardImages } = cardTables;
  realCards ??= content.cards.filter(card => card.id < REAL_CARD_ID_END);
  content.cards = [...content.cards];
  const known = new Map(content.cards.map((card, i) => [card.id, i]));
  for (const entry of list) {
    const id = entry.card.id,
      old = entries.get(id);
    if (old && old.script === entry.script && old.card.name === entry.card.name) continue;
    if (drawn.has(id)) URL.revokeObjectURL(cardImages.get(id));
    drawn.delete(id);
    pending.delete(id);
    entries.set(id, entry);
    cardsById.set(id, entry.card);
    keepEnglish(entry.card.desc);
    if (entry.card.randomized?.bootleg) keepEnglish(entry.card.name); // Discord Dec 11
    if (known.has(id)) content.cards[known.get(id)] = entry.card;
    else content.cards.push(entry.card);
    cardImages.set(id, `assets/cards/${entry.card.randomized.art_from}.jpg`);
  }
}

// Before a duel starts: the engine learns the randomized cards' data and scripts (randomizer.lua is in scripts.json).
// Extra: card.data.race is a BigInt in the engine, and each card's Lua is stored as c<id>.lua.
export function prepareEngine(engine) {
  for (const [id, { card, script }] of entries) {
    engine.cards.set(id, card);
    engine.data[id] = { ...card.data, race: BigInt(card.data.race) };
    engine.scripts[`c${id}.lua`] = script;
  }
}

// Resolves with the loaded <img>, or rejects with a readable error.
const loadImage = src =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(Error('Could not load ' + src));
    image.src = src;
  });

// Draws one card's picture on a canvas from a donor frame, art and orb picture plus the card text, and stores it as a
// blob URL. Skips the result if the run changed meanwhile (generation).
async function drawOne(id) {
  const entry = entries.get(id),
    started = generation;
  if (!entry) return;
  fontsReady ??= Promise.all([
    document.fonts.load('600 20px "YGO Card Name"'),
    document.fonts.load('500 20px "YGO Card Text"')
  ]).catch(() => {});
  await fontsReady;
  await cardFacesReady(currentLanguage()); // the card typefaces for this language (2026-12-10)
  const donors = donorsFor(entry.card, realCards);
  const [frame, art, orb] = await Promise.all([
    loadImage(`assets/cards/${donors.frame}.jpg`),
    loadImage(`assets/cards/${donors.art}.jpg`),
    donors.orb ? loadImage(`assets/cards/${donors.orb}.jpg`) : null
  ]);
  const lang = currentLanguage(),
    shown = inLanguage(entry.card);
  const canvas = drawRandomizedCard(
    document.createElement('canvas'),
    shown,
    { frame, art, orb, keepStars: donors.keepStars },
    { name: 'YGO Card Name', text: 'YGO Card Text' },
    { lang, locale: currentLocale() }
  );
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', CARD_JPEG_QUALITY));
  // The run changed while this was drawing: the picture belongs to a card that is gone.
  if (started !== generation || entries.get(id) !== entry) return;
  // A picture drawn again in another language replaces the old one on screen.
  const old = drawn.has(id) ? cardTables.cardImages.get(id) : null,
    url = URL.createObjectURL(blob);
  cardTables.cardImages.set(id, url);
  drawn.add(id);
  if (currentLanguage() === lang) stale.delete(id);
  if (old && old !== url) {
    for (const img of document.querySelectorAll('img'))
      if (img.src === old || img.getAttribute('src') === old) img.src = url;
    URL.revokeObjectURL(old);
  }
}
// The card as its picture shows it: name, text and type line in the player's language (2026-11-29).
function inLanguage(card) {
  if (currentLanguage() === 'en') return card;
  const randomized = card.randomized || {},
    line =
      randomized.type_line &&
      randomized.type_line.replace(/[^[\]\/]+/g, part => {
        const word = part.trim();
        return part.replace(word, t(word) ?? word);
      });
  return {
    ...card,
    name: t(card.name) ?? card.name,
    desc: randomCardText(card.desc) ?? card.desc,
    randomized: { ...randomized, type_line: line || randomized.type_line }
  };
}
// A new language, or its randomized-card table arriving, draws the pictures again (the old one shows meanwhile).
const stale = new Set();
onRandomText(() => {
  const ids = [...drawn];
  if (!ids.length) return;
  for (const id of ids) stale.add(id);
  drawInBackground(ids);
});

// Draw these cards' pictures (each once per session). Resolves when all are ready; failures keep the donor scan.
export function drawRandomCards(ids) {
  const jobs = [];
  for (const raw of new Set(ids)) {
    const id = Number(raw);
    if (!isRandomCard(id) || (drawn.has(id) && !stale.has(id)) || !entries.has(id)) continue;
    if (!pending.has(id))
      pending.set(
        id,
        drawOne(id)
          .catch(() => {})
          .finally(() => pending.delete(id))
      );
    jobs.push(pending.get(id));
  }
  return Promise.all(jobs);
}

// True when some of these ids are randomized cards without a picture yet (callers then show the hat loader).
export const needsDrawing = ids =>
  ids.some(id => isRandomCard(id) && entries.has(Number(id)) && !drawn.has(Number(id)));

// The run's own cards, a few at a time while the player is busy elsewhere, so the deck editor shows real pictures.
let backgroundQueue = [],
  backgroundTimer = 0;
// Queues these cards' pictures and draws three every 120 ms (the first batch after 400 ms).
export function drawInBackground(ids) {
  backgroundQueue = [
    ...new Set([
      ...backgroundQueue,
      ...ids.map(Number).filter(id => isRandomCard(id) && (!drawn.has(id) || stale.has(id)))
    ])
  ];
  if (!backgroundTimer && backgroundQueue.length) backgroundTimer = setTimeout(step, BACKGROUND_FIRST_MS);
  // One background batch; reschedules itself while cards are left.
  async function step() {
    backgroundTimer = 0;
    const batch = backgroundQueue.splice(0, BACKGROUND_BATCH);
    await drawRandomCards(batch);
    if (backgroundQueue.length) backgroundTimer = setTimeout(step, BACKGROUND_STEP_MS);
  }
}

// The hat (user, 2026-11-15): shown while randomized cards are made or drawn. It shakes in a beam of light for at least
// minimum ms and stops as soon as the work is done after that.
let hatStyle = false;
export async function hatLoading(work, { minimum = 1000, title = '' } = {}) {
  if (!hatStyle) {
    hatStyle = true;
    const style = document.createElement('style');
    style.textContent = HAT_CSS;
    document.head.append(style);
  }
  // A modal <dialog> sits in the top layer, above any window already open (a purchases list, a reward screen).
  const loader = document.createElement('dialog');
  loader.className = 'random-hat-loader';
  loader.setAttribute('role', 'status');
  loader.innerHTML = `<div class="rh-rays"></div><div class="rh-glow"></div><img class="rh-hat" src="assets/random-hat.png" alt="">${title ? `<p class="rh-title">${title}</p>` : ''}`;
  loader.addEventListener('cancel', event => event.preventDefault());
  document.body.append(loader);
  loader.showModal();
  try {
    const [result] = await Promise.all([
      typeof work === 'function' ? work() : work,
      new Promise(resolve => setTimeout(resolve, minimum))
    ]);
    return result;
  } finally {
    loader.classList.add('rh-done');
    setTimeout(() => {
      loader.close();
      loader.remove();
    }, HAT_FADE_MS);
  }
}
// Styles of the hat loader, added to <head> once; class names rh-* belong to it alone.
const HAT_CSS = `.random-hat-loader{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;color:inherit;background:radial-gradient(circle at 50% 46%,#2a1a6ef2,#07051afa 70%);animation:rh-in .18s ease-out}
.random-hat-loader[open]{display:grid;place-items:center}
.random-hat-loader::backdrop{background:transparent}
.random-hat-loader.rh-done{opacity:0;transition:opacity .2s}
.rh-rays{position:absolute;left:50%;top:46%;width:150vmax;height:150vmax;transform:translate(-50%,-50%);background:repeating-conic-gradient(from 0deg,#ffe9a826 0deg 6deg,transparent 6deg 18deg,#c9a6ff26 18deg 24deg,transparent 24deg 36deg);animation:rh-spin 6s linear infinite;-webkit-mask:radial-gradient(circle,#000 0,#0000 60%);mask:radial-gradient(circle,#000 0,#0000 60%)}
.rh-glow{position:absolute;left:50%;top:46%;width:min(70vmin,420px);height:min(70vmin,420px);transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle,#fff9 0,#ffe9a855 30%,#0000 70%);animation:rh-pulse .9s ease-in-out infinite alternate}
.rh-hat{position:absolute;left:50%;top:46%;width:min(46vmin,280px);transform:translate(-50%,-50%);filter:drop-shadow(0 0 16px #fffb) drop-shadow(0 10px 14px #0009);animation:rh-shake .5s ease-in-out infinite}
.rh-title{position:absolute;left:0;right:0;top:calc(46% + min(30vmin,190px));margin:0;text-align:center;font:clamp(22px,5vmin,34px)/1 "YGO Display",sans-serif;letter-spacing:.12em;color:#fff;text-shadow:0 0 10px #c9a6ff,0 2px 6px #000}
@keyframes rh-in{from{opacity:0}}
@keyframes rh-spin{to{transform:translate(-50%,-50%) rotate(360deg)}}
@keyframes rh-pulse{from{opacity:.65;transform:translate(-50%,-50%) scale(.92)}to{opacity:1;transform:translate(-50%,-50%) scale(1.06)}}
@keyframes rh-shake{0%,100%{transform:translate(-50%,-50%) rotate(-5deg)}20%{transform:translate(-52%,-51%) rotate(4deg)}40%{transform:translate(-48%,-50%) rotate(-4deg)}60%{transform:translate(-51%,-52%) rotate(5deg)}80%{transform:translate(-49%,-50%) rotate(-3deg)}}
@media (prefers-reduced-motion:reduce){.rh-rays,.rh-hat,.rh-glow{animation:none}}`;
