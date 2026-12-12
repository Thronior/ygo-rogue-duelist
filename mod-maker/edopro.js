// EDOPro on the Cards page (user, 2026-12-09):
// - "Add cards": many cards at once, typed or pasted (names, IDs, a .ydk or a deck list), from the game or from EDOPro's
//   card database (data/edopro-cards.json, every EDOPro card the game does not have yet, made by the game's
//   tools/export_mod_maker_data.py from runtime/expansions/cards.cdb). An EDOPro card keeps its official ID.
//   User, 2026-12-09: "make it possible to just paste a list of card IDs or a .ydk file that features cards that are
//   already in edopro's libraries and it autofetches the images and card effect LUAs". The picture comes from EDOPro's
//   own picture server (Project Ignis, the one EDOPro downloads from; it lets web pages fetch), scaled to the game's
//   288 x 420. The game already ships EDOPro's official script for almost every card (the list says which), so the
//   Maker fetches a script from Project Ignis's CardScripts only for the few it lacks: a card script in a mod makes
//   players trust the mod, which a script the game already has should not. If a fetch fails the Maker draws the card.
//   Found cards can also go in a pack.
// - "Export for EDOPro": the mod's own cards as an EDOPro card pack to unzip in an EDOPro folder: expansions/<mod>.cdb
//   (cdb-writer.js), expansions/pics/<id>.jpg and expansions/script/c<id>.lua, plus randomizer.lua for cards made from
//   blocks (their script is the same as the game writes, randomizer._deal_script, and loads that helper).
// Imported by card-studio.js (buttons, fetching pictures), deck-builder.js and pages/starter-decks.js (.ydk import) and
// pages/cosmetics.js.
import { project, file, saveSoon } from './store.js';
import { readDeckText } from './deck-rules.js';
import { el } from './form.js';
import { icon } from './icons.js';
import { ask, toast } from './ui.js';
import { game, CARD_TYPES, nextCardId } from './schemas.js';
import { writeZip, readZip } from './lib/mod-zip.js';
import { addAsset, removeAsset } from './assets.js';
import { writeCdb } from './cdb-writer.js';
import { cardSetcodes, ownArchetypes, archetypeCode } from './archetypes.js';
import { storeAllCardImages, splitAlwaysOn, effectText, cardText } from './card-studio.js';

// EDOPro numbers (the game's mod-merge.js and randomizer.py use the same).
// Race (monster type) -> EDOPro RACE_* bit, as stored in a card's data.race (and the .cdb race column).
const RACES = {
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
// Attribute -> EDOPro ATTRIBUTE_* bit (data.attribute).
const ATTRIBUTES = { EARTH: 0x1, WATER: 0x2, FIRE: 0x4, WIND: 0x8, LIGHT: 0x10, DARK: 0x20, DIVINE: 0x40 };
// Card type name -> EDOPro TYPE_* bit combination (e.g. Effect Monster = TYPE_MONSTER 0x1 + TYPE_EFFECT 0x20; Fusion adds 0x40, Ritual 0x80, Token 0x4000 + Normal 0x10).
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
// Spell sub-type -> TYPE_* bit added to TYPE_SPELL (0x2): Quick-Play 0x10000, Continuous 0x20000, Equip 0x40000, Field 0x80000, Ritual 0x80.
const SPELL_KINDS = {
  Normal: 0,
  'Quick-Play': 0x10000,
  Continuous: 0x20000,
  Equip: 0x40000,
  Field: 0x80000,
  Ritual: 0x80
};
// Trap sub-type -> bit added to TYPE_TRAP (0x4): Continuous 0x20000, Counter 0x100000.
const TRAP_KINDS = { Normal: 0, Continuous: 0x20000, Counter: 0x100000 };
// Reverse lookup: the key of a table (RACES...) whose value equals `bits`.
const nameOf = (table, bits) => Object.keys(table).find(key => table[key] === bits) || '';
// IDs in this range (201,000,000 - 299,999,999) are cards the Maker makes for the mod itself; anything lower is a real card.
const OWN_FIRST = 201000000,
  OWN_LAST = 299999999;
const isOwn = id => Number(id) >= OWN_FIRST && Number(id) <= OWN_LAST;
// Real cards have IDs below 191,000,000 (from there up the game's randomized cards and the mods' own).
const RANDOMIZED_FIRST_ID = 191000000;
// EDOPro TYPE_* bits read by typeName() and written by cdbRow().
const TYPE_SPELL = 0x2;
const TYPE_TRAP = 0x4;
const TYPE_SPELL_OR_TRAP = 0x6; // TYPE_SPELL | TYPE_TRAP
const TYPE_EFFECT = 0x20;
const TYPE_FUSION = 0x40;
const TYPE_RITUAL = 0x80;
const TYPE_SPIRIT = 0x200;
const TYPE_UNION = 0x400;
const TYPE_GEMINI = 0x800;
const TYPE_SYNCHRO = 0x2000;
const TYPE_FLIP = 0x200000;
const TYPE_TOON = 0x400000;
const TYPE_XYZ = 0x800000;
const TYPE_PENDULUM = 0x1000000;
const TYPE_LINK = 0x4000000;
// An unknown monster type is written as an Effect Monster (TYPE_MONSTER 0x1 + TYPE_EFFECT 0x20).
const DEFAULT_MONSTER_TYPE = 0x21;
// The level column keeps the Level in its low byte (Pendulum scales live above it).
const LEVEL_MASK = 0xff;
// The .cdb setcode column packs up to four 16-bit set codes.
const SETCODE_MASK = 0xffff;
const SETCODE_BITS = 16;
// The .cdb "ot" column: 3 = OCG and TCG.
const OT_OCG_AND_TCG = 3;

// ---- EDOPro's database ---------------------------------------------------------------------------------------------------
// Cached promise of EDOPro's card list, loaded once from data/edopro-cards.json.
let edoproList = null;
// Map id -> card from data/edopro-cards.json. Each row is an array [id, name, desc, type, race, attribute, level, atk, def, setcodes, alias, ot, category, strings, script?], read here by position (the file is written by tools/export_mod_maker_data.py). `script` is true when EDOPro has a Lua script for it.
export async function edoproCards() {
  if (!edoproList)
    edoproList = fetch('data/edopro-cards.json')
      .then(response => {
        if (!response.ok) throw Error("EDOPro's card list could not be loaded.");
        return response.json();
      })
      .then(
        rows =>
          new Map(
            rows.map(row => [
              row[0],
              {
                id: row[0],
                name: row[1],
                desc: row[2],
                type: row[3],
                race: row[4],
                attribute: row[5],
                level: row[6],
                atk: row[7],
                def: row[8],
                setcodes: row[9],
                alias: row[10],
                ot: row[11],
                category: row[12],
                strings: row[13],
                script: row[14] !== 0
              }
            ])
          )
      )
      .catch(error => {
        edoproList = null;
        throw error;
      });
  return edoproList;
}
// Readable type name from EDOPro's type bits (checks run in this order, so Toon beats Flip and Spirit beats Effect).
function typeName(bits) {
  if (bits & TYPE_SPELL) return 'Spell Card';
  if (bits & TYPE_TRAP) return 'Trap Card';
  if (bits & TYPE_FUSION) return 'Fusion Monster';
  if (bits & TYPE_RITUAL) return bits & TYPE_EFFECT ? 'Ritual Effect Monster' : 'Ritual Monster';
  if (bits & TYPE_SPIRIT) return 'Spirit Monster';
  if (bits & TYPE_TOON) return 'Toon Monster';
  if (bits & TYPE_UNION) return 'Union Effect Monster';
  if (bits & TYPE_GEMINI) return 'Gemini Monster';
  if (bits & TYPE_FLIP) return 'Flip Effect Monster';
  if (bits & TYPE_EFFECT) return 'Effect Monster';
  return 'Normal Monster';
}
// Sub-type (Quick-Play, Continuous, ...) of a Spell or Trap from its type bits; 'Normal' when none.
function kindName(bits) {
  const table = bits & TYPE_SPELL ? SPELL_KINDS : TRAP_KINDS;
  return Object.keys(table).find(key => table[key] && bits & table[key]) || 'Normal';
}
// The mod card (cards/cards.json add[] shape) for an EDOPro row: readable fields the game shows plus `data` with the raw engine numbers (type, race as text, attribute, setcodes, alias). Level keeps only the low byte (Pendulum scales live above it).
export function edoproCard(row) {
  const type = typeName(row.type),
    monster = !(row.type & TYPE_SPELL_OR_TRAP);
  return {
    id: row.id,
    name: row.name,
    type,
    race: monster ? nameOf(RACES, row.race) : kindName(row.type),
    attribute: monster ? nameOf(ATTRIBUTES, row.attribute) : '',
    level: monster ? row.level & LEVEL_MASK : 0,
    atk: monster ? row.atk : 0,
    defense: monster ? row.def : 0,
    desc: row.desc,
    ...(row.strings?.length ? { strings: row.strings } : {}),
    data: {
      type: row.type,
      race: String(row.race),
      attribute: row.attribute,
      setcodes: row.setcodes || [],
      ...(row.alias ? { alias: row.alias } : {})
    }
  };
}

// ---- Pictures and scripts from EDOPro's servers --------------------------------------------------------------------------
// EDOPro's picture server (Project Ignis).
const PICS = id => `https://pics.projectignis.org:2096/pics/${id}.jpg`;
// Folders of Project Ignis's CardScripts repository searched in order for a card's script.
const SCRIPT_DIRS = ['official', 'pre-errata', 'unofficial', 'pre-release', 'goat'];
// Raw URL of a card's script in one folder of the CardScripts repository.
// Card pictures are stored at the game's card size, as JPEG at quality 0.9.
const ART_WIDTH = 288;
const ART_HEIGHT = 420;
const ART_JPEG_QUALITY = 0.9;
// fetchEdoproFiles() runs this many downloads at once.
const PARALLEL_FETCHES = 6;
// More than 12 pictures and scripts to fetch get a "Fetching…" toast.
const FETCH_TOAST_ABOVE = 12;
// The EDOPro search shows at most 30 cards; messages name at most 5 missing cards.
const MAX_SEARCH_HITS = 30;
const SHOWN_MISSING = 5;
const SCRIPT = (dir, id) => `https://raw.githubusercontent.com/ProjectIgnis/CardScripts/master/${dir}/c${id}.lua`;
// as: the mod card it is for (a real card imported under an ID of the mod's own).
// Downloads a card picture and stores it as the mod's cards/art/<id>.jpg.
async function fetchPicture(id, as = id) {
  const response = await fetch(PICS(id));
  if (!response.ok) throw Error(`picture ${id}: ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob()),
    canvas = document.createElement('canvas');
  canvas.width = ART_WIDTH;
  canvas.height = ART_HEIGHT;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, ART_WIDTH, ART_HEIGHT);
  bitmap.close?.();
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', ART_JPEG_QUALITY));
  // Not "made": the Maker keeps it instead of drawing the card (card-studio.js storeCardImage).
  // addAsset also forgets the preview of the picture drawn before.
  await addAsset(`cards/art/${as}.jpg`, blob);
  project.assets[`cards/art/${as}.jpg`].fetched = true;
  removeAsset(`cards/art/${as}.png`);
}
// A card's real picture (a card typed in by hand with a real ID, or one whose picture could not be fetched before).
export const fetchCardPicture = id => fetchPicture(id);
// EDOPro's picture of a card (sent with CORS, so a canvas can draw it: the preview of a changed game card).
export const edoproPictureURL = id => PICS(id);
// A real card's ID: below the mods' own range (191,000,000 and up).
export const isRealCard = id => Number(id) > 0 && Number(id) < RANDOMIZED_FIRST_ID;
// A real card's script as text (card-studio.js "Start from a real card's script"), or null.
export async function officialScript(id) {
  for (const dir of SCRIPT_DIRS) {
    const response = await fetch(SCRIPT(dir, id)).catch(() => null);
    if (response?.ok) return response.text();
  }
  return null;
}
// Stores a card's official script as the mod's cards/scripts/c<id>.lua and returns the folder it came from; throws
// when no folder has it.
async function fetchScript(id) {
  for (const dir of SCRIPT_DIRS) {
    const response = await fetch(SCRIPT(dir, id));
    if (response.ok) {
      project.text[`cards/scripts/c${id}.lua`] = await response.text();
      return dir;
    }
  }
  throw Error(`script ${id}: not found`);
}
// True for Spells, Traps (0x2/0x4) and Effect monsters (0x20): the cards that have a script.
const hasEffect = row => !!(row.type & TYPE_SPELL_OR_TRAP) || !!(row.type & TYPE_EFFECT);
// Pictures for EDOPro cards in the mod that have none fetched yet, and scripts the game does not ship. Six at a time.
export async function fetchEdoproFiles(ids, edoMap, progress = () => {}) {
  const jobs = [];
  let pics = 0,
    scripts = 0;
  const failed = [];
  for (const id of ids) {
    const row = edoMap.get(id);
    if (!row) continue;
    const art = project.assets[`cards/art/${id}.jpg`];
    if (!art?.fetched && !project.assets[`cards/art-source/${id}.jpg`] && !project.assets[`cards/art-source/${id}.png`])
      jobs.push(() => fetchPicture(id).then(() => pics++));
    if (!row.script && hasEffect(row) && !project.text[`cards/scripts/c${id}.lua`])
      jobs.push(() => fetchScript(id).then(() => scripts++));
  }
  let done = 0;
  const run = async () => {
    while (jobs.length) {
      const job = jobs.shift();
      try {
        await job();
      } catch (error) {
        failed.push(error.message);
      }
      progress(++done);
    }
  };
  const total = jobs.length;
  progress(0, total);
  await Promise.all(Array.from({ length: PARALLEL_FETCHES }, run));
  return { pics, scripts, failed, total };
}

// ---- Add cards ------------------------------------------------------------------------------------------------------------
// One line per card: a name, an ID, "3x Name", "Name [id]" or a .ydk line. Returns what each line is.
// Returns {found: Map(card id -> 'mod' | 'game' | 'edopro'), missing: [lines that match no card], edoMap, gameById}. Alternate-art ids are mapped to the main card's id.
async function resolve(text) {
  const edoMap = await edoproCards(),
    mods = new Map((file('cards/cards.json').add || []).map(card => [Number(card.id), card]));
  const gameById = new Map(game.cards.map(gameCard => [gameCard[0], gameCard])),
    lower = name => String(name).trim().toLowerCase();
  const gameByName = new Map(game.cards.map(gameCard => [lower(gameCard[1]), gameCard[0]])),
    edoByName = new Map([...edoMap.values()].map(row => [lower(row.name), row.id]));
  const found = new Map(),
    missing = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[#!]/.test(line) || /^(main|extra|side)\b/i.test(line)) continue;
    const match = /^(?:\d+\s*x?\s+)?(.+?)(?:\s*\[(\d+)\])?$/i.exec(line);
    if (!match) continue;
    let id = match[2] ? Number(match[2]) : /^\d+$/.test(match[1]) ? Number(match[1]) : null;
    if (id == null)
      id =
        gameByName.get(lower(match[1])) ??
        edoByName.get(lower(match[1])) ??
        [...mods.values()].find(card => lower(card.name) === lower(match[1]))?.id ??
        null;
    if (id == null || !(gameById.has(id) || edoMap.has(id) || mods.has(Number(id)))) {
      missing.push(match[1]);
      continue;
    }
    // An EDOPro card listed by an alternate-art ID is the same card: the game and EDOPro keep it under its main ID.
    const row = edoMap.get(id);
    if (row?.alias && (edoMap.has(row.alias) || gameById.has(row.alias))) id = row.alias;
    found.set(id, mods.has(Number(id)) ? 'mod' : gameById.has(id) ? 'game' : 'edopro');
  }
  return { found, missing, edoMap, gameById };
}
// [value, label] for the "Put in pack" dropdown: this mod's packs, then the game's.
function packChoices() {
  return [
    ['', 'No pack'],
    ...(file('packs.json').add || [])
      .filter(pack => pack.id)
      .map(pack => [pack.id, `${pack.name || pack.id} (this mod)`]),
    ...game.packs.map(pack => [pack.id, `${pack.name} (${pack.id})`])
  ];
}
// Puts cards in a pack: a mod pack's list, a game pack's "+" list, or (a new card) the card's own "packs".
function putInPack(packId, rarity, ids) {
  const rare = rarity !== 'Common',
    mine = (file('packs.json').add || []).find(pack => pack.id === packId);
  const adds = new Map((file('cards/cards.json').add || []).map(card => [Number(card.id), card]));
  for (const id of ids) {
    const card = adds.get(Number(id));
    if (card) {
      card.packs = [...(card.packs || []).filter(entry => (entry.pack || entry) !== packId), { pack: packId, rarity }];
      continue;
    }
    if (mine) {
      const zone = rare ? 'rare' : 'common';
      mine[zone] = [...new Set([...(mine[zone] || []), Number(id)])];
      continue;
    }
    const change = ((file('packs.json').change ??= {})[packId] ??= {}),
      zone = rare ? 'rare' : 'common';
    const plus = new Set(change[zone]?.['+'] || []);
    plus.add(Number(id));
    change[zone] = { ...(change[zone] || {}), '+': [...plus] };
  }
}
// The "Add cards" window of the Cards page (see the header): typed or pasted cards are looked up in the game, the mod
// and EDOPro's list.
export async function openAddCards(rerender, changed) {
  let edoMap;
  try {
    edoMap = await edoproCards();
  } catch (error) {
    toast(error.message, { level: 'error' });
    return;
  }
  const text = el('textarea', {
    rows: 9,
    placeholder:
      'One card per line: a name, an ID, "3x Name", "Name [id]", or paste a .ydk / deck list.\n\nCards the game does not have yet come from EDOPro\'s database.',
    'aria-label': 'Cards to add',
    spellcheck: 'false'
  });
  const search = el('input', {
    type: 'search',
    placeholder: `Search EDOPro's ${[...edoMap.values()].filter(row => !row.alias).length.toLocaleString('en')} cards the game does not have…`,
    'aria-label': 'Search EDOPro cards'
  });
  const hits = el('div', { class: 'edo-hits' });
  search.oninput = () => {
    const query = search.value.trim().toLowerCase();
    hits.replaceChildren();
    if (query.length < 2) return;
    const list = [...edoMap.values()]
      .filter(
        row =>
          !(row.alias && edoMap.has(row.alias)) && (row.name.toLowerCase().includes(query) || String(row.id) === query)
      )
      .slice(0, MAX_SEARCH_HITS);
    hits.append(
      ...list.map(row =>
        el(
          'button',
          {
            type: 'button',
            class: 'chip',
            title: row.desc,
            onclick: () => {
              text.value = (text.value.trim() ? text.value.trim() + '\n' : '') + `${row.name} [${row.id}]`;
            }
          },
          el('span', { text: `${row.name} · ${typeName(row.type).replace(' Card', '').replace(' Monster', '')}` })
        )
      ),
      list.length ? '' : el('small', { class: 'muted', text: 'Nothing found.' })
    );
  };
  const ydk = el('input', {
    type: 'file',
    accept: '.ydk,.txt,text/plain',
    hidden: true,
    multiple: true,
    onchange: async () => {
      for (const file of ydk.files)
        text.value = (text.value.trim() ? text.value.trim() + '\n' : '') + (await file.text()).trim();
      ydk.value = '';
    }
  });
  const pack = el(
    'select',
    { 'aria-label': 'Pack' },
    ...packChoices().map(([value, label]) => el('option', { value: value, text: label }))
  );
  const rarity = el(
    'select',
    { 'aria-label': 'Rarity' },
    ...['Common', 'Rare', 'Super Rare', 'Ultra Rare', 'Secret Rare'].map(name =>
      el('option', { value: name, text: name })
    )
  );
  const body = el(
    'div',
    { class: 'stack' },
    el('p', {
      class: 'hint',
      text: "Paste card IDs, names or a .ydk. Cards the game does not have come from EDOPro with their official ID, picture and script (fetched from EDOPro's servers). Cards already in the game can go straight into a pack."
    }),
    search,
    hits,
    text,
    el(
      'div',
      { class: 'row wrap' },
      el(
        'button',
        { type: 'button', onclick: () => ydk.click() },
        icon('open'),
        el('span', { text: 'Open a .ydk or deck list file…' })
      ),
      ydk
    ),
    el('div', { class: 'row wrap' }, el('label', { text: 'Also put them in' }), pack, rarity)
  );
  const go = await ask({
    title: 'Add cards',
    icon: 'card',
    text: body,
    buttons: [
      { label: 'Add the cards', value: true, kind: 'primary' },
      { label: 'Cancel', value: null }
    ]
  });
  if (!go) return;
  const { found, missing } = await resolve(text.value);
  if (!found.size) {
    toast(missing.length ? `No cards found: ${missing.slice(0, SHOWN_MISSING).join(', ')}.` : 'No cards listed.', {
      level: 'error'
    });
    return;
  }
  const data = file('cards/cards.json');
  data.add ??= [];
  let added = 0;
  for (const [id, where] of found)
    if (where === 'edopro') {
      data.add.push(edoproCard(edoMap.get(id)));
      added++;
    }
  if (pack.value) putInPack(pack.value, rarity.value, [...found.keys()]);
  changed();
  rerender();
  // Also EDOPro cards added before whose picture was drawn (or whose fetch failed): pasting them again fetches it.
  const edoIds = [...found.keys()].filter(id => edoMap.has(id));
  const got = await fetchEdoproFiles(edoIds, edoMap, (done, total) => {
    if (done === 0 && total > FETCH_TOAST_ABOVE)
      toast(`Fetching ${total} pictures and scripts from EDOPro…`, { seconds: Math.min(20, 2 + total / 8) });
  });
  await storeAllCardImages();
  changed();
  rerender();
  const inGame = [...found.values()].filter(where => where !== 'edopro').length;
  toast(
    [
      added ? `Added ${added} card${added === 1 ? '' : 's'} from EDOPro.` : '',
      got.pics || got.scripts
        ? `Fetched ${got.pics} picture${got.pics === 1 ? '' : 's'}${got.scripts ? ` and ${got.scripts} script${got.scripts === 1 ? '' : 's'}` : ''}.`
        : '',
      got.failed.length
        ? `${got.failed.length} could not be fetched (the Maker drew those cards; paste them again to retry).`
        : '',
      inGame ? `${inGame} already in the game or this mod${pack.value ? ', put in the pack' : ''}.` : '',
      missing.length
        ? `Not found: ${missing.slice(0, SHOWN_MISSING).join(', ')}${missing.length > SHOWN_MISSING ? '…' : ''}.`
        : ''
    ]
      .filter(Boolean)
      .join(' '),
    {
      level: missing.length || got.failed.length ? 'warning' : 'ok',
      seconds: missing.length || got.failed.length ? 10 : 6
    }
  );
  if (got.failed.length) console.warn('EDOPro fetch failures', got.failed);
}

// ---- Decks from .ydk files ---------------------------------------------------------------------------------------------
// User, 2026-12-10: "also allow for bulk importing decks with ydk files". Many .ydk (or card list) files at once, for the
// deck builder (opponent decks) and the Starter decks page. Alternate-art IDs read as the card itself; EDOPro cards the
// game lacks are added to the mod like the Add cards window does (picture, and script when the game has none).
export function pickFiles(accept = '.ydk,.txt,text/plain') {
  return new Promise(resolve => {
    const input = el('input', { type: 'file', accept, multiple: true, hidden: true });
    input.onchange = () => {
      resolve([...input.files]);
      input.remove();
    };
    input.oncancel = () => {
      resolve([]);
      input.remove();
    };
    document.body.append(input);
    input.click();
  });
}
// Reads picked .ydk / deck list files (deck-builder.js, pages/starter-decks.js). EDOPro cards they use that the mod
// lacks are added with their pictures and scripts; cards nobody has are left out. Returns {decks, added, got, unknown,
// missing}.
export async function readDeckFiles(files) {
  let edoMap = new Map();
  try {
    edoMap = await edoproCards();
  } catch (error) {
    toast(error.message + " Only the game's and the mod's cards are read.", { level: 'warning' });
  }
  const gameIds = new Set(game.cards.map(gameCard => gameCard[0])),
    lower = name => String(name).trim().toLowerCase();
  const mods = () =>
    new Map((file('cards/cards.json').add || []).filter(card => card.id).map(card => [Number(card.id), card]));
  const byName = new Map([
    ...[...edoMap.values()].filter(row => !row.alias).map(row => [lower(row.name), row.id]),
    ...game.cards.map(gameCard => [lower(gameCard[1]), gameCard[0]]),
    ...[...mods().values()].filter(card => card.name).map(card => [lower(card.name), Number(card.id)])
  ]);
  // An EDOPro alternate-art ID (alias) becomes the card's main ID when that one is known.
  const mainId = id => {
    const row = edoMap.get(id);
    return row?.alias && (edoMap.has(row.alias) || gameIds.has(row.alias)) ? row.alias : id;
  };
  const decks = [],
    toAdd = new Set(),
    unknown = new Set(),
    have = mods();
  for (const file of files) {
    const { deck, missing } = readDeckText(await file.text(), byName),
      fix = list => (list || []).map(Number).filter(Boolean).map(mainId);
    const parsed = {
      file: file.name,
      name: file.name.replace(/\.(ydk|txt)$/i, ''),
      main: fix(deck.main),
      extra: fix(deck.extra),
      side: fix(deck.side),
      missing: [...missing]
    };
    for (const id of [...parsed.main, ...parsed.extra, ...parsed.side])
      if (!gameIds.has(id) && !have.has(id)) (edoMap.has(id) ? toAdd : unknown).add(id);
    // A card neither the game, the mod nor EDOPro has would only be an empty slot: left out, and named.
    for (const section of ['main', 'extra', 'side']) parsed[section] = parsed[section].filter(id => !unknown.has(id));
    decks.push(parsed);
  }
  const data = file('cards/cards.json');
  data.add ??= [];
  let added = 0;
  for (const id of toAdd)
    if (!have.has(id)) {
      data.add.push(edoproCard(edoMap.get(id)));
      added++;
    }
  let got = { pics: 0, scripts: 0, failed: [] };
  if (toAdd.size) {
    got = await fetchEdoproFiles([...toAdd], edoMap, (done, total) => {
      if (done === 0 && total > FETCH_TOAST_ABOVE)
        toast(`Fetching ${total} pictures and scripts from EDOPro…`, { seconds: Math.min(20, 2 + total / 8) });
    });
    await storeAllCardImages();
  }
  saveSoon();
  return { decks, added, got, unknown: [...unknown], missing: [...new Set(decks.flatMap(parsed => parsed.missing))] };
}
// One toast line summing up readDeckFiles' result (`what` names the decks: 'deck', 'starter deck').
export function deckImportText({ decks, added, got, unknown, missing }, what = 'deck') {
  return [
    `Imported ${decks.length} ${what}${decks.length === 1 ? '' : 's'}.`,
    added
      ? `Added ${added} card${added === 1 ? '' : 's'} from EDOPro${got.pics ? ` (${got.pics} picture${got.pics === 1 ? '' : 's'} fetched${got.scripts ? `, ${got.scripts} script${got.scripts === 1 ? '' : 's'}` : ''})` : ''}.`
      : '',
    got.failed.length ? `${got.failed.length} could not be fetched (the Maker drew those cards).` : '',
    unknown.length
      ? `Left out, not in the game or EDOPro: ${unknown.slice(0, SHOWN_MISSING).join(', ')}${unknown.length > SHOWN_MISSING ? '…' : ''}.`
      : '',
    missing.length
      ? `Not found: ${missing.slice(0, SHOWN_MISSING).join(', ')}${missing.length > SHOWN_MISSING ? '…' : ''}.`
      : ''
  ]
    .filter(Boolean)
    .join(' ');
}

// ---- Export for EDOPro ----------------------------------------------------------------------------------------------------
// randomizer._lua: Lua table text, keys in order, UTF-8 strings as JSON.
const lua = value =>
  typeof value === 'boolean'
    ? String(value)
    : typeof value === 'number'
      ? String(value)
      : typeof value === 'string'
        ? JSON.stringify(value)
        : Array.isArray(value)
          ? '{' + value.map(lua).join(',') + '}'
          : '{' +
            Object.entries(value)
              .map(([key, child]) => `${key}=${lua(child)}`)
              .join(',') +
            '}';
// The same table over several lines, for a script players read and change (card-studio.js "Edit as Lua"): a table
// of plain values stays on one line ({k = "draw", n = 2}), a table holding tables gets one line per entry.
const luaSpaced = value =>
  value !== null && typeof value === 'object'
    ? Array.isArray(value)
      ? '{' + value.map(luaSpaced).join(', ') + '}'
      : '{' +
        Object.entries(value)
          .map(([key, child]) => `${key} = ${luaSpaced(child)}`)
          .join(', ') +
        '}'
    : lua(value);
// True for a value that holds no table (it goes on one line).
const flat = value =>
  value === null ||
  typeof value !== 'object' ||
  Object.values(value).every(child => child === null || typeof child !== 'object');
function luaReadable(value, pad = '') {
  if (flat(value)) return luaSpaced(value);
  const inner = pad + '    ',
    items = Array.isArray(value)
      ? value.map(child => inner + luaReadable(child, inner))
      : Object.entries(value).map(([key, child]) => `${inner}${key} = ${luaReadable(child, inner)}`);
  return '{\n' + items.join(',\n') + '\n' + pad + '}';
}
// The five effect block groups (same as blocks-editor.js CATS keys).
const CATS = ['conds', 'costs', 'acts', 'limits', 'others'];
// Spell sub-type -> the game's randomizer slot name (s_*).
const SPELL_SLOTS = {
  Normal: 's_normal',
  'Quick-Play': 's_quick',
  Continuous: 's_cont',
  Equip: 's_equip',
  Field: 's_field',
  Ritual: 's_ritual'
};
// Trap sub-type -> slot name (t_*).
const TRAP_SLOTS = { Normal: 't_normal', Continuous: 't_cont', Counter: 't_counter' };
// The randomizer slot of a card by type: s_* Spells, t_* Traps, m_fusion, m_ritual, else m_main.
const slotOf = card =>
  card.type === 'Spell Card'
    ? SPELL_SLOTS[card.race] || 's_normal'
    : card.type === 'Trap Card'
      ? TRAP_SLOTS[card.race] || 't_normal'
      : /Fusion/.test(card.type)
        ? 'm_fusion'
        : /Ritual/.test(card.type)
          ? 'm_ritual'
          : 'm_main';
// mod_hooks.band_acts: a die with ranges and no actions of its own takes the ranges' actions.
function bandActs(effect) {
  const die = (effect.others || []).find(block => block?.k === 'dice_branch' && block.bands);
  if (!die || effect.acts?.length) return effect;
  const acts = [];
  for (const band of die.bands)
    for (const act of band.acts || [])
      if (!acts.some(known => JSON.stringify(known) === JSON.stringify(act))) acts.push(act);
  return { ...effect, acts };
}
// The script the game writes for a card made from blocks (mod_hooks.build_block_cards, randomizer._deal_script).
// Cards the game builds from blocks (mod-merge.js blockCards): effect blocks, Fusion Materials, a Ritual Spell's monster,
// and Ritual Monsters (only properly Ritual Summoned ones can come back from the GY, as on real cards). A real card with
// no effect blocks keeps its official script, which already summons it (itch.io, Dec 11).
export const builtFromBlocks = card =>
  card.type !== 'Token' &&
  (!!card.effects?.length ||
    (!isRealCard(card.id) &&
      ((/Fusion/.test(card.type || '') && !!card.materials?.length) ||
        (card.type === 'Spell Card' && card.race === 'Ritual' && !!card.ritual_for) ||
        (/Ritual/.test(card.type || '') && card.type !== 'Spell Card'))));
// The frame the game gives a built card (mod_hooks.card_frame): a Fusion with materials gets its Fusion procedure.
// A Ritual Spell's Tribute total is its monster's Level (the mod's card or the game's).
const ritualLevel = id => {
  const modCard = (file('cards/cards.json').add || []).find(card => Number(card.id) === Number(id));
  if (modCard) return Number(modCard.level) || 0;
  const gameCard = game.cards.find(row => Number(row[0]) === Number(id));
  return Number(gameCard?.[5]) || 0;
};
// The frame a card is drawn with: its own `frame`, else 'fusion' for a Fusion Monster with materials, 'ritual' for a
// Ritual Monster, '' for the usual frame of its type.
const frameOf = card =>
  card.frame ||
  (/Fusion/.test(card.type || '') && card.materials?.length
    ? 'fusion'
    : /Ritual/.test(card.type || '') && card.type !== 'Spell Card'
      ? 'ritual'
      : '');
// The Lua script of a block-made card, equal to what the game generates.
export function blockScript(card) {
  return `--${card.name} (made from blocks in the YGO Rogue Duelist Mod Maker)\nif not Randomizer then Duel.LoadScript("randomizer.lua") end\nlocal s,id=GetID()\ns.rand=${lua(blockRand(card))}\nfunction s.initial_effect(c) Randomizer.BuildReal(c,s,id) end\n`;
}
// A card made from blocks as a Lua script to edit (user, Dec 12: "allow players to edit the lua of a card's effect
// even if that effect was built with blocks"). It does exactly what the blocks did: the game's block helper builds the
// effects from s.rand. Players change the values or add effects of their own after Randomizer.BuildReal.
export function editableBlockScript(card) {
  return `-- ${card.name || 'My card'}
-- Made from Mod Maker blocks. This script does what the blocks did, and you
-- can change it. s.rand lists the effects the way the game's block helper
-- (randomizer.lua) reads them. Each effect has conds (timings and
-- conditions), costs, acts (actions), limits and others; each block is
-- {k = "<block key>", <its settings>}. Add effects of your own in
-- s.initial_effect, after Randomizer.BuildReal. How to write them:
-- Guide > "Writing Lua card scripts".
if not Randomizer then
    Duel.LoadScript("randomizer.lua")
end

local s, id = GetID()
s.rand = ${luaReadable(blockRand(card))}

function s.initial_effect(card)
    Randomizer.BuildReal(card, s, id)
    -- Your own effects go here.
end
`;
}
function blockRand(card) {
  const effects = splitAlwaysOn(
    (card.effects || []).map(effect => ({
      kind: effect.kind || 'activated',
      ...Object.fromEntries(CATS.map(group => [group, (effect[group] || []).filter(block => block && block.k)]))
    }))
  ).map(bandActs);
  const rand = {
    slot: slotOf(card),
    frame: frameOf(card),
    effects: effects.map(effect => {
      const copy = Object.fromEntries(CATS.map(group => [group, (effect[group] || []).map(block => ({ ...block }))]));
      const nested = copy.others.flatMap(wrapper => [
        ...(wrapper.tails_acts || []),
        ...(wrapper.bands || []).flatMap(block => block.acts || [])
      ]);
      for (const block of [...CATS.flatMap(group => copy[group]), ...nested]) {
        if (typeof block.race === 'string') block.race = RACES[block.race] || 0;
        if (typeof block.exclude_race === 'string') block.exclude_race = RACES[block.exclude_race] || 0;
        if (Array.isArray(block.races)) {
          block.race = block.races.reduce((total, name) => total + (RACES[name] || 0), 0);
          delete block.races;
        }
        if (typeof block.attr === 'string') block.attr = ATTRIBUTES[block.attr] || 0;
        if (typeof block.tk_race === 'string') block.tk_race = RACES[block.tk_race] || 0;
        if (typeof block.tk_attr === 'string') block.tk_attr = ATTRIBUTES[block.tk_attr] || 0;
        if (Array.isArray(block.attrs)) {
          block.attr = block.attrs.reduce((total, name) => total + (ATTRIBUTES[name] || 0), 0);
          delete block.attrs;
        }
      }
      return copy;
    })
  };
  // Materials as the game's Lua reads them (mod_hooks.summon_spec): engine numbers, an archetype's set code.
  if (card.materials?.length && rand.frame === 'fusion')
    rand.mats = card.materials
      .map(({ text, set, ...material }) =>
        material.k === 'race'
          ? { k: 'race', v: RACES[material.v] ?? material.v }
          : material.k === 'attr'
            ? { k: 'attr', v: ATTRIBUTES[material.v] ?? material.v }
            : material.k === 'code' || material.k === 'mentions'
              ? { k: material.k, v: Number(material.v) }
              : material.k === 'arch'
                ? { k: 'arch', v: String(material.v || '').trim() ? archetypeCode(material.v) : 0 }
                : material
      )
      .filter(material => !['code', 'mentions', 'arch'].includes(material.k) || material.v);
  if (card.type === 'Spell Card' && card.ritual_for) {
    rand.ritual_for = Number(card.ritual_for);
    rand.ritual_level = ritualLevel(card.ritual_for);
  }
  if (card.monster_kind === 'union' && card.union)
    ((rand.kind = 'union'), (rand.union = { race: RACES[card.union.race], n: card.union.n }));
  return rand;
}
// A mod card's EDOPro row (the same numbers the game gives it, mod-merge.js normalizeCard).
function cdbRow(card) {
  const monster = !['Spell Card', 'Trap Card'].includes(card.type),
    data = card.data || {};
  let type = data.type;
  if (type == null) {
    type =
      card.type === 'Spell Card'
        ? TYPE_SPELL | (SPELL_KINDS[card.race] ?? 0)
        : card.type === 'Trap Card'
          ? TYPE_TRAP | (TRAP_KINDS[card.race] ?? 0)
          : (MONSTER_TYPES[card.type] ?? DEFAULT_MONSTER_TYPE);
    if (card.type === 'Fusion Monster' && (card.effects?.length || project.text[`cards/scripts/c${card.id}.lua`]))
      type |= TYPE_EFFECT;
  }
  // Its archetypes as the game gives them: picked, and those its name says (archetypes.js).
  let setcode = 0n;
  cardSetcodes(card).forEach((code, i) => {
    setcode |= BigInt(Number(code) & SETCODE_MASK) << BigInt(SETCODE_BITS * i);
  });
  return {
    id: Number(card.id),
    ot: OT_OCG_AND_TCG,
    alias: Number(data.alias) || 0,
    setcode,
    type,
    atk: monster ? Number(card.atk) || 0 : 0,
    def: monster ? Number(card.defense ?? card.def) || 0 : 0,
    level: monster ? Number(card.level) || 0 : 0,
    race: monster ? Number(data.race) || RACES[card.race] || 0 : 0,
    attribute: monster ? Number(data.attribute) || ATTRIBUTES[card.attribute] || 0 : 0,
    category: 0,
    name: card.name || '',
    desc: card.desc || cardText(card) || '',
    strings: card.strings || []
  };
}
// "Export for EDOPro": builds the ZIP described in the file header and downloads it. Only the mod's own cards (ids 201,000,000 - 299,999,999) are exported; cards taken from EDOPro or the game are already there.
export async function exportEdopro() {
  const cards = (file('cards/cards.json').add || []).filter(card => card.id && card.name && isOwn(card.id));
  const skipped = (file('cards/cards.json').add || []).length - cards.length;
  if (!cards.length) {
    toast(
      skipped
        ? 'The mod has no cards of its own: cards added from EDOPro are already in EDOPro.'
        : 'The mod has no cards yet.',
      { level: 'error' }
    );
    return;
  }
  await storeAllCardImages();
  const manifest = project.files['mod.json'] || {},
    id = String(manifest.id || 'mod').replace(/[^\w-]/g, '') || 'mod',
    out = new Map(),
    encoder = new TextEncoder(),
    noScript = [];
  out.set(`expansions/${id}.cdb`, writeCdb(cards.map(cdbRow)));
  let blocks = false;
  for (const card of cards) {
    const pic = project.assets[`cards/art/${card.id}.jpg`] || project.assets[`cards/art/${card.id}.png`];
    if (pic)
      out.set(
        `expansions/pics/${card.id}.jpg`,
        pic.bytes instanceof Uint8Array ? pic.bytes : new Uint8Array(pic.bytes)
      );
    const own = project.text[`cards/scripts/c${card.id}.lua`];
    if (own && own.trim()) out.set(`expansions/script/c${card.id}.lua`, encoder.encode(own));
    else if (builtFromBlocks(card)) {
      out.set(`expansions/script/c${card.id}.lua`, encoder.encode(blockScript(card)));
      blocks = true;
    } else if (card.type !== 'Normal Monster' && card.type !== 'Token') noScript.push(card.name);
  }
  if (blocks) {
    const response = await fetch('game/lua/randomizer.lua');
    if (!response.ok) {
      toast('The block helper (randomizer.lua) could not be loaded.', { level: 'error' });
      return;
    }
    out.set('expansions/script/randomizer.lua', new Uint8Array(await response.arrayBuffer()));
  }
  out.set(
    'README.txt',
    encoder.encode(
      [
        `${manifest.name || id} for EDOPro (made with the YGO Rogue Duelist Mod Maker)`,
        '',
        'Unzip this into your EDOPro folder (the one with EDOPro.exe), keeping the folders: the cards go in expansions/,',
        'their pictures in expansions/pics/ and their scripts in expansions/script/. Restart EDOPro and search for the cards',
        'by name or ID in the deck editor.',
        '',
        blocks
          ? "Cards made from effect blocks load expansions/script/randomizer.lua, the game's helper for them. Keep it with them."
          : '',
        noScript.length
          ? `These cards have no script yet, so they have no effect in EDOPro: ${noScript.join(', ')}.`
          : '',
        ownArchetypes().length
          ? `The mod's own archetypes have these set codes (for scripts, or as "!setname" lines in a strings.conf): ${ownArchetypes()
              .map(([code, name]) => `0x${code.toString(16)} ${name}`)
              .join(', ')}.`
          : '',
        skipped
          ? `${skipped} card${skipped === 1 ? '' : 's'} added from EDOPro ${skipped === 1 ? 'is' : 'are'} left out: EDOPro already has ${skipped === 1 ? 'it' : 'them'}.`
          : ''
      ]
        .filter((line, i, lines) => line || lines[i - 1])
        .join('\r\n') + '\r\n'
    )
  );
  const blob = await writeZip(out),
    name = `${id}-${manifest.version || '1.0.0'}-edopro.zip`;
  const link = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  toast(`Exported ${name}: ${cards.length} card${cards.length === 1 ? '' : 's'} for EDOPro.`, { level: 'ok' });
}
// ---- Custom cards from a JSON list -------------------------------------------------------------------------------------
// Shanel1997 on Discord, Dec 10: bulk import of custom cards from JSON. A JSON list of cards (this Maker's cards.json, a
// plain list, or YGOPRODeck-style {"data": [...]}, with type as words or EDOPro's numbers), their pictures (<id>.jpg or
// .png: whole card pictures) and scripts (c<id>.lua), as loose files or inside ZIPs, all picked at once.
const KEEP = name => /\.(json|jpe?g|png|lua)$/i.test(name);
// Card kinds the game has no frame or rules for: they are refused on custom card import.
const NOT_HERE = /Synchro|XYZ|Xyz|Link|Pendulum|Skill/;
// Maps a type name from an imported file to one of CARD_TYPES, or null if unsupported.
function cardType(type) {
  if (CARD_TYPES.includes(type)) return type;
  type = String(type || '');
  if (NOT_HERE.test(type)) return null;
  if (/Spell/i.test(type)) return 'Spell Card';
  if (/Trap/i.test(type)) return 'Trap Card';
  if (/Fusion/i.test(type)) return 'Fusion Monster';
  if (/Ritual/i.test(type)) return /Effect/i.test(type) ? 'Ritual Effect Monster' : 'Ritual Monster';
  for (const kind of ['Flip', 'Toon', 'Spirit', 'Union', 'Gemini', 'Token'])
    if (new RegExp(kind, 'i').test(type))
      return {
        Flip: 'Flip Effect Monster',
        Toon: 'Toon Monster',
        Spirit: 'Spirit Monster',
        Union: 'Union Effect Monster',
        Gemini: 'Gemini Monster',
        Token: 'Token'
      }[kind];
  if (/Normal/i.test(type)) return 'Normal Monster';
  return /Monster|Effect/i.test(type) ? 'Effect Monster' : null;
}
// One card of the list as a mod card, or the reason it cannot be one.
function customCard(entry) {
  if (!entry || typeof entry !== 'object') return 'not a card';
  const id = Number(entry.id ?? entry.passcode ?? entry.code ?? entry.konami_id);
  if (!entry.name) return 'no name';
  if (typeof entry.type === 'number') {
    if (entry.type & (TYPE_SYNCHRO | TYPE_XYZ | TYPE_PENDULUM | TYPE_LINK))
      return `${entry.name}: Synchro, Xyz, Pendulum and Link cards are not in this game`;
    return edoproCard({
      id,
      name: entry.name,
      desc: entry.desc || '',
      type: entry.type,
      race: Number(entry.race) || 0,
      attribute: Number(entry.attribute ?? entry.attr) || 0,
      level: Number(entry.level) || 0,
      atk: Number(entry.atk) || 0,
      def: Number(entry.def ?? entry.defense) || 0,
      setcodes: entry.setcodes || [],
      alias: entry.alias || 0
    });
  }
  const type = cardType(entry.type);
  if (!type) return `${entry.name}: its card type "${entry.type}" is not in this game`;
  const monster = !/Spell|Trap/.test(type);
  // This Maker's own cards (cards.json: "defense", packs, effects...) keep everything they have; other lists (YGOPRODeck's
  // "def", card_images, prices...) give only the card itself.
  const own =
    CARD_TYPES.includes(entry.type) && ('defense' in entry || entry.packs || entry.effects || entry.data)
      ? { ...entry }
      : {};
  return {
    ...own,
    id,
    name: String(entry.name),
    type,
    race: String(entry.race || entry.property || (monster ? 'Warrior' : 'Normal')),
    attribute: monster ? String(entry.attribute || 'DARK').toUpperCase() : '',
    level: monster ? Number(entry.level ?? entry.rank) || 0 : 0,
    atk: monster ? Number(entry.atk) || 0 : 0,
    defense: monster ? Number(entry.def ?? entry.defense) || 0 : 0,
    desc: String(entry.desc ?? entry.text ?? entry.description ?? '')
  };
}
// Finds the card list in an imported JSON file: a plain array, or under add / cards / data, or a single card object.
const listOf = json =>
  Array.isArray(json)
    ? json
    : Array.isArray(json?.add)
      ? json.add
      : Array.isArray(json?.cards)
        ? json.cards
        : Array.isArray(json?.data)
          ? json.data
          : json?.name && (json.id || json.passcode)
            ? [json]
            : [];
// Imports a custom card list from other tools: JSON card lists with pictures and scripts (c<id>.lua), loose or zipped.
export async function importCustomCards(files) {
  const all = new Map();
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      const entries = await readZip(file, { maxFiles: 65535, keep: KEEP });
      for (const [path, content] of entries) all.set(path, content);
    } else if (KEEP(file.name))
      all.set(
        file.name,
        /\.(json|lua)$/i.test(file.name) ? await file.text() : new Uint8Array(await file.arrayBuffer())
      );
  }
  // Entries read from a ZIP are bytes; loose .json/.lua files are already text.
  const text = content => (typeof content === 'string' ? content : new TextDecoder().decode(content));
  const data = file('cards/cards.json');
  data.add ??= [];
  const gameIds = new Set(game.cards.map(card => card[0])),
    moved = new Map(),
    problems = [];
  let added = 0,
    replaced = 0,
    pics = 0,
    scripts = 0;
  // A real card (a YGOPRODeck list gives words, no engine numbers) takes EDOPro's: its archetypes ("Elemental HERO"
  // searches found none, Discord Dec 11) and Type bits. The game runs it with its official script.
  const edoMap = await edoproCards().catch(() => new Map());
  for (const [name, content] of all) {
    if (!/\.json$/i.test(name)) continue;
    let json;
    try {
      json = JSON.parse(text(content).replace(/^\uFEFF/, ''));
    } catch {
      problems.push(`${name} is not valid JSON`);
      continue;
    }
    for (const entry of listOf(json)) {
      const card = customCard(entry);
      if (typeof card === 'string') {
        problems.push(card);
        continue;
      }
      const row = !card.data && edoMap.get(card.id);
      if (row) {
        const official = edoproCard(row);
        card.data = official.data;
        if (official.strings && !card.strings) card.strings = official.strings;
      }
      // A game card's ID (or none) gets a free ID of this mod's own; its picture and script follow it.
      if (!(card.id > 0) || gameIds.has(card.id)) {
        const old = card.id;
        card.id = nextCardId();
        if (old > 0) moved.set(old, card.id);
      }
      const i = data.add.findIndex(other => Number(other.id) === card.id);
      if (i >= 0) {
        data.add[i] = card;
        replaced++;
      } else {
        data.add.push(card);
        added++;
      }
    }
  }
  const ids = new Set(data.add.map(card => Number(card.id))),
    target = id => {
      id = Number(id);
      return moved.get(id) ?? (ids.has(id) ? id : null);
    };
  for (const [name, content] of all) {
    const base = name.split('/').pop();
    let match;
    if ((match = /^c?(\d+)\.(jpe?g|png)$/i.exec(base))) {
      const id = target(match[1]);
      if (id == null) continue;
      const png = /png/i.test(match[2]);
      removeAsset(`cards/art/${id}.jpg`);
      removeAsset(`cards/art/${id}.png`);
      await addAsset(
        `cards/art/${id}.${png ? 'png' : 'jpg'}`,
        new Blob([content], { type: png ? 'image/png' : 'image/jpeg' })
      );
      pics++;
    } else if ((match = /^c(\d+)\.lua$/i.exec(base))) {
      const id = target(match[1]);
      if (id == null) continue;
      project.text[`cards/scripts/c${id}.lua`] = text(content);
      scripts++;
    }
  }
  // A real card that got a new ID lost its official script (the game finds those by the old ID): copy it in under the
  // new one, so the card keeps its effect and its Lua can be edited in the card's Lua box. Scripts start with GetID().
  for (const [old, id] of moved) {
    const path = `cards/scripts/c${id}.lua`;
    if (project.text[path] || !isRealCard(old)) continue;
    const official = await officialScript(old);
    if (official) {
      project.text[path] = official;
      scripts++;
    }
  }
  // Its real picture too, unless the import brought one (user, Dec 12: imported cards get their pictures by themselves;
  // cards that kept a real ID get theirs from card-studio.js fetchRealPictures).
  const art = id => project.assets[`cards/art/${id}.jpg`] || project.assets[`cards/art/${id}.png`];
  await Promise.all(
    [...moved]
      .filter(([old, id]) => isRealCard(old) && !art(id))
      .map(([old, id]) =>
        fetchPicture(old, id).then(
          () => pics++,
          () => {}
        )
      )
  );
  await storeAllCardImages();
  saveSoon();
  return {
    added,
    replaced,
    pics,
    scripts,
    moved: moved.size,
    problems,
    jsonFiles: [...all.keys()].filter(path => /\.json$/i.test(path)).length
  };
}
// "Import custom cards": picks files and runs importCustomCards, then says what was added or replaced.
async function openImportCustom(rerender, changed) {
  const files = await pickFiles('.json,.zip,.jpg,.jpeg,.png,.lua,application/json,application/zip,image/*');
  if (!files.length) return;
  let result;
  try {
    result = await importCustomCards(files);
  } catch (error) {
    toast(error.message, { level: 'error' });
    return;
  }
  changed();
  rerender();
  if (!result.added && !result.replaced) {
    toast(
      result.jsonFiles
        ? `No cards found in the JSON${result.problems.length ? ': ' + result.problems.slice(0, 3).join('; ') : ''}.`
        : 'Pick a JSON list of cards (with their pictures and c<ID>.lua scripts, or a ZIP of them).',
      { level: 'error', seconds: 10 }
    );
    return;
  }
  toast(
    [
      `Imported ${result.added} card${result.added === 1 ? '' : 's'}${result.replaced ? ` and updated ${result.replaced}` : ''}.`,
      result.pics
        ? `${result.pics} picture${result.pics === 1 ? '' : 's'}.`
        : 'No pictures in it: real cards get theirs from EDOPro, the Maker draws the rest.',
      result.scripts ? `${result.scripts} script${result.scripts === 1 ? '' : 's'}.` : '',
      result.moved ? `${result.moved} had a game card's ID and got a new one.` : '',
      result.problems.length
        ? `Left out ${result.problems.length}: ${result.problems.slice(0, 3).join('; ')}${result.problems.length > 3 ? '…' : ''}.`
        : ''
    ]
      .filter(Boolean)
      .join(' '),
    { level: result.problems.length ? 'warning' : 'ok', seconds: result.problems.length ? 12 : 6 }
  );
}
// The Add cards / Export / Import buttons shown on the Cards page.
export const edoproButtons = (rerender, changed) =>
  el(
    'div',
    { class: 'row wrap' },
    el(
      'button',
      { type: 'button', class: 'add', onclick: () => openAddCards(rerender, changed) },
      icon('plus'),
      el('span', { text: 'Add cards (many, or from EDOPro)…' })
    ),
    el(
      'button',
      {
        type: 'button',
        title: 'A JSON list of cards, with their pictures (<ID>.jpg or .png) and scripts (c<ID>.lua), or a ZIP of them',
        onclick: () => openImportCustom(rerender, changed)
      },
      icon('open'),
      el('span', { text: 'Import custom cards (JSON)…' })
    ),
    el(
      'button',
      { type: 'button', onclick: () => exportEdopro().catch(error => toast(error.message, { level: 'error' })) },
      icon('export'),
      el('span', { text: 'Export the cards for EDOPro' })
    )
  );
