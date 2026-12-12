// Effects that scale with the numbers: LP danger, flames behind strong monsters, the hand-limit shake,
// damage that hits harder, finishers with voice lines, portrait reactions, heals, stat pops, the deck-out
// warning, chain escalation, summon weight, the coin tally, buying and the shop reroll reels.
// Only opacity and transforms animate. Loops are few (the flames are animated images, decoded off the
// main thread) and stop under reduced motion and Performance Mode. Compatibility mode never moves
// board elements. Callers keep their own pacing: nothing here blocks a duel cue.
import { shake, wallMs as wall } from './duel-motion.js';
import { assetURL } from './startup-assets.js';
import { effectOn } from './effect-options.js';
import { rewardWeight, rewardTextSpot, rewardTier } from './reward-text-layout.js';
import { pageRect, pageWidth, pageHeight } from './ui-zoom.js';
// ATK and damage numbers show ∞ at the 1,000,000 cap (stat-cap.js, 2026-12-01).
import { statText } from './stat-cap.js';

// Used by mobile.js, mod-boss-intro.js, mod-cosmetics-ui.js, pack-opening.js, presentation-polish.js, survey-results.js and tag-ui.js.
// html = the <html> element; its classes compatibility-mode and performance-mode switch effects off.
const html = document.documentElement;
// Current motion settings: reduced (OS Reduce Motion), lite (Performance or Compatibility mode), compat (Compatibility mode).
const prefs = () => {
  const compat = html.classList.contains('compatibility-mode');
  return {
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    lite: compat || html.classList.contains('performance-mode'),
    compat
  };
};
// Limits value to the range min..max.
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// Style pixels: UI Scale zooms the page, so every measured rect goes through pageRect (ui-zoom.js).
// Centre of an element in page pixels, plus its rect
const center = element => {
  const rect = pageRect(element);
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r: rect };
};
// Adds a throw-away decorative <div>/<span> (hidden from screen readers) to the page; play() removes it when its animation ends.
function temp(tag, className, parent = document.body) {
  const element = document.createElement(tag);
  element.className = className;
  element.setAttribute('aria-hidden', 'true');
  parent.append(element);
  return element;
}
// Runs a Web Animation on a temporary element and removes the element afterwards, even if the animation is cancelled.
function play(element, frames, options) {
  const animation = element.animate(frames, options);
  animation.finished.catch(() => {}).finally(() => element.remove());
  return animation;
}
// Promise that resolves after `ms` milliseconds (real time)
const later = ms => new Promise(resolve => setTimeout(resolve, ms));
// The game supplies its player: (path,{loop,gain}) => voice or null. The blade is the negation slash;
// finisher voice lines are assets/sfx/kill-<word>.wav.
const SOUNDS = {
  perfect: 'assets/sfx/perfect-chime.wav',
  coin: 'assets/sfx/purchase-coins.wav',
  ding: 'assets/sfx/reward-ding.wav',
  'reroll-loop': 'assets/sfx/reward-reel.wav'
};
let player = () => null;
// mobile.js gives the effects player here; sounds stay silent until then.
export function setJuiceSound(effectsPlayer) {
  player = effectsPlayer;
}
// Any effect file at the effects volume (the survey results quiz).
export function effectSound(path, gain = 1) {
  return player(path, { gain });
}
// Finisher voices sit 3 dB above the other effects so they carry over the hit and the coin pickups.
// Plays a named effect or finisher voice through the game's player; loops play quieter (gain 0.55).
function sound(name, { loop = false } = {}) {
  const voice = name.startsWith('kill-') || name === 'you-lose',
    path = SOUNDS[name] || (voice ? `assets/sfx/${name}.wav` : null);
  return path ? player(path, { loop, gain: loop ? 0.55 : voice ? 1.4 : 1, voice }) : null;
}
// Fades a playing sound to silence over `ms`, then pauses it.
function fadeOut(voice, ms = 90) {
  if (!voice?.pause) return;
  const from = voice.volume,
    startedAt = performance.now();
  const step = () => {
    const progress = Math.min(1, (performance.now() - startedAt) / ms);
    voice.volume = from * (1 - progress);
    if (progress < 1) requestAnimationFrame(step);
    else voice.pause();
  };
  requestAnimationFrame(step);
}

// LP danger: each side of the field reddens as that player's LP drains; under 1000 it beats like a heart.
// Starting LP assumed when a side's is unknown.
const DEFAULT_START_LP = 8000;
// The heartbeat starts at CRITICAL_LP or at CRITICAL_LP_SHARE of the starting LP, whichever is lower.
const CRITICAL_LP = 1000;
const CRITICAL_LP_SHARE = 0.15;
// Static gradients whose opacity changes only when LP does.
// `lp` and `max` are [yours, opponent's] LP and starting LP.
export function lpDanger(main, lp, max) {
  if (!main) return;
  if (!effectOn('lp')) {
    main.querySelectorAll(':scope>.fx-danger').forEach(overlay => overlay.remove());
    main.querySelectorAll('.lpbar .life.fx-critical').forEach(life => life.classList.remove('fx-critical'));
    for (const player of [0, 1]) portraitOf(player)?.style.removeProperty('--danger');
    return;
  }
  for (const [player, side] of [
    [0, 'own'],
    [1, 'enemy']
  ]) {
    let overlay = main.querySelector(':scope>.fx-danger.' + side);
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'fx-danger ' + side;
      overlay.setAttribute('aria-hidden', 'true');
      main.prepend(overlay);
    }
    const start = Math.max(1, max[player] || DEFAULT_START_LP),
      lost = clamp(1 - lp[player] / start, 0, 1),
      strength = lost ** 1.6;
    overlay.style.opacity = (strength * 0.9).toFixed(3);
    overlay.style.transform = `scaleY(${(0.55 + 0.45 * lost).toFixed(3)})`;
    const critical = lp[player] > 0 && lp[player] <= Math.min(CRITICAL_LP, start * CRITICAL_LP_SHARE);
    overlay.classList.toggle('critical', critical);
    main
      .querySelector(player ? '.lpbar .life.enemy' : '.lpbar .life:not(.enemy)')
      ?.classList.toggle('fx-critical', critical);
    portraitOf(player)?.style.setProperty('--danger', (strength * 0.9).toFixed(3));
  }
}
// A pale "ghost" holds the old LP length and drains a beat after the bar.
// `from` and `to` are the bar fill (0..1) before and after the hit.
export function lpGhost(life, from, to) {
  if (!life || to >= from || prefs().reduced) return;
  life.querySelectorAll(':scope>.fx-ghost').forEach(oldGhost => oldGhost.remove());
  const ghost = document.createElement('span');
  ghost.className = 'fx-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  life.prepend(ghost);
  play(
    ghost,
    [{ transform: `scaleX(${from})` }, { transform: `scaleX(${from})`, offset: 0.35 }, { transform: `scaleX(${to})` }],
    { duration: wall(900), easing: 'cubic-bezier(.5,0,.2,1)' }
  );
}

// Portraits: the turn player's rim turns gold; a hit makes it flinch, a heal makes it bob, a lethal blow
// tips it over. Same element as the emotes anchor to, and only transforms move.
// The duel screen's portrait element for a player (0 = you)
const portraitOf = player =>
  document.querySelector(player ? '.duel .field-character:not(.own)' : '.duel .field-character.own');
// Marks whose turn it is (class fx-turn)
function portraitTurn(player) {
  for (const side of [0, 1]) portraitOf(side)?.classList.toggle('fx-turn', side === player);
}
// Short flinch; the tier (1-5) sets the size. Added on top of any running animation (composite: add)
function portraitHit(player, tier) {
  const portrait = portraitOf(player),
    { reduced } = prefs();
  if (!portrait || reduced) return;
  const distance = [2, 3, 5, 7, 9][tier - 1];
  portrait.animate(
    [
      { translate: '0 0', rotate: '0deg' },
      { translate: `${-distance}px ${distance / 3}px`, rotate: `${-distance / 3}deg`, offset: 0.2 },
      { translate: `${distance * 0.8}px ${-distance / 4}px`, rotate: `${distance / 4}deg`, offset: 0.45 },
      { translate: `${-distance / 3}px 0`, rotate: `${-distance / 8}deg`, offset: 0.7 },
      { translate: '0 0', rotate: '0deg' }
    ],
    { duration: wall(260 + tier * 40), easing: 'ease-out', composite: 'add' }
  );
}
// The KO pose holds (fill forwards) until the duel screen goes. A player back above 0 LP (Phoenix Feather, flag Dec 10
// 783c080d) gets up again: portraitRevive drops it, so the portrait no longer sits tilted and faded as if frozen.
const koPoses = [null, null];
function portraitRevive(player) {
  koPoses[player]?.cancel();
  koPoses[player] = null;
}
// Tilts and fades a player's portrait for the KO; the pose holds until the duel screen goes or portraitRevive.
function portraitKO(player) {
  const portrait = portraitOf(player);
  if (!portrait) return;
  koPoses[player]?.cancel();
  koPoses[player] = portrait.animate(
    prefs().reduced
      ? [{ opacity: 1 }, { opacity: 0.5 }]
      : [
          { rotate: '0deg', translate: '0 0', opacity: 1 },
          { rotate: '-4deg', translate: '0 -6px', opacity: 1, offset: 0.25 },
          { rotate: '14deg', translate: '4px 10px', opacity: 0.55 }
        ],
    { duration: wall(700), delay: wall(240), easing: 'cubic-bezier(.5,0,.75,1)', fill: 'forwards' }
  );
}

// Flames behind strong monsters: from 2000 ATK a flame burns behind the card and grows with ATK up to
// 8000; from 5000 it burns blue. All flames live in one layer behind every card on the mat, so they never
// cover a card or its numbers. They are animated WebP images: no CSS animation, and the browser repaints
// only each flame's box at about 9 fps. Three phase-shifted copies keep neighbours out of step.
// FLAME_AT = ATK from which a flame burns; BLUE_AT = ATK from which a flame is blue; MAX_AT = ATK where the flame stops
// growing; growth() = 0..1 size factor from FLAME_AT
const FLAME_AT = 2000;
const BLUE_AT = 5000,
  MAX_AT = 8000,
  growth = atk => clamp((atk - FLAME_AT) / (MAX_AT - FLAME_AT), 0, 1);
// Width / height of the flame pictures.
const FLAME_ASPECT = 0.8;
// Flame picture: still PNG for reduced motion / lite modes, otherwise one of three animated WebP variants at random
const flameSrc = (blue, still) =>
  assetURL(
    `assets/effects/${blue ? 'flame-hot' : 'flame'}-${still ? 'still.png' : 'abc'[Math.floor(Math.random() * 3)] + '.webp'}`
  );
// Creates, updates or removes the flame behind one monster zone for the given ATK (0 removes it); `zone` is the .zone element.
function powerFlame(zone, atk) {
  const mat = zone.closest('.mat'),
    img = zone.querySelector(':scope>img'),
    key = zone.dataset.zone;
  let blaze = mat?.querySelector(`:scope>.fx-flame-layer>.fx-blaze[data-for="${key}"]`);
  if (!mat || !img || !(atk >= FLAME_AT)) {
    delete zone.dataset.fxPower;
    blaze?.remove();
    return;
  }
  // The ATK number warms with the flame: 2000, 3000, 4000, 5000 (blue), 8000.
  zone.dataset.fxPower = String(atk >= 8000 ? 5 : atk >= BLUE_AT ? 4 : atk >= 4000 ? 3 : atk >= 3000 ? 2 : 1);
  let layer = mat.querySelector(':scope>.fx-flame-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'fx-flame-layer';
    layer.setAttribute('aria-hidden', 'true');
    mat.prepend(layer);
  }
  if (!blaze) {
    blaze = document.createElement('div');
    blaze.className = 'fx-blaze';
    blaze.dataset.for = key;
    layer.append(blaze);
  }
  const { reduced, lite } = prefs(),
    still = reduced || lite,
    blue = atk >= BLUE_AT,
    kind = (blue ? 'b' : 'o') + (still ? 's' : ''),
    before = Number(blaze.dataset.atk) || 0;
  if (blaze.dataset.kind !== kind) {
    blaze.dataset.kind = kind;
    blaze.classList.toggle('blue', blue);
    blaze.innerHTML = `<span class="fx-glow"></span><img class="fx-flame" alt="" src="${flameSrc(blue, still)}">`;
  }
  blaze.dataset.atk = String(atk);
  placeBlaze(blaze, zone, img);
  // Raising ATK makes the flame flare up once.
  if (before && atk > before && !reduced)
    blaze.animate([{ scale: '1 1' }, { scale: '1.12 1.3', offset: 0.3 }, { scale: '1 1' }], {
      duration: wall(460),
      easing: 'ease-out'
    });
}
// Layout boxes only (no transforms involved), so the field's 3D tilt is fine. Whole pixels; the flame keeps
// the image's proportions, its rounded base hides behind the card and its tongues rise around it.
// Positions and sizes a flame (width grows with ATK) from the card image's layout box.
function placeBlaze(blaze, zone, img) {
  const grow = growth(Number(blaze.dataset.atk)),
    cardWidth = img.offsetWidth,
    cardHeight = img.offsetHeight,
    cardLeft = zone.offsetLeft + img.offsetLeft,
    cardTop = zone.offsetTop + img.offsetTop,
    flameWidth = Math.round(cardWidth * (1.45 + grow)),
    flameHeight = Math.round(flameWidth / FLAME_ASPECT);
  Object.assign(blaze.style, {
    left: Math.round(cardLeft + cardWidth / 2 - flameWidth / 2) + 'px',
    top: Math.round(cardTop + cardHeight * 1.02 - flameHeight) + 'px',
    width: flameWidth + 'px',
    height: flameHeight + 'px'
  });
}
// Flames follow layout changes (rotation, window resize) without a re-render.
let placing = 0;
addEventListener('resize', () => {
  if (placing || !document.querySelector('.fx-blaze')) return;
  placing = requestAnimationFrame(() => {
    placing = 0;
    for (const blaze of document.querySelectorAll('.fx-blaze')) {
      const zone = blaze.closest('.mat')?.querySelector(`.zone[data-zone="${blaze.dataset.for}"]`),
        img = zone?.querySelector(':scope>img');
      if (img) placeBlaze(blaze, zone, img);
    }
  });
});

// Hand over the limit: the whole hand row shakes (one animation, not one per card), harder the more cards
// are over; the extra cards get a red rim.
// `limit` = cards you may keep in hand at end of turn
function handLimit(hand, limit) {
  if (!hand) return;
  const cards = [...hand.querySelectorAll(':scope>button')],
    excess = cards.length - limit;
  hand.classList.toggle('fx-overflow', excess > 0);
  hand.classList.toggle('fx-jitter-2', excess === 2);
  hand.classList.toggle('fx-jitter-3', excess >= 3);
  cards.forEach((card, i) => card.classList.toggle('fx-excess', excess > 0 && i >= limit));
}

// Deck-out warning on your deck pile: amber at 10, a red pulse at 5, faster at 2.
// `count` = cards left in your deck
function deckWarning(pile, count) {
  if (!pile) return;
  const level = count <= 2 ? 'critical' : count <= 5 ? 'danger' : count <= 10 ? 'warn' : '';
  if (!level) {
    delete pile.dataset.fxDeck;
    pile.querySelector(':scope>.fx-pile-glow')?.remove();
    return;
  }
  pile.dataset.fxDeck = level;
  if (!pile.querySelector(':scope>.fx-pile-glow')) {
    const glow = document.createElement('span');
    glow.className = 'fx-pile-glow';
    glow.setAttribute('aria-hidden', 'true');
    pile.prepend(glow);
  }
}

// Cards a player may keep in hand at the end of the turn, unless the caller says otherwise.
const HAND_LIMIT = 6;
// Once per duel render: flames, hand limit, deck warning and the turn rim.
// Called after each duel render with the duel root element: turnPlayer is 0 or 1, deck = your deck size, handLimit = hand size limit.
export function syncDuel(root, { turnPlayer, deck, handLimit: limit = HAND_LIMIT } = {}) {
  const main = root.querySelector('.duel-main');
  if (!main) return;
  const zones = [...root.querySelectorAll('.mat .zone[data-zone^="0,4,"],.mat .zone[data-zone^="1,4,"]')];
  for (const zone of zones) {
    const stat = zone.dataset.code ? zone.querySelector('[data-stat=attack]') : null;
    powerFlame(zone, stat && effectOn('flames') ? Number(stat.dataset.value) : 0);
  }
  for (const blaze of root.querySelectorAll('.fx-blaze'))
    if (!blaze.closest('.mat')?.querySelector(`.zone[data-zone="${blaze.dataset.for}"][data-code]`)) blaze.remove();
  const warnings = effectOn('warnings');
  handLimit(main.querySelector(':scope>.hand'), warnings ? limit : Infinity);
  deckWarning(root.querySelector('.zone.pile[data-pile="0,deck"]'), warnings ? deck : Infinity);
  portraitTurn(turnPlayer);
}

// Damage. The number grows with the amount; 1000+ adds a flash, 2000+ a shockwave; the portrait flinches.
// Shaking the board stays with the caller (it owns the duel's shake rules).
// Phone vibration for `ms` milliseconds through the Android app's bridge (if the vibration effect is on).
export const buzz = ms => {
  if (effectOn('vibration')) globalThis.ShadowNative?.vibrate?.(ms);
};
// 1-5 size class of a damage amount (500, 1000, 2000 and 4000 are the steps)
export const damageTier = amount =>
  amount >= 4000 ? 5 : amount >= 2000 ? 4 : amount >= 1000 ? 3 : amount >= 500 ? 2 : 1;
// Sizes a floating damage / heal number by its amount (log scale); heals are smaller.
export function scaleNumber(element, amount, heal = false) {
  if (!effectOn('impact')) return;
  const tier = damageTier(amount);
  element.classList.add('fx-dmg', 't' + (heal ? 1 : tier));
  element.style.scale = String(
    heal
      ? clamp(0.75 + 0.25 * Math.log2(amount / 250), 0.75, 1.8)
      : clamp(0.75 + 0.32 * Math.log2(amount / 250), 0.75, 2.3)
  );
}
// survived: the blow took that player to 0 LP but the duel goes on (duel.js zeroBlows): no KO pose and no finisher.
// Effects for LP loss: vibration, portrait flinch / KO, flash and shockwave. `before` = LP before the hit. Returns the finisher's promise when the hit
// kills the opponent, else null.
export function hit(player, amount, before, survived = false) {
  const { reduced, lite, compat } = prefs(),
    tier = damageTier(amount),
    life = document.querySelector(player ? '.lpbar .life.enemy' : '.lpbar .life:not(.enemy)');
  // Your own LP loss always buzzes, harder for bigger hits; the opponent's only on big ones (2026-11-03 trial).
  if (player === 0) buzz(tier >= 4 ? 70 : tier >= 3 ? 45 : 20);
  else if (tier >= 3) buzz(30);
  if (!compat && effectOn('portrait')) portraitHit(player, tier);
  const killed = !survived && Number.isFinite(before) && before - amount <= 0;
  if (killed && effectOn('portrait')) portraitKO(player);
  if (!reduced && !lite && effectOn('impact')) {
    const { x, y } = life ? center(life) : { x: pageWidth() / 2, y: pageHeight() / 2 };
    if (tier >= 3) {
      const flash = temp('div', 'fx-hit-flash');
      flash.style.setProperty('--y', player ? '15%' : '85%');
      play(flash, [{ opacity: [0, 0, 0.16, 0.26, 0.4][tier - 1] }, { opacity: 0 }], {
        duration: wall(140 + tier * 60),
        easing: 'ease-out'
      });
    }
    if (tier >= 4) {
      const ring = temp('div', 'fx-shockwave');
      Object.assign(ring.style, { left: x + 'px', top: y + 'px' });
      play(
        ring,
        [
          { opacity: 0.95, scale: 0.03 },
          { opacity: 0, scale: tier === 5 ? 1.35 : 0.9 }
        ],
        { duration: wall(520), easing: 'cubic-bezier(.1,.6,.3,1)' }
      );
    }
  }
  // Finishers are for the opponent's last LP: exact lethal is PERFECT, overkill escalates its word.
  return killed && player === 1 ? finisher(amount - before) : null;
}

// Finishers. PERFECT is a blade cut with no shake; every 1000 overkill changes the word and its show:
// letters slam in from DEVASTATING, a flash from ANNIHILATION, shockwave rings from CATACLYSM, and each
// word has its own voice line. Resolves when the banner is gone, so the victory screens wait for it.
// The finisher banner words; the word is picked by overkill / OVERKILL_PER_WORD (bigger overkill = later word).
export const KILL_WORDS = [
  'OVERKILL',
  'BRUTAL',
  'SAVAGE',
  'DEVASTATING',
  'ANNIHILATION',
  'CATACLYSM',
  'APOCALYPSE',
  'GODLIKE'
];
// Overkill damage that moves the finisher one word further along KILL_WORDS.
const OVERKILL_PER_WORD = 1000;
// finishing = the running finisher's promise (null when none)
let finishing = null;
// Resolves when the current finisher banner is gone (immediately when none).
export const finisherDone = () => finishing || Promise.resolve();
// True while a finisher banner is up.
export const finisherPlaying = () => !!finishing;
// Voice lines start 200 ms after the blow, clear of the hit and coin sounds that land with it.
const VOICE_DELAY = 200;
// Losing a duel gets its own voice line, through the same voice path and delay as the finishers. One line is picked at
// random (user, 2026-11-21): the original you-lose.wav or a taunt from assets/sfx/lose (content.loseVoices, listed by
// tools/build_android.py), never the same one twice in a row. They are levelled to the original, so all share its gain.
let defeatLines = ['assets/sfx/you-lose.wav'],
  lastDefeat = -1;
// `files` = names inside assets/sfx/lose (from content.loseVoices).
export function setDefeatVoices(files = []) {
  defeatLines = ['assets/sfx/you-lose.wav', ...files.map(file => 'assets/sfx/lose/' + file)];
  lastDefeat = -1;
}
// A mod opponent's own line when they win (lines.json, mod-cosmetics-ui.js) plays instead of the next defeat voice.
let defeatOverride = null;
// A mod opponent's win line; used once for the next defeat.
export function overrideDefeatVoice(path) {
  defeatOverride = path || null;
}
// Plays a voice file after `delay` ms
export function voiceLine(path, delay = 0) {
  return later(delay).then(() => player(path, { gain: 1.4, voice: true }));
}
// Plays one of the defeat voice lines (random, never the same twice in a row), or the mod override once.
export function defeatVoice() {
  if (defeatOverride) {
    const path = defeatOverride;
    defeatOverride = null;
    later(VOICE_DELAY).then(() => player(path, { gain: 1.4, voice: true }));
    return;
  }
  let pick = Math.floor(Math.random() * defeatLines.length);
  if (pick === lastDefeat) pick = (pick + 1) % defeatLines.length;
  lastDefeat = pick;
  const path = defeatLines[pick];
  later(VOICE_DELAY).then(() => player(path, { gain: 1.4, voice: true }));
}
// Boss monsters announce themselves during their summon animation (legendary-summon.js).
// Summon voice assets/sfx/summon-<card id>.mp3
export function summonVoice(code) {
  return player(`assets/sfx/summon-${code}.mp3`, { gain: 1.4, voice: true });
}
// Plays a boss's name voice file from assets/sfx/boss
export function bossNameVoice(file) {
  return player(`assets/sfx/boss/${file}`, { gain: 1.4, voice: true });
}
// Shows the KILL_WORDS banner (or PERFECT for exact lethal); `overkill` = damage beyond the LP left. Returns a promise that resolves when it is gone.
// With the finisher effect off only the voice line plays.
function finisher(overkill) {
  const { reduced, lite } = prefs();
  if (!effectOn('finisher')) {
    const word =
      overkill <= 0
        ? 'perfect'
        : KILL_WORDS[Math.min(KILL_WORDS.length - 1, Math.floor(overkill / OVERKILL_PER_WORD))].toLowerCase();
    later(VOICE_DELAY).then(() => sound('kill-' + word));
    return null;
  }
  if (overkill <= 0) return (finishing = perfect(reduced, lite));
  const level = Math.min(KILL_WORDS.length - 1, Math.floor(overkill / OVERKILL_PER_WORD)),
    word = KILL_WORDS[level],
    banner = temp('div', 'fx-banner lv' + level);
  banner.style.setProperty('--lv', level);
  banner.setAttribute('role', 'status');
  banner.removeAttribute('aria-hidden');
  banner.innerHTML = `<span class="word" data-text="${word}">${[...word].map(letter => `<b>${letter}</b>`).join('')}</span><small>+${statText(overkill, amount => amount.toLocaleString())} DAMAGE</small>`;
  const show = play(
    banner,
    reduced
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [
          { opacity: 0, scale: 2.4 },
          { opacity: 1, scale: 0.94, offset: 0.12 },
          { opacity: 1, scale: 1, offset: 0.2 },
          { opacity: 1, scale: 1.03 + level * 0.01, offset: 0.82 },
          { opacity: 0, scale: 1.1 }
        ],
    { duration: wall(1500 + level * 120), easing: 'ease-out' }
  );
  if (!reduced && !lite && level >= 3)
    banner.querySelectorAll('.word b').forEach((letter, k) =>
      letter.animate(
        [
          { opacity: 0, translate: '0 -40%', scale: 1.8 },
          { opacity: 1, translate: '0 0', scale: 1 }
        ],
        { duration: wall(220), delay: wall(60 + k * 45), easing: 'cubic-bezier(.3,1.6,.5,1)', fill: 'backwards' }
      )
    );
  if (!reduced && !lite && level >= 4) {
    const flash = temp('div', 'fx-hit-flash');
    flash.style.setProperty('--y', '50%');
    play(flash, [{ opacity: 0.25 + level * 0.05 }, { opacity: 0 }], { duration: wall(500) });
  }
  if (!reduced && !lite && level >= 5) {
    const rect = pageRect(banner);
    for (let i = 0; i < level - 4; i++) {
      const ring = temp('div', 'fx-shockwave fx-finish-ring lv' + level);
      Object.assign(ring.style, { left: rect.left + rect.width / 2 + 'px', top: rect.top + rect.height * 0.4 + 'px' });
      play(
        ring,
        [
          { opacity: 0.9, scale: 0.045 },
          { opacity: 0, scale: (7 + i * 2) * 0.15 }
        ],
        {
          duration: wall(700 + i * 140),
          delay: wall(120 + i * 160),
          easing: 'cubic-bezier(.1,.6,.3,1)',
          fill: 'backwards'
        }
      );
    }
  }
  // A 120 ms freeze-frame, then a final shake that grows with the word.
  const duel = document.querySelector('.duel');
  if (!reduced && !lite && duel)
    later(120).then(() => shake(duel, { strength: Math.min(18, 12 + level), duration: wall(480 + level * 30) }));
  later(wall(90) + VOICE_DELAY).then(() => sound('kill-' + word.toLowerCase()));
  return (finishing = show.finished
    .catch(() => {})
    .then(() => {
      finishing = null;
    }));
}
// The PERFECT banner: two halves slide apart over the word, with a chime and voice line.
function perfect(reduced, lite) {
  const banner = temp('div', 'fx-banner fx-perfect');
  banner.setAttribute('role', 'status');
  banner.removeAttribute('aria-hidden');
  banner.innerHTML =
    '<span class="word">PERFECT</span><span class="slice top" aria-hidden="true">PERFECT</span><span class="slice bottom" aria-hidden="true">PERFECT</span><small>EXACT LETHAL</small>';
  const duration = wall(1900);
  later(wall(250)).then(() => sound('perfect'));
  later(wall(380) + VOICE_DELAY).then(() => sound('kill-perfect'));
  if (reduced)
    return play(banner, [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], {
      duration
    })
      .finished.catch(() => {})
      .then(() => {
        finishing = null;
      });
  const show = play(
    banner,
    [
      { opacity: 0, scale: 1.12 },
      { opacity: 1, scale: 1, offset: 0.1 },
      { opacity: 1, scale: 1, offset: 0.85 },
      { opacity: 0, scale: 1 }
    ],
    { duration, easing: 'ease-out' }
  );
  const word = pageRect(banner.querySelector('.word')),
    line = temp('div', 'fx-cut');
  line.style.top = word.top + word.height * 0.5 - 1 + 'px';
  play(
    line,
    [
      { scale: '0 1', opacity: 1 },
      { scale: '0 1', opacity: 1, offset: 0.12 },
      { scale: '1 1', opacity: 1, offset: 0.24 },
      { scale: '1 1', opacity: 1, offset: 0.5 },
      { scale: '1 .1', opacity: 0 }
    ],
    { duration: wall(1100), easing: 'cubic-bezier(.7,0,.3,1)' }
  );
  for (const [half, dx, dy] of [
    ['top', -16, -3],
    ['bottom', 16, 3]
  ])
    banner
      .querySelector('.slice.' + half)
      .animate(
        [
          { translate: '0 0' },
          { translate: '0 0', offset: 0.22 },
          { translate: `${dx}px ${dy}px`, offset: 0.4 },
          { translate: `${dx * 1.2}px ${dy * 1.2}px` }
        ],
        { duration, easing: 'ease-out', fill: 'forwards' }
      );
  if (!lite) {
    const flash = temp('div', 'fx-hit-flash fx-white');
    play(flash, [{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 0.4, offset: 0.26 }, { opacity: 0 }], {
      duration: wall(1000)
    });
  }
  return show.finished
    .catch(() => {})
    .then(() => {
      finishing = null;
    });
}

// Heal: green sparkles rise from the LP bar (more for bigger heals), a green edge, and the portrait bobs.
// Effects for LP gain.
export function heal(player, amount) {
  portraitRevive(player);
  const { reduced, lite, compat } = prefs(),
    life = document.querySelector(player ? '.lpbar .life.enemy' : '.lpbar .life:not(.enemy)');
  const portrait = portraitOf(player);
  if (portrait && !reduced && !compat && effectOn('portrait'))
    portrait.animate([{ translate: '0 0' }, { translate: '0 -6px', offset: 0.35 }, { translate: '0 0' }], {
      duration: wall(420),
      easing: 'ease-out',
      composite: 'add'
    });
  if (reduced || lite || !life || !effectOn('impact')) return;
  const { r: rect } = center(life),
    sparks = clamp(Math.round(amount / 300), 4, 16);
  for (let i = 0; i < sparks; i++) {
    const spark = temp('div', 'fx-spark');
    Object.assign(spark.style, {
      left: rect.left + Math.random() * rect.width + 'px',
      top: rect.top + rect.height / 2 + 'px'
    });
    play(
      spark,
      [
        { opacity: 0, translate: '0 0', scale: 0.6 },
        { opacity: 1, offset: 0.2 },
        {
          opacity: 0,
          translate: `${(Math.random() - 0.5) * 30}px ${player ? 60 + Math.random() * 60 : -(60 + Math.random() * 80)}px`,
          scale: 1.2
        }
      ],
      { duration: wall(700 + Math.random() * 500), delay: wall(i * 40), easing: 'ease-out', fill: 'backwards' }
    );
  }
  const main = document.querySelector('.duel-main');
  if (main) {
    const edge = temp('div', 'fx-edge ' + (player ? 'enemy' : 'own'), main);
    main.prepend(edge);
    play(edge, [{ opacity: 0 }, { opacity: clamp(amount / 3000, 0.35, 1), offset: 0.25 }, { opacity: 0 }], {
      duration: wall(900),
      easing: 'ease-out'
    });
  }
}

// Stat change: "▲ +500 ATK" over the card, sized by the change (the counter already plays its sound).
// Floating "+500 ATK" style text over a zone.
export function statPop(zone, delta) {
  if (!zone?.isConnected || !delta || !effectOn('stat')) return;
  const { reduced, compat } = prefs(),
    { x, r: rect } = center(zone),
    pop = temp('div', 'fx-stat-pop ' + (delta > 0 ? 'up' : 'down'));
  pop.textContent = (delta > 0 ? '▲ +' : '▼ ') + statText(Math.abs(delta)) + ' ATK';
  pop.style.left = x + 'px';
  pop.style.top = rect.top + 'px';
  pop.style.fontSize = clamp(13 + Math.abs(delta) / 120, 14, 34) + 'px';
  play(
    pop,
    reduced
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }]
      : [
          { opacity: 0, translate: '-50% 0', scale: 0.5 },
          { opacity: 1, translate: '-50% -60%', scale: 1.15, offset: 0.18 },
          { opacity: 1, translate: '-50% -90%', scale: 1, offset: 0.7 },
          { opacity: 0, translate: '-50% -130%', scale: 1 }
        ],
    { duration: wall(1100), easing: 'ease-out' }
  );
  const img = zone.querySelector(':scope>img');
  if (img && !reduced && !compat)
    img.animate(
      delta > 0
        ? [{ translate: '0 0' }, { translate: '0 -5px', offset: 0.3 }, { translate: '0 0' }]
        : [{ translate: '0 0' }, { translate: '0 3px', offset: 0.3 }, { translate: '0 0' }],
      { duration: wall(380), easing: 'ease-out', composite: 'add' }
    );
}

// Chain escalation: each link's badge is bigger and the field darkens toward violet; links 4+ rattle it.
// Scales chain link `link`'s badge (inside `anchor`) and darkens the field toward violet as the chain grows.
export function chainLink(anchor, link) {
  if (!effectOn('chain')) return;
  const { reduced, lite, compat } = prefs(),
    badge = anchor?.querySelector(`.chain-link-badge[data-link="${link}"]`);
  if (badge) badge.style.scale = String(1 + 0.18 * Math.min(link - 1, 5));
  // The tint lives in the duel screen (under the hand and LP bar), so it leaves with the duel.
  const main = document.querySelector('.duel-main');
  let tint = main?.querySelector(':scope>.fx-chain-tint');
  if (link >= 2 && main) {
    if (!tint) {
      tint = temp('div', 'fx-chain-tint', main);
      main.prepend(tint);
    }
    requestAnimationFrame(() => (tint.style.opacity = String(Math.min(0.85, (link - 1) * 0.22))));
  }
  if (link >= 4 && !reduced && !lite && !compat)
    shake(document.querySelector('.duel'), { strength: Math.min(6, link), duration: wall(200) });
}
// Removes the chain badges and the darkening.
export function clearChain() {
  const tint = document.querySelector('.duel-main>.fx-chain-tint');
  if (tint) {
    tint.style.opacity = '0';
    setTimeout(() => tint.remove(), 400);
  }
}

// Summon weight: higher Levels land heavier, with dust rings, a board shake from 7 and a flash from 10.
// Dust and shake effects for a Summon; `level` = the monster's Level.
export function summonWeight(zone, level) {
  if (!zone || !(level >= 5) || !effectOn('summon')) return;
  const { reduced, lite, compat } = prefs(),
    heavy = level >= 7,
    huge = level >= 10;
  later(wall(heavy ? 360 : 260)).then(() => {
    if (!zone.isConnected) return;
    const { x, y, r: rect } = center(zone);
    if (!lite && !reduced)
      for (let i = 0; i < (huge ? 3 : heavy ? 2 : 1); i++) {
        const dust = temp('div', 'fx-dust');
        Object.assign(dust.style, {
          left: x - rect.width * 0.6 + 'px',
          top: y - rect.width * 0.6 + 'px',
          width: rect.width * 1.2 + 'px',
          height: rect.width * 1.2 + 'px'
        });
        play(
          dust,
          [
            { opacity: 0.9, scale: 0.6 },
            { opacity: 0, scale: huge ? 3.2 : heavy ? 2.4 : 1.7 }
          ],
          { duration: wall(520 + i * 120), delay: wall(i * 90), easing: 'ease-out', fill: 'backwards' }
        );
      }
    if (heavy && !reduced && !lite && !compat)
      shake(document.querySelector('.duel'), { strength: huge ? 9 : 5, duration: wall(huge ? 420 : 300) });
    if (huge && !reduced && !lite) {
      const flash = temp('div', 'fx-hit-flash');
      flash.style.setProperty('--y', '55%');
      play(flash, [{ opacity: 0.35 }, { opacity: 0 }], { duration: wall(420) });
    }
  });
}

// Coin tally: the total counts up, then the window itself celebrates by tier, all inside the window (it
// clips its overflow). 0-59 count and pop; 60+ a gold total and a coin burst; 150+ a glow ring and each
// line lights up in turn; 300+ a light runs around the frame, the total turns radiant and coins cascade.
// Size class 1-4 of a coin reward (60, 150 and 300 coins are the steps)
export const coinTier = coins => (coins >= 300 ? 4 : coins >= 150 ? 3 : coins >= 60 ? 2 : 1);
// Coin reward text: every reward pops up behind the window, smallest first. The window's backdrop can't sit under other
// content, so while this runs the layer draws the same gradient and the backdrop goes clear (.reward-text-stage).
let stopText = null;
// Most reward lines that pop up at once (Performance or Compatibility mode, otherwise).
const MAX_REWARD_LINES_LITE = 10;
const MAX_REWARD_LINES = 30;
// Stops the coin reward text animation.
export function stopRewardText() {
  stopText?.();
  stopText = null;
}
// Pops each reward line ({label: coins}) as floating text behind the window `box`, smallest first; onPop(weight) is called as each line appears.
export function rewardText(box, rewards, onPop = () => {}) {
  stopRewardText();
  const { reduced, lite } = prefs();
  if (reduced || !effectOn('coins') || !effectOn('coinText')) return;
  document.fonts?.load('32px "YGO Display"').catch(() => {});
  const rows = Object.entries(rewards || {})
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, lite ? MAX_REWARD_LINES_LITE : MAX_REWARD_LINES)
    .reverse();
  if (!rows.length) return;
  const layer = temp('div', 'reward-text-layer'),
    timers = [],
    top = rows.at(-1)[1],
    step = clamp(3600 / rows.length, 130, 420);
  box.classList.add('reward-text-stage');
  stopText = () => {
    timers.forEach(clearTimeout);
    layer.remove();
    box.classList.remove('reward-text-stage');
  };
  const width = pageWidth(),
    height = pageHeight(),
    frame = pageRect(box),
    tight = (frame.width * frame.height) / (width * height) > 0.4,
    largest = clamp(Math.min(width, height) * (tight ? 0.065 : 0.1), 22, 64);
  let taken = [];
  rows.forEach(([label, value], i) => {
    timers.push(
      setTimeout(
        () => {
          const tier = rewardTier(value),
            weight = rewardWeight(value, top, tier),
            line = temp('div', 'reward-text ' + tier, layer),
            duration = wall((1300 + 3200 * weight) * (tight ? 0.7 : 1)),
            now = performance.now();
          line.textContent = `+${value.toLocaleString('en-US')} ${label}`;
          line.style.zIndex = Math.round(weight * 10);
          let size = 12 + (largest - 12) * weight ** 1.5;
          line.style.fontSize = size + 'px';
          // Long lines shrink to fit the screen rather than being cut off.
          if (line.scrollWidth > width - 12) {
            size = Math.max(12, (size * (width - 12)) / line.scrollWidth);
            line.style.fontSize = size + 'px';
          }
          const spot = rewardTextSpot(
            line.offsetWidth,
            line.offsetHeight,
            width,
            height,
            frame,
            (taken = taken.filter(placed => placed.until > now)),
            weight
          );
          taken.push({ ...spot, until: now + duration * 0.85 });
          line.style.left = spot.x + 'px';
          line.style.top = spot.y + 'px';
          const peak = 0.3 + 0.7 * weight;
          play(
            line,
            [
              { opacity: 0, scale: 0.72, translate: '0 8px' },
              { opacity: peak, scale: 1, translate: '0 0', offset: 0.12 },
              { opacity: peak, scale: 1, translate: '0 -6px', offset: 0.8 },
              { opacity: 0, scale: 1, translate: '0 -12px' }
            ],
            { duration, easing: 'ease-out', fill: 'both' }
          );
          onPop(weight);
        },
        wall(250 + i * step)
      )
    );
  });
}
// Celebration for the coin tally window by tier; `tally` = the tally element, `amount` = total coins.
export function coinTally(tally, amount) {
  const total = tally?.querySelector('.reward-tally-total');
  if (!total) return;
  const { reduced, lite } = prefs(),
    box = tally.closest('dialog') || tally,
    number = total.firstChild,
    tier = effectOn('coins') ? coinTier(amount) : 1;
  box
    .querySelectorAll('.fx-tally-ring,.fx-frame,.fx-shine,.fx-in-coin,.fx-row-light')
    .forEach(effect => effect.remove());
  total.classList.remove('fx-gold', 'fx-radiant');
  const rows = [...tally.querySelectorAll('.reward-tally-lines .row,.reward-tally-lines summary')];
  if (!reduced)
    rows.forEach((row, i) =>
      row.animate(
        [
          { opacity: 0, translate: '-12px 0' },
          { opacity: 1, translate: '0 0' }
        ],
        { duration: wall(260), delay: wall(i * 70), easing: 'ease-out', fill: 'backwards' }
      )
    );
  const duration = reduced ? 0 : clamp(380 + Math.log2(Math.max(2, amount)) * 120, 400, 1500),
    start = performance.now();
  let shown = -1;
  // Shows the count-up value, touching the DOM only when the whole number changes.
  const paint = value => {
    const whole = Math.round(value);
    if (whole !== shown && number) {
      shown = whole;
      number.textContent = '+' + whole.toLocaleString() + ' ';
    }
  };
  // Every other frame, like the game's own counters.
  const step = now => {
    if (!total.isConnected) return;
    const progress = duration ? Math.min(1, (now - start) / duration) : 1;
    paint(amount * (1 - (1 - progress) ** 3));
    if (progress < 1) requestAnimationFrame(() => requestAnimationFrame(step));
    else land();
  };
  requestAnimationFrame(step);
  // The count has landed: the final number, the gold / radiant look for big tiers, and the landing sound.
  function land() {
    paint(amount);
    if (tier >= 2) total.classList.add('fx-gold');
    if (tier >= 4) total.classList.add('fx-radiant');
    sound(tier >= 3 ? 'ding' : 'coin');
    if (reduced) return;
    total.animate([{ scale: 1 }, { scale: 1 + tier * 0.1, offset: 0.3 }, { scale: 1 }], {
      duration: wall(380),
      easing: 'ease-out'
    });
    if (tier >= 3) {
      const ring = temp('div', 'fx-tally-ring', total);
      play(
        ring,
        [
          { opacity: 0, scale: 0.5 },
          { opacity: 1, scale: 1, offset: 0.3 },
          { opacity: 0.55, scale: 1.1 }
        ],
        { duration: wall(1400), easing: 'ease-out', fill: 'forwards' }
      );
      rows.forEach((row, i) => {
        const light = temp('span', 'fx-row-light', row);
        play(light, [{ translate: '-100% 0' }, { translate: '100% 0' }], {
          duration: wall(520),
          delay: wall(120 + i * 90),
          easing: 'ease-in-out',
          fill: 'backwards'
        });
      });
    }
    if (tier >= 2 && !lite) coinsInside(box, total, [0, 0, 8, 12, 16][tier], tier >= 4);
    if (tier >= 4) {
      const frame = temp('div', 'fx-frame', box);
      frame.innerHTML = '<i></i>';
      later(wall(2600)).then(
        () => frame.isConnected && play(frame, [{ opacity: 1 }, { opacity: 0 }], { duration: wall(500) })
      );
      if (!lite) temp('div', 'fx-shine', box);
    }
  }
}
// Adds `count` animated coin pictures inside the window `box`, starting at the element `from`.
function coinsInside(box, from, count, cascade) {
  const boxRect = pageRect(box),
    fromRect = pageRect(from),
    startX = fromRect.left - boxRect.left + fromRect.width / 2,
    startY = fromRect.top - boxRect.top + fromRect.height / 2,
    src = assetURL('assets/ui/coins.png');
  for (let i = 0; i < count; i++) {
    const coin = temp('img', 'fx-in-coin', box);
    coin.src = src;
    coin.alt = '';
    const x = cascade ? boxRect.width * (0.08 + 0.84 * Math.random()) : startX,
      y = cascade ? -24 : startY;
    Object.assign(coin.style, { left: x - 11 + 'px', top: y - 11 + 'px' });
    const frames = cascade
      ? [
          { opacity: 0, translate: '0 0', rotate: '0deg' },
          { opacity: 1, offset: 0.12 },
          { opacity: 1, offset: 0.8 },
          {
            opacity: 0,
            translate: `${(Math.random() - 0.5) * 40}px ${boxRect.height * (0.7 + 0.25 * Math.random())}px`,
            rotate: `${(Math.random() - 0.5) * 540}deg`
          }
        ]
      : [
          { opacity: 0, translate: '0 0', scale: 0.4 },
          {
            opacity: 1,
            translate: `${(Math.random() - 0.5) * boxRect.width * 0.7}px ${-30 - Math.random() * 50}px`,
            scale: 1,
            offset: 0.45
          },
          {
            opacity: 0,
            translate: `${(Math.random() - 0.5) * boxRect.width * 0.8}px ${20 + Math.random() * 60}px`,
            scale: 0.7,
            rotate: `${(Math.random() - 0.5) * 360}deg`
          }
        ];
    play(coin, frames, {
      duration: wall(cascade ? 1100 + Math.random() * 500 : 800 + Math.random() * 300),
      delay: wall(i * (cascade ? 70 : 25)),
      easing: cascade ? 'ease-in' : 'cubic-bezier(.2,.7,.4,1)',
      fill: 'backwards'
    });
  }
}

// Buying: coins stream from the balance into each bought item, which lifts while a SOLD stamp slams down
// and then fades into the shop's own sold look. Called after the shop re-renders.
// `products` = the bought shop product elements, `balance` = the coin counter element, `prices` = what each cost.
export function buy(products, balance, prices) {
  const { reduced } = prefs(),
    lite = prefs().lite || !effectOn('coins'),
    to = balance ? center(balance) : null,
    coin = assetURL('assets/ui/coins.png');
  // Measured before any coin is added: a coin appended to the page and then the next item measured forced a layout
  // per bought item (shop stutter, 2026-12-09).
  const arts = products.map(product => product?.querySelector('.product-art') || null),
    centers = arts.map(art => art && center(art));
  arts.forEach((art, k) => {
    if (!art) return;
    const { x, y } = centers[k],
      price = prices[k] || 10,
      delay = k * 180;
    if (to && !reduced && !lite)
      for (let i = 0, coins = clamp(Math.round(price / 12), 3, 10); i < coins; i++) {
        const flyingCoin = temp('img', 'fx-coin');
        flyingCoin.src = coin;
        flyingCoin.alt = '';
        Object.assign(flyingCoin.style, { left: to.x - 13 + 'px', top: to.y - 13 + 'px' });
        const midX = (x - to.x) / 2 + (Math.random() - 0.5) * 60,
          midY = Math.min(0, (y - to.y) / 2) - 60 - Math.random() * 40;
        play(
          flyingCoin,
          [
            { opacity: 0, translate: '0 0', scale: 0.7 },
            { opacity: 1, translate: `${midX}px ${midY}px`, scale: 1, offset: 0.45 },
            { opacity: 1, translate: `${x - to.x}px ${y - to.y}px`, scale: 0.6, offset: 0.92 },
            { opacity: 0, translate: `${x - to.x}px ${y - to.y}px`, scale: 0.3 }
          ],
          { duration: wall(520), delay: wall(delay + i * 35), easing: 'ease-in-out', fill: 'backwards' }
        );
      }
    later(wall(delay + (reduced || lite ? 0 : 420))).then(() => {
      if (!art.isConnected) return;
      if (!reduced)
        art.animate(
          [
            { translate: '0 0', scale: 1 },
            { translate: '0 -6px', scale: 1.05, offset: 0.3 },
            { translate: '0 1px', scale: 0.98, offset: 0.6 },
            { translate: '0 0', scale: 1 }
          ],
          { duration: wall(360), easing: 'ease-out' }
        );
      const stamp = temp('div', 'fx-stamp', art);
      stamp.textContent = 'SOLD';
      play(
        stamp,
        reduced
          ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
          : [
              { opacity: 0, scale: 2.6 },
              { opacity: 1, scale: 0.92, offset: 0.18 },
              { opacity: 1, scale: 1, offset: 0.26 },
              { opacity: 1, scale: 1, offset: 0.8 },
              { opacity: 0, scale: 1 }
            ],
        { duration: wall(1400), easing: 'ease-out' }
      );
      if (!reduced && !lite) {
        const burst = temp('div', 'fx-burst');
        Object.assign(burst.style, { left: x + 'px', top: y + 'px' });
        play(
          burst,
          [
            { opacity: 1, scale: 0.3 },
            { opacity: 0, scale: 1.8 }
          ],
          { duration: wall(420), easing: 'ease-out' }
        );
      }
    });
  });
  if (balance && !reduced)
    balance.animate([{ scale: 1 }, { scale: 0.88, offset: 0.3 }, { scale: 1.06, offset: 0.6 }, { scale: 1 }], {
      duration: wall(420),
      delay: wall(100),
      easing: 'ease-out'
    });
}

// Reroll: after the shop re-renders with its new stock, every item spins like a slot reel from its old art
// through others of its kind (cards, packs, relics) and lands left to right on the new art. One image strip
// per item, moved with transform only; the reel sound loops while anything spins and fades as the last lands.
const kindOf = src => (/\/relics\//.test(src) ? 'relic' : /\/(packs|decks)\//.test(src) ? 'pack' : 'card');
// Chance that a landed reel item glints.
const GLINT_CHANCE = 0.25;
let spinToken = 0,
  reelVoice = null;
// The picture src of every shop product, in order (read before a reroll, passed to reroll() after).
export function shopArt(root) {
  return [...root.querySelectorAll('.shop-product .product-art')].map(
    art => art.querySelector(':scope>img')?.getAttribute('src') || null
  );
}
// Slot-machine effect on the shop products after a reroll; `previous` = shopArt() from before the reroll.
export function reroll(root, previous) {
  const { reduced, lite } = prefs(),
    token = ++spinToken,
    arts = [...root.querySelectorAll('.shop-product .product-art')];
  fadeOut(reelVoice, 40);
  reelVoice = null;
  if (reduced || !effectOn('coins')) return;
  const pools = {};
  for (const src of [...previous, ...shopArt(root)]) if (src) (pools[kindOf(src)] ??= new Set()).add(src);
  let spinning = 0;
  // Every image is measured before any reel goes in (shop stutter, 2026-12-09): inserting a reel and then measuring the
  // next image forced a layout of the whole shop per item, about 0.7 s at 6x CPU for 16 items.
  const items = arts.map((art, i) => {
    const img = art.querySelector(':scope>img'),
      final = img?.getAttribute('src');
    if (!final) return null;
    if (lite) return { art, img, final };
    return {
      art,
      img,
      final,
      box: pageRect(img),
      left: img.offsetLeft,
      top: img.offsetTop,
      z: getComputedStyle(img).zIndex
    };
  });
  items.forEach((item, i) => {
    if (!item) return;
    const { art, img, final } = item;
    if (lite) {
      img.animate(
        [
          { opacity: 0, translate: '0 -8px' },
          { opacity: 1, translate: '0 0' }
        ],
        { duration: wall(220), delay: wall(i * 25), fill: 'backwards' }
      );
      return;
    }
    const box = item.box,
      height = box.height;
    if (!height) return;
    const pool = [...(pools[kindOf(final)] || [])].filter(src => src !== final),
      spins = 4 + Math.floor(i / 3);
    // A random order each spin (2026-11-05); the final art never passes by before it lands.
    const srcs = [
      previous[i] || final,
      ...Array.from({ length: spins - 1 }, () => (pool.length ? pool[Math.floor(Math.random() * pool.length)] : final)),
      final
    ];
    const reel = document.createElement('div'),
      strip = document.createElement('div');
    reel.className = 'fx-reel';
    reel.setAttribute('aria-hidden', 'true');
    // The reel takes the image's place in the stacking order, so slots that layer their art still show it.
    img.after(reel);
    Object.assign(reel.style, {
      left: item.left + 'px',
      top: item.top + 'px',
      width: box.width + 'px',
      height: height + 'px',
      zIndex: item.z
    });
    reel.style.setProperty('--h', height + 'px');
    for (const src of srcs) {
      const picture = document.createElement('img');
      picture.src = src;
      picture.alt = '';
      strip.append(picture);
    }
    reel.append(strip);
    art.classList.add('fx-spinning');
    spinning++;
    const end = -(srcs.length - 1) * height;
    strip
      .animate(
        [
          { transform: 'translateY(0)' },
          { transform: `translateY(${end - height * 0.08}px)`, offset: 0.86 },
          { transform: `translateY(${end + height * 0.03}px)`, offset: 0.94 },
          { transform: `translateY(${end}px)` }
        ],
        { duration: wall(480 + i * 55), easing: 'cubic-bezier(.2,.65,.25,1)', fill: 'forwards' }
      )
      .finished.catch(() => {})
      .then(() => {
        art.classList.remove('fx-spinning');
        reel.remove();
        if (token !== spinToken) return;
        if (--spinning <= 0) {
          fadeOut(reelVoice);
          reelVoice = null;
        }
        if (art.isConnected && Math.random() < GLINT_CHANCE) {
          const glint = temp('div', 'fx-glint', art);
          later(700).then(() => glint.remove());
        }
      });
  });
  if (spinning) reelVoice = sound('reroll-loop', { loop: true });
  // False when nothing spun (reduced motion, Performance Mode), so the caller plays its usual reroll sound.
  return spinning > 0;
}
