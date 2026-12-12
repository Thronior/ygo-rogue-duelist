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
const nameOf = (table, bits) => Object.keys(table).find(k => table[k] === bits) || '';
// IDs in this range (201,000,000 - 299,999,999) are cards the Maker makes for the mod itself; anything lower is a real card.
const OWN_FIRST = 201000000,
  OWN_LAST = 299999999;
const isOwn = id => Number(id) >= OWN_FIRST && Number(id) <= OWN_LAST;

// ---- EDOPro's database ---------------------------------------------------------------------------------------------------
// Cached promise of EDOPro's card list, loaded once from data/edopro-cards.json.
let edo = null;
// Map id -> card from data/edopro-cards.json. Each row is an array [id, name, desc, type, race, attribute, level, atk, def, setcodes, alias, ot, category, strings, script?], read here by position (the file is written by tools/export_mod_maker_data.py). `script` is true when EDOPro has a Lua script for it.
export async function edoproCards() {
  if (!edo)
    edo = fetch('data/edopro-cards.json')
      .then(r => {
        if (!r.ok) throw Error("EDOPro's card list could not be loaded.");
        return r.json();
      })
      .then(
        rows =>
          new Map(
            rows.map(r => [
              r[0],
              {
                id: r[0],
                name: r[1],
                desc: r[2],
                type: r[3],
                race: r[4],
                attribute: r[5],
                level: r[6],
                atk: r[7],
                def: r[8],
                setcodes: r[9],
                alias: r[10],
                ot: r[11],
                category: r[12],
                strings: r[13],
                script: r[14] !== 0
              }
            ])
          )
      )
      .catch(e => {
        edo = null;
        throw e;
      });
  return edo;
}
// An EDOPro row as a mod card (cards/cards.json "add"): the readable fields the game shows, and the engine data exactly as
// EDOPro has it.
// Readable type name from EDOPro's type bits (checks run in this order, so Toon beats Flip and Spirit beats Effect).
function typeName(t) {
  if (t & 0x2) return 'Spell Card';
  if (t & 0x4) return 'Trap Card';
  if (t & 0x40) return 'Fusion Monster';
  if (t & 0x80) return t & 0x20 ? 'Ritual Effect Monster' : 'Ritual Monster';
  if (t & 0x200) return 'Spirit Monster';
  if (t & 0x400000) return 'Toon Monster';
  if (t & 0x400) return 'Union Effect Monster';
  if (t & 0x800) return 'Gemini Monster';
  if (t & 0x200000) return 'Flip Effect Monster';
  if (t & 0x20) return 'Effect Monster';
  return 'Normal Monster';
}
// Sub-type (Quick-Play, Continuous, ...) of a Spell or Trap from its type bits; 'Normal' when none.
function kindName(t) {
  const table = t & 0x2 ? SPELL_KINDS : TRAP_KINDS;
  return Object.keys(table).find(k => table[k] && t & table[k]) || 'Normal';
}
// The mod card (cards/cards.json add[] shape) for an EDOPro row: readable fields plus `data` with the raw engine numbers (type, race as text, attribute, setcodes, alias). Level keeps only the low byte (Pendulum scales live above it).
export function edoproCard(e) {
  const type = typeName(e.type),
    monster = !(e.type & 0x6);
  return {
    id: e.id,
    name: e.name,
    type,
    race: monster ? nameOf(RACES, e.race) : kindName(e.type),
    attribute: monster ? nameOf(ATTRIBUTES, e.attribute) : '',
    level: monster ? e.level & 0xff : 0,
    atk: monster ? e.atk : 0,
    defense: monster ? e.def : 0,
    desc: e.desc,
    ...(e.strings?.length ? { strings: e.strings } : {}),
    data: {
      type: e.type,
      race: String(e.race),
      attribute: e.attribute,
      setcodes: e.setcodes || [],
      ...(e.alias ? { alias: e.alias } : {})
    }
  };
}

// ---- Pictures and scripts from EDOPro's servers --------------------------------------------------------------------------
// EDOPro's picture server (Project Ignis).
const PICS = id => `https://pics.projectignis.org:2096/pics/${id}.jpg`;
// Folders of Project Ignis's CardScripts repository searched in order for a card's script.
const SCRIPT_DIRS = ['official', 'pre-errata', 'unofficial', 'pre-release', 'goat'];
// Raw URL of a card's script in one folder of the CardScripts repository.
const SCRIPT = (dir, id) => `https://raw.githubusercontent.com/ProjectIgnis/CardScripts/master/${dir}/c${id}.lua`;
// as: the mod card it is for (a real card imported under an ID of the mod's own).
// Downloads a card picture and stores it as the mod's cards/art/<id>.jpg.
async function fetchPicture(id, as = id) {
  const r = await fetch(PICS(id));
  if (!r.ok) throw Error(`picture ${id}: ${r.status}`);
  const img = await createImageBitmap(await r.blob()),
    canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 420;
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, 288, 420);
  img.close?.();
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.9));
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
export const isRealCard = id => Number(id) > 0 && Number(id) < 191000000;
// A real card's script as text (card-studio.js "Start from a real card's script"), or null.
export async function officialScript(id) {
  for (const dir of SCRIPT_DIRS) {
    const r = await fetch(SCRIPT(dir, id)).catch(() => null);
    if (r?.ok) return r.text();
  }
  return null;
}
// Stores a card's official script as the mod's cards/scripts/c<id>.lua and returns the folder it came from; throws
// when no folder has it.
async function fetchScript(id) {
  for (const dir of SCRIPT_DIRS) {
    const r = await fetch(SCRIPT(dir, id));
    if (r.ok) {
      project.text[`cards/scripts/c${id}.lua`] = await r.text();
      return dir;
    }
  }
  throw Error(`script ${id}: not found`);
}
// True for Spells, Traps (0x2/0x4) and Effect monsters (0x20): the cards that have a script.
const hasEffect = e => !!(e.type & 0x6) || !!(e.type & 0x20);
// Pictures for EDOPro cards in the mod that have none fetched yet, and scripts the game does not ship. Six at a time.
export async function fetchEdoproFiles(ids, edoMap, progress = () => {}) {
  const jobs = [];
  let pics = 0,
    scripts = 0;
  const failed = [];
  for (const id of ids) {
    const e = edoMap.get(id);
    if (!e) continue;
    const art = project.assets[`cards/art/${id}.jpg`];
    if (!art?.fetched && !project.assets[`cards/art-source/${id}.jpg`] && !project.assets[`cards/art-source/${id}.png`])
      jobs.push(() => fetchPicture(id).then(() => pics++));
    if (!e.script && hasEffect(e) && !project.text[`cards/scripts/c${id}.lua`])
      jobs.push(() => fetchScript(id).then(() => scripts++));
  }
  let done = 0;
  const run = async () => {
    while (jobs.length) {
      const job = jobs.shift();
      try {
        await job();
      } catch (err) {
        failed.push(err.message);
      }
      progress(++done);
    }
  };
  const total = jobs.length;
  progress(0, total);
  await Promise.all(Array.from({ length: 6 }, run));
  return { pics, scripts, failed, total };
}

// ---- Add cards ------------------------------------------------------------------------------------------------------------
// One line per card: a name, an ID, "3x Name", "Name [id]" or a .ydk line. Returns what each line is.
// Returns {found: Map(card id -> 'mod' | 'game' | 'edopro'), missing: [lines that match no card], edoMap, gameById}. Alternate-art ids are mapped to the main card's id.
async function resolve(text) {
  const edoMap = await edoproCards(),
    mods = new Map((file('cards/cards.json').add || []).map(c => [Number(c.id), c]));
  const gameById = new Map(game.cards.map(c => [c[0], c])),
    lower = s => String(s).trim().toLowerCase();
  const gameByName = new Map(game.cards.map(c => [lower(c[1]), c[0]])),
    edoByName = new Map([...edoMap.values()].map(c => [lower(c.name), c.id]));
  const found = new Map(),
    missing = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || /^[#!]/.test(l) || /^(main|extra|side)\b/i.test(l)) continue;
    const m = /^(?:\d+\s*x?\s+)?(.+?)(?:\s*\[(\d+)\])?$/i.exec(l);
    if (!m) continue;
    let id = m[2] ? Number(m[2]) : /^\d+$/.test(m[1]) ? Number(m[1]) : null;
    if (id == null)
      id =
        gameByName.get(lower(m[1])) ??
        edoByName.get(lower(m[1])) ??
        [...mods.values()].find(c => lower(c.name) === lower(m[1]))?.id ??
        null;
    if (id == null || !(gameById.has(id) || edoMap.has(id) || mods.has(Number(id)))) {
      missing.push(m[1]);
      continue;
    }
    // An EDOPro card listed by an alternate-art ID is the same card: the game and EDOPro keep it under its main ID.
    const e = edoMap.get(id);
    if (e?.alias && (edoMap.has(e.alias) || gameById.has(e.alias))) id = e.alias;
    found.set(id, mods.has(Number(id)) ? 'mod' : gameById.has(id) ? 'game' : 'edopro');
  }
  return { found, missing, edoMap, gameById };
}
// [value, label] for the "Put in pack" dropdown: this mod's packs, then the game's.
function packChoices() {
  return [
    ['', 'No pack'],
    ...(file('packs.json').add || []).filter(p => p.id).map(p => [p.id, `${p.name || p.id} (this mod)`]),
    ...game.packs.map(p => [p.id, `${p.name} (${p.id})`])
  ];
}
// Puts cards in a pack: a mod pack's list, a game pack's "+" list, or (a new card) the card's own "packs".
function putInPack(packId, rarity, ids) {
  const rare = rarity !== 'Common',
    mine = (file('packs.json').add || []).find(p => p.id === packId);
  const adds = new Map((file('cards/cards.json').add || []).map(c => [Number(c.id), c]));
  for (const id of ids) {
    const card = adds.get(Number(id));
    if (card) {
      card.packs = [...(card.packs || []).filter(p => (p.pack || p) !== packId), { pack: packId, rarity }];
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
  } catch (e) {
    toast(e.message, { level: 'error' });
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
    placeholder: `Search EDOPro's ${[...edoMap.values()].filter(c => !c.alias).length.toLocaleString('en')} cards the game does not have…`,
    'aria-label': 'Search EDOPro cards'
  });
  const hits = el('div', { class: 'edo-hits' });
  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    hits.replaceChildren();
    if (q.length < 2) return;
    const list = [...edoMap.values()]
      .filter(c => !(c.alias && edoMap.has(c.alias)) && (c.name.toLowerCase().includes(q) || String(c.id) === q))
      .slice(0, 30);
    hits.append(
      ...list.map(c =>
        el(
          'button',
          {
            type: 'button',
            class: 'chip',
            title: c.desc,
            onclick: () => {
              text.value = (text.value.trim() ? text.value.trim() + '\n' : '') + `${c.name} [${c.id}]`;
            }
          },
          el('span', { text: `${c.name} · ${typeName(c.type).replace(' Card', '').replace(' Monster', '')}` })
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
      for (const f of ydk.files)
        text.value = (text.value.trim() ? text.value.trim() + '\n' : '') + (await f.text()).trim();
      ydk.value = '';
    }
  });
  const pack = el(
    'select',
    { 'aria-label': 'Pack' },
    ...packChoices().map(([v, t]) => el('option', { value: v, text: t }))
  );
  const rarity = el(
    'select',
    { 'aria-label': 'Rarity' },
    ...['Common', 'Rare', 'Super Rare', 'Ultra Rare', 'Secret Rare'].map(r => el('option', { value: r, text: r }))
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
    toast(missing.length ? `No cards found: ${missing.slice(0, 5).join(', ')}.` : 'No cards listed.', {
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
  const got = await fetchEdoproFiles(edoIds, edoMap, (n, total) => {
    if (n === 0 && total > 12)
      toast(`Fetching ${total} pictures and scripts from EDOPro…`, { seconds: Math.min(20, 2 + total / 8) });
  });
  await storeAllCardImages();
  changed();
  rerender();
  const inGame = [...found.values()].filter(w => w !== 'edopro').length;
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
      missing.length ? `Not found: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}.` : ''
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
  } catch (e) {
    toast(e.message + " Only the game's and the mod's cards are read.", { level: 'warning' });
  }
  const gameIds = new Set(game.cards.map(c => c[0])),
    lower = s => String(s).trim().toLowerCase();
  const mods = () => new Map((file('cards/cards.json').add || []).filter(c => c.id).map(c => [Number(c.id), c]));
  const byName = new Map([
    ...[...edoMap.values()].filter(c => !c.alias).map(c => [lower(c.name), c.id]),
    ...game.cards.map(c => [lower(c[1]), c[0]]),
    ...[...mods().values()].filter(c => c.name).map(c => [lower(c.name), Number(c.id)])
  ]);
  // An EDOPro alternate-art ID (alias) becomes the card's main ID when that one is known.
  const mainId = id => {
    const e = edoMap.get(id);
    return e?.alias && (edoMap.has(e.alias) || gameIds.has(e.alias)) ? e.alias : id;
  };
  const decks = [],
    toAdd = new Set(),
    unknown = new Set(),
    have = mods();
  for (const f of files) {
    const { deck, missing } = readDeckText(await f.text(), byName),
      fix = l => (l || []).map(Number).filter(Boolean).map(mainId);
    const d = {
      file: f.name,
      name: f.name.replace(/\.(ydk|txt)$/i, ''),
      main: fix(deck.main),
      extra: fix(deck.extra),
      side: fix(deck.side),
      missing: [...missing]
    };
    for (const id of [...d.main, ...d.extra, ...d.side])
      if (!gameIds.has(id) && !have.has(id)) (edoMap.has(id) ? toAdd : unknown).add(id);
    // A card neither the game, the mod nor EDOPro has would only be an empty slot: left out, and named.
    for (const k of ['main', 'extra', 'side']) d[k] = d[k].filter(id => !unknown.has(id));
    decks.push(d);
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
    got = await fetchEdoproFiles([...toAdd], edoMap, (n, total) => {
      if (n === 0 && total > 12)
        toast(`Fetching ${total} pictures and scripts from EDOPro…`, { seconds: Math.min(20, 2 + total / 8) });
    });
    await storeAllCardImages();
  }
  saveSoon();
  return { decks, added, got, unknown: [...unknown], missing: [...new Set(decks.flatMap(d => d.missing))] };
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
      ? `Left out, not in the game or EDOPro: ${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? '…' : ''}.`
      : '',
    missing.length ? `Not found: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}.` : ''
  ]
    .filter(Boolean)
    .join(' ');
}

// ---- Export for EDOPro ----------------------------------------------------------------------------------------------------
// randomizer._lua: Lua table text, keys in order, UTF-8 strings as JSON.
const lua = v =>
  typeof v === 'boolean'
    ? String(v)
    : typeof v === 'number'
      ? String(v)
      : typeof v === 'string'
        ? JSON.stringify(v)
        : Array.isArray(v)
          ? '{' + v.map(lua).join(',') + '}'
          : '{' +
            Object.entries(v)
              .map(([k, x]) => `${k}=${lua(x)}`)
              .join(',') +
            '}';
// The same table over several lines, for a script players read and change (card-studio.js "Edit as Lua"): a table
// of plain values stays on one line ({k = "draw", n = 2}), a table holding tables gets one line per entry.
const luaSpaced = v =>
  v !== null && typeof v === 'object'
    ? Array.isArray(v)
      ? '{' + v.map(luaSpaced).join(', ') + '}'
      : '{' +
        Object.entries(v)
          .map(([k, x]) => `${k} = ${luaSpaced(x)}`)
          .join(', ') +
        '}'
    : lua(v);
const flat = v =>
  v === null || typeof v !== 'object' || Object.values(v).every(x => x === null || typeof x !== 'object');
function luaReadable(v, pad = '') {
  if (flat(v)) return luaSpaced(v);
  const inner = pad + '    ',
    items = Array.isArray(v)
      ? v.map(x => inner + luaReadable(x, inner))
      : Object.entries(v).map(([k, x]) => `${inner}${k} = ${luaReadable(x, inner)}`);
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
const slotOf = c =>
  c.type === 'Spell Card'
    ? SPELL_SLOTS[c.race] || 's_normal'
    : c.type === 'Trap Card'
      ? TRAP_SLOTS[c.race] || 't_normal'
      : /Fusion/.test(c.type)
        ? 'm_fusion'
        : /Ritual/.test(c.type)
          ? 'm_ritual'
          : 'm_main';
// mod_hooks.band_acts: a die with ranges and no actions of its own takes the ranges' actions.
function bandActs(e) {
  const w = (e.others || []).find(p => p?.k === 'dice_branch' && p.bands);
  if (!w || e.acts?.length) return e;
  const acts = [];
  for (const b of w.bands)
    for (const a of b.acts || []) if (!acts.some(x => JSON.stringify(x) === JSON.stringify(a))) acts.push(a);
  return { ...e, acts };
}
// The script the game writes for a card made from blocks (mod_hooks.build_block_cards, randomizer._deal_script).
// Cards the game builds from blocks (mod-merge.js blockCards): effect blocks, Fusion Materials, a Ritual Spell's monster,
// and Ritual Monsters (only properly Ritual Summoned ones can come back from the GY, as on real cards). A real card with
// no effect blocks keeps its official script, which already summons it (itch.io, Dec 11).
export const builtFromBlocks = c =>
  c.type !== 'Token' &&
  (!!c.effects?.length ||
    (!isRealCard(c.id) &&
      ((/Fusion/.test(c.type || '') && !!c.materials?.length) ||
        (c.type === 'Spell Card' && c.race === 'Ritual' && !!c.ritual_for) ||
        (/Ritual/.test(c.type || '') && c.type !== 'Spell Card'))));
// The frame the game gives a built card (mod_hooks.card_frame): a Fusion with materials gets its Fusion procedure.
// A Ritual Spell's Tribute total is its monster's Level (the mod's card or the game's).
const ritualLevel = id => {
  const m = (file('cards/cards.json').add || []).find(c => Number(c.id) === Number(id));
  if (m) return Number(m.level) || 0;
  const g = game.cards.find(r => Number(r[0]) === Number(id));
  return Number(g?.[5]) || 0;
};
// The frame a card is drawn with: its own `frame`, else 'fusion' for a Fusion Monster with materials, 'ritual' for a
// Ritual Monster, '' for the usual frame of its type.
const frameOf = c =>
  c.frame ||
  (/Fusion/.test(c.type || '') && c.materials?.length
    ? 'fusion'
    : /Ritual/.test(c.type || '') && c.type !== 'Spell Card'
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
    (card.effects || []).map(e => ({
      kind: e.kind || 'activated',
      ...Object.fromEntries(CATS.map(k => [k, (e[k] || []).filter(b => b && b.k)]))
    }))
  ).map(bandActs);
  const rand = {
    slot: slotOf(card),
    frame: frameOf(card),
    effects: effects.map(e => {
      const ne = Object.fromEntries(CATS.map(k => [k, (e[k] || []).map(p => ({ ...p }))]));
      const nested = ne.others.flatMap(w => [...(w.tails_acts || []), ...(w.bands || []).flatMap(b => b.acts || [])]);
      for (const p of [...CATS.flatMap(k => ne[k]), ...nested]) {
        if (typeof p.race === 'string') p.race = RACES[p.race] || 0;
        if (typeof p.exclude_race === 'string') p.exclude_race = RACES[p.exclude_race] || 0;
        if (Array.isArray(p.races)) {
          p.race = p.races.reduce((n, x) => n + (RACES[x] || 0), 0);
          delete p.races;
        }
        if (typeof p.attr === 'string') p.attr = ATTRIBUTES[p.attr] || 0;
        if (typeof p.tk_race === 'string') p.tk_race = RACES[p.tk_race] || 0;
        if (typeof p.tk_attr === 'string') p.tk_attr = ATTRIBUTES[p.tk_attr] || 0;
        if (Array.isArray(p.attrs)) {
          p.attr = p.attrs.reduce((n, x) => n + (ATTRIBUTES[x] || 0), 0);
          delete p.attrs;
        }
      }
      return ne;
    })
  };
  // Materials as the game's Lua reads them (mod_hooks.summon_spec): engine numbers, an archetype's set code.
  if (card.materials?.length && rand.frame === 'fusion')
    rand.mats = card.materials
      .map(({ text, set, ...m }) =>
        m.k === 'race'
          ? { k: 'race', v: RACES[m.v] ?? m.v }
          : m.k === 'attr'
            ? { k: 'attr', v: ATTRIBUTES[m.v] ?? m.v }
            : m.k === 'code' || m.k === 'mentions'
              ? { k: m.k, v: Number(m.v) }
              : m.k === 'arch'
                ? { k: 'arch', v: String(m.v || '').trim() ? archetypeCode(m.v) : 0 }
                : m
      )
      .filter(m => !['code', 'mentions', 'arch'].includes(m.k) || m.v);
  if (card.type === 'Spell Card' && card.ritual_for) {
    rand.ritual_for = Number(card.ritual_for);
    rand.ritual_level = ritualLevel(card.ritual_for);
  }
  if (card.monster_kind === 'union' && card.union)
    ((rand.kind = 'union'), (rand.union = { race: RACES[card.union.race], n: card.union.n }));
  return rand;
}
// A mod card's EDOPro row (the same numbers the game gives it, mod-merge.js normalizeCard).
function cdbRow(c) {
  const monster = !['Spell Card', 'Trap Card'].includes(c.type),
    d = c.data || {};
  let type = d.type;
  if (type == null) {
    type =
      c.type === 'Spell Card'
        ? 0x2 | (SPELL_KINDS[c.race] ?? 0)
        : c.type === 'Trap Card'
          ? 0x4 | (TRAP_KINDS[c.race] ?? 0)
          : (MONSTER_TYPES[c.type] ?? 0x21);
    if (c.type === 'Fusion Monster' && (c.effects?.length || project.text[`cards/scripts/c${c.id}.lua`])) type |= 0x20;
  }
  // Its archetypes as the game gives them: picked, and those its name says (archetypes.js).
  let setcode = 0n;
  cardSetcodes(c).forEach((s, i) => {
    setcode |= BigInt(Number(s) & 0xffff) << BigInt(16 * i);
  });
  return {
    id: Number(c.id),
    ot: 3,
    alias: Number(d.alias) || 0,
    setcode,
    type,
    atk: monster ? Number(c.atk) || 0 : 0,
    def: monster ? Number(c.defense ?? c.def) || 0 : 0,
    level: monster ? Number(c.level) || 0 : 0,
    race: monster ? Number(d.race) || RACES[c.race] || 0 : 0,
    attribute: monster ? Number(d.attribute) || ATTRIBUTES[c.attribute] || 0 : 0,
    category: 0,
    name: c.name || '',
    desc: c.desc || cardText(c) || '',
    strings: c.strings || []
  };
}
// "Export for EDOPro": builds the ZIP described in the file header and downloads it. Only the mod's own cards (ids 201,000,000 - 299,999,999) are exported; cards taken from EDOPro or the game are already there.
export async function exportEdopro() {
  const cards = (file('cards/cards.json').add || []).filter(c => c.id && c.name && isOwn(c.id));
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
  const m = project.files['mod.json'] || {},
    id = String(m.id || 'mod').replace(/[^\w-]/g, '') || 'mod',
    out = new Map(),
    enc = new TextEncoder(),
    noScript = [];
  out.set(`expansions/${id}.cdb`, writeCdb(cards.map(cdbRow)));
  let blocks = false;
  for (const c of cards) {
    const pic = project.assets[`cards/art/${c.id}.jpg`] || project.assets[`cards/art/${c.id}.png`];
    if (pic)
      out.set(`expansions/pics/${c.id}.jpg`, pic.bytes instanceof Uint8Array ? pic.bytes : new Uint8Array(pic.bytes));
    const own = project.text[`cards/scripts/c${c.id}.lua`];
    if (own && own.trim()) out.set(`expansions/script/c${c.id}.lua`, enc.encode(own));
    else if (builtFromBlocks(c)) {
      out.set(`expansions/script/c${c.id}.lua`, enc.encode(blockScript(c)));
      blocks = true;
    } else if (c.type !== 'Normal Monster' && c.type !== 'Token') noScript.push(c.name);
  }
  if (blocks) {
    const r = await fetch('game/lua/randomizer.lua');
    if (!r.ok) {
      toast('The block helper (randomizer.lua) could not be loaded.', { level: 'error' });
      return;
    }
    out.set('expansions/script/randomizer.lua', new Uint8Array(await r.arrayBuffer()));
  }
  out.set(
    'README.txt',
    enc.encode(
      [
        `${m.name || id} for EDOPro (made with the YGO Rogue Duelist Mod Maker)`,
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
        .filter((l, i, a) => l || a[i - 1])
        .join('\r\n') + '\r\n'
    )
  );
  const blob = await writeZip(out),
    name = `${id}-${m.version || '1.0.0'}-edopro.zip`;
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  toast(`Exported ${name}: ${cards.length} card${cards.length === 1 ? '' : 's'} for EDOPro.`, { level: 'ok' });
}
// ---- Custom cards from a JSON list -------------------------------------------------------------------------------------
// Shanel1997 on Discord, Dec 10: bulk import of custom cards from JSON. A JSON list of cards (this Maker's cards.json, a
// plain list, or YGOPRODeck-style {"data": [...]}, with type as words or EDOPro's numbers), their pictures (<id>.jpg or
// .png: whole card pictures) and scripts (c<id>.lua), as loose files or inside ZIPs, all picked at once.
const KEEP = n => /\.(json|jpe?g|png|lua)$/i.test(n);
// Card kinds the game has no frame or rules for: they are refused on custom card import.
const NOT_HERE = /Synchro|XYZ|Xyz|Link|Pendulum|Skill/;
// Maps a type name from an imported file to one of CARD_TYPES, or null if unsupported.
function cardType(t) {
  if (CARD_TYPES.includes(t)) return t;
  t = String(t || '');
  if (NOT_HERE.test(t)) return null;
  if (/Spell/i.test(t)) return 'Spell Card';
  if (/Trap/i.test(t)) return 'Trap Card';
  if (/Fusion/i.test(t)) return 'Fusion Monster';
  if (/Ritual/i.test(t)) return /Effect/i.test(t) ? 'Ritual Effect Monster' : 'Ritual Monster';
  for (const k of ['Flip', 'Toon', 'Spirit', 'Union', 'Gemini', 'Token'])
    if (new RegExp(k, 'i').test(t))
      return {
        Flip: 'Flip Effect Monster',
        Toon: 'Toon Monster',
        Spirit: 'Spirit Monster',
        Union: 'Union Effect Monster',
        Gemini: 'Gemini Monster',
        Token: 'Token'
      }[k];
  if (/Normal/i.test(t)) return 'Normal Monster';
  return /Monster|Effect/i.test(t) ? 'Effect Monster' : null;
}
// One card of the list as a mod card, or the reason it cannot be one.
function customCard(o) {
  if (!o || typeof o !== 'object') return 'not a card';
  const id = Number(o.id ?? o.passcode ?? o.code ?? o.konami_id);
  if (!o.name) return 'no name';
  if (typeof o.type === 'number') {
    if (o.type & (0x2000 | 0x800000 | 0x1000000 | 0x4000000))
      return `${o.name}: Synchro, Xyz, Pendulum and Link cards are not in this game`;
    return edoproCard({
      id,
      name: o.name,
      desc: o.desc || '',
      type: o.type,
      race: Number(o.race) || 0,
      attribute: Number(o.attribute ?? o.attr) || 0,
      level: Number(o.level) || 0,
      atk: Number(o.atk) || 0,
      def: Number(o.def ?? o.defense) || 0,
      setcodes: o.setcodes || [],
      alias: o.alias || 0
    });
  }
  const type = cardType(o.type);
  if (!type) return `${o.name}: its card type "${o.type}" is not in this game`;
  const monster = !/Spell|Trap/.test(type);
  // This Maker's own cards (cards.json: "defense", packs, effects...) keep everything they have; other lists (YGOPRODeck's
  // "def", card_images, prices...) give only the card itself.
  const own = CARD_TYPES.includes(o.type) && ('defense' in o || o.packs || o.effects || o.data) ? { ...o } : {};
  return {
    ...own,
    id,
    name: String(o.name),
    type,
    race: String(o.race || o.property || (monster ? 'Warrior' : 'Normal')),
    attribute: monster ? String(o.attribute || 'DARK').toUpperCase() : '',
    level: monster ? Number(o.level ?? o.rank) || 0 : 0,
    atk: monster ? Number(o.atk) || 0 : 0,
    defense: monster ? Number(o.def ?? o.defense) || 0 : 0,
    desc: String(o.desc ?? o.text ?? o.description ?? '')
  };
}
// Finds the card list in an imported JSON file: a plain array, or under add / cards / data, or a single card object.
const listOf = j =>
  Array.isArray(j)
    ? j
    : Array.isArray(j?.add)
      ? j.add
      : Array.isArray(j?.cards)
        ? j.cards
        : Array.isArray(j?.data)
          ? j.data
          : j?.name && (j.id || j.passcode)
            ? [j]
            : [];
// Imports a custom card list from other tools: JSON card lists with pictures and scripts (c<id>.lua), loose or zipped.
export async function importCustomCards(files) {
  const all = new Map();
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const z = await readZip(f, { maxFiles: 65535, keep: KEEP });
      for (const [k, v] of z) all.set(k, v);
    } else if (KEEP(f.name))
      all.set(f.name, /\.(json|lua)$/i.test(f.name) ? await f.text() : new Uint8Array(await f.arrayBuffer()));
  }
  // Entries read from a ZIP are bytes; loose .json/.lua files are already text.
  const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
  const data = file('cards/cards.json');
  data.add ??= [];
  const gameIds = new Set(game.cards.map(c => c[0])),
    moved = new Map(),
    problems = [];
  let added = 0,
    replaced = 0,
    pics = 0,
    scripts = 0;
  // A real card (a YGOPRODeck list gives words, no engine numbers) takes EDOPro's: its archetypes ("Elemental HERO"
  // searches found none, Discord Dec 11) and Type bits. The game runs it with its official script.
  const edoMap = await edoproCards().catch(() => new Map());
  for (const [name, v] of all) {
    if (!/\.json$/i.test(name)) continue;
    let j;
    try {
      j = JSON.parse(text(v).replace(/^\uFEFF/, ''));
    } catch {
      problems.push(`${name} is not valid JSON`);
      continue;
    }
    for (const o of listOf(j)) {
      const c = customCard(o);
      if (typeof c === 'string') {
        problems.push(c);
        continue;
      }
      const e = !c.data && edoMap.get(c.id);
      if (e) {
        const official = edoproCard(e);
        c.data = official.data;
        if (official.strings && !c.strings) c.strings = official.strings;
      }
      // A game card's ID (or none) gets a free ID of this mod's own; its picture and script follow it.
      if (!(c.id > 0) || gameIds.has(c.id)) {
        const old = c.id;
        c.id = nextCardId();
        if (old > 0) moved.set(old, c.id);
      }
      const i = data.add.findIndex(x => Number(x.id) === c.id);
      if (i >= 0) {
        data.add[i] = c;
        replaced++;
      } else {
        data.add.push(c);
        added++;
      }
    }
  }
  const ids = new Set(data.add.map(c => Number(c.id))),
    target = id => {
      id = Number(id);
      return moved.get(id) ?? (ids.has(id) ? id : null);
    };
  for (const [name, v] of all) {
    const base = name.split('/').pop();
    let m;
    if ((m = /^c?(\d+)\.(jpe?g|png)$/i.exec(base))) {
      const id = target(m[1]);
      if (id == null) continue;
      const png = /png/i.test(m[2]);
      removeAsset(`cards/art/${id}.jpg`);
      removeAsset(`cards/art/${id}.png`);
      await addAsset(
        `cards/art/${id}.${png ? 'png' : 'jpg'}`,
        new Blob([v], { type: png ? 'image/png' : 'image/jpeg' })
      );
      pics++;
    } else if ((m = /^c(\d+)\.lua$/i.exec(base))) {
      const id = target(m[1]);
      if (id == null) continue;
      project.text[`cards/scripts/c${id}.lua`] = text(v);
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
    jsonFiles: [...all.keys()].filter(k => /\.json$/i.test(k)).length
  };
}
// "Import custom cards": picks files and runs importCustomCards, then says what was added or replaced.
async function openImportCustom(rerender, changed) {
  const files = await pickFiles('.json,.zip,.jpg,.jpeg,.png,.lua,application/json,application/zip,image/*');
  if (!files.length) return;
  let r;
  try {
    r = await importCustomCards(files);
  } catch (e) {
    toast(e.message, { level: 'error' });
    return;
  }
  changed();
  rerender();
  if (!r.added && !r.replaced) {
    toast(
      r.jsonFiles
        ? `No cards found in the JSON${r.problems.length ? ': ' + r.problems.slice(0, 3).join('; ') : ''}.`
        : 'Pick a JSON list of cards (with their pictures and c<ID>.lua scripts, or a ZIP of them).',
      { level: 'error', seconds: 10 }
    );
    return;
  }
  toast(
    [
      `Imported ${r.added} card${r.added === 1 ? '' : 's'}${r.replaced ? ` and updated ${r.replaced}` : ''}.`,
      r.pics
        ? `${r.pics} picture${r.pics === 1 ? '' : 's'}.`
        : 'No pictures in it: real cards get theirs from EDOPro, the Maker draws the rest.',
      r.scripts ? `${r.scripts} script${r.scripts === 1 ? '' : 's'}.` : '',
      r.moved ? `${r.moved} had a game card's ID and got a new one.` : '',
      r.problems.length
        ? `Left out ${r.problems.length}: ${r.problems.slice(0, 3).join('; ')}${r.problems.length > 3 ? '…' : ''}.`
        : ''
    ]
      .filter(Boolean)
      .join(' '),
    { level: r.problems.length ? 'warning' : 'ok', seconds: r.problems.length ? 12 : 6 }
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
      { type: 'button', onclick: () => exportEdopro().catch(e => toast(e.message, { level: 'error' })) },
      icon('export'),
      el('span', { text: 'Export the cards for EDOPro' })
    )
  );
