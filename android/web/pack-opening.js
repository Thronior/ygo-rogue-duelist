// The pack-opening screen shown after a pack is won or bought (imported by mobile.js, draft-ui.js and tag-ui.js). Presentation only.
import { forcedUltra as ULTRA_RARE, shineOf } from './ultra-rarity.js';
// CSS classes for a card's rarity (rare / super-rare / ultra / secret); styles are in mobile.css
const shineClass = s =>
  `${s.rare ? 'rare' : ''} ${s.superRare ? 'super-rare' : ''} ${s.ultra ? 'ultra' : ''} ${s.secret ? 'secret' : ''}`;
import { buzz } from './juice.js';
// active = the close function of the open screen (so a new one closes it); rainReady = the preloaded money-rain image
let active = null,
  rainReady = null;
// content.cards -> Map(id -> card), built once per card list
const cardIndexes = new WeakMap();
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// Open all (2026-11-14): the cards a pool held before these packs were added, for the summary's NEW markers. `pool` is
// the pool after the packs were awarded; a pool missing any pulled copy is not that, so no markers are guessed.
// Set of the cards held before these packs were added (for the NEW markers), or null when `pool` does not contain every pulled copy.
export function ownedBefore(pool, packs) {
  if (!Array.isArray(pool)) return null;
  const left = new Map();
  for (const id of pool) left.set(id, (left.get(id) || 0) + 1);
  for (const p of packs || [])
    for (const id of p.cards || []) {
      const n = left.get(id) || 0;
      if (!n) return null;
      left.set(id, n - 1);
    }
  return new Set([...left].filter(([, n]) => n > 0).map(([id]) => id));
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
    cardsById = new Map(content.cards.map(c => [c.id, c]));
    cardIndexes.set(content.cards, cardsById);
  }
  packs = packs.map(p => {
    const order = new Map();
    (p.cards || []).forEach((id, i) => {
      if (!order.has(id)) order.set(id, i);
    });
    return {
      ...p,
      cards: [...(p.cards || [])].sort(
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
    packs.some(p => {
      const pack = content.packs.find(x => x.id === p.id);
      return p.cards.some(id => ULTRA_RARE.has(id) || (!!pack?.mod_rarity && shineOf(pack, id).ultra));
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
  // setTimeout that does nothing once the screen is closed; all times are stretched by 1.2
  const later = (fn, ms) =>
    timers.push(
      setTimeout(() => {
        if (!closed) fn();
      }, ms * 1.2)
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
    const fx = document.createElement('div');
    fx.className = 'pack-burst' + (rare ? ' gold' : '');
    fx.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < (rare ? 28 : 42); i++) {
      const dot = document.createElement('i'),
        angle = i * 2.39996,
        distance = 70 + (i % 7) * 22;
      dot.style.setProperty('--dx', Math.cos(angle) * distance + 'px');
      dot.style.setProperty('--dy', Math.sin(angle) * distance + 'px');
      dot.style.setProperty('--delay', (i % 5) * 0.025 + 's');
      fx.append(dot);
    }
    dialog.append(fx);
    later(() => fx.remove(), 1400);
  }
  // The content.packs entry of the pack being opened; ids: the cards it gave.
  const info = () => content.packs.find(p => p.id === packs[index].id);
  const ids = () => packs[index].cards || [];
  // Card n face down: a button (data-reveal="n") with the rarity's shine class and label.
  function cardMarkup(id, n) {
    const s = shineOf(info(), id);
    return `<button class="pack-pull ${shineClass(s)}" data-reveal="${n}" data-label="${esc(s.label)}" aria-label="Reveal card ${n + 1}"><img src="assets/card-back.jpg" alt="Face-down card"><span>?</span></button>`;
  }
  // Turns over the next card: marks it inspectable, plays the rarity sound, and the first Ultra of a pack also starts the money rain and a phone buzz.
  function revealOne() {
    if (revealed >= ids().length) return;
    const n = revealed++,
      id = ids()[n],
      el = dialog.querySelector(`[data-reveal="${n}"]`),
      c = cardsById.get(id);
    el.classList.add('turned');
    el.dataset.inspect = id;
    el.setAttribute('aria-label', 'Inspect ' + (c?.name || 'card'));
    el.innerHTML = `<img src="${image(id)}" alt="${esc(c?.name)}"><span>${esc(c?.name)}</span>${el.dataset.label ? `<b>${esc(el.dataset.label)}</b>` : ''}`;
    if (el.classList.contains('ultra')) {
      el.insertAdjacentHTML(
        'beforeend',
        '<i class="card-sparkles" aria-hidden="true">✦<em>✧</em><strong>✦</strong></i>'
      );
      burst(true);
      if (!jackpot) {
        jackpot = true;
        sound('pack-rare');
        buzz(60);
        /* flag/Discord Nov 30b (Voda): a background, not a stretched <img>, so portrait repeats the 16:9 rain instead of stretching it (mobile.css .pack-money). */ const rain =
          document.createElement('div');
        rain.className = 'pack-money';
        rain.style.backgroundImage = "url('assets/effects/money-rain.gif')";
        rain.setAttribute('aria-hidden', 'true');
        dialog.append(rain);
        later(() => rain.remove(), 9000);
      }
    } else sound(el.classList.contains('rare') ? 'rare-shimmer' : 'card-reveal');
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
    dialog.querySelectorAll('.pack-burst,.pack-money').forEach(e => e.remove());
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
    dialog.querySelectorAll('.pack-burst,.pack-money').forEach(e => e.remove());
    dialog.classList.remove('opening');
    dialog.classList.add('pack-summary-view', 'all-revealed');
    const rest = packs.slice(index),
      seen = new Set(),
      tiers = { ultra: false, rare: false };
    let total = 0,
      fresh = 0;
    // One pack's section of the Open-all summary grid.
    const group = pack => {
      const p = content.packs.find(x => x.id === pack.id);
      return `<section class="pack-summary-group"><h3>${esc(p?.name || 'Your cards')}</h3><div class="pack-summary-grid">${(
        pack.cards || []
      )
        .map(id => {
          const c = cardsById.get(id),
            s = shineOf(p, id),
            { rare, ultra } = s,
            isNew = !!owned && !owned.has(id) && !seen.has(id);
          seen.add(id);
          total++;
          if (isNew) fresh++;
          if (ultra) tiers.ultra = true;
          else if (rare) tiers.rare = true;
          return `<button class="pack-summary-card ${shineClass(s)}" data-inspect="${id}" aria-label="Inspect ${esc(c?.name || 'card')}"><img src="${image(id)}" alt="${esc(c?.name)}" loading="lazy" decoding="async"><span>${esc(c?.name)}</span>${s.label ? `<b class="pack-summary-rarity">${esc(s.label)}</b>` : ''}${isNew ? '<b class="new-card-marker">NEW</b>' : ''}</button>`;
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
      buzz(60);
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
    // Puts the cards face down on the stage, then turns them over one by one (210 ms apart before the 1.2 stretch).
    const deal = () => {
      dialog.querySelector('.pack-stage').innerHTML =
        `<div class="pack-reveal-dust" aria-hidden="true">${Array.from({ length: 22 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><div class="pack-pulls">${ids().map(cardMarkup).join('')}</div>`;
      dialog.querySelector('.pack-skip').hidden = false;
      if (!instant) ids().forEach((_, i) => later(revealOne, 200 + i * 210));
    };
    if (instant) deal();
    else later(deal, 650);
  }
  // Draws the closed pack (booster `index`) with its Open buttons.
  function show() {
    clear();
    stopSound();
    opening = false;
    revealed = 0;
    jackpot = false;
    dialog.classList.remove('opening', 'all-revealed');
    const p = info();
    dialog.innerHTML = `<header><div><small>BOOSTER ${index + 1} / ${packs.length}</small><h2>${esc(p?.name || 'Your cards')}</h2></div><button class="pack-close">Close</button></header><div class="pack-stage"><div class="pack-aura" aria-hidden="true"></div><div class="pack-sparks" aria-hidden="true">${Array.from({ length: 16 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><button class="pack-open" aria-label="Open pack"><span class="pack-tear-art"><img class="pack-tear-body" src="${p ? 'assets/packs/' + p.id + '.jpg' : 'assets/card-back.jpg'}" alt="${esc(p?.name || 'Cards')}"><img class="pack-tear-top" src="${p ? 'assets/packs/' + p.id + '.jpg' : 'assets/card-back.jpg'}" alt="" aria-hidden="true"><i class="pack-tear-seam" aria-hidden="true"></i></span><strong>OPEN PACK</strong></button>${packs.length - index > 1 ? `<button class="pack-open-all">Open all (${packs.length - index})</button>` : ''}</div><footer><span class="pack-progress">Your cards are already in your collection</span><button class="pack-skip" hidden>Reveal all</button><button class="pack-next primary" hidden>${index + 1 < packs.length ? 'Next pack' : 'Continue'}</button></footer>`;
  }
  dialog.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.inspect) {
      inspect(Number(b.dataset.inspect));
      return;
    }
    if (b.classList.contains('pack-close')) finish();
    else if (b.classList.contains('pack-open')) open();
    else if (b.classList.contains('pack-open-all')) openAll();
    else if (b.classList.contains('pack-skip')) revealAll();
    else if (b.classList.contains('pack-next')) {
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
