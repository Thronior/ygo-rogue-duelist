// How mods change the game's files (docs/modding/DESIGN.md). Pure functions over plain objects: mod-loader.js runs them
// on the bundles as they load, and tools/tests run them on the real data files to check the campaign with a mod.
// mods: [{id, manifest, trusted, files: Map(path -> Uint8Array)}] in load order.
import { applyPatch, readJSON } from './mod-format.js';
import { patchEventFiles } from './mod-events-merge.js';
import { attachCpuHints, cpuHintProblems } from './mod-cpu.js';
import { patchSleeveFile, patchCosmeticsContent } from './mod-cosmetics.js';
import { ARCHETYPES } from './archetype-names.js';

// utf8: bytes to text, without a leading BOM
const decoder = new TextDecoder(),
  utf8 = bytes => decoder.decode(bytes).replace(/^﻿/, '');
const TYPE_MONSTER = 1; // EDOPro type bit
const TYPE_FUSION = 0x40; // EDOPro type bit
const CARD_KIND_BITS = 7; // Monster 1 | Spell 2 | Trap 4
// Randomized cards' IDs (random_cards.py): 191,000,000 up to, not including, 201,000,000. Real cards are below.
const RANDOM_ID_FIRST = 191000000;
const RANDOM_ID_END = 201000000;
const SETCODE_BASE_MASK = 0xfff; // the low 12 bits: an archetype's base; the high bits mark a sub-archetype
const MAX_SETCODE = 0xffff;
const MAX_SETCODES = 4; // EDOPro keeps 4 set codes per card
// New archetype names get a set code from NEW_ARCHETYPE_FIRST on, in a range of NEW_ARCHETYPE_SPAN (0xa00 to 0xfff),
// picked by a 32-bit FNV-1a hash of the name.
const NEW_ARCHETYPE_FIRST = 0xa00;
const NEW_ARCHETYPE_SPAN = 0x600;
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const MAX_DECK_COPIES = 3; // copies of one card in a deck; more makes the game refuse the whole deck
const MIN_PACK_CARDS = 9; // different cards a pack needs (campaign_expansion.open_pack)
const MIN_DECK_SIZE = 40;
const MAX_STARTING_PACK_COPIES = 4;

// ---- Cards ---------------------------------------------------------------------------------------------------------
// EDOPro bits, so a mod can write "race": "Dragon" instead of "race": "8192".
// Monster Type name -> EDOPro race bit
export const RACES = {
  Warrior: 0x1,
  Spellcaster: 0x2,
  Fairy: 0x4,
  Fiend: 0x8,
  Zombie: 0x10,
  Machine: 0x20,
  Aqua: 0x40,
  Pyro: 0x80,
  Rock: 0x100,
  'Winged Beast': 0x200,
  Plant: 0x400,
  Insect: 0x800,
  Thunder: 0x1000,
  Dragon: 0x2000,
  Beast: 0x4000,
  'Beast-Warrior': 0x8000,
  Dinosaur: 0x10000,
  Fish: 0x20000,
  'Sea Serpent': 0x40000,
  Reptile: 0x80000,
  Psychic: 0x100000,
  'Divine-Beast': 0x200000,
  'Creator God': 0x400000,
  Wyrm: 0x800000,
  Cyberse: 0x1000000,
  Illusion: 0x2000000
};
// Attribute name -> EDOPro attribute bit
export const ATTRIBUTES = { EARTH: 0x1, WATER: 0x2, FIRE: 0x4, WIND: 0x8, LIGHT: 0x10, DARK: 0x20, DIVINE: 0x40 };
// "Token": a card only effects make (Duel.CreateToken); it lives in the duel data and the duel screen, never in packs,
// decks or the Collection, like the game's own tokens (content.tokenCards).
// true for a Token card
export const isToken = card => card?.type === 'Token';
// Card type name -> EDOPro type bits (0x1 monster, 0x10 Normal, 0x20 Effect, 0x40 Fusion, 0x80 Ritual, 0x200 Spirit, 0x400 Union, 0x800 Gemini, 0x4000 Token, 0x200000 Flip, 0x400000 Toon)
const MONSTER_TYPES = {
  Token: 0x4011,
  'Normal Monster': 0x11,
  'Effect Monster': 0x21,
  'Flip Effect Monster': 0x200021,
  'Fusion Monster': 0x41,
  'Ritual Monster': 0x81,
  'Ritual Effect Monster': 0xa1,
  'Spirit Monster': 0x221,
  'Toon Monster': 0x400021,
  'Union Effect Monster': 0x421,
  'Gemini Monster': 0x821
};
// Spell kind -> extra type bits on top of 0x2 (Spell): 0x10000 Quick-Play, 0x20000 Continuous, 0x40000 Equip, 0x80000 Field, 0x80 Ritual
const SPELL_KINDS = {
  Normal: 0,
  'Quick-Play': 0x10000,
  Continuous: 0x20000,
  Equip: 0x40000,
  Field: 0x80000,
  Ritual: 0x80
};
// Trap kind -> extra type bits on top of 0x4 (Trap)
const TRAP_KINDS = { Normal: 0, Continuous: 0x20000, Counter: 0x100000 };
// Keys that only say where a card goes; they are not stored with the card.
const PLACEMENT = ['packs', 'decks'];

// EDOPro type bit mask for a mod card from its readable type and race (kind).
export function typeBits(card) {
  if (card.type === 'Spell Card') return 0x2 | (SPELL_KINDS[card.race] ?? 0);
  if (card.type === 'Trap Card') return 0x4 | (TRAP_KINDS[card.race] ?? 0);
  const base = MONSTER_TYPES[card.type];
  if (base === undefined) throw Error(`card ${card.id}: unknown type "${card.type}"`);
  // A Fusion Monster with an effect (blocks or a script) is an Effect Fusion, as on real cards.
  return card.type === 'Fusion Monster' && (card.effects?.length || card.script) ? base | 0x20 : base;
}

// ---- Archetypes -----------------------------------------------------------------------------------------------------
// User, Dec 11: "archetypes should work with names only" (OCTO on Discord: a mod's "Red-Eyes" Fusion in the "Red-Eyes"
// archetype) "it should also work with new archetypes". A mod card is in every archetype its name says (archetype-names.js,
// tools/archetype_names.py: the EDOPro names real cards follow, like "Red-Eyes" or "Harpie"), every one it lists in
// "archetypes" (set codes or names; "archetypes_by_name": false keeps it to those) and the mods' own archetypes:
// cards/cards.json "archetypes" names, and names in a card's list that EDOPro does not have. A new name gets a set code
// of its own (archetypeCode), the same in every mod, so relics, card effects and Lua scripts can name it.
const isWord = ch => !!ch && /[\p{L}\p{N}]/u.test(ch);
// The name as whole words: "Red-Eyes" is in "Red-Eyes Black Dragon", "Harpie" in "Harpie's Brother", "Cat" not in
// "Catapult Turtle" (tools/archetype_names.py name_has, the same rule).
export function nameHas(cardName, archetype) {
  const name = String(cardName || '');
  if (!archetype) return false;
  for (let at = name.indexOf(archetype); at >= 0; at = name.indexOf(archetype, at + 1))
    if (
      (!isWord(name[at - 1]) || !isWord(archetype[0])) &&
      (!isWord(name[at + archetype.length]) || !isWord(archetype[archetype.length - 1]))
    )
      return true;
  return false;
}
const ARCHETYPE_CODES = new Map(),
  EDOPRO_BASES = new Set(ARCHETYPES.map(([code]) => code & SETCODE_BASE_MASK));
for (const [code, name] of ARCHETYPES)
  if (!ARCHETYPE_CODES.has(name.toLowerCase())) ARCHETYPE_CODES.set(name.toLowerCase(), code);
// EDOPro's set code for a name it knows; a new name gets one from 0xa00 to 0xfff (EDOPro's own end near 0x600).
export function archetypeCode(name) {
  const key = String(name).trim().toLowerCase();
  if (ARCHETYPE_CODES.has(key)) return ARCHETYPE_CODES.get(key);
  let hash = FNV_OFFSET_BASIS;
  for (const character of key) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  let code = NEW_ARCHETYPE_FIRST + (hash % NEW_ARCHETYPE_SPAN);
  while (EDOPRO_BASES.has(code)) code = NEW_ARCHETYPE_FIRST + ((code - NEW_ARCHETYPE_FIRST + 1) % NEW_ARCHETYPE_SPAN);
  return code;
}
// True for a set code (a number, or a decimal or 0x hex number in text) rather than an archetype name.
const isCode = value => typeof value === 'number' || /^\s*(0x[\da-f]+|\d+)\s*$/i.test(String(value));
// The mods' own archetypes, [[set code, name]]: a card joins them by its name too.
export function modArchetypes(mods) {
  const byName = new Map(),
    add = name => {
      const trimmed = String(name ?? '').trim();
      if (trimmed && !byName.has(trimmed.toLowerCase()))
        byName.set(trimmed.toLowerCase(), [archetypeCode(trimmed), trimmed]);
    };
  for (const mod of mods) {
    const file = readJSON(mod.files, 'cards/cards.json');
    if (!file) continue;
    for (const name of Array.isArray(file.archetypes) ? file.archetypes : []) add(name);
    for (const card of file.add || [])
      for (const archetype of Array.isArray(card?.archetypes) ? card.archetypes : [])
        if (!isCode(archetype) && !ARCHETYPE_CODES.has(String(archetype).trim().toLowerCase())) add(archetype);
  }
  return [...byName.values()];
}
// True when `code` is `base` or one of its sub-archetypes.
const inSet = (base, code) => (code & SETCODE_BASE_MASK) === (base & SETCODE_BASE_MASK) && (code & base) === base;
// [code, name] of the EDOPro archetypes a card joins by its name (the third field of an ARCHETYPES entry).
const BY_NAME = ARCHETYPES.filter(entry => entry[2]).map(([code, name]) => [code, name]);
// A card's set codes: its engine data's, the archetypes it lists, then those its name says (longest name first). A base
// archetype goes when one of its sub-archetypes is there ("Elemental HERO" is a "HERO"). At most 4, as EDOPro keeps.
export function cardSetcodes(card, own = []) {
  const codes = (card.data?.setcodes || []).map(Number);
  for (const archetype of Array.isArray(card.archetypes) ? card.archetypes : [])
    codes.push(isCode(archetype) ? Number(archetype) : archetypeCode(archetype));
  if (card.archetypes_by_name !== false)
    codes.push(
      ...[...BY_NAME, ...own]
        .filter(([, name]) => nameHas(card.name, name))
        .sort((archetype, b) => b[1].length - archetype[1].length)
        .map(entry => entry[0])
    );
  const valid = [...new Set(codes.filter(code => Number.isInteger(code) && code > 0 && code <= MAX_SETCODE))];
  return valid.filter(code => !valid.some(other => other !== code && inSet(code, other))).slice(0, MAX_SETCODES);
}

// Validates a mod card and returns it as the game stores it (data/custom-cards.json shape): {card, placement}. The engine
// data (card.data) is built from the readable fields unless the mod gave its own. Spells and Traps get zero stats and
// the kind in `race`.
export function normalizeCard(input, own = []) {
  const id = Number(input.id);
  if (!Number.isInteger(id) || id <= 0) throw Error(`a card needs a whole-number "id" (got ${input.id})`);
  // 191,000,000-200,999,999 are randomized cards (random_cards.py): the game drops them from collections and run history.
  if (id >= RANDOM_ID_FIRST && id < RANDOM_ID_END)
    throw Error(
      `card ${id}: IDs 191,000,000 to 200,999,999 belong to the game's randomized cards; use 201,000,000 to 299,999,999 (opening the mod in the Mod Maker moves them)`
    );
  if (typeof input.name !== 'string' || !input.name.trim()) throw Error(`card ${id} needs a "name"`);
  const card = { ...input, id, name: input.name.trim() };
  const placement = {};
  for (const key of PLACEMENT)
    if (key in card) {
      placement[key] = card[key];
      delete card[key];
    }
  const monster = !['Spell Card', 'Trap Card'].includes(card.type);
  card.desc = String(card.desc ?? '');
  card.sets = card.sets || [];
  card.strings = card.strings || [];
  card.date = card.date || '2026-01-01';
  card.image = `assets/cards/${id}.jpg`;
  if (monster) {
    if (card.race && !(card.race in RACES)) throw Error(`card ${id}: unknown Type "${card.race}"`);
    if (card.attribute && !(card.attribute in ATTRIBUTES))
      throw Error(`card ${id}: unknown Attribute "${card.attribute}"`);
    card.level = Number(card.level) || 0;
    card.atk = Number(card.atk) || 0;
    card.defense = Number(card.defense ?? card.def) || 0;
    delete card.def;
  } else {
    card.attribute = '';
    card.level = 0;
    card.atk = 0;
    card.defense = 0;
    card.race = card.race || 'Normal';
  }
  const made = {
    code: id,
    alias: 0,
    setcodes: [],
    type: typeBits(card),
    level: card.level,
    attribute: monster ? ATTRIBUTES[card.attribute] || 0 : 0,
    race: String(monster ? RACES[card.race] || 0 : 0),
    attack: card.atk,
    defense: card.defense,
    lscale: 0,
    rscale: 0,
    link_marker: 0
  };
  card.data = { ...made, ...(card.data || {}), code: id };
  // Its archetypes: listed ones and those its name says (cardSetcodes above).
  card.data.setcodes = cardSetcodes(card, own);
  // An archetype Fusion Material ("1 'Elemental HERO' monster") carries its set code for the Fusion procedure.
  if (Array.isArray(card.materials))
    card.materials = card.materials.map(material =>
      material?.k === 'arch' && String(material.v ?? '').trim()
        ? { ...material, set: archetypeCode(material.v) }
        : material
    );
  return { card, placement };
}

// Every card the mods add or change, in load order: {added: [{mod, raw, card, placement}], changed: [{mod, id, change}]}.
export function modCards(mods, problems = []) {
  const added = [],
    changed = [],
    own = modArchetypes(mods);
  for (const mod of mods) {
    const file = readJSON(mod.files, 'cards/cards.json');
    if (!file) continue;
    for (const raw of file.add || []) {
      try {
        added.push({ mod, raw, ...normalizeCard(raw, own) });
      } catch (error) {
        problems.push(`${mod.manifest.name}: ${error.message}`);
      }
    }
    for (const [id, change] of Object.entries(file.change || {})) changed.push({ mod, id: Number(id), change });
  }
  return { added, changed };
}
// The cards made from effect blocks (code-free): Python writes their script and text at start (mod_hooks.py).
// Also Fusion Monsters with Fusion Materials, Ritual Spells that name their monster and Ritual Monsters (mod_hooks.card_frame),
// which need a script to be summoned properly even without an effect (Mod Maker, Dec 10).
// A real card (an EDOPro card's ID) with no effect blocks keeps its official script, which already has its Fusion
// Materials, Ritual Summon and effects (itch.io, Dec 11: imported Elemental HERO Fusions "need manual fixing"; filling in
// their materials made a script with the materials only, and every imported Ritual Monster lost its effects).
export const isRealCardId = id => Number(id) > 0 && Number(id) < RANDOM_ID_FIRST;
// true for cards whose script Python writes at start-up from the Mod Maker's effect blocks
export const builtFromBlocks = card =>
  !isToken(card) &&
  ((Array.isArray(card.effects) && card.effects.length > 0) ||
    (!isRealCardId(card.id) &&
      ((/Fusion/.test(card.type || '') && card.materials?.length > 0) ||
        (card.type === 'Spell Card' && card.race === 'Ritual' && !!card.ritual_for) ||
        (/Ritual/.test(card.type || '') && card.type !== 'Spell Card'))));
// Ids of the cards built from blocks
export const blockCards = mods =>
  modCards(mods)
    .added.filter(({ card }) => builtFromBlocks(card))
    .map(({ card }) => card.id);

// ---- Packs ---------------------------------------------------------------------------------------------------------
// Pack slot a rarity belongs to: Common goes to "common"; every other rarity to "rare"
const raritySlot = rarity => (/^common$/i.test(rarity || 'Common') ? 'common' : 'rare');
// Rarities a mod names beyond Common and Rare (Super, Ultra, Secret, Starlight...): "mod_rarity" {id: name} gives the
// pack opening its label and look (pack-opening.js shineOf). Rare-slot cards a mod adds also shine as Rare
// (rare_display), which mod cards never did (user, Dec 10: "add more rarity options to packs").
// The rarity also sets how often the card is pulled (user, Dec 10: "the rarities should also change how likely they are
// to be pulled"): its weight in the pack's rarity_weights (card_rarity.choose, shown by pack_odds.py) against a Rare's 1,
// unless the mod set that card's weight itself. Unlisted names go by their kind. The Mod Maker shows the same table
// (mod-maker/pack-pick.js RARITY_ODDS).
export const RARITY_ODDS = {
  'Super Rare': 0.5,
  'Super Parallel Rare': 0.4,
  'Ultra Rare': 0.25,
  'Ultra Parallel Rare': 0.2,
  'Ultimate Rare': 0.15,
  'Gold Rare': 0.2,
  'Platinum Rare': 0.12,
  'Secret Rare': 0.1,
  'Prismatic Secret Rare': 0.08,
  "Collector's Rare": 0.06,
  'Quarter Century Secret Rare': 0.05,
  'Ghost Rare': 0.04,
  'Starlight Rare': 0.025
};
// A rarity name's pull weight against a Rare's 1: the table above, else by the kind of name (Secret, Ultra, Super).
export const rarityOdds = name => {
  const key = Object.keys(RARITY_ODDS).find(k => k.toLowerCase() === String(name).trim().toLowerCase());
  return key
    ? RARITY_ODDS[key]
    : /secret|ghost|starlight|collector|prismatic/i.test(name)
      ? 0.1
      : /ultra|ultimate|gold|platinum/i.test(name)
        ? 0.25
        : /super/i.test(name)
          ? 0.5
          : 1;
};
// Records a card's rarity beyond Common/Rare (mod_rarity) and its pull weight, unless the mod set the weight itself.
const markRarity = (pack, id, rarity) => {
  if (!rarity || /^(common|rare)$/i.test(rarity)) return;
  pack.mod_rarity = { ...(pack.mod_rarity || {}), [String(id)]: String(rarity) };
  const weights = pack.rarity_weights || {};
  if (!(String(id) in weights)) pack.rarity_weights = { ...weights, [String(id)]: rarityOdds(rarity) };
};
// Makes a rare-slot card shine as Rare in the pack opening (rare_display).
const showRare = (pack, id) => {
  pack.rare_display = pack.rare_display || [];
  if (!pack.rare_display.includes(id)) pack.rare_display.push(id);
};
// Puts a card in a pack in the slot its rarity needs and records its rarity.
function addToPack(pack, id, rarity = 'Common') {
  const slot = raritySlot(rarity);
  if (!pack[slot].includes(id)) pack[slot].push(id);
  pack.rarities = { ...(pack.rarities || {}), [String(id)]: [rarity] };
  if (slot === 'rare') showRare(pack, id);
  markRarity(pack, id, rarity);
}
// After a packs.json patch: the rare cards it put in game packs shine as Rare, and the rarities it names are marked.
function markPackPatch(packs, patch, before) {
  for (const [id, change] of Object.entries(patch.change || {})) {
    const pack = packs.find(pack => pack.id === id);
    if (!pack) continue;
    const old = before.get(id) || new Set();
    for (const cardId of Array.isArray(pack.rare) ? pack.rare : []) if (!old.has(cardId)) showRare(pack, cardId);
    for (const [cardId, rarity] of Object.entries(change?.rarities || {}))
      markRarity(pack, cardId, Array.isArray(rarity) ? rarity[0] : rarity);
    if (change && 'shop_chance' in change) pack.shop_chance_slot = true;
  }
  return packs;
}
// A new pack only needs id, name and cards: fills in the rest with the game's defaults (EN, 9 cards per pack, ...).
export function normalizePack(pack) {
  const filled = {
    region: 'EN',
    code: pack.id,
    date: '2026-01-01',
    image: '',
    size: 9,
    common: [],
    rare: [],
    rarities: {},
    ...pack
  };
  for (const slot of ['common', 'rare']) filled[slot] = (filled[slot] || []).map(Number);
  for (const slot of ['common', 'rare'])
    for (const id of filled[slot])
      if (!filled.rarities[String(id)]) filled.rarities[String(id)] = [slot === 'common' ? 'Common' : 'Rare'];
  if (!Array.isArray(filled.rare_display)) filled.rare_display = [...filled.rare];
  for (const [id, rarity] of Object.entries(filled.rarities))
    markRarity(filled, id, Array.isArray(rarity) ? rarity[0] : rarity);
  // A shop chance a mod sets is the share of shops that stock the pack (campaign_expansion.py: it takes a random slot).
  if ('shop_chance' in filled) filled.shop_chance_slot = true;
  delete filled.starting;
  return filled;
}

// ---- The campaign files (campaign-files.json: {path: text}) -----------------------------------------------------------
// Applies all mod files to the campaign data files (files = {path: text}) and writes the mods/*.json files Python reads at start-up.
// `trusted(mod)` decides whether a mod's code (Lua, Python) is passed on. Problems are collected for the Mods window.
export function patchCampaign(files, mods, problems = [], { trusted = mod => !!mod.trusted } = {}) {
  // read/write/edit: the campaign files are JSON text keyed by path; edit only touches files that exist.
  const read = name => (name in files ? JSON.parse(files[name]) : undefined);
  const write = (name, value) => {
    files[name] = JSON.stringify(value);
  };
  const edit = (name, change) => {
    if (name in files) write(name, change(read(name)));
  };
  // Any data/*.json file (and data/decks/index.json) takes add/change/remove patches.
  for (const mod of mods)
    for (const [path] of mod.files)
      if (/^data\/.+\.json$/.test(path) && path in files)
        edit(path, value => applyPatch(value, readJSON(mod.files, path)));
  // Card sleeves (sleeves.json, mod-cosmetics.js): their unlock rules for sleeve_progress.py.
  patchSleeveFile(files, mods, problems);
  // Decks: whole .ydk files.
  for (const mod of mods)
    for (const [path, bytes] of mod.files) {
      const deck = /^(?:data\/)?decks\/([\w .-]+\.ydk)$/i.exec(path);
      if (deck) files['data/decks/' + deck[1]] = utf8(bytes);
    }
  // Packs: packs.json patches; new packs filled with defaults; "starting" gives a pack to characters' loadouts.
  for (const mod of mods) {
    const patch = readJSON(mod.files, 'packs.json');
    if (!patch) continue;
    const starting = (patch.add || []).flatMap(pack =>
      (pack.starting || []).map(start => ({ pack: pack.id, ...start }))
    );
    const before = new Map((read('data/packs.json') || []).map(pack => [pack.id, new Set(pack.rare || [])]));
    edit('data/packs.json', packs =>
      markPackPatch(applyPatch(packs, { ...patch, add: (patch.add || []).map(normalizePack) }), patch, before)
    );
    for (const start of starting) giveStartingPack(files, start, problems, mod);
  }
  // Starter and Structure Decks (starter-decks.json; user, 2026-12-09): the shop's deck offers, the Collection's
  // decks and the Dueling Engine's starting decks.
  edit('data/preconstructed.json', pre => ({ ...pre, decks: starterDecks(pre.decks || [], mods, problems) }));
  // Cards: new ones join the custom-card pool, changes apply to whichever file holds the card.
  const { added, changed } = modCards(mods, problems);
  const pooled = added.filter(entry => !isToken(entry.card));
  if (pooled.length)
    edit('data/custom-cards.json', cards => applyPatch(cards, { add: pooled.map(entry => entry.card) }));
  for (const { id, change } of changed) {
    const { data, ...fields } = change;
    for (const name of ['data/era-cards.json', 'data/custom-cards.json'])
      edit(name, cards => applyPatch(cards, { change: { [id]: { ...fields, ...(data ? { data } : {}) } } }));
  }
  // Card placement: packs and opponent decks named on the card.
  if (added.length) {
    const packs = read('data/packs.json'),
      index = read('data/decks/index.json') || {};
    for (const { mod, card, placement } of added) {
      if (isToken(card)) {
        if (placement.packs?.length || placement.decks?.length)
          problems.push(
            `${mod.manifest.name}: token ${card.id} is made by card effects, so it goes in no pack or deck.`
          );
        continue;
      }
      for (const entry of placement.packs || []) {
        const { pack: id, rarity } = typeof entry === 'string' ? { pack: entry } : entry,
          pack = packs?.find(candidate => candidate.id === id);
        if (pack) addToPack(pack, card.id, rarity);
        else problems.push(`${mod.manifest.name}: card ${card.id} names the pack ${id}, which does not exist.`);
      }
      for (const entry of placement.decks || []) {
        const { deck, copies = 1, section = 'main' } = typeof entry === 'string' ? { deck: entry } : entry,
          name = `data/decks/${index[deck] || deck}.ydk`;
        if (!(name in files)) {
          problems.push(`${mod.manifest.name}: card ${card.id} names the deck ${deck}, which does not exist.`);
          continue;
        }
        // A deck holds at most 3 copies in all (more makes the game refuse the whole deck), and only Fusion Monsters go
        // in the Extra Deck.
        const extra = section === 'extra';
        if (extra && !(Number(card.data?.type) & TYPE_FUSION)) {
          problems.push(
            `${mod.manifest.name}: card ${card.id} is not a Fusion Monster, so it cannot go in the Extra Deck of ${deck}.`
          );
          continue;
        }
        const copiesHeld = files[name].split(/\r?\n/).filter(line => line.trim() === String(card.id)).length,
          room = MAX_DECK_COPIES - copiesHeld;
        if (room <= 0) {
          problems.push(`${mod.manifest.name}: the deck ${deck} already holds 3 copies of card ${card.id}.`);
          continue;
        }
        files[name] = addToDeck(
          files[name],
          card.id,
          Math.min(room, Math.max(1, Math.min(MAX_DECK_COPIES, Number(copies) || 1))),
          extra ? 'extra' : 'main'
        );
      }
    }
    if (packs) write('data/packs.json', packs);
  }
  // A pack needs at least nine different cards, or opening it stops the run (campaign_expansion.open_pack). The Mod Maker
  // refuses smaller packs before export; hand-made mods hear it here, in the Mods window (docs/modding/README.md).
  for (const mod of mods) {
    const patch = readJSON(mod.files, 'packs.json');
    if (!patch) continue;
    const packs = read('data/packs.json') || [];
    for (const id of new Set([...(patch.add || []).map(pack => pack?.id), ...Object.keys(patch.change || {})])) {
      const pack = packs.find(candidate => candidate.id === id);
      if (!pack) continue;
      const cardCount = new Set(['common', 'rare', 'basic'].flatMap(slot => pack[slot] || []).map(Number)).size;
      if (cardCount < MIN_PACK_CARDS)
        problems.push(
          `${mod.manifest.name}: the pack ${id} has ${cardCount} different card${cardCount === 1 ? '' : 's'}; a pack needs at least 9.`
        );
    }
  }
  // Relics (relics.json, relic Lua in relics/<key>.lua from trusted mods) and relic weights (weights.json): mod_hooks.py.
  files['mods/relics.json'] = JSON.stringify(
    mods
      .map(mod => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, 'relics.json') || {},
        // Keyed by the relic's key: the path without "relics/" (7 characters) and ".lua" (4).
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([path]) => /^relics\/[a-z0-9_]{2,40}\.lua$/.test(path))
                .map(([path, bytes]) => [path.slice(7, -4), utf8(bytes)])
            )
          : {},
        // A relic's Python (relics/<key>.py, user 2026-12-07): its moments outside duels and run-wide totals; trusted mods only.
        python: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([path]) => /^relics\/[a-z0-9_]{2,40}\.py$/.test(path))
                .map(([path, bytes]) => [path.slice(7, -3), utf8(bytes)])
            )
          : {}
      }))
      .filter(
        entry => Object.keys(entry.data).length || Object.keys(entry.lua).length || Object.keys(entry.python).length
      )
  );
  // Curses (curses.json, user 2026-12-07): new ones join the bosses' curse pool; Lua in curses/<key>.lua from trusted mods.
  files['mods/curses.json'] = JSON.stringify(
    mods
      .map(mod => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, 'curses.json') || {},
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([path]) => /^curses\/[a-z0-9_]{2,40}\.lua$/.test(path))
                .map(([path, bytes]) => [path.slice(7, -4), utf8(bytes)])
            )
          : {}
      }))
      .filter(entry => Object.keys(entry.data).length || Object.keys(entry.lua).length)
  );
  files['mods/weights.json'] = JSON.stringify(
    mods.map(mod => ({ mod: mod.manifest.name, data: readJSON(mod.files, 'weights.json') })).filter(entry => entry.data)
  );
  // The card randomizer's settings (randomizer.json, mod_randomizer.py; 2026-12-09).
  files['mods/randomizer.json'] = JSON.stringify(
    mods
      .map(mod => ({ mod: mod.manifest.name, data: readJSON(mod.files, 'randomizer.json') }))
      .filter(entry => entry.data)
  );
  // Deck rules (deck-rules.json, user 2026-12-09): deck sizes, copies and banlists that change during a run (mod_deck_rules.py).
  files['mods/deck-rules.json'] = JSON.stringify(
    mods
      .map(mod => ({ mod: mod.manifest.name, data: readJSON(mod.files, 'deck-rules.json') }))
      .filter(entry => entry.data)
  );
  // Run rules, progression, bosses, Challenge Levels and achievements (mod_hooks.py); rule Lua and Python only from
  // trusted mods.
  files['mods/rules.json'] = JSON.stringify(
    mods
      .map(mod => ({
        mod: mod.manifest.name,
        run: readJSON(mod.files, 'run.json'),
        bosses: readJSON(mod.files, 'bosses.json'),
        challenges: readJSON(mod.files, 'challenges.json'),
        achievements: readJSON(mod.files, 'achievements.json'),
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([path]) => /^(rules|bosses|challenges)\/[\w-]+\.(lua|py)$/.test(path))
                .map(([path, bytes]) => [path, utf8(bytes)])
            )
          : {}
      }))
      .filter(entry => entry.run || entry.bosses || entry.challenges || entry.achievements)
  );
  // Modes (modes.json, 2026-12-09): Easy / Endless tuning and new modes (mod_modes.py); modes/*.lua|py and rules/*.lua|py
  // of trusted mods are the Lua and Python their rules name (the Mod Maker's rule editor suggests rules/).
  files['mods/modes.json'] = JSON.stringify(
    mods
      .map(mod => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, 'modes.json'),
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([path]) => /^(modes|rules)\/[\w-]+\.(lua|py)$/.test(path))
                .map(([path, bytes]) => [path, utf8(bytes)])
            )
          : {}
      }))
      .filter(entry => entry.data)
  );
  // Characters (characters.json): mod_hooks.py adds and changes them while content.py loads.
  files['mods/characters.json'] = JSON.stringify(
    mods
      .map(mod => ({ mod: mod.manifest.name, data: readJSON(mod.files, 'characters.json') }))
      .filter(entry => entry.data)
  );
  // Python from trusted mods, and the list mod_hooks.py reads.
  // Its .py modules and the data they read (.json, .txt, .csv), also in subfolders (code/python/data/table.json is
  // Path(__file__).parent / 'data' / 'table.json' from commands.py).
  for (const mod of mods)
    if (trusted(mod))
      for (const [path, bytes] of mod.files)
        if (/^code\/python\/(?:[\w-]+\/){0,3}[\w-]+\.(?:py|json|txt|csv)$/.test(path))
          files[`mods/${pythonPackage(mod.id)}/${path.slice(12)}`] = utf8(bytes); // without "code/python/" (12 characters)
  files['mods/enabled.json'] = JSON.stringify(
    mods.map(mod => ({
      id: mod.id,
      package: pythonPackage(mod.id),
      name: mod.manifest.name,
      version: mod.manifest.version,
      trusted: trusted(mod)
    }))
  );
  files['mods/block-cards.json'] = JSON.stringify(blockCards(mods));
  // The shop (shop.json, user 2026-12-10): items, prices and hooks in mod_shop_items.py; its "ui" in patchContent.
  files['mods/shop.json'] = JSON.stringify(
    mods
      .map(mod => ({ mod: mod.manifest.name, id: mod.id, data: readJSON(mod.files, 'shop.json') }))
      .filter(entry => entry.data)
  );
  // Events and menus (their rewards and in-duel events), duel feats and the players' mod options (mod-events-merge.js).
  patchEventFiles(files, mods);
  edit('data/archetypes.json', value => ({ ...value, archetypes: withModArchetypes(value.archetypes || [], mods) }));
  return files;
}
// The game's archetype list (data/archetypes.json, content.archetypes) plus the mods' own archetypes and the EDOPro ones
// mod cards are in: relic blocks ("set:<name>", mod_relic_blocks.py), effect texts and pack summaries then know them by
// name. Name Changer never offers them (name_changer false).
export function withModArchetypes(list, mods) {
  const have = new Set(list.map(archetype => Number(archetype.setcode))),
    names = new Map(ARCHETYPES.map(([code, name]) => [code, name])),
    monsters = new Map(),
    own = modArchetypes(mods);
  for (const [code, name] of own) names.set(code, name);
  for (const { card } of modCards(mods).added)
    for (const code of card.data.setcodes || [])
      monsters.set(code, (monsters.get(code) || 0) + (card.data.type & TYPE_MONSTER ? 1 : 0));
  const codes = [...new Set([...own.map(entry => entry[0]), ...monsters.keys()])].filter(
    code => !have.has(code) && names.has(code)
  );
  return [
    ...list,
    ...codes.map(code => ({
      setcode: code,
      name: names.get(code),
      monsters: monsters.get(code) || 0,
      name_changer: false,
      mod: true
    }))
  ];
}
// Python package name for a mod's code, from its id
export const pythonPackage = id => 'm_' + id.replace(/-/g, '_');

// Merges the mods' starter-decks.json into the list of preconstructed decks.
// starter-decks.json: {"add": [{"id", "name", "cards": [ids, 40-60]}], "change": {"<id>": {...}}, "remove": [ids]}. A new
// deck's box picture is assets/decks/<id>.jpg ("art" names another). A deck under 40 cards would leave the player who
// takes it unable to duel, so it is left out and named in `problems`.
export function starterDecks(decks, mods, problems = []) {
  let merged = decks;
  for (const mod of mods) {
    const patch = readJSON(mod.files, 'starter-decks.json');
    if (!patch) continue;
    const add = [];
    for (const raw of patch.add || []) {
      const deck = {
        date: '2026-01-01',
        ...raw,
        id: String(raw?.id || '').trim(),
        cards: (raw?.cards || []).map(Number).filter(Number.isInteger)
      };
      if (!deck.id || !deck.name) {
        problems.push(`${mod.manifest.name}: a starter deck needs an "id" and a "name".`);
        continue;
      }
      if (deck.cards.length < MIN_DECK_SIZE) {
        problems.push(
          `${mod.manifest.name}: the starter deck ${deck.name} has ${deck.cards.length} cards; it needs at least 40.`
        );
        continue;
      }
      deck.art = deck.art || deck.id;
      add.push(deck);
    }
    merged = applyPatch(merged, { ...patch, add });
  }
  return merged;
}

// Adds a pack to a duelist's starting packs (loadout 0 = character-drafts.json) or to the second loadout's supporting packs (loadout 1).
function giveStartingPack(files, { pack, character, loadout = 0, copies = 1 }, problems, mod) {
  const count = Math.max(1, Math.min(MAX_STARTING_PACK_COPIES, Number(copies) || 1)),
    key = String(character);
  if (Number(loadout) === 0) {
    if (!('data/character-drafts.json' in files)) return;
    const drafts = JSON.parse(files['data/character-drafts.json']);
    if (!drafts[key]) {
      problems.push(`${mod.manifest.name}: character ${character} has no starting packs to add to.`);
      return;
    }
    drafts[key] = [...drafts[key], ...Array(count).fill(pack)];
    files['data/character-drafts.json'] = JSON.stringify(drafts);
  } else if (Number(loadout) === 1) {
    const variants = JSON.parse(files['data/character-variants.json'] || '{}'),
      variant = variants.variants?.[key];
    if (!variant) {
      problems.push(`${mod.manifest.name}: character ${character} has no second loadout.`);
      return;
    }
    variant.supporting_packs = [...(variant.supporting_packs || []), ...Array(count).fill(pack)];
    files['data/character-variants.json'] = JSON.stringify(variants);
  } else
    problems.push(
      `${mod.manifest.name}: loadout ${loadout} does not exist yet (loadouts 3 and 4 come with the roster step).`
    );
}
// Adds `copies` lines of a card id to the "#main" or "#extra" section of a .ydk deck text, creating the section if needed.
export function addToDeck(text, id, copies, section) {
  const lines = text.replace(/\r\n/g, '\n').split('\n'),
    marker = section === 'extra' ? '#extra' : '#main';
  let header = lines.findIndex(line => line.trim() === marker);
  if (header < 0) {
    lines.push(marker);
    header = lines.length - 1;
  }
  let end = header + 1;
  while (end < lines.length && /^\d+$/.test(lines[end].trim())) end++;
  lines.splice(end, 0, ...Array(copies).fill(String(id)));
  return lines.join('\n');
}

// ---- The interface's content.json ------------------------------------------------------------------------------------
// The shop screen's looks of every mod's shop.json "ui" (android/web/mod-shop-ui.js draws them): later mods' values win,
// "hide" lists add up.
// Shop parts a mod may hide
const SHOP_HIDE = [
  'reroll',
  'buy_all',
  'singles',
  'packs',
  'relics',
  'balance',
  'scorecard',
  'relic_ledger',
  'tour',
  'keeper'
];
// Merges the shop screen settings of all mods: later mods win, hide lists add up.
export function mergeShopLooks(list) {
  const looks = { labels: {}, hide: [] };
  for (const ui of list)
    if (ui && typeof ui === 'object') {
      for (const key of ['keeper', 'keeper_name', 'background', 'accent'])
        if (ui[key] != null) looks[key] = String(ui[key]);
      Object.assign(looks.labels, ui.labels || {});
      if (ui.lines && typeof ui.lines === 'object') looks.lines = { ...(looks.lines || {}), ...ui.lines };
      looks.hide.push(...(Array.isArray(ui.hide) ? ui.hide : []).filter(part => SHOP_HIDE.includes(part)));
    }
  looks.hide = [...new Set(looks.hide)];
  return looks;
}
// Applies mod cards, tokens, starter decks, shop looks, sleeves and music to content.json; `cardArt` = ids of cards with a picture in the mod.
export function patchContent(content, mods, problems = [], cardArt = new Set()) {
  const known = new Set(content.cards.map(card => Number(card.id)));
  const { added, changed } = modCards(mods);
  for (const token of content.tokenCards || []) known.add(Number(token.id));
  const fresh = added
    .map(entry => entry.card)
    .filter(card => {
      if (known.has(card.id)) {
        problems.push(`Card ${card.id} already exists; change it with "change" instead of "add".`);
        return false;
      }
      known.add(card.id);
      return true;
    });
  // "mod_card" marks the cards a mod adds: on Chain sometimes they ask when a monster is Summoned, an attack is declared
  // or an effect is activated, unless they set their own moments (duel-presentation.js MOD_CARD_MOMENTS; user, Dec 11).
  content.cards = applyPatch(content.cards, {
    add: fresh.filter(card => !isToken(card)).map(card => ({ ...card, mod_card: true }))
  });
  const tokens = fresh.filter(isToken);
  if (tokens.length) content.tokenCards = [...(content.tokenCards || []), ...tokens];
  for (const { id, change } of changed) content.cards = applyPatch(content.cards, { change: { [id]: change } });
  if (content.preconstructedDecks) content.preconstructedDecks = starterDecks(content.preconstructedDecks, mods);
  if (Array.isArray(content.archetypes)) content.archetypes = withModArchetypes(content.archetypes, mods);
  // The shop screen's looks (shop.json "ui", mod-shop-ui.js).
  const shopLooks = mods.map(mod => readJSON(mod.files, 'shop.json')?.ui).filter(Boolean);
  if (shopLooks.length) content.modShop = mergeShopLooks(shopLooks);
  for (const card of [...content.cards, ...(content.tokenCards || [])])
    if (cardArt.has(Number(card.id))) card.image = `assets/cards/${card.id}.jpg`;
  // Sleeves and music tracks from mods (mod-cosmetics.js): the sleeve picker and the music pickers list them.
  patchCosmeticsContent(content, mods, problems);
  problems.push(...cpuHintProblems(mods)); // cpu.json mistakes, read once at start (mod-cpu.js)
  return content;
}

// ---- Duels ----------------------------------------------------------------------------------------------------------
// Official EDOPro cards a mod adds by their real ID (the Mod Maker's Add cards window). The released game ships only the
// scripts and duel data of cards its own duels can reach; the rest are in edopro-cards/ (tools/package_assets.py
// extra_engine_files): index.json {buckets, ids} and <ID % buckets>.json {s: {"c<id>.lua": Lua}, d: {"<id>": data}}.
// Discord, Dec 11: every effect of a mod's Elemental HERO cards "ALWAYS reads 'this card's effect activation requirement
// has not been met'" because none of them had a script. Returns {scripts, data} for the given card IDs and every listed
// card their scripts name (a token, a card they search by ID), the way the build finds a duel's cards.
// loadIndex() and loadBucket(number) fetch the files; a full local copy of the game has no index, and needs nothing.
const CARD_NUMBER = /(?<![A-Za-z0-9_.])c?(\d{4,9})(?![0-9])/g;
// Collects in waves: each wave's scripts and aliases name the cards of the next one.
export async function officialCardExtras(ids, loadIndex, loadBucket) {
  const found = { scripts: {}, data: {} },
    index = await loadIndex();
  if (!index?.ids?.length) return found;
  const listed = new Set(index.ids),
    bucketCount = index.buckets,
    buckets = new Map(),
    done = new Set();
  let wave = [...new Set([...ids].map(Number))].filter(id => listed.has(id));
  while (wave.length) {
    const need = [...new Set(wave.map(id => id % bucketCount))].filter(number => !buckets.has(number));
    await Promise.all(need.map(async number => buckets.set(number, await loadBucket(number))));
    const next = [];
    for (const id of wave) {
      if (done.has(id)) continue;
      done.add(id);
      const bucket = buckets.get(id % bucketCount) || {},
        row = bucket.d?.[id],
        script = bucket.s?.[`c${id}.lua`];
      if (row) {
        found.data[id] = row;
        if (row.alias) next.push(Number(row.alias));
      }
      if (script) {
        found.scripts[`c${id}.lua`] = script;
        for (const match of script.matchAll(CARD_NUMBER)) next.push(Number(match[1]));
      }
    }
    wave = [...new Set(next)].filter(id => listed.has(id) && !done.has(id));
  }
  return found;
}
// A mod card with a real card's ID but no engine numbers of its own ("data"), as a card list from YGOPRODeck gives:
// the official card's Type bits (Tuner, Flip...), archetypes (setcodes: "Elemental HERO" searches) and alias, which the
// readable fields cannot say.
const OFFICIAL_KEYS = ['type', 'setcodes', 'alias'];
// Adds the mods' card data to the engine data (data[id]), plus CPU hints.
export function patchEngineData(data, mods) {
  const { added, changed } = modCards(mods);
  for (const { card, raw } of added) {
    const official = data[String(card.id)];
    // The Type bits only when the card stays a Monster, Spell or Trap as the mod wrote it.
    const keys = OFFICIAL_KEYS.filter(
      key =>
        key in (official || {}) &&
        (key !== 'type' || (Number(official.type) & CARD_KIND_BITS) === (Number(card.data.type) & CARD_KIND_BITS))
    );
    data[String(card.id)] =
      official && !raw?.data
        ? { ...card.data, ...Object.fromEntries(keys.map(key => [key, official[key]])) }
        : card.data;
  }
  for (const { id, change } of changed) if (change.data && data[id]) data[id] = { ...data[id], ...change.data };
  // CPU hints (cpu.json, mod-cpu.js): on each card's duel data as data[id].cpu.
  attachCpuHints(data, mods);
  return data;
}
// generated: {"c<id>.lua": text} written by Python for cards made from blocks.
// Adds Lua scripts to the card scripts map: the generated block scripts, and trusted mods' own card scripts and global rules.
// Global rules are loaded by an extra Duel.LoadScript line appended to utility.lua (only in the chunk that has it).
export function patchScripts(scripts, mods, generated = {}, { trusted = m => !!m.trusted } = {}) {
  Object.assign(scripts, generated);
  const ruleScripts = [];
  for (const mod of mods)
    for (const [path, bytes] of mod.files) {
      if (!trusted(mod)) continue;
      const card = /^cards\/scripts\/(c\d+\.lua)$/.exec(path);
      if (card) scripts[card[1]] = utf8(bytes);
      const rule = /^code\/lua\/([\w-]+\.lua)$/.exec(path);
      if (rule) {
        const name = `mod-${mod.id}-${rule[1]}`;
        scripts[name] = utf8(bytes);
        ruleScripts.push(name);
      }
    }
  // Global Lua rules load with the game's own helpers (like rogue-rng.lua). Only the chunk that has utility.lua.
  if ('utility.lua' in scripts)
    for (const name of ruleScripts)
      if (!scripts['utility.lua'].includes(`"${name}"`)) scripts['utility.lua'] += `\nDuel.LoadScript("${name}")\n`;
  return scripts;
}

// ---- Texts ----------------------------------------------------------------------------------------------------------
// i18n/<lang>.json in a mod: {"ui": {"English": "translation"}, "cards": {"<id>": [name, text]}}.
// Adds a mod's translations (i18n/<lang>.json) to a language bundle.
export function patchLanguage(bundle, lang, mods) {
  for (const mod of mods) {
    const add = readJSON(mod.files, `i18n/${lang}.json`);
    if (!add) continue;
    if (add.ui) bundle.ui = { ...(bundle.ui || {}), ...add.ui };
    if (add.cards) bundle.cards = { ...(bundle.cards || {}), ...add.cards };
  }
  return bundle;
}
