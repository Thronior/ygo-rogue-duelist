// Small visual cues in the duel and deck screens: target frames, relic pulses, negation, deck-ready pulse.
// Imported by collector-ui.js, draft-ui.js, duel.js, mobile.js and tag-ui.js.
import { wallMs } from './duel-motion.js';

const LOCATION_HAND = 2; // EDOPro LOCATION_HAND
const LOCATION_MZONE = 4; // EDOPro LOCATION_MZONE
const LOCATION_SZONE = 8; // EDOPro LOCATION_SZONE
const RELIC_PULSE_MS = 500; // a relic icon's flash
const RELIC_ASK_MS = 500; // a relic's art over the board before its question
const NEGATE_SHAKE_MS = 480; // a negated card's grey shake
const MAX_DECK_SIZE = 60; // decks above this never pulse as ready
const DECK_READY_PULSE_MS = 650; // the deck counter's pulse
// Track public locations only; target frames must never expose hidden card identities.
// Position key of a card: controller (0 = local side), location and sequence.
const address = card => card && { controller: card.controller, location: card.location, sequence: card.sequence };
// Whether b is at a's position (see address).
const same = (a, b) => !!b && a.controller === b.controller && a.location === b.location && a.sequence === b.sequence;
// Keeps duel.effectTargets up to date from the duel messages (message, with MSG the message type constants): cards that became
// targets or were selected, tagged with the chain link; dropped when the link resolves, the card moves or the phase ends.
export function trackEffectTargets(duel, message, MSG) {
  duel.effectTargets ??= [];
  if ([MSG.BECOME_TARGET, MSG.CARD_SELECTED, MSG.RANDOM_SELECTED].includes(message.type)) {
    const link = duel.activeChain?.at(-1)?.link || 0;
    for (const card of message.cards || [])
      if (
        [LOCATION_HAND, LOCATION_MZONE, LOCATION_SZONE].includes(card.location) &&
        !duel.effectTargets.some(target => target.link === link && same(target, card))
      )
        duel.effectTargets.push({ ...address(card), link });
  }
  if ([MSG.CHAIN_SOLVED, MSG.CHAIN_NEGATED, MSG.CHAIN_DISABLED].includes(message.type))
    duel.effectTargets = duel.effectTargets.filter(target => target.link !== message.chain_size);
  if ([MSG.CHAIN_END, MSG.NEW_TURN, MSG.NEW_PHASE].includes(message.type)) duel.effectTargets = [];
  if (message.type === MSG.MOVE)
    duel.effectTargets = duel.effectTargets.filter(target => !same(target, message.from) && !same(target, message.to));
  if (message.type === MSG.SWAP || message.type === MSG.SHUFFLE_SET_CARD) duel.effectTargets = [];
  if (message.type === MSG.SHUFFLE_HAND)
    duel.effectTargets = duel.effectTargets.filter(
      target => target.location !== LOCATION_HAND || target.controller !== message.player
    );
}
// Draws a "Selected" frame on each targeted card; only the player's own hand cards and cards on the field.
export function decorateEffectTargets(root, targets = []) {
  root.querySelectorAll('.effect-target-frame').forEach(cardElement => cardElement.remove());
  for (const target of targets) {
    const cardElement =
      target.location === LOCATION_HAND
        ? target.controller === 0
          ? root.querySelector(`.hand [data-hand="${target.sequence}"]`)
          : null
        : root.querySelector(`[data-zone="${target.controller},${target.location},${target.sequence}"]`);
    if (!cardElement || cardElement.querySelector('.effect-target-frame')) continue;
    const frame = document.createElement('span');
    frame.className = 'effect-target-frame';
    frame.textContent = 'Selected';
    cardElement.append(frame);
  }
}
// Controller 0 is always the local side: Tag flips seats before a prompt reaches the client.
// Places the opponent must not learn details about, and shared (public) places; L is the location constants.
const privatePlace = (card, LOCATION) =>
  ({ [LOCATION.DECK]: 'Deck', [LOCATION.HAND]: 'Hand', [LOCATION.EXTRA]: 'Extra' })[card.location];
// Field, GY or Banished; an Xyz material (the LOCATION_OVERLAY bit) reads as "Material".
const sharedPlace = (card, LOCATION) =>
  card.location & LOCATION.OVERLAY
    ? 'Material'
    : { [LOCATION.MZONE]: 'Field', [LOCATION.SZONE]: 'Field', [LOCATION.GRAVE]: 'GY', [LOCATION.REMOVED]: 'Banished' }[
        card.location
      ];
// Short label for where a card is ("Your Hand", "Opp GY", "Field"...) or null; own is true for the local player.
export function cardPlace(card, LOCATION) {
  const own = (card?.controller ?? card?.player) === 0,
    name = card && (privatePlace(card, LOCATION) || sharedPlace(card, LOCATION));
  if (!name) return null;
  return { own, text: !own ? `Opp ${name}` : privatePlace(card, LOCATION) ? name : `Your ${name}` };
}
// Compatibility mode avoids CSS filters: some GPU/browser stacks flicker when a filter starts.
const compatibility = () => document.documentElement.classList.contains('compatibility-mode');
// One running animation per element, so a new pulse replaces the old one instead of stacking.
const feedbackAnimations = new WeakMap();
// Starts element.animate(frames, options), cancelling this element's previous one.
function feedbackAnimation(element, frames, options) {
  feedbackAnimations.get(element)?.cancel();
  const animation = element.animate(frames, options);
  feedbackAnimations.set(element, animation);
  animation.finished
    .catch(() => {})
    .finally(() => {
      if (feedbackAnimations.get(element) === animation) feedbackAnimations.delete(element);
    });
  return animation;
}
// enemy: the opponent's copy acted (flag Dec 7): its icon in the opponent's strip flashes, never the player's own.
// Briefly flashes a relic's icon in the duel's relic strip.
export function pulseRelic(root, id, enemy = false) {
  for (const icon of root.querySelectorAll(enemy ? '[data-enemy-relic]' : '[data-relic]'))
    if ((enemy ? icon.dataset.enemyRelic : icon.dataset.relic) === id)
      feedbackAnimation(
        icon,
        compatibility()
          ? [{ scale: '1' }, { scale: '1.12', offset: 0.35 }, { scale: '1' }]
          : [
              { filter: 'brightness(1)', scale: '1' },
              { filter: 'brightness(1.8) drop-shadow(0 0 8px #ffd86b)', scale: '1.12', offset: 0.35 },
              { filter: 'brightness(1)', scale: '1' }
            ],
        { duration: RELIC_PULSE_MS }
      );
}
// A relic that needs an answer shows its art over the board first, so the prompt has a visible cause.
// Shows a relic's art over the board for half a second (before it asks the player something).
export async function relicAskArt(field, { src, name, reduced = false }) {
  const popup = document.createElement('div');
  popup.className = 'relic-ask';
  popup.setAttribute('role', 'status');
  popup.setAttribute('aria-label', name);
  const art = new Image();
  art.alt = '';
  art.src = src;
  const label = document.createElement('strong');
  label.textContent = name;
  popup.append(art, label);
  field.append(popup);
  try {
    if (!reduced)
      popup.animate(
        [
          { opacity: 0, transform: 'scale(.9)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.25 },
          { opacity: 1, offset: 0.8 },
          { opacity: 0 }
        ],
        { duration: wallMs(RELIC_ASK_MS), fill: 'both' }
      );
    await new Promise(resolve => setTimeout(resolve, RELIC_ASK_MS));
  } finally {
    popup.remove();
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
  const popup = document.createElement('div');
  popup.className = 'relic-ask forced-ask';
  popup.setAttribute('role', 'status');
  popup.setAttribute('aria-label', name);
  const art = new Image();
  art.alt = '';
  art.decoding = 'async';
  art.src = src;
  const label = document.createElement('strong');
  label.textContent = name;
  popup.append(art, label);
  host.append(popup);
  forcedPopup = popup;
  if (!reduced)
    popup.animate(
      [
        { opacity: 0, transform: 'scale(.9)' },
        { opacity: 1, transform: 'scale(1)', offset: 0.15 },
        { opacity: 1, offset: 0.8 },
        { opacity: 0 }
      ],
      { duration: wallMs(duration), fill: 'both' }
    );
  setTimeout(() => {
    popup.remove();
    if (forcedPopup === popup) forcedPopup = null;
  }, duration);
  return popup;
}
// Greys out and shakes a card image to show its effect was negated; resolves when the animation ends.
export function negateCard(el, reduced = false) {
  if (!el) return Promise.resolve();
  const image = el.matches('img') ? el : el.querySelector('img');
  if (!image) return Promise.resolve();
  return feedbackAnimation(
    image,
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
    { duration: NEGATE_SHAKE_MS }
  ).finished.catch(() => {});
}
// Last deck size seen per screen, to detect the moment the deck becomes big enough.
const deckCounts = new WeakMap();
// Pulses the deck counter once, when the deck first reaches `minimum` cards (not above 60).
export function deckReadyFeedback(root, count, minimum, owner = root) {
  const previous = deckCounts.get(owner);
  deckCounts.set(owner, count);
  if (previous === undefined || previous >= minimum || count < minimum || count > MAX_DECK_SIZE) return;
  const counter = root.querySelector('.deck-count-arrow,.draft-count');
  if (!counter) return;
  // The Duel Look's accent (--ui-accent in mobile.css: pastel blue, gold Millennium Stone, cyan Kaiba Hologram...).
  let accent = '#bcdff6';
  try {
    accent = getComputedStyle(document.documentElement).getPropertyValue('--ui-accent').trim() || accent;
  } catch {}
  feedbackAnimation(
    counter,
    [
      { filter: 'brightness(1)' },
      { filter: `brightness(1.7) drop-shadow(0 0 10px ${accent})`, offset: 0.4 },
      { filter: 'brightness(1)' }
    ],
    { duration: DECK_READY_PULSE_MS }
  );
}
