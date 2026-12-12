// The pack-opening screen shown after a pack is won or bought (imported by mobile.js, draft-ui.js and tag-ui.js). Presentation only.
import { forcedUltra as ULTRA_RARE, shineOf } from './ultra-rarity.js';
// CSS classes for a card's rarity (rare / super-rare / ultra / secret); styles are in mobile.css
const shineClass = shine =>
  `${shine.rare ? 'rare' : ''} ${shine.superRare ? 'super-rare' : ''} ${shine.ultra ? 'ultra' : ''} ${shine.secret ? 'secret' : ''}`;
import { buzz } from './juice.js';
// Every delay of this screen is stretched by this factor (the times below are before the stretch).
const TIME_STRETCH = 1.2;
// The particle burst: dots for a rare pull / a plain one, spread by the golden angle (radians); it is removed after BURST_MS.
const BURST_DOTS_RARE = 28,
  BURST_DOTS = 42,
  GOLDEN_ANGLE = 2.39996,
  BURST_MS = 1400;
// How long the money rain of an Ultra Rare stays, and the phone buzz (ms) that comes with it.
const MONEY_RAIN_MS = 9000,
  JACKPOT_BUZZ_MS = 60;
// The pack tears open for TEAR_MS, then the cards turn over one by one: the first after FIRST_REVEAL_MS, then every REVEAL_GAP_MS.
const TEAR_MS = 650,
  FIRST_REVEAL_MS = 200,
  REVEAL_GAP_MS = 210;
// Decorative dust specks behind the dealt cards and sparks around the closed pack.
const DUST_SPECKS = 22,
  PACK_SPARKS = 16;
// active = the close function of the open screen (so a new one closes it); rainReady = the preloaded money-rain image
let active = null,
  rainReady = null;
// content.cards -> Map(id -> card), built once per card list
const cardIndexes = new WeakMap();
const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Open all (2026-11-14): the cards a pool held before these packs were added, for the summary's NEW markers. `pool` is
// the pool after the packs were awarded; a pool missing any pulled copy is not that, so no markers are guessed.
// Set of the cards held before these packs were added (for the NEW markers), or null when `pool` does not contain every pulled copy.
export function ownedBefore(pool, packs) {
  if (!Array.isArray(pool)) return null;
  const left = new Map();
  for (const id of pool) left.set(id, (left.get(id) || 0) + 1);
  for (const pack of packs || [])
    for (const id of pack.cards || []) {
      const count = left.get(id) || 0;
      if (!count) return null;
      left.set(id, count - 1);
    }
  return new Set([...left].filter(([, count]) => count > 0).map(([id]) => id));
}
// Presentation only: every card is already awarded and saved before this opens.
// `owned` (a Set of card ids held before these packs, or null) marks NEW cards in the Open all summary.
// skip (Settings → Gameplay "Skip Pack Animations", itch.io request; user 2026-11-22): straight to the Open all summary.
// Shows the packs one by one (tap to open, reveal cards, Next) or all at once; returns finish(), which closes the screen. Calls done() when it ends.
// Cards in each pack are re-ordered so forced-Ultra cards come last (the big reveal). `image(id)` gives a card picture URL, `inspect(id)` opens the card viewer.
export function openPacks({
  packs,
  content,
  image,
  inspect,
  sound = () => {},
  stopSound = () => {},
  done = () => {},
  owned = null,
  skip = false
}) {
  active?.();
  if (!packs.length) {
    done();
    return;
  }
  let cardsById = cardIndexes.get(content.cards);
  if (!cardsById) {
    cardsById = new Map(content.cards.map(card => [card.id, card]));
    cardIndexes.set(content.cards, cardsById);
  }
  packs = packs.map(pack => {
    const order = new Map();
    (pack.cards || []).forEach((id, position) => {
      if (!order.has(id)) order.set(id, position);
    });
    return {
      ...pack,
      cards: [...(pack.cards || [])].sort(
        (a, b) => Number(ULTRA_RARE.has(a)) - Number(ULTRA_RARE.has(b)) || order.get(a) - order.get(b)
      )
    };
  });
  const dialog = document.createElement('dialog');
  dialog.className = 'pack-theatre';
  document.body.append(dialog);
  // The money rain (2.2 MB, 149 frames) was first fetched and decoded on the frame an Ultra Rare turned over (player
  // report 2026-11-11: pack openings lag on an Ultra Rare). It is loaded while the pack is still closed instead.
  if (
    !rainReady &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    packs.some(opened => {
      const pack = content.packs.find(entry => entry.id === opened.id);
      return opened.cards.some(id => ULTRA_RARE.has(id) || (!!pack?.mod_rarity && shineOf(pack, id).ultra));
    })
  ) {
    rainReady = new Image();
    rainReady.src = 'assets/effects/money-rain.gif';
    rainReady.decode?.().catch(() => {});
  }
  let index = 0,
    revealed = 0,
    timers = [],
    closed = false,
    opening = false,
    jackpot = false;
  // setTimeout that does nothing once the screen is closed; all times are stretched by TIME_STRETCH
  const later = (task, ms) =>
    timers.push(
      setTimeout(() => {
        if (!closed) task();
      }, ms * TIME_STRETCH)
    );
  // Cancels every pending timer of this screen.
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  // Closes the screen once: stops timers and sound, removes the dialog, then calls done().
  const finish = () => {
    if (closed) return;
    closed = true;
    clear();
    stopSound();
    dialog.close();
    dialog.remove();
    if (active === finish) active = null;
    done();
  };
  active = finish;
  // Particle burst (CSS-animated dots, spread by the 2.39996 rad golden angle) around the pack; gold for rare pulls. Skipped with reduced motion.
  function burst(rare = false) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const particles = document.createElement('div');
    particles.className = 'pack-burst' + (rare ? ' gold' : '');
    particles.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < (rare ? BURST_DOTS_RARE : BURST_DOTS); i++) {
      const dot = document.createElement('i'),
        angle = i * GOLDEN_ANGLE,
        distance = 70 + (i % 7) * 22;
      dot.style.setProperty('--dx', Math.cos(angle) * distance + 'px');
      dot.style.setProperty('--dy', Math.sin(angle) * distance + 'px');
      dot.style.setProperty('--delay', (i % 5) * 0.025 + 's');
      particles.append(dot);
    }
    dialog.append(particles);
    later(() => particles.remove(), BURST_MS);
  }
  // The content.packs entry of the pack being opened; ids: the cards it gave.
  const info = () => content.packs.find(pack => pack.id === packs[index].id);
  const ids = () => packs[index].cards || [];
  // The card at `position` face down: a button (data-reveal="position") with the rarity's shine class and label.
  function cardMarkup(id, position) {
    const shine = shineOf(info(), id);
    return `<button class="pack-pull ${shineClass(shine)}" data-reveal="${position}" data-label="${esc(shine.label)}" aria-label="Reveal card ${position + 1}"><img src="assets/card-back.jpg" alt="Face-down card"><span>?</span></button>`;
  }
  // Turns over the next card: marks it inspectable, plays the rarity sound, and the first Ultra of a pack also starts the money rain and a phone buzz.
  function revealOne() {
    if (revealed >= ids().length) return;
    const position = revealed++,
      id = ids()[position],
      tile = dialog.querySelector(`[data-reveal="${position}"]`),
      card = cardsById.get(id);
    tile.classList.add('turned');
    tile.dataset.inspect = id;
    tile.setAttribute('aria-label', 'Inspect ' + (card?.name || 'card'));
    tile.innerHTML = `<img src="${image(id)}" alt="${esc(card?.name)}"><span>${esc(card?.name)}</span>${tile.dataset.label ? `<b>${esc(tile.dataset.label)}</b>` : ''}`;
    if (tile.classList.contains('ultra')) {
      tile.insertAdjacentHTML(
        'beforeend',
        '<i class="card-sparkles" aria-hidden="true">✦<em>✧</em><strong>✦</strong></i>'
      );
      burst(true);
      if (!jackpot) {
        jackpot = true;
        sound('pack-rare');
        buzz(JACKPOT_BUZZ_MS);
        // flag/Discord Nov 30b (Voda): a background, not a stretched <img>, so portrait repeats the 16:9 rain instead of
        // stretching it (mobile.css .pack-money).
        const rain = document.createElement('div');
        rain.className = 'pack-money';
        rain.style.backgroundImage = "url('assets/effects/money-rain.gif')";
        rain.setAttribute('aria-hidden', 'true');
        dialog.append(rain);
        later(() => rain.remove(), MONEY_RAIN_MS);
      }
    } else sound(tile.classList.contains('rare') ? 'rare-shimmer' : 'card-reveal');
    dialog.querySelector('.pack-progress').textContent = `${revealed} / ${ids().length} revealed`;
    if (revealed === ids().length) {
      dialog.querySelector('.pack-next').hidden = false;
      dialog.querySelector('.pack-skip').hidden = true;
      dialog.classList.add('all-revealed');
    }
  }
  // "Reveal all": opens the pack if needed and turns over every remaining card at once.
  function revealAll() {
    if (!opening) open(true);
    clear();
    dialog.querySelectorAll('.pack-burst,.pack-money').forEach(effect => effect.remove());
    while (revealed < ids().length) {
      revealOne();
    }
  }
  // Open all: every remaining pack at once, as one grid grouped by pack (each pack in its usual reveal order). No flips
  // or per-card effects, lazy images, one sound for the lot; the cards are the ones already awarded, as in each pack.
  // "Open all": shows every remaining pack as one summary grid.
  function openAll() {
    clear();
    stopSound();
    dialog.querySelectorAll('.pack-burst,.pack-money').forEach(effect => effect.remove());
    dialog.classList.remove('opening');
    dialog.classList.add('pack-summary-view', 'all-revealed');
    const rest = packs.slice(index),
      seen = new Set(),
      tiers = { ultra: false, rare: false };
    let total = 0,
      fresh = 0;
    // One pack's section of the Open-all summary grid.
    const group = pack => {
      const packInfo = content.packs.find(entry => entry.id === pack.id);
      return `<section class="pack-summary-group"><h3>${esc(packInfo?.name || 'Your cards')}</h3><div class="pack-summary-grid">${(
        pack.cards || []
      )
        .map(id => {
          const card = cardsById.get(id),
            shine = shineOf(packInfo, id),
            { rare, ultra } = shine,
            isNew = !!owned && !owned.has(id) && !seen.has(id);
          seen.add(id);
          total++;
          if (isNew) fresh++;
          if (ultra) tiers.ultra = true;
          else if (rare) tiers.rare = true;
          return `<button class="pack-summary-card ${shineClass(shine)}" data-inspect="${id}" aria-label="Inspect ${esc(card?.name || 'card')}"><img src="${image(id)}" alt="${esc(card?.name)}" loading="lazy" decoding="async"><span>${esc(card?.name)}</span>${shine.label ? `<b class="pack-summary-rarity">${esc(shine.label)}</b>` : ''}${isNew ? '<b class="new-card-marker">NEW</b>' : ''}</button>`;
        })
        .join('')}</div></section>`;
    };
    const body = rest.map(group).join('');
    dialog.innerHTML = `<header><div><small>ALL ${rest.length} PACKS</small><h2>All your pulls</h2></div><button class="pack-close">Close</button></header><div class="pack-stage pack-summary">${body}</div><footer><span class="pack-progress">${owned ? `${total} cards · ${fresh} new` : `${total} cards`}</span><button class="pack-next primary">Continue</button></footer>`;
    index = packs.length - 1;
    opening = true;
    if (tiers.ultra) {
      burst(true);
      sound('pack-rare');
      buzz(JACKPOT_BUZZ_MS);
    } else sound(tiers.rare ? 'rare-shimmer' : 'card-reveal');
    dialog.querySelector('.pack-next')?.focus({ preventScroll: true });
  }
  // Opens the pack: tear animation, then deals the face-down cards; instant skips the animation and the staggered reveals.
  function open(instant = false) {
    if (opening) return;
    opening = true;
    dialog.classList.add('opening');
    burst();
    sound('pack-rustle');
    dialog.querySelector('.pack-open').disabled = true;
    dialog.querySelector('.pack-open-all')?.remove();
    // Puts the cards face down on the stage, then turns them over one by one (REVEAL_GAP_MS apart before the stretch).
    const deal = () => {
      dialog.querySelector('.pack-stage').innerHTML =
        `<div class="pack-reveal-dust" aria-hidden="true">${Array.from({ length: DUST_SPECKS }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><div class="pack-pulls">${ids().map(cardMarkup).join('')}</div>`;
      dialog.querySelector('.pack-skip').hidden = false;
      if (!instant) ids().forEach((_, i) => later(revealOne, FIRST_REVEAL_MS + i * REVEAL_GAP_MS));
    };
    if (instant) deal();
    else later(deal, TEAR_MS);
  }
  // Draws the closed pack (booster `index`) with its Open buttons.
  function show() {
    clear();
    stopSound();
    opening = false;
    revealed = 0;
    jackpot = false;
    dialog.classList.remove('opening', 'all-revealed');
    const packInfo = info();
    dialog.innerHTML = `<header><div><small>BOOSTER ${index + 1} / ${packs.length}</small><h2>${esc(packInfo?.name || 'Your cards')}</h2></div><button class="pack-close">Close</button></header><div class="pack-stage"><div class="pack-aura" aria-hidden="true"></div><div class="pack-sparks" aria-hidden="true">${Array.from({ length: PACK_SPARKS }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><button class="pack-open" aria-label="Open pack"><span class="pack-tear-art"><img class="pack-tear-body" src="${packInfo ? 'assets/packs/' + packInfo.id + '.jpg' : 'assets/card-back.jpg'}" alt="${esc(packInfo?.name || 'Cards')}"><img class="pack-tear-top" src="${packInfo ? 'assets/packs/' + packInfo.id + '.jpg' : 'assets/card-back.jpg'}" alt="" aria-hidden="true"><i class="pack-tear-seam" aria-hidden="true"></i></span><strong>OPEN PACK</strong></button>${packs.length - index > 1 ? `<button class="pack-open-all">Open all (${packs.length - index})</button>` : ''}</div><footer><span class="pack-progress">Your cards are already in your collection</span><button class="pack-skip" hidden>Reveal all</button><button class="pack-next primary" hidden>${index + 1 < packs.length ? 'Next pack' : 'Continue'}</button></footer>`;
  }
  dialog.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    e.stopPropagation();
    if (button.dataset.inspect) {
      inspect(Number(button.dataset.inspect));
      return;
    }
    if (button.classList.contains('pack-close')) finish();
    else if (button.classList.contains('pack-open')) open();
    else if (button.classList.contains('pack-open-all')) openAll();
    else if (button.classList.contains('pack-skip')) revealAll();
    else if (button.classList.contains('pack-next')) {
      index++;
      index < packs.length ? show() : finish();
    }
  });
  dialog.addEventListener('contextmenu', e => {
    const card = e.target.closest('[data-reveal],.pack-summary-card');
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.button === 2 && e.pointerType !== 'touch' && card.dataset.inspect) inspect(Number(card.dataset.inspect));
  });
  dialog.addEventListener('cancel', e => {
    e.preventDefault();
    finish();
  });
  show();
  dialog.showModal();
  if (skip) openAll();
  return finish;
}
