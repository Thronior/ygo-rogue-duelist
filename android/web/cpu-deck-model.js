// Deck helpers for Watch CPU duel and its deck editor: the seeded shuffle every seat uses, deck checks, the text
// export of a deck suggestion and the card sort order. Imported by cpu-viewer.js, cpu-deck-editor.js, idle-bets-sim.js,
// mobile.js, pack-inspection.js, mod-deck-test.js and mod-deck-test-worker.js.
import { LIMITS } from './collector-rules.js';
// EDOPro card type bits.
const TYPE_MONSTER = 0x1;
const TYPE_SPELL = 0x2;
const TYPE_NORMAL = 0x10;
const TYPE_FUSION = 0x40; // Extra Deck monster
const TYPE_RITUAL = 0x80;
const TYPE_QUICKPLAY = 0x10000;
const TYPE_CONTINUOUS = 0x20000;
const TYPE_EQUIP = 0x40000;
const TYPE_FIELD = 0x80000;
const TYPE_COUNTER = 0x100000;
const MAX_COPIES = 3; // copies of one card a deck may hold
// mulberry32's constants: the seat is mixed into the seed with the golden-ratio number, the state steps by the
// generator's increment, and a 32-bit result divided by 2 ** 32 gives a number in [0, 1).
const SEAT_MIX = 0x9e3779b9;
const MULBERRY_STEP = 0x6d2b79f5;
const UINT32_RANGE = 4294967296; // 2 ** 32
export const cloneDeck = deck => ({ main: [...deck.main], extra: [...(deck.extra || [])] });
// Each seat's deck: that character's deck at the seat's tier, or testDeck.deck on seat testDeck.side.
export function cpuMatchDecks(characters, tiers, cpuDecks, testDeck = null) {
  return characters.map((id, seat) => (seat === testDeck?.side ? testDeck.deck : cpuDecks[id][tiers[seat]]));
}
// A seeded Fisher-Yates shuffle (mulberry32 numbers, the seat mixed into the seed): the same seed and seat always give
// the same order.
export function shuffleCPUDeck(cards, seed, seat = 0) {
  const result = [...cards];
  let state = ((seed >>> 0) ^ Math.imul(seat + 1, SEAT_MIX)) >>> 0;
  const random = () => {
    state = (state + MULBERRY_STEP) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
  };
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
// Shuffles every seat's Main Deck from one seed.
export function shuffleCPUMainDecks(decks, seed) {
  return decks.map((deck, seat) => shuffleCPUDeck(deck.main, seed, seat));
}
// A deck as one string, to tell whether it changed.
export const fingerprint = deck => JSON.stringify([deck.main, deck.extra || []]);
// { errors, warnings }: errors break the game's rules (size, unknown card, wrong deck, more than 3 copies); warnings
// are over the Ultimate Collector limit (LIMITS).
export function deckIssues(deck, cards, minimum = 40) {
  const byId = new Map(cards.map(card => [card.id, card])),
    counts = new Map(),
    limits = new Map(),
    errors = [],
    warnings = [];
  for (const card of cards)
    limits.set(card.name, Math.min(limits.get(card.name) ?? MAX_COPIES, LIMITS[card.id] ?? MAX_COPIES));
  if (deck.main.length < minimum) errors.push(`Main Deck: at least ${minimum} cards required.`);
  for (const zone of ['main', 'extra'])
    for (const id of deck[zone]) {
      const card = byId.get(id);
      if (!card) {
        errors.push(`Unknown card ${id}.`);
        continue;
      }
      if (!!(card.data.type & TYPE_FUSION) !== (zone === 'extra')) errors.push(`${card.name} is in the wrong deck.`);
      counts.set(card.name, (counts.get(card.name) || 0) + 1);
    }
  for (const [name, copies] of counts) {
    if (copies > MAX_COPIES) errors.push(`${name}: maximum 3 copies.`);
    else if (copies > (limits.get(name) ?? MAX_COPIES))
      warnings.push(`${name}: ${copies} copies; UC limit ${limits.get(name)}.`);
  }
  return { errors: [...new Set(errors)], warnings };
}
// The plain-text deck suggestion (both decks, then the +/- changes from `original`) for the editor's copy button.
export function textDeck({ title, label, deck, original, cards, version }) {
  const nameById = new Map(cards.map(card => [card.id, card.name])),
    lines = [
      `${title} — ${label}`,
      `Deck suggestion · Game ${version || 'current'}`,
      `Original: ${original.main.length} main / ${original.extra.length} extra`
    ];
  for (const zone of ['main', 'extra']) {
    lines.push('', `${zone === 'main' ? 'MAIN' : 'EXTRA'} DECK (${deck[zone].length})`);
    const copies = new Map();
    for (const id of deck[zone]) copies.set(id, (copies.get(id) || 0) + 1);
    for (const [id, count] of copies) lines.push(`${count}x ${nameById.get(id) || id} [${id}]`);
  }
  lines.push('', 'CHANGES');
  for (const zone of ['main', 'extra']) {
    const delta = new Map();
    for (const id of original[zone]) delta.set(id, (delta.get(id) || 0) - 1);
    for (const id of deck[zone]) delta.set(id, (delta.get(id) || 0) + 1);
    for (const [id, change] of delta)
      if (change) lines.push(`${change > 0 ? '+' : ''}${change} ${nameById.get(id) || id} (${zone})`);
  }
  return lines.join('\n');
}

// Sort rank of the card frame: Normal, Effect, Ritual, Fusion monster, then Spell, then Trap (EDOPro type bits).
export function cardFrame(card) {
  const type = card.data.type;
  return type & TYPE_MONSTER
    ? type & TYPE_FUSION
      ? 3
      : type & TYPE_RITUAL
        ? 2
        : type & TYPE_NORMAL
          ? 0
          : 1
    : type & TYPE_SPELL
      ? 4
      : 5;
}
// A monster's Type, or a Spell/Trap's kind ('Counter', 'Field', 'Equip' ...) from its type bits.
export function cardKind(card) {
  const type = card.data.type;
  if (type & TYPE_MONSTER) return card.race || '';
  return type & TYPE_COUNTER
    ? 'Counter'
    : type & TYPE_FIELD
      ? 'Field'
      : type & TYPE_EQUIP
        ? 'Equip'
        : type & TYPE_CONTINUOUS
          ? 'Continuous'
          : type & TYPE_QUICKPLAY
            ? 'Quick-Play'
            : type & TYPE_RITUAL
              ? 'Ritual'
              : 'Normal';
}
// Deck editor sort: 'name', 'level', 'atk', 'defense', 'type' or 'frame' (default); direction -1 reverses it.
export function compareCards(a, b, sort = 'frame', direction = 1) {
  const alpha = () => a.name.localeCompare(b.name) || a.id - b.id;
  const type = () => cardKind(a).localeCompare(cardKind(b));
  const level = () =>
    (a.data.type & TYPE_MONSTER ? Number(a.level) || 0 : 0) - (b.data.type & TYPE_MONSTER ? Number(b.level) || 0 : 0);
  let result;
  if (sort === 'name') result = alpha();
  else if (sort === 'level') result = level() || alpha();
  else if (sort === 'atk' || sort === 'defense') {
    const monsterA = !!(a.data.type & TYPE_MONSTER),
      monsterB = !!(b.data.type & TYPE_MONSTER);
    if (monsterA !== monsterB) return monsterA ? -1 : 1;
    result = (Number(a[sort]) || 0) - (Number(b[sort]) || 0) || alpha();
    return result * direction;
  } else if (sort === 'type') result = type() || cardFrame(a) - cardFrame(b) || level() || alpha();
  else result = cardFrame(a) - cardFrame(b) || type() || level() || alpha();
  return result * direction;
}
