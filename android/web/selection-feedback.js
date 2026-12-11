// Small visual cues in the duel and deck screens: target frames, relic pulses, negation, deck-ready pulse.
// Imported by collector-ui.js, draft-ui.js, duel.js, mobile.js and tag-ui.js.
import { wallMs } from './duel-motion.js';
// Track public locations only; target frames must never expose hidden card identities.
// Position key of a card: controller (0 = local side), location and sequence.
const address = c => c && { controller: c.controller, location: c.location, sequence: c.sequence };
// Whether b is at a's position (see address).
const same = (a, b) => !!b && a.controller === b.controller && a.location === b.location && a.sequence === b.sequence;
// Keeps e.effectTargets up to date from the duel messages (m, with M the message type constants): cards that became
// targets or were selected, tagged with the chain link; dropped when the link resolves, the card moves or the phase ends.
// Locations 2, 4 and 8 are LOCATION_HAND, MZONE and SZONE.
export function trackEffectTargets(e, m, M) {
  e.effectTargets ??= [];
  if ([M.BECOME_TARGET, M.CARD_SELECTED, M.RANDOM_SELECTED].includes(m.type)) {
    const link = e.activeChain?.at(-1)?.link || 0;
    for (const c of m.cards || [])
      if ([2, 4, 8].includes(c.location) && !e.effectTargets.some(t => t.link === link && same(t, c)))
        e.effectTargets.push({ ...address(c), link });
  }
  if ([M.CHAIN_SOLVED, M.CHAIN_NEGATED, M.CHAIN_DISABLED].includes(m.type))
    e.effectTargets = e.effectTargets.filter(t => t.link !== m.chain_size);
  if ([M.CHAIN_END, M.NEW_TURN, M.NEW_PHASE].includes(m.type)) e.effectTargets = [];
  if (m.type === M.MOVE) e.effectTargets = e.effectTargets.filter(t => !same(t, m.from) && !same(t, m.to));
  if (m.type === M.SWAP || m.type === M.SHUFFLE_SET_CARD) e.effectTargets = [];
  if (m.type === M.SHUFFLE_HAND)
    e.effectTargets = e.effectTargets.filter(t => t.location !== 2 || t.controller !== m.player);
}
// Draws a "Selected" frame on each targeted card; only the player's own hand cards and cards on the field.
export function decorateEffectTargets(root, targets = []) {
  root.querySelectorAll('.effect-target-frame').forEach(el => el.remove());
  for (const t of targets) {
    const el =
      t.location === 2
        ? t.controller === 0
          ? root.querySelector(`.hand [data-hand="${t.sequence}"]`)
          : null
        : root.querySelector(`[data-zone="${t.controller},${t.location},${t.sequence}"]`);
    if (!el || el.querySelector('.effect-target-frame')) continue;
    const frame = document.createElement('span');
    frame.className = 'effect-target-frame';
    frame.textContent = 'Selected';
    el.append(frame);
  }
}
// Controller 0 is always the local side: Tag flips seats before a prompt reaches the client.
// Places the opponent must not learn details about, and shared (public) places; L is the location constants.
const privatePlace = (c, L) => ({ [L.DECK]: 'Deck', [L.HAND]: 'Hand', [L.EXTRA]: 'Extra' })[c.location];
// Field, GY or Banished; an Xyz material (the LOCATION_OVERLAY bit) reads as "Material".
const sharedPlace = (c, L) =>
  c.location & L.OVERLAY
    ? 'Material'
    : { [L.MZONE]: 'Field', [L.SZONE]: 'Field', [L.GRAVE]: 'GY', [L.REMOVED]: 'Banished' }[c.location];
// Short label for where a card is ("Your Hand", "Opp GY", "Field"...) or null; own is true for the local player.
export function cardPlace(c, L) {
  const own = (c?.controller ?? c?.player) === 0,
    name = c && (privatePlace(c, L) || sharedPlace(c, L));
  if (!name) return null;
  return { own, text: !own ? `Opp ${name}` : privatePlace(c, L) ? name : `Your ${name}` };
}
// Compatibility mode avoids CSS filters: some GPU/browser stacks flicker when a filter starts.
const compatibility = () => document.documentElement.classList.contains('compatibility-mode');
// One running animation per element, so a new pulse replaces the old one instead of stacking.
const feedbackAnimations = new WeakMap();
// Starts el.animate(frames, options), cancelling this element's previous one.
function feedbackAnimation(el, frames, options) {
  feedbackAnimations.get(el)?.cancel();
  const a = el.animate(frames, options);
  feedbackAnimations.set(el, a);
  a.finished
    .catch(() => {})
    .finally(() => {
      if (feedbackAnimations.get(el) === a) feedbackAnimations.delete(el);
    });
  return a;
}
// enemy: the opponent's copy acted (flag Dec 7): its icon in the opponent's strip flashes, never the player's own.
// Briefly flashes a relic's icon in the duel's relic strip.
export function pulseRelic(root, id, enemy = false) {
  for (const el of root.querySelectorAll(enemy ? '[data-enemy-relic]' : '[data-relic]'))
    if ((enemy ? el.dataset.enemyRelic : el.dataset.relic) === id)
      feedbackAnimation(
        el,
        compatibility()
          ? [{ scale: '1' }, { scale: '1.12', offset: 0.35 }, { scale: '1' }]
          : [
              { filter: 'brightness(1)', scale: '1' },
              { filter: 'brightness(1.8) drop-shadow(0 0 8px #ffd86b)', scale: '1.12', offset: 0.35 },
              { filter: 'brightness(1)', scale: '1' }
            ],
        { duration: 500 }
      );
}
// A relic that needs an answer shows its art over the board first, so the prompt has a visible cause.
// Shows a relic's art over the board for half a second (before it asks the player something).
export async function relicAskArt(field, { src, name, reduced = false }) {
  const el = document.createElement('div');
  el.className = 'relic-ask';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', name);
  const art = new Image();
  art.alt = '';
  art.src = src;
  const label = document.createElement('strong');
  label.textContent = name;
  el.append(art, label);
  field.append(el);
  try {
    if (!reduced)
      el.animate(
        [
          { opacity: 0, transform: 'scale(.9)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.25 },
          { opacity: 1, offset: 0.8 },
          { opacity: 0 }
        ],
        { duration: wallMs(500), fill: 'both' }
      );
    await new Promise(resolve => setTimeout(resolve, 500));
  } finally {
    el.remove();
  }
}
// A mandatory effect that makes the player choose cards (The Unfriendly Amazon's Standby Phase Tribute...) shows its card
// for about a second in the centre of the board, the same way relics show their art (relicAskArt above; developer,
// 2026-12-01: "only show the card art for a second in the center of the board like it already works with some relics";
// mandatory triggers only). Never in the way: no pointer events, the prompt under it stays usable, and it goes away on
// its own. Reduced motion shows it without animation, still briefly.
let forcedPopup = null;
// Shows a card's art for `duration` ms (see the note above); a new popup replaces the previous one. Returns the element.
export function forcedSourceArt({ field, src, name, reduced = false, duration = 1000 }) {
  forcedPopup?.remove();
  const host = field || document.querySelector('.field-wrap') || document.body;
  const el = document.createElement('div');
  el.className = 'relic-ask forced-ask';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', name);
  const art = new Image();
  art.alt = '';
  art.decoding = 'async';
  art.src = src;
  const label = document.createElement('strong');
  label.textContent = name;
  el.append(art, label);
  host.append(el);
  forcedPopup = el;
  if (!reduced)
    el.animate(
      [
        { opacity: 0, transform: 'scale(.9)' },
        { opacity: 1, transform: 'scale(1)', offset: 0.15 },
        { opacity: 1, offset: 0.8 },
        { opacity: 0 }
      ],
      { duration: wallMs(duration), fill: 'both' }
    );
  setTimeout(() => {
    el.remove();
    if (forcedPopup === el) forcedPopup = null;
  }, duration);
  return el;
}
// Greys out and shakes a card image to show its effect was negated; resolves when the animation ends.
export function negateCard(el, reduced = false) {
  if (!el) return Promise.resolve();
  const img = el.matches('img') ? el : el.querySelector('img');
  if (!img) return Promise.resolve();
  return feedbackAnimation(
    img,
    compatibility()
      ? [{ opacity: 0.5 }, { opacity: 0.5, offset: 0.8 }, { opacity: 1 }]
      : reduced
        ? [{ filter: 'grayscale(1)' }, { filter: 'grayscale(1)', offset: 0.8 }, { filter: 'none' }]
        : [
            { filter: 'grayscale(1)', translate: '0' },
            { filter: 'grayscale(1)', translate: '-4px', offset: 0.2 },
            { filter: 'grayscale(1)', translate: '4px', offset: 0.35 },
            { filter: 'grayscale(1)', translate: '-3px', offset: 0.5 },
            { filter: 'grayscale(1)', translate: '0', offset: 0.8 },
            { filter: 'none', translate: '0' }
          ],
    { duration: 480 }
  ).finished.catch(() => {});
}
// Last deck size seen per screen, to detect the moment the deck becomes big enough.
const deckCounts = new WeakMap();
// Pulses the deck counter once, when the deck first reaches `minimum` cards (not above 60).
export function deckReadyFeedback(root, count, minimum, owner = root) {
  const was = deckCounts.get(owner);
  deckCounts.set(owner, count);
  if (was === undefined || was >= minimum || count < minimum || count > 60) return;
  const el = root.querySelector('.deck-count-arrow,.draft-count');
  if (!el) return;
  // The Duel Look's accent (--ui-accent in mobile.css: pastel blue, gold Millennium Stone, cyan Kaiba Hologram...).
  let accent = '#bcdff6';
  try {
    accent = getComputedStyle(document.documentElement).getPropertyValue('--ui-accent').trim() || accent;
  } catch {}
  feedbackAnimation(
    el,
    [
      { filter: 'brightness(1)' },
      { filter: `brightness(1.7) drop-shadow(0 0 10px ${accent})`, offset: 0.4 },
      { filter: 'brightness(1)' }
    ],
    { duration: 650 }
  );
}
