// "Test in a duel" (user 2026-12-07): a card or relic tested in a duel set up here. The game (mod-test-duel.js) opens a
// Free Duel on turn 3 in your Main Phase 1, with these hands, fields, relics and LP; both Decks are random Level 4 Normal
// Monsters, plus any cards put in a Deck here (to test search effects: Dragunfire on Discord, Dec 10). "Skip setup"
// sends the card alone (or the relic) and fills both hands with random Level 4 monsters.
// Dec 10 (user: "allow the player to control both the cpu and the player when testing their cards. Also allow players
// to create a board state for testing custom cards and relics"; "also allow players to decide what the deck should be"):
// monsters in Defense Position or Set, Spells/Traps face-up, cards in the GY or banished; each side's Deck is random
// monsters (as before), only the cards put in it, or a whole deck of the mod or the game; "Play both sides" gives you
// the opponent's choices too (the game's hotseat-duel.js).
import { el } from './form.js';
import { ask } from './ui.js';
import { cardPicker } from './card-picker.js';
import { relicChips } from './pickers.js';
import { project } from './store.js';
import { game } from './schemas.js';
import { parseYdk } from './deck-rules.js';

// The zones of each side of a test scenario. These key names are what the game's mod-test-duel.js reads: they must
// stay.
const ZONES = ['hand', 'monsters', 'monsters_def', 'monsters_set', 'spells', 'spells_up', 'gy', 'banished', 'deck'];
// An empty side: no cards or relics, 8000 LP, the random Deck.
const blank = () => ({ ...Object.fromEntries(ZONES.map(k => [k, []])), relics: [], lp: 8000, deck_pick: '' });
const DECK_RX = /^decks\/(.+)\.ydk$/;
// The Deck choice: '' random monsters, 'only' the cards put in it, 'mod:<name>', 'game:<file>' or 'starter:<id>'.
function deckChoice(pick) {
  if (pick === 'only') return { deck_mode: 'only' };
  const [kind, key] = [pick.slice(0, pick.indexOf(':')), pick.slice(pick.indexOf(':') + 1)];
  if (kind === 'mod') {
    const d = parseYdk(project.text[`decks/${key}.ydk`] || '');
    return { deck_full: { main: d.main, extra: d.extra } };
  }
  if (kind === 'game') {
    const d = (game.gameDecks || []).find(x => x.file === key);
    if (d) return { deck_full: { main: d.main, extra: d.extra || [] } };
  }
  if (kind === 'starter') {
    const d = (game.starterDecks || []).find(x => x.id === key);
    if (d) return { deck_full: { main: d.cards, extra: [] } };
  }
  return {};
}
// The Deck select of one side; its value is kept in s.deck_pick (see deckChoice).
function deckSelect(s) {
  const mods = Object.keys(project.text)
    .map(p => DECK_RX.exec(p)?.[1])
    .filter(Boolean)
    .sort();
  const games = game.gameDecks || [],
    owners = [...new Set(games.map(d => d.opponent))];
  const sel = el(
    'select',
    { 'aria-label': 'Deck' },
    el('option', { value: '', text: 'Random Level 4 monsters + the cards put in it' }),
    el('option', { value: 'only', text: 'Only the cards put in it' }),
    ...(mods.length
      ? [el('optgroup', { label: "This mod's decks" }, ...mods.map(n => el('option', { value: 'mod:' + n, text: n })))]
      : []),
    el(
      'optgroup',
      { label: 'Starter decks' },
      ...(game.starterDecks || []).map(d => el('option', { value: 'starter:' + d.id, text: d.name }))
    ),
    ...owners.map(o =>
      el(
        'optgroup',
        { label: o },
        ...games
          .filter(d => d.opponent === o)
          .map(d => el('option', { value: 'game:' + d.file, text: `${o} · Tier ${d.tier}` }))
      )
    )
  );
  sel.value = s.deck_pick || '';
  if (sel.value !== (s.deck_pick || '')) s.deck_pick = '';
  sel.onchange = () => {
    s.deck_pick = sel.value;
  };
  return sel;
}
let last = null; // the last setup, kept while the Maker is open

// subject: {card: id} or {relic: key}. Returns the scenario to send, or null when cancelled.
export async function testDuelSetup(subject) {
  const s = structuredClone(last || { you: blank(), opponent: blank() });
  for (const k of ['you', 'opponent']) s[k] = { ...blank(), ...s[k] };
  // True when the card is already in your hand or on your field.
  const placed = id => ['hand', 'monsters', 'spells'].some(k => s.you[k].includes(id));
  if (subject.card && !placed(subject.card)) s.you.hand.unshift(subject.card);
  if (subject.relic && !s.you.relics.includes(subject.relic)) s.you.relics.unshift(subject.relic);
  // Copies (Discord, 2026-12-07; more zones since): up to 10 in a hand, 5 per field row, 30 in the GY or banished,
  // 60 in the Deck. The game drops cards that do
  // not fit the zones still free (5 monster zones in all, 5 Spell & Trap zones in all).
  const ZONE = {
    hand: ['hand', 'H', 10],
    monsters: ['monsters (Attack)', 'M', 5],
    monsters_def: ['monsters (face-up Defense)', 'Df', 5],
    monsters_set: ['Set monsters', 'St', 5],
    spells: ['Set Spells & Traps', 'S', 5],
    spells_up: ['face-up Spells & Traps', 'Su', 5],
    gy: ['GY', 'G', 30],
    banished: ['banished cards', 'B', 30],
    deck: ['Deck', 'D', 60]
  };
  const SHORT = {
    hand: 'Hand',
    monsters: 'Atk',
    monsters_def: 'Def',
    monsters_set: 'Set',
    spells: 'S/T',
    spells_up: 'S/T↑',
    gy: 'GY',
    banished: 'Ban.',
    deck: 'Deck'
  };
  // A card-picker group for one zone of one side (badge: the mark on a placed card; max: cards the zone takes).
  const group = (side, key) => {
    const [what, badge, max] = ZONE[key];
    return {
      label: (side === 'you' ? 'Your ' : 'Opponent ') + what,
      badge: (side === 'you' ? '' : 'o') + badge,
      max,
      row: side === 'you' ? 'You' : 'Opp.',
      short: SHORT[key],
      hideEmpty: key !== 'hand',
      ids: () => s[side][key],
      add: id => s[side][key].push(id),
      remove: id => {
        const i = s[side][key].indexOf(id);
        if (i >= 0) s[side][key].splice(i, 1);
      }
    };
  };
  const picker = cardPicker({
    groups: [...ZONES.map(k => group('you', k)), ...ZONES.map(k => group('opponent', k))],
    empty: 'None.'
  });
  // The LP box of a side (1 to 1,000,000; 8000 when the box holds no number).
  const lp = side => {
    const i = el('input', {
      type: 'number',
      min: 1,
      max: 1000000,
      step: 500,
      value: s[side].lp,
      'aria-label': side === 'you' ? 'Your LP' : 'Opponent LP'
    });
    i.onchange = () => {
      s[side].lp = Math.max(1, Math.min(1000000, Number(i.value) || 8000));
      i.value = s[side].lp;
    };
    return i;
  };
  // One side's column: LP, Deck and relics.
  const side = (key, title) =>
    el(
      'div',
      { class: 'td-side' },
      el('strong', { text: title }),
      el('label', {}, el('span', { text: 'LP' }), lp(key)),
      el('label', {}, el('span', { text: 'Deck' }), deckSelect(s[key])),
      el(
        'div',
        {},
        el('span', { class: 'muted', text: 'Relics' }),
        relicChips(
          () => s[key].relics,
          v => {
            s[key].relics = v;
          },
          { empty: 'None', label: 'Add a relic' }
        )
      )
    );
  const both = el('input', {
    type: 'checkbox',
    checked: !!s.both,
    onchange: () => {
      s.both = both.checked;
    }
  });
  const answer = await ask({
    title: 'Test in a duel',
    icon: 'play',
    text: [
      'The game opens a Free Duel on turn 3, in your Main Phase 1, with the board you set here: under each card, add it to a hand, the field (Atk: face-up Attack Position, Def: face-up Defense Position, Set: face-down), the Spell & Trap Zone (Set or face-up; Field Spells always face-up), the GY, banished, or the Deck (to test cards that search). Choose each Deck below.',
      el('div', { class: 'td-sides' }, side('you', 'You'), side('opponent', 'Opponent')),
      el(
        'label',
        { class: 'td-both' },
        both,
        el('span', {
          text: "Play both sides: you make the opponent's choices too, and the board turns around whenever they act (no CPU)."
        })
      ),
      picker
    ],
    buttons: [
      { label: 'Cancel', value: null },
      { label: 'Skip setup (random Level 4 monsters)', value: 'skip' },
      { label: 'Start the test duel', value: 'start', kind: 'primary' }
    ]
  });
  if (!answer) return null;
  if (answer === 'skip') {
    const you = blank();
    you.relics = subject.relic ? [subject.relic] : [];
    if (subject.card) you.hand = [subject.card];
    return { you, opponent: blank(), fill: true };
  }
  // The scenario sent to the game: {you, opponent, both}, each side's deck_pick turned into deck_mode or deck_full.
  last = s;
  const out = structuredClone(s);
  for (const k of ['you', 'opponent']) {
    const pick = out[k].deck_pick;
    delete out[k].deck_pick;
    Object.assign(out[k], deckChoice(pick || ''));
  }
  out.both = !!s.both;
  return out;
}
