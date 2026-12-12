// The small on-field popups that explain effects: "Card selected", "Equipped", "+2 counters", "Deck shuffled", a
// declared number/Attribute/Type, and the break/tribute animation when a card leaves the field. Used by duel.js
// (builds the cues from engine messages) and mobile.js (plays them).
import { shatterCard, tributeRise, targetLock, landingPulse, linkBeam } from './duel-motion.js';

const REASON_DESTROY = 1; // engine move reason bits
const REASON_RELEASE = 2;
const FACE_UP = 5; // POS_FACEUP_ATTACK | POS_FACEUP_DEFENSE
const MAX_EXCAVATED_SHOWN = 6; // an excavation keeps only this many cards on screen
// Core-driven feedback: never reveal the identity of a private card selection.
// Maps an engine move reason (a bit mask) to an animation kind.
export function removalKind(reason = 0) {
  // Core REASON_DESTROY / REASON_RELEASE; ordinary sends, discards and costs do not qualify.
  return reason & REASON_RELEASE ? 'tribute' : reason & REASON_DESTROY ? 'destroy' : null;
}

// Field cards only: a hand or pile has no single card to break apart.
// Returns {animations, hide}; the caller cancels hide when the move cue ends.
export function playRemovalFeedback(kind, source, { reduced = false, lite = false } = {}) {
  if (!source?.matches?.('[data-zone]') || !['destroy', 'tribute'].includes(kind))
    return { animations: [], hide: null };
  return kind === 'destroy' ? shatterCard(source, { reduced, lite }) : tributeRise(source, { reduced, lite });
}

// Turns one engine message into a cue { kind: 'effect-action', text, cards, ... } or null when it has none.
// duel is the duel, message the engine message, M the message type enum, L the location enum. publicCard hides a card's
// code (0 shows the card back) unless the card is in the Graveyard, public, or face-up on the field.
export function effectMessageCue(duel, message, M, L) {
  const cue = (text, cards = [], extra = {}) => ({ kind: 'effect-action', text, cards, ...extra });
  const publicCard = card => {
    const live = duel.query(card.controller, card.location)[card.sequence];
    return {
      ...card,
      code:
        live &&
        (card.location === L.GRAVE ||
          live.isPublic ||
          live.is_public ||
          ([L.MZONE, L.SZONE, L.REMOVED].includes(card.location) && live.position & FACE_UP))
          ? live.code
          : 0
    };
  };
  if ([M.RANDOM_SELECTED, M.CARD_SELECTED, M.BECOME_TARGET].includes(message.type))
    return cue(
      message.type === M.RANDOM_SELECTED
        ? 'Random card selected'
        : message.type === M.BECOME_TARGET
          ? 'Effect target selected'
          : 'Card selected',
      (message.cards || []).map(publicCard),
      { player: message.player, random: message.type === M.RANDOM_SELECTED }
    );
  if ([M.EQUIP, M.CARD_TARGET, M.CANCEL_TARGET].includes(message.type))
    return cue(
      message.type === M.EQUIP ? 'Equipped' : message.type === M.CARD_TARGET ? 'Cards linked' : 'Card link removed',
      [message.card, message.target].filter(Boolean).map(publicCard)
    );
  if ([M.ADD_COUNTER, M.REMOVE_COUNTER].includes(message.type))
    return cue(
      `${message.type === M.ADD_COUNTER ? '+' : '−'}${message.count} counter${message.count === 1 ? '' : 's'}`,
      [publicCard(message)],
      { increase: message.type === M.ADD_COUNTER }
    );
  if (message.type === M.ATTACK_DISABLED)
    return cue('Attack negated', duel.attackCard ? [publicCard(duel.attackCard)] : [], { negated: true });
  if ([M.CHAIN_NEGATED, M.CHAIN_DISABLED].includes(message.type)) return null;
  if (message.type === M.SWAP)
    return cue('Cards switched', [message.card1, message.card2].filter(Boolean).map(publicCard));
  if ([M.SHUFFLE_DECK, M.SHUFFLE_HAND, M.SHUFFLE_SET_CARD, M.SWAP_GRAVE_DECK, M.REVERSE_DECK].includes(message.type))
    return cue(
      message.type === M.SHUFFLE_HAND
        ? 'Hand shuffled'
        : message.type === M.SHUFFLE_SET_CARD
          ? 'Set cards shuffled'
          : message.type === M.SWAP_GRAVE_DECK
            ? 'Deck and Graveyard exchanged'
            : message.type === M.REVERSE_DECK
              ? 'Deck reversed'
              : 'Deck shuffled',
      [],
      { player: message.player }
    );
  return null;
}

// The cue for a player's declaration or choice (a number, card, option, Attribute or Type). Not for private picks.
// The Attribute table is the engine's bit order (EARTH is bit 0); the Type table below is bit 0 upward too.
export function effectChoiceCue(duel, message, response, M) {
  // No card behind the prompt (an order prompt, Discord Nov 15) means no "Card undefined —" prefix.
  const code = message.type === M.SORT_CARD || message.type === M.SORT_CHAIN ? 0 : duel.effect?.code || message.code,
    source = code ? duel.name(code) : '',
    prefix = source ? source + ' — ' : '';
  let text;
  if (message.type === M.ANNOUNCE_NUMBER) text = 'declared ' + message.options[response.value];
  if (message.type === M.ANNOUNCE_CARD) text = 'declared ' + duel.name(response.card);
  if (message.type === M.SELECT_OPTION)
    text = 'chose ' + (duel.description(message.options[response.index]) || 'effect ' + (response.index + 1));
  if (message.type === M.ANNOUNCE_ATTRIB) {
    const labels = { 1: 'EARTH', 2: 'WATER', 4: 'FIRE', 8: 'WIND', 16: 'LIGHT', 32: 'DARK', 64: 'DIVINE' };
    text = 'declared ' + (response.attributes || []).map(bit => labels[bit] || String(bit)).join(', ');
  }
  if (message.type === M.ANNOUNCE_RACE) {
    const labels = [
      'Warrior',
      'Spellcaster',
      'Fairy',
      'Fiend',
      'Zombie',
      'Machine',
      'Aqua',
      'Pyro',
      'Rock',
      'Winged Beast',
      'Plant',
      'Insect',
      'Thunder',
      'Dragon',
      'Beast',
      'Beast-Warrior',
      'Dinosaur',
      'Fish',
      'Sea Serpent',
      'Reptile',
      'Psychic',
      'Divine-Beast',
      'Creator God',
      'Wyrm',
      'Cyberse',
      'Illusion'
    ];
    text =
      'declared ' +
      (response.races || [])
        .map(bit => labels.find((_, i) => BigInt(bit) === 1n << BigInt(i)) || String(bit))
        .join(', ');
  }
  if (message.type === M.SORT_CARD || message.type === M.SORT_CHAIN) text = 'finished reordering cards';
  if (!text) return null;
  return { kind: 'effect-action', text: prefix + text, player: message.player, cards: [], choice: true };
}

// Shows the cue inside `field` and resolves when it is gone. Cards in a cue animate in one by one (an excavation
// shows up to 6 at once and paces itself); wait() is slower for normal speed and faster when `fast`.
export async function playEffectFeedback(cue, { field, image, esc, reduced = false, fast = false }) {
  if (cue.statChange) field.querySelectorAll('.stat-feedback').forEach(old => old.remove());
  const popup = document.createElement('div');
  popup.className =
    (cue.statChange ? 'stat-feedback ' : '') + 'effect-feedback' + (cue.random ? ' random-selection' : '');
  popup.setAttribute('role', 'status');
  const heading = (cue.player === 0 ? 'You · ' : cue.player === 1 ? 'Opponent · ' : '') + cue.text;
  popup.innerHTML = `<strong>${esc(heading)}</strong><div class="effect-feedback-cards"></div>`;
  field.append(popup);
  const rack = popup.querySelector('.effect-feedback-cards');
  const cards = cue.cards || [],
    wait = ms => new Promise(resolve => setTimeout(resolve, ms * (fast ? 0.75 : 1.2)));
  const pause = cue.excavation ? Math.min(180, 1200 / Math.max(1, cards.length)) : 0;
  for (const [i, card] of cards.entries()) {
    if (!popup.isConnected) break;
    const img = document.createElement('img');
    img.src = card.code ? image(card.code) : 'assets/card-back.jpg';
    img.alt = card.code ? 'Revealed card' : 'Unrevealed card';
    rack.append(img);
    if (!reduced)
      img.animate(
        [
          { transform: cue.excavation ? 'translateY(-20px) rotateY(90deg)' : 'scale(.8)', opacity: 0 },
          { transform: 'none', opacity: 1 }
        ],
        { duration: 180 }
      );
    if (cue.excavation) {
      img.title = `${i + 1} from the top`;
      if (rack.children.length > MAX_EXCAVATED_SHOWN) rack.firstElementChild.remove();
      await wait(pause);
    }
    const zone = field.querySelector(`[data-zone="${card.controller},${card.location},${card.sequence}"]`);
    if (!reduced && zone && cue.increase !== false) {
      if (/selected/i.test(cue.text)) targetLock(zone);
      else landingPulse(zone, { color: '#ffe185' });
    }
  }
  // Equip cards point at the monster they now belong to.
  if (cue.text === 'Equipped' && cards.length === 2) {
    const [equipZone, targetZone] = cards.map(card =>
      field.querySelector(`[data-zone="${card.controller},${card.location},${card.sequence}"]`)
    );
    if (equipZone && targetZone) linkBeam(equipZone, targetZone, { reduced });
  }
  await wait(cue.statChange ? 200 : reduced ? 350 : cue.excavation || cue.choice ? 850 : 450);
  popup.remove();
}
