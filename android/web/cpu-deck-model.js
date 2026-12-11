// Deck helpers for Watch CPU duel and its deck editor: the seeded shuffle every seat uses, deck checks, the text
// export of a deck suggestion and the card sort order. Imported by cpu-viewer.js, cpu-deck-editor.js, idle-bets-sim.js,
// mobile.js, pack-inspection.js, mod-deck-test.js and mod-deck-test-worker.js.
import { LIMITS } from './collector-rules.js';
export const cloneDeck = d => ({ main: [...d.main], extra: [...(d.extra || [])] });
// Each seat's deck: that character's deck at the seat's tier, or testDeck.deck on seat testDeck.side.
export function cpuMatchDecks(characters, tiers, cpuDecks, testDeck = null) {
  return characters.map((id, p) => (p === testDeck?.side ? testDeck.deck : cpuDecks[id][tiers[p]]));
}
// A seeded Fisher-Yates shuffle (mulberry32 numbers, the seat mixed into the seed): the same seed and seat always give
// the same order.
export function shuffleCPUDeck(cards, seed, seat = 0) {
  const result = [...cards];
  let state = ((seed >>> 0) ^ Math.imul(seat + 1, 0x9e3779b9)) >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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
export const fingerprint = d => JSON.stringify([d.main, d.extra || []]);
// { errors, warnings }: errors break the game's rules (size, unknown card, wrong deck, more than 3 copies); warnings
// are over the Ultimate Collector limit (LIMITS).
export function deckIssues(deck, cards, minimum = 40) {
  const by = new Map(cards.map(c => [c.id, c])),
    counts = new Map(),
    limits = new Map(),
    errors = [],
    warnings = [];
  for (const c of cards) limits.set(c.name, Math.min(limits.get(c.name) ?? 3, LIMITS[c.id] ?? 3));
  if (deck.main.length < minimum) errors.push(`Main Deck: at least ${minimum} cards required.`);
  for (const zone of ['main', 'extra'])
    for (const id of deck[zone]) {
      const c = by.get(id);
      if (!c) {
        errors.push(`Unknown card ${id}.`);
        continue;
      }
      if (!!(c.data.type & 64) !== (zone === 'extra')) errors.push(`${c.name} is in the wrong deck.`);
      counts.set(c.name, (counts.get(c.name) || 0) + 1);
    }
  for (const [name, n] of counts) {
    if (n > 3) errors.push(`${name}: maximum 3 copies.`);
    else if (n > (limits.get(name) ?? 3)) warnings.push(`${name}: ${n} copies; UC limit ${limits.get(name)}.`);
  }
  return { errors: [...new Set(errors)], warnings };
}
// The plain-text deck suggestion (both decks, then the +/- changes from `original`) for the editor's copy button.
export function textDeck({ title, label, deck, original, cards, version }) {
  const by = new Map(cards.map(c => [c.id, c.name])),
    lines = [
      `${title} — ${label}`,
      `Deck suggestion · Game ${version || 'current'}`,
      `Original: ${original.main.length} main / ${original.extra.length} extra`
    ];
  for (const zone of ['main', 'extra']) {
    lines.push('', `${zone === 'main' ? 'MAIN' : 'EXTRA'} DECK (${deck[zone].length})`);
    const n = new Map();
    for (const id of deck[zone]) n.set(id, (n.get(id) || 0) + 1);
    for (const [id, count] of n) lines.push(`${count}x ${by.get(id) || id} [${id}]`);
  }
  lines.push('', 'CHANGES');
  for (const zone of ['main', 'extra']) {
    const delta = new Map();
    for (const id of original[zone]) delta.set(id, (delta.get(id) || 0) - 1);
    for (const id of deck[zone]) delta.set(id, (delta.get(id) || 0) + 1);
    for (const [id, n] of delta) if (n) lines.push(`${n > 0 ? '+' : ''}${n} ${by.get(id) || id} (${zone})`);
  }
  return lines.join('\n');
}

// Sort rank of the card frame: Normal, Effect, Ritual, Fusion monster, then Spell, then Trap (EDOPro type bits).
export function cardFrame(c) {
  const t = c.data.type;
  return t & 1 ? (t & 64 ? 3 : t & 128 ? 2 : t & 16 ? 0 : 1) : t & 2 ? 4 : 5;
}
// A monster's Type, or a Spell/Trap's kind ('Counter', 'Field', 'Equip' ...) from its type bits.
export function cardKind(c) {
  const t = c.data.type;
  if (t & 1) return c.race || '';
  return t & 1048576
    ? 'Counter'
    : t & 524288
      ? 'Field'
      : t & 262144
        ? 'Equip'
        : t & 131072
          ? 'Continuous'
          : t & 65536
            ? 'Quick-Play'
            : t & 128
              ? 'Ritual'
              : 'Normal';
}
// Deck editor sort: 'name', 'level', 'atk', 'defense', 'type' or 'frame' (default); direction -1 reverses it.
export function compareCards(a, b, sort = 'frame', direction = 1) {
  const alpha = () => a.name.localeCompare(b.name) || a.id - b.id;
  const type = () => cardKind(a).localeCompare(cardKind(b));
  const level = () => (a.data.type & 1 ? Number(a.level) || 0 : 0) - (b.data.type & 1 ? Number(b.level) || 0 : 0);
  let result;
  if (sort === 'name') result = alpha();
  else if (sort === 'level') result = level() || alpha();
  else if (sort === 'atk' || sort === 'defense') {
    const monsterA = !!(a.data.type & 1),
      monsterB = !!(b.data.type & 1);
    if (monsterA !== monsterB) return monsterA ? -1 : 1;
    result = (Number(a[sort]) || 0) - (Number(b[sort]) || 0) || alpha();
    return result * direction;
  } else if (sort === 'type') result = type() || cardFrame(a) - cardFrame(b) || level() || alpha();
  else result = cardFrame(a) - cardFrame(b) || type() || level() || alpha();
  return result * direction;
}
