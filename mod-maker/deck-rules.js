// Deck lists for the deck builder (deck-builder.js), without the page: .ydk text in and out, pasted card lists, and the
// game's deck rules (the same as the game's mod-deck-test-core.js deckProblems and data/decks: 40-60 Main Deck cards,
// at most 15 in the Extra Deck, 3 copies of a card, Fusion Monsters in the Extra Deck only). Node tests import it.
// Deck shapes here are {main: [card ids], extra: [ids], side: [ids]}, the same as a .ydk file. Imported by
// deck-builder.js, edopro.js (readDeckText) and pages/starter-decks.js.
// Deck size and copy limits, as the game enforces them; change one only together with the game's rules.
export const RULES = { mainMin: 40, mainMax: 60, extraMax: 15, copies: 3 };

// Reads .ydk text (#main, #extra, !side headings, one card id per line) into {main, extra, side}.
export function parseYdk(text) {
  const out = { main: [], extra: [], side: [] };
  let part = 'main';
  for (const raw of String(text || '')
    .replace(/^﻿/, '')
    .split(/\r?\n/)) {
    const l = raw.trim();
    if (l === '#main') part = 'main';
    else if (l === '#extra') part = 'extra';
    else if (l === '!side') part = 'side';
    else if (/^\d+$/.test(l)) out[part].push(Number(l));
  }
  return out;
}
// The reverse of parseYdk: .ydk text with a header comment.
export const writeYdk = d =>
  [
    '#created by YGO Mod Maker',
    '#main',
    ...(d.main || []),
    '#extra',
    ...(d.extra || []),
    '!side',
    ...(d.side || [])
  ].join('\n') + '\n';

// A card list as the game's deck editor exports it ("MAIN DECK (40)", "3x Dark Magician [46986414]", ... "CHANGES"), or
// any list of "3x Name", "3 Name" or "Name [id]" lines. byName: Map(lower-case name -> id). Returns {deck, missing}.
export function parseCardList(text, byName) {
  const out = { main: [], extra: [], side: [] },
    missing = [];
  let part = 'main';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (/^changes\b/i.test(l)) break;
    if (/^#?\s*main\b/i.test(l)) {
      part = 'main';
      continue;
    }
    if (/^#?\s*extra\b/i.test(l)) {
      part = 'extra';
      continue;
    }
    if (/^[!#]?\s*side\b/i.test(l)) {
      part = 'side';
      continue;
    }
    if (/^#/.test(l)) continue;
    if (/^\d{3,}$/.test(l)) {
      out[part].push(Number(l));
      continue;
    }
    const m = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s*\[(\d+)\])?$/i.exec(l);
    if (!m || (!m[1] && !m[3])) continue;
    const id = m[3] ? Number(m[3]) : byName.get(m[2].trim().toLowerCase());
    if (!id) {
      missing.push(m[2].trim());
      continue;
    }
    out[part].push(...Array(Math.max(1, Math.min(3, Number(m[1]) || 1))).fill(id));
  }
  return { deck: out, missing };
}
// .ydk or a card list: whichever the text is.
export function readDeckText(text, byName) {
  const t = String(text || '');
  const ydk =
    /^\s*#(main|extra)\s*$/m.test(t) || t.split(/\r?\n/).every(l => !l.trim() || /^(#|!|\d+$)/.test(l.trim()));
  if (ydk) return { deck: parseYdk(t), missing: [] };
  return parseCardList(t, byName);
}

// Problems with a deck, as plain sentences. isExtra(id): a Fusion Monster (Extra Deck only). known(id): a card the game
// or the mod has.
// Returns a list of sentences (empty when the deck is fine); name(id) gives a card's name for the messages.
export function deckIssues(deck, { isExtra = () => false, known = () => true, name = String } = {}) {
  const out = [],
    main = deck.main || [],
    extra = deck.extra || [];
  if (main.length < RULES.mainMin)
    out.push(`The Main Deck has ${main.length} cards: it needs at least ${RULES.mainMin}.`);
  if (main.length > RULES.mainMax) out.push(`The Main Deck has ${main.length} cards: ${RULES.mainMax} at most.`);
  if (extra.length > RULES.extraMax) out.push(`The Extra Deck has ${extra.length} cards: ${RULES.extraMax} at most.`);
  const n = new Map();
  for (const id of [...main, ...extra]) n.set(id, (n.get(id) || 0) + 1);
  for (const [id, k] of n) if (k > RULES.copies) out.push(`${name(id)}: ${k} copies (${RULES.copies} at most).`);
  for (const id of new Set(main))
    if (isExtra(id)) out.push(`${name(id)} is a Fusion Monster: it goes in the Extra Deck.`);
  for (const id of new Set(extra))
    if (!isExtra(id)) out.push(`${name(id)} is not a Fusion Monster: only those go in the Extra Deck.`);
  const unknown = [...n.keys()].filter(id => !known(id));
  if (unknown.length)
    out.push(
      `Cards the game and this mod do not have: ${unknown.slice(0, 6).join(', ')}${unknown.length > 6 ? '…' : ''}.`
    );
  return out;
}
// Where a card goes when added: Fusion Monsters to the Extra Deck. Returns the section or a reason it cannot go in.
export function placeCard(deck, id, section, { isExtra = () => false, name = String } = {}) {
  const to = isExtra(id) ? 'extra' : section === 'extra' ? null : 'main';
  if (!to) return { error: `${name(id)} is not a Fusion Monster: only those go in the Extra Deck.` };
  const have = [...(deck.main || []), ...(deck.extra || [])].filter(x => x === id).length;
  if (have >= RULES.copies) return { error: `${name(id)}: a deck holds ${RULES.copies} copies at most.` };
  if (to === 'main' && deck.main.length >= RULES.mainMax) return { error: `The Main Deck is full (${RULES.mainMax}).` };
  if (to === 'extra' && deck.extra.length >= RULES.extraMax)
    return { error: `The Extra Deck is full (${RULES.extraMax}).` };
  return { section: to };
}
// Deck file names: letters, digits, spaces, ".", "-" and "_".
// Makes a safe deck file name.
export const cleanDeckName = s =>
  String(s || '')
    .replace(/[^\w .-]/g, '')
    .trim()
    .slice(0, 60);
