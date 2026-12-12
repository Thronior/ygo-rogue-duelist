// Used by experience-ui.js (the pack details window) and mobile.js (Collection > Packs filter).
// What a booster's summary names (experience-ui.js packSummary) and which of the pack's cards each named term stands for.
// CITYDRIVER on Discord, 2026-11-19: in the pack details window the summary's Types, Attributes, archetypes and Support
// themes are links that show only the pack's cards of that term. The summary and the filter share the rules below, so
// a term the summary names always finds the cards that made it name the term.
import { inSet } from './related-cards.js';
import { GENRES, CARD_GENRES } from './card-genres.js';

// EDOPro type bits: TYPE_MONSTER 0x1, TYPE_FUSION 0x40, TYPE_RITUAL 0x80, TYPE_SPIRIT 0x200, TYPE_TOON 0x400000.
// NORMAL_MONSTER is TYPE_MONSTER + TYPE_NORMAL (0x10); EQUIP_SPELL is TYPE_SPELL (0x2) + TYPE_EQUIP (0x40000).
const TYPE_MONSTER = 0x1,
  TYPE_FUSION = 0x40,
  TYPE_RITUAL = 0x80,
  TYPE_SPIRIT = 0x200,
  TYPE_TOON = 0x400000,
  NORMAL_MONSTER = 0x11,
  EQUIP_SPELL = 0x40002;
// The low 12 bits of a setcode are the archetype itself (the rest marks a sub-archetype).
const ARCHETYPE_BITS = 0xfff;
// How many Types a pack summary names; the rest are listed as other Types.
const SUMMARY_TYPES = 3;

// Archetypes by name and text. 'Spirit' and 'Toon' also come from the card type, some from their setcode.
// The custom Moth LV line (2026-11-23) is not an LV monster: its LV numbers used to label seven packs as LV.
// Discord 2026-12-08 (The D): the LV group (Mystic Swordsman LV6, Silent Swordsman LV3, Horus LV...) is named
// "LV Monsters", not "Horus LV", in the summary, its filter chip and every list built from these names.
export const PACK_SERIES = [
  ['Chaos', /\bChaos\b/i],
  ['Amazoness', /\bAmazoness\b/i],
  ['Archfiend', /\bArchfiend\b/i],
  ['Blue-Eyes', /Blue-Eyes/i],
  ['Buster Blader', /Buster Blader/i],
  ['Dark Magician', /Dark Magician/i],
  ['Dark Scorpion', /Dark Scorpion/i],
  ['Destiny Board', /Destiny Board|Spirit Message/i],
  ['Exodia', /Exodia|Forbidden One/i],
  ['Gravekeeper', /Gravekeeper|Necrovalley/i],
  ['Harpie', /Harpie/i],
  ['LV Monsters', /Horus.*LV|^(?![^]*Moth)[^]*LV[0-9]/i],
  ['Magnet Warrior', /Magnet Warrior/i],
  ['Ninja', /Ninja|Ninjitsu/i],
  ['Ojama', /Ojama/i],
  ['Red-Eyes', /Red-Eyes/i],
  ['Relinquished', /Relinquished|Black Illusion Ritual/i],
  ['Spirit', null],
  ['Toon', /Toon/i],
  ['Union', /\bUnion\b|X-Head Cannon|XY-Dragon|XYZ-Dragon|XZ-Tank|YZ-Tank/i],
  ['Umi', /\bUmi\b|Legendary Fisherman/i]
];
// Engine setcode (only the low 12 bits count, the archetype itself) -> archetype name for PACK_SERIES.
const SERIES_SETCODES = {
  4: 'Amazoness',
  15: 'Ojama',
  26: 'Dark Scorpion',
  46: 'Gravekeeper',
  65: 'LV',
  69: 'Archfiend',
  100: 'Harpie'
};

// The archetype names one card adds to a pack summary.
// Checks the name and text against PACK_SERIES, then the Spirit and Toon type bits (0x200 and 0x400000) and setcodes.
export function cardSeries(card) {
  const present = new Set(),
    text = `${card.name} ${card.desc || ''}`;
  for (const [name, pattern] of PACK_SERIES) if (pattern?.test(text)) present.add(name);
  if (card.data?.type & TYPE_SPIRIT) present.add('Spirit');
  if (card.data?.type & TYPE_TOON) present.add('Toon');
  for (const code of card.data?.setcodes || []) {
    const series = SERIES_SETCODES[Number(code) & ARCHETYPE_BITS];
    if (series) present.add(series);
  }
  return present;
}

// Type support (user, 2026-11-24): a pack's Type tags and the Type filters count that Type's monsters plus the cards
// whose text names the Type as a group of monsters ("all Machine monsters", "a Warrior or Spellcaster monster",
// "Zombie-Type monsters"), e.g. Limiter Removal for Machine. A Type inside a quoted card name doesn't count.
export const MONSTER_TYPES = [
  'Aqua',
  'Beast',
  'Beast-Warrior',
  'Cyberse',
  'Dinosaur',
  'Divine-Beast',
  'Dragon',
  'Fairy',
  'Fiend',
  'Fish',
  'Illusion',
  'Insect',
  'Machine',
  'Plant',
  'Psychic',
  'Pyro',
  'Reptile',
  'Rock',
  'Sea Serpent',
  'Spellcaster',
  'Thunder',
  'Warrior',
  'Winged Beast',
  'Wyrm',
  'Zombie'
];
// Builds the patterns that find a Type used as a group of monsters in card text (hyphen in a name may be a space).
const TYPE_NAME = `(?:${MONSTER_TYPES.map(type => type.replace('-', '[- ]'))
    .sort((a, b) => b.length - a.length)
    .join('|')})`,
  ONE_TYPE = `${TYPE_NAME}(?:-Type)?`;
const TYPE_GROUP = new RegExp(
    `(?<![\\w"-])${ONE_TYPE}(?:,? (?:or|and) ${ONE_TYPE}|, ${ONE_TYPE})*(?: (?:Normal|Effect|Tuner|Fusion|Ritual|Toon|Union|Spirit|Flip))? [Mm]onsters?\\b`,
    'g'
  ),
  TYPE_WORD = new RegExp(TYPE_NAME, 'g');
// "Winged-Beast" -> "Winged Beast": the form card text uses (TYPE_BY_KEY maps it back).
const typeKey = type => type.replace('-', ' '),
  TYPE_BY_KEY = new Map(MONSTER_TYPES.map(type => [typeKey(type), type]));
const supportMemo = new WeakMap(),
  NO_TYPES = new Set();
// The Types a card's text supports, read once per card.
// Cached per card object; cards that name no Type share one empty set.
export function supportedTypes(card) {
  if (!card?.desc) return NO_TYPES;
  let out = supportMemo.get(card);
  if (out) return out;
  out = NO_TYPES;
  for (const group of card.desc.matchAll(TYPE_GROUP))
    for (const [word] of group[0].matchAll(TYPE_WORD)) {
      if (out === NO_TYPES) out = new Set();
      out.add(TYPE_BY_KEY.get(typeKey(word)));
    }
  supportMemo.set(card, out);
  return out;
}
// A monster of the Type, or a card that supports it.
export const typeCard = (card, race) =>
  !!card && ((!!(card.data?.type & TYPE_MONSTER) && card.race === race) || supportedTypes(card).has(race));

// Draw cards: the deck editor's "Draw cards" category (card-search.js genres: the hand list, else the text). Normal
// Monsters have no effect. Equip Spells (CITYDRIVER, 2026-11-24, for a Joey Warrior Equip deck) by their type bits.
const DRAW_RE = new RegExp(GENRES.find(genre => genre.id === 'increase-draw').pattern, 'i');
// A Normal Monster (TYPE_MONSTER + TYPE_NORMAL) has no effect.
export const drawCard = card => {
  const typeBits = card?.data?.type | 0;
  if (!card || (typeBits & NORMAL_MONSTER) === NORMAL_MONSTER) return false;
  const ids = CARD_GENRES[card.id];
  return ids ? ids.includes('increase-draw') : DRAW_RE.test(card.desc || '');
};
// An Equip Spell (TYPE_SPELL + TYPE_EQUIP).
export const equipSpell = card => ((card?.data?.type | 0) & EQUIP_SPELL) === EQUIP_SPELL;
// Staples (CITYDRIVER and Voda, 2026-11-26: they open packs looking for these): a hand-picked list of cards that fit
// almost any deck. The link and the Collection › Packs filter show the pack's copies of them.
export const STAPLES = new Set([
  'Pot of Greed',
  'Graceful Charity',
  'Raigeki',
  "Harpie's Feather Duster",
  'Heavy Storm',
  'Mystical Space Typhoon',
  'Monster Reborn',
  'Change of Heart',
  'Snatch Steal',
  'Mirror Force',
  'Torrential Tribute',
  'Book of Moon',
  'Sangan'
]);
// Whether a card is one of the generic staples above.
export const stapleCard = card => !!card && STAPLES.has(card.name);

// Support themes: `has` decides whether the summary names it (at least `min` cards), `match` which cards the link shows.
// The Fusion and Ritual links also show the Spells that summon them.
// Rough text tests for the Removal and Recovery themes.
const removal = card => /destroy|banish|return.*hand/i.test(card.desc),
  recovery = card => /gain.*LP|increase.*Life Points/i.test(card.desc);
export const PACK_THEMES = [
  {
    name: 'Ritual Summoning',
    min: 1,
    has: card => card.data.type & TYPE_RITUAL,
    match: card => card.data.type & TYPE_RITUAL || /Ritual Summon/i.test(card.desc || '')
  },
  {
    name: 'Fusion Summoning',
    min: 1,
    has: card => card.data.type & TYPE_FUSION,
    match: card =>
      card.data.type & TYPE_FUSION ||
      /Fusion Summon|Polymerization/i.test(card.desc || '') ||
      card.name === 'Polymerization'
  },
  { name: 'removal and control', min: 6, has: removal, match: removal },
  { name: 'LP recovery', min: 4, has: recovery, match: recovery },
  { name: 'card draw', min: 1, has: drawCard, match: drawCard },
  { name: 'Equip Spells', min: 1, has: equipSpell, match: equipSpell },
  { name: 'Staples', min: 1, has: stapleCard, match: stapleCard }
];

// What the summary names for pack `pid`: top 3 Types (otherTypes are the rest), archetypes, Support themes and the
// number of different cards. DRAFT-DARTZ is a special pack whose summary is fixed (LIGHT/DARK, Chaos).
export function packSummaryParts(content, pid) {
  const pack = content.packs.find(entry => entry.id === pid);
  if (!pack) return null;
  const ids = new Set([...(pack.common || []), ...(pack.rare || [])]),
    cards = content.cards.filter(card => ids.has(card.id)),
    counts = {};
  // Each card counts once per Type: as a monster of it, or as support for it.
  for (const card of cards) {
    const own = card.data.type & TYPE_MONSTER ? card.race : null;
    if (own) counts[own] = (counts[own] || 0) + 1;
    for (const race of supportedTypes(card)) if (race !== own) counts[race] = (counts[race] || 0) + 1;
  }
  const ranked = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name),
    types = ranked.slice(0, SUMMARY_TYPES);
  // Every other Type the pack has, as filter links after the summary (CITYDRIVER, 2026-11-26: Machine was missing when it
  // wasn't in a pack's top 3).
  const otherTypes = ranked.slice(SUMMARY_TYPES);
  const themes = PACK_THEMES.filter(theme => cards.filter(theme.has).length >= theme.min).map(theme => theme.name);
  const present = new Set();
  for (const card of cards) for (const series of cardSeries(card)) present.add(series);
  const dartz = pid === 'DRAFT-DARTZ';
  return {
    types: dartz ? [] : types,
    otherTypes: dartz ? [] : otherTypes,
    attributes: dartz ? ['LIGHT', 'DARK'] : [],
    series: dartz ? ['Chaos'] : PACK_SERIES.map(([name]) => name).filter(name => present.has(name)),
    themes,
    count: ids.size
  };
}

// Which cards a summary term stands for. Built on a click, never while the window opens.
// Archetypes: the summary's own rule, or membership by setcode in content.archetypes (data/archetypes.json), the
// list Related Cards and the relic odds read, so cards "treated as" an archetype count too.
// kind is 'race', 'attribute', 'theme' or 'series'; returns a function card -> boolean.
export function packTermMatcher(content, kind, value) {
  if (kind === 'race') return card => typeCard(card, value);
  if (kind === 'attribute') return card => !!(card?.data?.type & TYPE_MONSTER) && card.attribute === value;
  if (kind === 'theme') {
    const theme = PACK_THEMES.find(entry => entry.name === value);
    return card => !!card && !!theme?.match(card);
  }
  if (kind === 'series') {
    const setcode = (content.archetypes || []).find(
      archetype => archetype.name.toLowerCase() === value.toLowerCase()
    )?.setcode;
    return card =>
      !!card &&
      (cardSeries(card).has(value) ||
        (setcode != null && (card.data?.setcodes || []).some(code => inSet(setcode, Number(code)))));
  }
  return () => false;
}

// Collection › Packs "Cards" filter (CITYDRIVER, 2026-11-24: he opened every booster to find its Equip Spells): packs
// holding cards of a Support theme or a Type (monsters + support), most matching cards first. Values are "theme:<name>"
// or "race:<Type>", the pack window's own terms, so opening a pack from the list shows those cards straight away.
const filterOptions = new WeakMap();
// The filter's choices for this content: {themes, types} (only Types some monster has), built once.
export function packFilterOptions(content) {
  let options = filterOptions.get(content);
  if (options) return options;
  const races = new Set();
  for (const card of content.cards)
    if (card.data?.type & TYPE_MONSTER && MONSTER_TYPES.includes(card.race)) races.add(card.race);
  options = { themes: PACK_THEMES.map(theme => theme.name), types: MONSTER_TYPES.filter(race => races.has(race)) };
  filterOptions.set(content, options);
  return options;
}
// "kind:value" -> { kind, value }, or null.
export function parsePackFilter(value) {
  const at = String(value || '').indexOf(':');
  return at > 0 ? { kind: String(value).slice(0, at), value: String(value).slice(at + 1) } : null;
}
// Matching cards per pack, counted once per filter and content (86 packs; a few thousand checks, then a lookup).
const filterCounts = new WeakMap();
// How many cards of pack `pid` match the "kind:value" filter.
export function packFilterCount(content, pid, filter) {
  const term = parsePackFilter(filter);
  if (!term) return 0;
  let memo = filterCounts.get(content);
  if (!memo) filterCounts.set(content, (memo = new Map()));
  let counts = memo.get(filter);
  if (!counts) {
    counts = new Map();
    const match = packTermMatcher(content, term.kind, term.value),
      byId = new Map(content.cards.map(card => [card.id, card]));
    for (const pack of content.packs) {
      let matching = 0;
      for (const id of new Set([...(pack.common || []), ...(pack.rare || [])])) if (match(byId.get(id))) matching++;
      counts.set(pack.id, matching);
    }
    memo.set(filter, counts);
  }
  return counts.get(pid) || 0;
}
