// EDOPro on the Cards page (user, 2026-12-09):
// - "Add cards": many cards at once, typed or pasted (names, IDs, a .ydk or a deck list), from the game or from EDOPro's
//   card database (data/edopro-cards.json, every EDOPro card the game does not have yet, made by the game's
//   tools/export_mod_maker_data.py from runtime/expansions/cards.cdb). An EDOPro card keeps its official ID.
//   User, 2026-12-09: "make it possible to just paste a list of card IDs or a .ydk file that features cards that are
//   already in edopro's libraries and it autofetches the images and card effect LUAs". The picture is YGOPRODeck's full-size
//   one from the Maker site's copies (card-pic/), else EDOPro's small one (Project Ignis's picture server), scaled to
//   the game's 288 x 420. The game already ships EDOPro's official script for almost every card (the list says which), so the
//   Maker fetches a script from Project Ignis's CardScripts only for the few it lacks: a card script in a mod makes
//   players trust the mod, which a script the game already has should not. If a fetch fails the Maker draws the card.
//   Found cards can also go in a pack.
// - "Export for EDOPro": the mod's own cards as an EDOPro card pack to unzip in an EDOPro folder: expansions/<mod>.cdb
//   (cdb-writer.js), expansions/pics/<id>.jpg and expansions/script/c<id>.lua, plus randomizer.lua for cards made from
//   blocks (their script is the same as the game writes, randomizer._deal_script, and loads that helper).
import {
  enginePiece,
  setModBlockHelpers,
  usesModBlocks,
} from "./mod-block-text.js";
import { project, file, saveSoon } from "./store.js";
import { readDeckText } from "./deck-rules.js";
import { el } from "./form.js";
import { icon } from "./icons.js";
import { ask, toast } from "./ui.js";
import { game, CARD_TYPES, nextCardId } from "./schemas.js";
import { writeZip, readZip } from "./lib/mod-zip.js";
import { addAsset, removeAsset } from "./assets.js";
import { writeCdb } from "./cdb-writer.js";
import { fillSummons } from "./import-summons.js";
import {
  LINK_MONSTER,
  TYPE_LINK,
  TYPE_PENDULUM,
  databaseNumbers,
  kindNote,
  kindNumbers,
  kindNumbersInWords,
} from "./card-kinds.js";
import {
  cardSetcodes,
  gameCardSetcodes,
  ownArchetypes,
  ownArchetypeCode,
} from "./archetypes.js";
import { folderOf } from "./folders.js";
import {
  storeAllCardImages,
  splitAlwaysOn,
  effectText,
  cardText,
} from "./card-studio.js";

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
  "Winged Beast": 0x200,
  Plant: 0x400,
  Insect: 0x800,
  Thunder: 0x1000,
  Dragon: 0x2000,
  Beast: 0x4000,
  "Beast-Warrior": 0x8000,
  Dinosaur: 0x10000,
  Fish: 0x20000,
  "Sea Serpent": 0x40000,
  Reptile: 0x80000,
  Psychic: 0x100000,
  "Divine-Beast": 0x200000,
  "Creator God": 0x400000,
  Wyrm: 0x800000,
  Cyberse: 0x1000000,
  Illusion: 0x2000000,
};
// Attribute -> EDOPro ATTRIBUTE_* bit (data.attribute).
const ATTRIBUTES = {
  EARTH: 0x1,
  WATER: 0x2,
  FIRE: 0x4,
  WIND: 0x8,
  LIGHT: 0x10,
  DARK: 0x20,
  DIVINE: 0x40,
};
// Card type name -> EDOPro TYPE_* bit combination (e.g. Effect Monster = TYPE_MONSTER 0x1 + TYPE_EFFECT 0x20; Fusion adds 0x40, Ritual 0x80, Token 0x4000 + Normal 0x10).
const MONSTER_TYPES = {
  Token: 0x4011,
  "Normal Monster": 0x11,
  "Effect Monster": 0x21,
  "Flip Effect Monster": 0x200021,
  "Fusion Monster": 0x41,
  "Ritual Monster": 0x81,
  "Ritual Effect Monster": 0xa1,
  "Spirit Monster": 0x221,
  "Toon Monster": 0x400021,
  "Union Effect Monster": 0x421,
  "Gemini Monster": 0x821,
  // Synchro 0x2000 (+ Tuner 0x1000), Xyz 0x800000, as the game's loader reads them (mod-merge.js MONSTER_TYPES).
  "Synchro Monster": 0x2021,
  "Synchro Tuner Monster": 0x3021,
  "Xyz Monster": 0x800021,
  "Pendulum Normal Monster": 0x1000011,
  "Pendulum Effect Monster": 0x1000021,
  "Link Monster": 0x4000021,
};
// Spell sub-type -> TYPE_* bit added to TYPE_SPELL (0x2): Quick-Play 0x10000, Continuous 0x20000, Equip 0x40000, Field 0x80000, Ritual 0x80.
const SPELL_KINDS = {
  Normal: 0,
  "Quick-Play": 0x10000,
  Continuous: 0x20000,
  Equip: 0x40000,
  Field: 0x80000,
  Ritual: 0x80,
};
// Trap sub-type -> bit added to TYPE_TRAP (0x4): Continuous 0x20000, Counter 0x100000.
const TRAP_KINDS = { Normal: 0, Continuous: 0x20000, Counter: 0x100000 };
// Reverse lookup: the key of a table (RACES...) whose value equals `bits`.
const nameOf = (table, bits) =>
  Object.keys(table).find((key) => table[key] === bits) || "";
// IDs in this range (201,000,000 - 299,999,999) are cards the Maker makes for the mod itself; anything lower is a real card.
const OWN_FIRST = 201000000,
  OWN_LAST = 299999999;
const isOwn = (id) => Number(id) >= OWN_FIRST && Number(id) <= OWN_LAST;

// ---- EDOPro's database ---------------------------------------------------------------------------------------------------
// Cached promise of EDOPro's card list, loaded once from data/edopro-cards.json.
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
const TYPE_TUNER = 0x1000;
const TYPE_SYNCHRO = 0x2000;
const TYPE_FLIP = 0x200000;
const TYPE_TOON = 0x400000;
const TYPE_XYZ = 0x800000;
// An unknown monster type is written as an Effect Monster (TYPE_MONSTER 0x1 + TYPE_EFFECT 0x20).
const DEFAULT_MONSTER_TYPE = 0x21;
// The .cdb setcode column packs up to four 16-bit set codes.
const SETCODE_MASK = 0xffff;
const SETCODE_BITS = 16;
// The .cdb "ot" column: 3 = OCG and TCG.
const OT_OCG_AND_TCG = 3;
let edoproList = null;
// Map id -> card from data/edopro-cards.json. Each row is an array [id, name, desc, type, race, attribute, level, atk, def, setcodes, alias, ot, category, strings, script?], read here by position (the file is written by tools/export_mod_maker_data.py). `script` is true when EDOPro has a Lua script for it.
export async function edoproCards() {
  if (!edoproList)
    edoproList = fetch("data/edopro-cards.json")
      .then((response) => {
        if (!response.ok)
          throw Error("EDOPro's card list could not be loaded.");
        return response.json();
      })
      .then(
        (rows) =>
          new Map(
            rows.map((row) => [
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
                script: row[14] !== 0,
                // Tokens: rows of their own (kept out of searches and name lookups), and the ones a card's script makes.
                token: !!(row[3] & 0x4000),
                tokens: row[15] || [],
              },
            ]),
          ),
      )
      .catch((error) => {
        edoproList = null;
        throw error;
      });
  return edoproList;
}
// Readable type name from EDOPro's type bits (checks run in this order, so Toon beats Flip and Spirit beats Effect).
function typeName(bits) {
  if (bits & 0x4000) return "Token";
  if (bits & TYPE_SPELL) return "Spell Card";
  if (bits & TYPE_TRAP) return "Trap Card";
  if (bits & TYPE_FUSION) return "Fusion Monster";
  if (bits & TYPE_RITUAL)
    return bits & TYPE_EFFECT ? "Ritual Effect Monster" : "Ritual Monster";
  if (bits & TYPE_SYNCHRO)
    return bits & TYPE_TUNER ? "Synchro Tuner Monster" : "Synchro Monster";
  if (bits & TYPE_XYZ) return "Xyz Monster";
  if (bits & TYPE_LINK) return "Link Monster";
  if (bits & TYPE_PENDULUM)
    return bits & TYPE_EFFECT
      ? "Pendulum Effect Monster"
      : "Pendulum Normal Monster";
  if (bits & TYPE_SPIRIT) return "Spirit Monster";
  if (bits & TYPE_TOON) return "Toon Monster";
  if (bits & TYPE_UNION) return "Union Effect Monster";
  if (bits & TYPE_GEMINI) return "Gemini Monster";
  if (bits & TYPE_FLIP) return "Flip Effect Monster";
  if (bits & TYPE_EFFECT) return "Effect Monster";
  return "Normal Monster";
}
// Sub-type (Quick-Play, Continuous, ...) of a Spell or Trap from its type bits; 'Normal' when none.
function kindName(bits) {
  const table = bits & TYPE_SPELL ? SPELL_KINDS : TRAP_KINDS;
  return (
    Object.keys(table).find((key) => table[key] && bits & table[key]) ||
    "Normal"
  );
}
// The mod card (cards/cards.json add[] shape) for an EDOPro row: readable fields the game shows plus `data` with the raw engine numbers (type, race as text, attribute, setcodes, alias; Pendulum Scales and Link Arrows: card-kinds.js).
export function edoproCard(row) {
  const type = typeName(row.type),
    monster = !(row.type & TYPE_SPELL_OR_TRAP),
    numbers = kindNumbers(row);
  return {
    id: row.id,
    name: row.name,
    type,
    race: monster ? nameOf(RACES, row.race) : kindName(row.type),
    attribute: monster ? nameOf(ATTRIBUTES, row.attribute) : "",
    level: monster ? numbers.level : 0,
    atk: monster ? row.atk : 0,
    defense: monster ? numbers.defense : 0,
    desc: row.desc,
    ...(row.strings?.length ? { strings: row.strings } : {}),
    data: {
      type: row.type,
      race: String(row.race),
      attribute: row.attribute,
      setcodes: row.setcodes || [],
      ...(row.alias ? { alias: row.alias } : {}),
      ...(monster ? numbers.data : trapMonsterNumbers(row)),
    },
  };
}
// A Trap that becomes a monster (Embodiment of Apophis) keeps its monster numbers for the duel engine, as the game's own
// cards do; without them it was Summoned with 0 ATK/DEF (Farn Magi on Discord, 2027-01-01).
function trapMonsterNumbers(row) {
  return row.race
    ? { level: row.level, attack: row.atk, defense: row.def }
    : {};
}

// Real cards in the mod that have no archetypes get their official set codes (Makiki Maki on Discord, Dec 26): those of
// JSON lists that leave them out, and cards added before the Maker kept them. Returns how many cards changed.
export function giveOfficialArchetypes(cards, edoMap) {
  let given = 0;
  for (const card of cards) {
    const row = edoMap.get(Number(card.id));
    if (!row?.setcodes?.length || card.data?.setcodes?.length) continue;
    card.data = {
      type: row.type,
      ...(row.alias ? { alias: row.alias } : {}),
      ...card.data,
      setcodes: [...row.setcodes],
    };
    given++;
  }
  return given;
}
// The same for the open mod, in the background; EDOPro's list is loaded only when a card may need it.
export async function fillArchetypesSoon(rerender) {
  const cards = (project.files["cards/cards.json"]?.add || []).filter(
    (card) => isRealCard(card.id) && !card.data?.setcodes?.length,
  );
  if (!cards.length) return;
  const edoMap = await edoproCards().catch(() => null),
    given = edoMap ? giveOfficialArchetypes(cards, edoMap) : 0;
  if (!given) return;
  saveSoon();
  toast(
    `${given} real card${given === 1 ? " has its" : "s have their"} official archetypes now.`,
    { level: "ok" },
  );
  rerender();
}

// ---- Pictures (YGOPRODeck, EDOPro) and scripts (EDOPro) --------------------------------------------------------------------------
const PICS = (id) => `https://pics.projectignis.org:2096/pics/${id}.jpg`;
// Folders of Project Ignis's CardScripts repository searched in order for a card's script.
const SCRIPT_DIRS = [
  "official",
  "pre-errata",
  "unofficial",
  "pre-release",
  "goat",
];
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
const SCRIPT = (dir, id) =>
  `https://raw.githubusercontent.com/ProjectIgnis/CardScripts/master/${dir}/c${id}.lua`;
// Pictures come from the Maker site's own copies of YGOPRODeck's (card-pic/, tools/mod_card_pictures.py: already at the
// game's card size; YGOPRODeck's server sends no CORS header). EDOPro's pictures are only 177x254 and looked blurry scaled up to the game's 288x420
// (user, Dec 13), so they are the fallback: a card the site lacks, or no connection to it. A copy of the Maker
// run from elsewhere (a local folder) asks the hosted site.
const HOSTED_PICTURES = "https://mod-maker.ygo-rogue.pages.dev/card-pic/";
const sitePicture = (id) =>
  (/(^|\.)mod-maker\.ygo-rogue\.pages\.dev$/.test(location.hostname)
    ? "/card-pic/"
    : HOSTED_PICTURES) + `${id}.jpg`;
// The picture as an image the canvas can draw, or null.
async function loadPicture(url) {
  const r = await fetch(url).catch(() => null);
  if (!r?.ok || !/^image\//.test(r.headers.get("content-type") || ""))
    return null;
  return createImageBitmap(await r.blob()).catch(() => null);
}
// fetched: 'full' for YGOPRODeck's picture; true for EDOPro's small one (also what older Maker versions stored), which
// the Maker tries to swap for the full one later. A card that already has EDOPro's picture keeps it when the full one
// still cannot be had (returns false: nothing changed).
// as: the mod card it is for (a real card imported under an ID of the mod's own).
async function fetchPicture(id, as = id) {
  let bitmap = await loadPicture(sitePicture(id)),
    fetched = "full";
  if (!bitmap) {
    if (project.assets[`cards/art/${as}.jpg`]?.fetched === true) return false;
    bitmap = await loadPicture(PICS(id));
    fetched = true;
    if (!bitmap) throw Error(`picture ${id}: not found`);
  }
  const canvas = document.createElement("canvas");
  canvas.width = ART_WIDTH;
  canvas.height = ART_HEIGHT;
  const context = canvas.getContext("2d");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, ART_WIDTH, ART_HEIGHT);
  bitmap.close?.();
  const blob = await new Promise((done) =>
    canvas.toBlob(done, "image/jpeg", ART_JPEG_QUALITY),
  );
  // Not "made": the Maker keeps it instead of drawing the card (card-studio.js storeCardImage).
  // addAsset also forgets the preview of the picture drawn before.
  await addAsset(`cards/art/${as}.jpg`, blob);
  project.assets[`cards/art/${as}.jpg`].fetched = fetched;
  removeAsset(`cards/art/${as}.png`);
  return true;
}
// A card's real picture (a card typed in by hand with a real ID, or one whose picture could not be fetched before).
export const fetchCardPicture = (id) => fetchPicture(id);
// A fetched picture that is only EDOPro's small one (the full one is worth another try).
export const smallPicture = (id) =>
  project.assets[`cards/art/${id}.jpg`]?.fetched === true;
// Pictures of a card for a canvas (sent with CORS): the full-size one first, then EDOPro's.
export const pictureURLs = (id) => [sitePicture(id), PICS(id)];
// EDOPro's picture of a card (sent with CORS, so a canvas can draw it: the preview of a changed game card).
export const edoproPictureURL = (id) => PICS(id);
// A real card's ID: below the mods' own range (191,000,000 and up).
export const isRealCard = (id) =>
  Number(id) > 0 && Number(id) < RANDOMIZED_FIRST_ID;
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
const hasEffect = (row) =>
  !!(row.type & TYPE_SPELL_OR_TRAP) || !!(row.type & TYPE_EFFECT);
// Pictures for EDOPro cards in the mod that have none fetched yet (or only EDOPro's small one), and scripts the game does not ship. Six at a time.
export async function fetchEdoproFiles(ids, edoMap, progress = () => {}) {
  const jobs = [];
  let pics = 0,
    scripts = 0;
  const failed = [];
  for (const id of ids) {
    const row = edoMap.get(id);
    if (!row) continue;
    const art = project.assets[`cards/art/${id}.jpg`];
    if (
      (!art?.fetched || art.fetched === true) &&
      !project.assets[`cards/art-source/${id}.jpg`] &&
      !project.assets[`cards/art-source/${id}.png`]
    )
      jobs.push(() =>
        fetchPicture(id).then((got) => {
          if (got) pics++;
        }),
      );
    if (
      !row.script &&
      hasEffect(row) &&
      !project.text[`cards/scripts/c${id}.lua`]
    )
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

// The tokens the given EDOPro cards' effects make (edopro-cards.json; tools/export_mod_maker_data.py edopro_token_ids)
// join the mod as Token cards with their official ID, so the duel shows them with their name, stats and picture (user,
// Dec 13: "make sure that if a card were to summon tokens with its effect (when imported) the tokens are automatically
// imported as well"). The game's own tokens are not in the list: every duel already has them. Returns the IDs added.
export function addTokens(data, ids, edoMap) {
  const have = new Set((data.add || []).map((c) => Number(c.id))),
    out = [];
  for (const id of ids)
    for (const t of edoMap.get(Number(id))?.tokens || []) {
      const row = edoMap.get(t);
      if (!row || have.has(t)) continue;
      data.add.push(edoproCard(row));
      have.add(t);
      out.push(t);
    }
  return out;
}
const tokensText = (ids = [], edoMap) => {
  if (!ids.length) return "";
  const names = edoMap
    ? [...new Set(ids.map((id) => edoMap.get(id)?.name).filter(Boolean))]
    : [];
  return `Also added ${ids.length} token${ids.length === 1 ? "" : "s"} their effects make${names.length ? ` (${names.slice(0, 4).join(", ")}${names.length > 4 ? "…" : ""})` : ""}.`;
};

// ---- Add cards ------------------------------------------------------------------------------------------------------------
// One line per card: a name, an ID, "3x Name", "Name [id]" or a .ydk line. Returns what each line is.
// Returns {found: Map(card id -> 'mod' | 'game' | 'edopro'), missing: [lines that match no card], edoMap, gameById}. Alternate-art ids are mapped to the main card's id.
async function resolve(text) {
  const edoMap = await edoproCards(),
    mods = new Map(
      (file("cards/cards.json").add || []).map((card) => [
        Number(card.id),
        card,
      ]),
    );
  const gameById = new Map(
      game.cards.map((gameCard) => [gameCard[0], gameCard]),
    ),
    lower = (name) => String(name).trim().toLowerCase();
  const gameByName = new Map(
      game.cards.map((gameCard) => [lower(gameCard[1]), gameCard[0]]),
    ),
    edoByName = new Map(
      [...edoMap.values()]
        .filter((c) => !c.token)
        .map((row) => [lower(row.name), row.id]),
    );
  const found = new Map(),
    missing = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[#!]/.test(line) || /^(main|extra|side)\b/i.test(line))
      continue;
    const match = /^(?:\d+\s*x?\s+)?(.+?)(?:\s*\[(\d+)\])?$/i.exec(line);
    if (!match) continue;
    let id = match[2]
      ? Number(match[2])
      : /^\d+$/.test(match[1])
        ? Number(match[1])
        : null;
    if (id == null)
      id =
        gameByName.get(lower(match[1])) ??
        edoByName.get(lower(match[1])) ??
        [...mods.values()].find((card) => lower(card.name) === lower(match[1]))
          ?.id ??
        null;
    if (
      id == null ||
      !(gameById.has(id) || edoMap.has(id) || mods.has(Number(id)))
    ) {
      missing.push(match[1]);
      continue;
    }
    // An EDOPro card listed by an alternate-art ID is the same card: the game and EDOPro keep it under its main ID.
    const row = edoMap.get(id);
    if (row?.alias && (edoMap.has(row.alias) || gameById.has(row.alias)))
      id = row.alias;
    found.set(
      id,
      mods.has(Number(id)) ? "mod" : gameById.has(id) ? "game" : "edopro",
    );
  }
  return { found, missing, edoMap, gameById };
}
// [value, label] for the "Put in pack" dropdown: this mod's packs, then the game's.
function packChoices() {
  return [
    ["", "No pack"],
    ...(file("packs.json").add || [])
      .filter((pack) => pack.id)
      .map((pack) => [pack.id, `${pack.name || pack.id} (this mod)`]),
    ...game.packs.map((pack) => [pack.id, `${pack.name} (${pack.id})`]),
  ];
}
// Puts cards in a pack: a mod pack's list, a game pack's "+" list, or (a new card) the card's own "packs".
function putInPack(packId, rarity, ids) {
  const rare = rarity !== "Common",
    mine = (file("packs.json").add || []).find((pack) => pack.id === packId);
  const adds = new Map(
    (file("cards/cards.json").add || []).map((card) => [Number(card.id), card]),
  );
  for (const id of ids) {
    const card = adds.get(Number(id));
    if (card) {
      card.packs = [
        ...(card.packs || []).filter(
          (entry) => (entry.pack || entry) !== packId,
        ),
        { pack: packId, rarity },
      ];
      continue;
    }
    if (mine) {
      const zone = rare ? "rare" : "common";
      mine[zone] = [...new Set([...(mine[zone] || []), Number(id)])];
      continue;
    }
    const change = ((file("packs.json").change ??= {})[packId] ??= {}),
      zone = rare ? "rare" : "common";
    const plus = new Set(change[zone]?.["+"] || []);
    plus.add(Number(id));
    change[zone] = { ...(change[zone] || {}), "+": [...plus] };
  }
}
// The "Add cards" window of the Cards page (see the header): typed or pasted cards are looked up in the game, the mod
// and EDOPro's list.
export async function openAddCards(rerender, changed) {
  let edoMap;
  try {
    edoMap = await edoproCards();
  } catch (error) {
    toast(error.message, { level: "error" });
    return;
  }
  const text = el("textarea", {
    rows: 9,
    placeholder:
      'One card per line: a name, an ID, "3x Name", "Name [id]", or paste a .ydk / deck list.\n\nCards the game does not have yet come from EDOPro\'s database.',
    "aria-label": "Cards to add",
    spellcheck: "false",
  });
  const search = el("input", {
    type: "search",
    placeholder: `Search EDOPro's ${[...edoMap.values()].filter((row) => !row.alias && !row.token).length.toLocaleString("en")} cards the game does not have…`,
    "aria-label": "Search EDOPro cards",
  });
  const hits = el("div", { class: "edo-hits" });
  search.oninput = () => {
    const query = search.value.trim().toLowerCase();
    hits.replaceChildren();
    if (query.length < 2) return;
    const list = [...edoMap.values()]
      .filter(
        (row) =>
          !row.token &&
          !(row.alias && edoMap.has(row.alias)) &&
          (row.name.toLowerCase().includes(query) || String(row.id) === query),
      )
      .slice(0, MAX_SEARCH_HITS);
    hits.append(
      ...list.map((row) =>
        el(
          "button",
          {
            type: "button",
            class: "chip",
            title: row.desc,
            onclick: () => {
              text.value =
                (text.value.trim() ? text.value.trim() + "\n" : "") +
                `${row.name} [${row.id}]`;
            },
          },
          el("span", {
            text: `${row.name} · ${typeName(row.type).replace(" Card", "").replace(" Monster", "")}`,
          }),
        ),
      ),
      list.length
        ? ""
        : el("small", { class: "muted", text: "Nothing found." }),
    );
  };
  const ydk = el("input", {
    type: "file",
    accept: ".ydk,.txt,text/plain",
    hidden: true,
    multiple: true,
    onchange: async () => {
      for (const file of ydk.files)
        text.value =
          (text.value.trim() ? text.value.trim() + "\n" : "") +
          (await file.text()).trim();
      ydk.value = "";
    },
  });
  // Packs to put the cards in, one row each with its own rarity (user, 2026-12-13: "make it possible to add a card to
  // multiple packs at once when importing it").
  const packRows = el("div", { class: "stack pack-rows" }),
    packList = [];
  const addPackRow = () => {
    const pack = el(
      "select",
      { "aria-label": "Pack" },
      ...packChoices().map(([value, label]) =>
        el("option", { value: value, text: label }),
      ),
    );
    const rarity = el(
      "select",
      { "aria-label": "Rarity" },
      ...["Common", "Rare", "Super Rare", "Ultra Rare", "Secret Rare"].map(
        (name) => el("option", { value: name, text: name }),
      ),
    );
    const entry = { pack, rarity },
      row = el(
        "div",
        { class: "row wrap pack-row" },
        el("label", { text: packList.length ? "And in" : "Also put them in" }),
        pack,
        rarity,
      );
    if (packList.length)
      row.append(
        el(
          "button",
          {
            type: "button",
            class: "icon-button danger",
            title: "Remove this pack",
            "aria-label": "Remove this pack",
            onclick: () => {
              packList.splice(packList.indexOf(entry), 1);
              row.remove();
            },
          },
          icon("trash"),
        ),
      );
    packList.push(entry);
    packRows.append(row);
  };
  addPackRow();
  // A folder for the cards (user, Dec 15: "select 'add to folder' or 'new folder' when importing cards from edopro, even
  // if multiple are added at once"): every card of this import, and the tokens they bring, goes in it.
  const cardsFile = file("cards/cards.json");
  const folders = [
    ...new Set(
      [
        ...(cardsFile.add || []).map(folderOf),
        ...(cardsFile._folders || [])
          .filter((n) => typeof n === "string")
          .map((n) => n.trim()),
      ].filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const NEW = "\u0000new";
  const folderPick = el(
    "select",
    { "aria-label": "Folder" },
    el("option", { value: "", text: "No folder" }),
    ...folders.map((n) => el("option", { value: n, text: n })),
    el("option", { value: NEW, text: "New folder…" }),
  );
  const folderName = el("input", {
    type: "text",
    placeholder: "New folder name",
    "aria-label": "New folder name",
    hidden: true,
  });
  folderPick.onchange = () => {
    folderName.hidden = folderPick.value !== NEW;
    if (!folderName.hidden) folderName.focus();
  };
  const chosenFolder = () => {
    if (folderPick.value !== NEW) return folderPick.value;
    const v = folderName.value.trim();
    return folders.find((n) => n.toLowerCase() === v.toLowerCase()) || v;
  };
  const body = el(
    "div",
    { class: "stack" },
    el("p", {
      class: "hint",
      text: "Paste card IDs, names or a .ydk. Cards the game does not have come from EDOPro with their official ID, picture and script. Cards already in the game can go straight into a pack.",
    }),
    search,
    hits,
    text,
    el(
      "div",
      { class: "row wrap" },
      el(
        "button",
        { type: "button", onclick: () => ydk.click() },
        icon("open"),
        el("span", { text: "Open a .ydk or deck list file…" }),
      ),
      ydk,
    ),
    packRows,
    el(
      "div",
      { class: "row wrap" },
      el(
        "button",
        { type: "button", onclick: addPackRow },
        icon("plus"),
        el("span", { text: "Add another pack" }),
      ),
    ),
    el(
      "div",
      { class: "row wrap folder-row" },
      el("label", { text: "Folder" }),
      folderPick,
      folderName,
    ),
  );
  const go = await ask({
    title: "Add cards",
    icon: "card",
    text: body,
    buttons: [
      { label: "Add the cards", value: true, kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  if (!go) return;
  const { found, missing } = await resolve(text.value);
  if (!found.size) {
    toast(
      missing.length
        ? `No cards found: ${missing.slice(0, SHOWN_MISSING).join(", ")}.`
        : "No cards listed.",
      { level: "error" },
    );
    return;
  }
  const data = file("cards/cards.json");
  data.add ??= [];
  const fresh = [...found]
    .filter(([, where]) => where === "edopro")
    .map(([id]) => edoproCard(edoMap.get(id)));
  data.add.push(...fresh);
  const added = fresh.length;
  // The tokens their effects make come too (cards added before this also get theirs when pasted again).
  const tokens = addTokens(data, [...found.keys()], edoMap);
  // A pack picked twice takes the rarity of its last row.
  const packs = [
    ...new Map(
      packList
        .filter((x) => x.pack.value)
        .map((x) => [x.pack.value, x.rarity.value]),
    ),
  ];
  for (const [pack, rarity] of packs)
    putInPack(pack, rarity, [...found.keys()]);
  // The folder: the mod's cards of this import (new ones, the mod's own listed again, their tokens). Game cards have no row.
  const folder = chosenFolder();
  let filed = 0;
  if (folder) {
    const ids = new Set([...found.keys(), ...tokens].map(Number));
    for (const c of data.add)
      if (ids.has(Number(c.id))) {
        c.folder = folder;
        filed++;
      }
    // A folder made empty with "New folder" now holds cards: it leaves the empty-folder list.
    if (filed && data._folders) {
      data._folders = data._folders.filter((n) => n !== folder);
      if (!data._folders.length) delete data._folders;
    }
  }
  changed();
  rerender();
  // Also EDOPro cards added before whose picture was drawn (or whose fetch failed): pasting them again fetches it.
  const edoIds = [...found.keys(), ...tokens].filter((id) => edoMap.has(id));
  const got = await fetchEdoproFiles(edoIds, edoMap, (done, total) => {
    if (done === 0 && total > FETCH_TOAST_ABOVE)
      toast(`Fetching ${total} pictures and scripts from EDOPro…`, {
        seconds: Math.min(20, 2 + total / 8),
      });
  });
  await storeAllCardImages();
  changed();
  rerender();
  const inGame = [...found.values()].filter(
    (where) => where !== "edopro",
  ).length;
  toast(
    [
      added ? `Added ${added} card${added === 1 ? "" : "s"} from EDOPro.` : "",
      tokensText(tokens, edoMap),
      got.pics || got.scripts
        ? `Fetched ${got.pics} picture${got.pics === 1 ? "" : "s"}${got.scripts ? ` and ${got.scripts} script${got.scripts === 1 ? "" : "s"}` : ""}.`
        : "",
      got.failed.length
        ? `${got.failed.length} could not be fetched (the Maker drew those cards; paste them again to retry).`
        : "",
      inGame
        ? `${inGame} already in the game or this mod${packs.length ? `, put in the pack${packs.length === 1 ? "" : "s"}` : ""}.`
        : "",
      filed ? `${filed} in the folder "${folder}".` : "",
      kindNote(fresh),
      missing.length
        ? `Not found: ${missing.slice(0, SHOWN_MISSING).join(", ")}${missing.length > SHOWN_MISSING ? "…" : ""}.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    {
      level: missing.length || got.failed.length ? "warning" : "ok",
      seconds: missing.length || got.failed.length ? 10 : 6,
    },
  );
  if (got.failed.length) console.warn("EDOPro fetch failures", got.failed);
}

// ---- Decks from .ydk files ---------------------------------------------------------------------------------------------
// User, 2026-12-10: "also allow for bulk importing decks with ydk files". Many .ydk (or card list) files at once, for the
// deck builder (opponent decks) and the Starter decks page. Alternate-art IDs read as the card itself; EDOPro cards the
// game lacks are added to the mod like the Add cards window does (picture, and script when the game has none).
export function pickFiles(accept = ".ydk,.txt,text/plain") {
  return new Promise((resolve) => {
    const input = el("input", {
      type: "file",
      accept,
      multiple: true,
      hidden: true,
    });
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
// missing, note} (note: what to know about the added kinds, card-kinds.js).
export async function readDeckFiles(files) {
  let edoMap = new Map();
  try {
    edoMap = await edoproCards();
  } catch (error) {
    toast(error.message + " Only the game's and the mod's cards are read.", {
      level: "warning",
    });
  }
  const gameIds = new Set(game.cards.map((gameCard) => gameCard[0])),
    lower = (name) => String(name).trim().toLowerCase();
  const mods = () =>
    new Map(
      (file("cards/cards.json").add || [])
        .filter((card) => card.id)
        .map((card) => [Number(card.id), card]),
    );
  const byName = new Map([
    ...[...edoMap.values()]
      .filter((row) => !row.alias)
      .map((row) => [lower(row.name), row.id]),
    ...game.cards.map((gameCard) => [lower(gameCard[1]), gameCard[0]]),
    ...[...mods().values()]
      .filter((card) => card.name)
      .map((card) => [lower(card.name), Number(card.id)]),
  ]);
  // An EDOPro alternate-art ID (alias) becomes the card's main ID when that one is known.
  const mainId = (id) => {
    const row = edoMap.get(id);
    return row?.alias && (edoMap.has(row.alias) || gameIds.has(row.alias))
      ? row.alias
      : id;
  };
  const decks = [],
    toAdd = new Set(),
    unknown = new Set(),
    have = mods();
  for (const file of files) {
    const { deck, missing } = readDeckText(await file.text(), byName),
      fix = (list) => (list || []).map(Number).filter(Boolean).map(mainId);
    const parsed = {
      file: file.name,
      name: file.name.replace(/\.(ydk|txt)$/i, ""),
      main: fix(deck.main),
      extra: fix(deck.extra),
      side: fix(deck.side),
      missing: [...missing],
    };
    for (const id of [...parsed.main, ...parsed.extra, ...parsed.side])
      if (!gameIds.has(id) && !have.has(id))
        (edoMap.has(id) ? toAdd : unknown).add(id);
    // A card neither the game, the mod nor EDOPro has would only be an empty slot: left out, and named.
    for (const section of ["main", "extra", "side"])
      parsed[section] = parsed[section].filter((id) => !unknown.has(id));
    decks.push(parsed);
  }
  const data = file("cards/cards.json");
  data.add ??= [];
  const fresh = [...toAdd]
    .filter((id) => !have.has(id))
    .map((id) => edoproCard(edoMap.get(id)));
  data.add.push(...fresh);
  const tokens = addTokens(data, [...toAdd], edoMap);
  let got = { pics: 0, scripts: 0, failed: [] };
  if (toAdd.size) {
    got = await fetchEdoproFiles(
      [...toAdd, ...tokens],
      edoMap,
      (done, total) => {
        if (done === 0 && total > FETCH_TOAST_ABOVE)
          toast(`Fetching ${total} pictures and scripts from EDOPro…`, {
            seconds: Math.min(20, 2 + total / 8),
          });
      },
    );
    await storeAllCardImages();
  }
  saveSoon();
  return {
    decks,
    added: fresh.length,
    tokens,
    got,
    unknown: [...unknown],
    missing: [...new Set(decks.flatMap((parsed) => parsed.missing))],
    note: kindNote(fresh),
  };
}
// One toast line summing up readDeckFiles' result (`what` names the decks: 'deck', 'starter deck').
export function deckImportText(
  { decks, added, tokens = [], got, unknown, missing, note = "" },
  what = "deck",
) {
  return [
    `Imported ${decks.length} ${what}${decks.length === 1 ? "" : "s"}.`,
    added
      ? `Added ${added} card${added === 1 ? "" : "s"} from EDOPro${got.pics ? ` (${got.pics} picture${got.pics === 1 ? "" : "s"} fetched${got.scripts ? `, ${got.scripts} script${got.scripts === 1 ? "" : "s"}` : ""})` : ""}.`
      : "",
    tokensText(tokens),
    got.failed.length
      ? `${got.failed.length} could not be fetched (the Maker drew those cards).`
      : "",
    note,
    unknown.length
      ? `Left out, not in the game or EDOPro: ${unknown.slice(0, SHOWN_MISSING).join(", ")}${unknown.length > SHOWN_MISSING ? "…" : ""}.`
      : "",
    missing.length
      ? `Not found: ${missing.slice(0, SHOWN_MISSING).join(", ")}${missing.length > SHOWN_MISSING ? "…" : ""}.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

// ---- Packs from .ydk files ---------------------------------------------------------------------------------------------
// Easterling on Discord, Dec 12: cards can be added by ID, but a whole pack could not; the user approved "if you have a
// .ydk file you can add entire packs and such directly and make it auto-add cards that aren't in the game or mod yet".
// Each .ydk becomes a pack (or fills a pack picked here). Its cards that the game or the mod has are used as they are;
// EDOPro cards join the mod as the deck import adds them (readDeckFiles: picture, and script when the game has none).
// A .ydk has no rarities: by default its Main Deck is Common and its Extra and Side Deck cards Rare.
const RARE_PARTS = {
  split: ["extra", "side"],
  common: [],
  rare: ["main", "extra", "side"],
};
export function packIdFor(name, taken) {
  const base =
    "MOD-" +
    (String(name)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "PACK");
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}
// The packs' card lists from read decks: [{name, common: [ids], rare: [ids]}], each card once (Rare wins).
export function ydkPackLists(decks, mode = "split") {
  const rareParts = RARE_PARTS[mode] || RARE_PARTS.split;
  return decks.map((d) => {
    const rare = new Set(rareParts.flatMap((k) => d[k] || []));
    const common = [...new Set([...d.main, ...d.extra, ...d.side])].filter(
      (id) => !rare.has(id),
    );
    return { name: d.name, common, rare: [...rare] };
  });
}
export async function openYdkPacks(rerender, changed) {
  const picked = [];
  const chosen = el("small", { class: "muted", text: "No files picked." });
  const open = async () => {
    const files = await pickFiles();
    if (!files.length) return;
    picked.push(...files);
    chosen.textContent = `${picked.length} file${picked.length === 1 ? "" : "s"}: ${picked.map((f) => f.name).join(", ")}`;
  };
  const text = el("textarea", {
    rows: 6,
    placeholder:
      'Or paste one .ydk (or a card list like "3x Dark Magician") here.',
    "aria-label": ".ydk text",
    spellcheck: "false",
  });
  const name = el("input", {
    type: "text",
    placeholder: "Name of the pack from the pasted text",
    "aria-label": "Pack name",
  });
  const into = el(
    "select",
    { "aria-label": "Pack" },
    el("option", { value: "", text: "A new pack for each file" }),
    ...packChoices()
      .slice(1)
      .map(([v, t]) => el("option", { value: v, text: `Into ${t}` })),
  );
  const mode = el(
    "select",
    { "aria-label": "Rarities" },
    ...[
      ["split", "Main Deck cards Common, Extra and Side Deck cards Rare"],
      ["common", "Every card Common"],
      ["rare", "Every card Rare"],
    ].map(([v, t]) => el("option", { value: v, text: t })),
  );
  const body = el(
    "div",
    { class: "stack" },
    el("p", {
      class: "hint",
      text: "Each .ydk becomes a pack of its cards. Cards the game or this mod has are used as they are; cards only EDOPro has are added to the mod with their official picture and script. Tip: put a pack's rare cards under !side.",
    }),
    el(
      "div",
      { class: "row wrap" },
      el(
        "button",
        { type: "button", onclick: open },
        icon("open"),
        el("span", { text: "Open .ydk files (many at once)…" }),
      ),
    ),
    chosen,
    text,
    name,
    el(
      "div",
      { class: "row wrap" },
      el("label", { text: "Put the cards in" }),
      into,
    ),
    el("div", { class: "row wrap" }, el("label", { text: "Rarities" }), mode),
  );
  const go = await ask({
    title: "Make packs from .ydk files",
    icon: "pack",
    text: body,
    buttons: [
      { label: "Make the packs", value: true, kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  if (!go) return;
  const files = [...picked];
  if (text.value.trim()) {
    const t = text.value;
    files.push({
      name: (name.value.trim() || "Pasted pack") + ".ydk",
      text: async () => t,
    });
  }
  if (!files.length) {
    toast("Open a .ydk file or paste one first.", { level: "error" });
    return;
  }
  const before = new Set(
    (file("cards/cards.json").add || []).map((c) => Number(c.id)),
  );
  const r = await readDeckFiles(files);
  const packs = file("packs.json");
  packs.add ??= [];
  const taken = new Set([
      ...game.packs.map((p) => p.id),
      ...packs.add.map((p) => p.id),
    ]),
    made = [];
  for (const l of ydkPackLists(r.decks, mode.value)) {
    if (!l.common.length && !l.rare.length) continue;
    let id = into.value,
      label = packChoices().find(([v]) => v === id)?.[1];
    if (!id) {
      id = packIdFor(l.name, taken);
      taken.add(id);
      packs.add.push({ name: l.name, id });
      label = `${l.name} (${id})`;
    }
    putInPack(id, "Common", l.common);
    putInPack(id, "Rare", l.rare);
    made.push({
      label,
      cards: l.common.length + l.rare.length,
      common: l.common.length,
      rare: l.rare.length,
      isNew: !into.value,
    });
  }
  changed();
  rerender();
  const names = new Map([
    ...game.cards.map((c) => [c[0], c[1]]),
    ...(file("cards/cards.json").add || []).map((c) => [Number(c.id), c.name]),
  ]);
  const added = (file("cards/cards.json").add || [])
    .filter((c) => !before.has(Number(c.id)))
    .map((c) => c.name || String(c.id));
  const notFound = [...r.unknown.map((id) => `ID ${id}`), ...r.missing];
  const few = made.filter((m) => m.isNew && m.cards < 9);
  const list = (items, max = 40) =>
    el("p", {
      class: "muted",
      text:
        items.slice(0, max).join(", ") +
        (items.length > max ? `, and ${items.length - max} more` : "") +
        ".",
    });
  const summary = el(
    "div",
    { class: "stack" },
    made.length
      ? el(
          "div",
          {},
          el("strong", {
            text: `${made.some((m) => m.isNew) ? "Made" : "Filled"} ${made.length} pack${made.length === 1 ? "" : "s"}`,
          }),
          el(
            "ul",
            {},
            ...made.map((m) =>
              el("li", {
                text: `${m.label}: ${m.cards} card${m.cards === 1 ? "" : "s"} (${m.common} Common, ${m.rare} Rare)`,
              }),
            ),
          ),
        )
      : el("p", { text: "No pack was made: no card in the files was found." }),
    added.length
      ? el(
          "div",
          {},
          el("strong", {
            text: `Added to the mod from EDOPro (${added.length})`,
          }),
          list(added),
        )
      : el("p", {
          class: "muted",
          text: "Every card was already in the game or this mod.",
        }),
    r.got.failed.length
      ? el("p", {
          class: "hint",
          text: `${r.got.failed.length} picture${r.got.failed.length === 1 ? "" : "s"} or script${r.got.failed.length === 1 ? "" : "s"} could not be fetched: the Maker drew those cards. Use the files again to retry.`,
        })
      : "",
    notFound.length
      ? el(
          "div",
          {},
          el("strong", { text: `Not found, left out (${notFound.length})` }),
          list(notFound),
          el("small", {
            class: "hint",
            text: "Not in the game, this mod or EDOPro's card list.",
          }),
        )
      : "",
    r.note ? el("p", { class: "hint", text: r.note }) : "",
    few.length
      ? el("p", {
          class: "hint",
          text: `${few.map((m) => m.label).join(", ")}: fewer than 9 different cards, so ${few.length === 1 ? "it" : "they"} cannot open in the shop yet. Add some on the pack's page.`,
        })
      : "",
    made.some((m) => m.isNew)
      ? el("small", {
          class: "hint",
          text: "Give each new pack a picture on its page below. Change single cards' rarities there too.",
        })
      : "",
  );
  await ask({
    title: "Packs from .ydk files",
    icon: "pack",
    text: summary,
    buttons: [{ label: "OK", value: true, kind: "primary" }],
  });
}

// ---- Export for EDOPro ----------------------------------------------------------------------------------------------------
// randomizer._lua: Lua table text, keys in order, UTF-8 strings as JSON.
const lua = (value) =>
  typeof value === "boolean"
    ? String(value)
    : typeof value === "number"
      ? String(value)
      : typeof value === "string"
        ? JSON.stringify(value)
        : Array.isArray(value)
          ? "{" + value.map(lua).join(",") + "}"
          : "{" +
            Object.entries(value)
              .map(([key, child]) => `${key}=${lua(child)}`)
              .join(",") +
            "}";
// The same table over several lines, for a script players read and change (card-studio.js "Edit as Lua"): a table
// of plain values stays on one line ({k = "draw", n = 2}), a table holding tables gets one line per entry.
const luaSpaced = (value) =>
  value !== null && typeof value === "object"
    ? Array.isArray(value)
      ? "{" + value.map(luaSpaced).join(", ") + "}"
      : "{" +
        Object.entries(value)
          .map(([key, child]) => `${key} = ${luaSpaced(child)}`)
          .join(", ") +
        "}"
    : lua(value);
// True for a value that holds no table (it goes on one line).
const flat = (value) =>
  value === null ||
  typeof value !== "object" ||
  Object.values(value).every(
    (child) => child === null || typeof child !== "object",
  );
function luaReadable(value, pad = "") {
  if (flat(value)) return luaSpaced(value);
  const inner = pad + "    ",
    items = Array.isArray(value)
      ? value.map((child) => inner + luaReadable(child, inner))
      : Object.entries(value).map(
          ([key, child]) => `${inner}${key} = ${luaReadable(child, inner)}`,
        );
  return "{\n" + items.join(",\n") + "\n" + pad + "}";
}
// The five effect block groups (same as blocks-editor.js CATS keys).
const CATS = ["conds", "costs", "acts", "limits", "others"];
setModBlockHelpers({ races: RACES, attributes: ATTRIBUTES });
// Loaded by a script whose blocks need the second library (mod_blocks.LOAD_LUA).
const LOAD_MOD_BLOCKS = `if not Randomizer.mod_blocks then Duel.LoadScript("mod-blocks.lua") end\n`;
// EDOPro reads the words of a choice from the card's own strings (16 in a .cdb): string n of a card is id << 20 | n.
// The "or" block asks for string first_id + its number: 1 to 5 for an effect, 6 for "all of them" (mod-blocks.lua).
const CARD_STRINGS = 16;
const STRING_ID_STEP = 2 ** 20;
const STRINGS_PER_CHOICE = 6;
// Spell sub-type -> the game's randomizer slot name (s_*).
const SPELL_SLOTS = {
  Normal: "s_normal",
  "Quick-Play": "s_quick",
  Continuous: "s_cont",
  Equip: "s_equip",
  Field: "s_field",
  Ritual: "s_ritual",
};
// Trap sub-type -> slot name (t_*).
const TRAP_SLOTS = {
  Normal: "t_normal",
  Continuous: "t_cont",
  Counter: "t_counter",
};
// The randomizer slot of a card by type: s_* Spells, t_* Traps, m_fusion, m_ritual, else m_main.
const slotOf = (card) =>
  card.type === "Spell Card"
    ? SPELL_SLOTS[card.race] || "s_normal"
    : card.type === "Trap Card"
      ? TRAP_SLOTS[card.race] || "t_normal"
      : /Fusion/.test(card.type)
        ? "m_fusion"
        : /Ritual/.test(card.type)
          ? "m_ritual"
          : "m_main";
// mod_hooks.band_acts: a die with ranges and no actions of its own takes the ranges' actions.
function bandActs(effect) {
  const die = (effect.others || []).find(
    (block) => block?.k === "dice_branch" && block.bands,
  );
  if (!die || effect.acts?.length) return effect;
  const acts = [];
  for (const band of die.bands)
    for (const act of band.acts || [])
      if (!acts.some((known) => JSON.stringify(known) === JSON.stringify(act)))
        acts.push(act);
  return { ...effect, acts };
}
// The script the game writes for a card made from blocks (mod_hooks.build_block_cards, randomizer._deal_script).
// Cards the game builds from blocks (mod-merge.js blockCards): effect blocks, Fusion Materials, a Ritual Spell's monster,
// and Ritual Monsters (only properly Ritual Summoned ones can come back from the GY, as on real cards). A real card with
// no effect blocks keeps its official script, which already summons it (itch.io, Dec 11).
export const builtFromBlocks = (card) =>
  card.type !== "Token" &&
  (!!card.effects?.length ||
    (!isRealCard(card.id) &&
      ((/Fusion/.test(card.type || "") && !!card.materials?.length) ||
        (card.type === "Spell Card" &&
          card.race === "Ritual" &&
          !!card.ritual_for) ||
        (/Ritual/.test(card.type || "") && card.type !== "Spell Card"))));
// The frame the game gives a built card (mod_hooks.card_frame): a Fusion with materials gets its Fusion procedure.
// A Ritual Spell's Tribute total is its monster's Level (the mod's card or the game's).
const ritualLevel = (id) => {
  const modCard = (file("cards/cards.json").add || []).find(
    (card) => Number(card.id) === Number(id),
  );
  if (modCard) return Number(modCard.level) || 0;
  const gameCard = game.cards.find((row) => Number(row[0]) === Number(id));
  return Number(gameCard?.[5]) || 0;
};
// The frame a card is drawn with: its own `frame`, else 'fusion' for a Fusion Monster with materials, 'ritual' for a
// Ritual Monster, '' for the usual frame of its type.
const frameOf = (card) =>
  card.frame ||
  (/Fusion/.test(card.type || "") && card.materials?.length
    ? "fusion"
    : /Ritual/.test(card.type || "") && card.type !== "Spell Card"
      ? "ritual"
      : "");
// The IDs of the other cards a card's text names in quotes: what "a card that mentions X" finds (mod_hooks.py
// mentioned_cards).
function mentionedCards(card) {
  const find = cardFinder(file("cards/cards.json").add || [], new Map());
  const ids = [...(card.desc || cardText(card) || "").matchAll(/"([^"]+)"/g)]
    .map(([, name]) => Number(find(name)?.id))
    .filter((id) => id && id !== Number(card.id));
  return [...new Set(ids)].sort((a, b) => a - b);
}
// The Lua script of a block-made card, equal to what the game generates.
export function blockScript(card) {
  const rand = blockRand(card);
  nameChoices(card, rand);
  const mentioned = mentionedCards(card);
  return `--${card.name} (made from blocks in the YGO Rogue Duelist Mod Maker)\nif not Randomizer then Duel.LoadScript("randomizer.lua") end\n${usesModBlocks(card.effects || []) ? LOAD_MOD_BLOCKS : ""}local s,id=GetID()\ns.rand=${lua(rand)}\nfunction s.initial_effect(c) Randomizer.BuildReal(c,s,id) end\n${mentioned.length ? `s.listed_names={${mentioned}}\n` : ""}`;
}
// A card made from blocks as a Lua script to edit (user, Dec 12: "allow players to edit the lua of a card's effect
// even if that effect was built with blocks"). It does exactly what the blocks did: the game's block helper builds the
// effects from s.rand. Players change the values or add effects of their own after Randomizer.BuildReal.
export function editableBlockScript(card) {
  return `-- ${card.name || "My card"}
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
${usesModBlocks(card.effects || []) ? LOAD_MOD_BLOCKS : ""}
local s, id = GetID()
s.rand = ${luaReadable(blockRand(card))}

function s.initial_effect(card)
    Randomizer.BuildReal(card, s, id)
    -- Your own effects go here.
end
`;
}
// Every "or" block of a card's effects, those inside other blocks too, in reading order.
const choicesIn = (value) =>
  !value || typeof value !== "object"
    ? []
    : [
        ...(value.k === "choose_effect" ? [value] : []),
        ...Object.values(value).flatMap(choicesIn),
      ];
// Gives each "or" block its place among the card's strings and returns those strings.
function nameChoices(card, rand = blockRand(card)) {
  const strings = [...(card.strings || [])];
  for (const choice of choicesIn(rand.effects)) {
    const first = strings.length;
    if (first + STRINGS_PER_CHOICE > CARD_STRINGS) break;
    choice.first_id = Number(card.id) * STRING_ID_STEP + first - 1;
    for (let i = 0; i < STRINGS_PER_CHOICE - 1; i++)
      strings.push(choice.texts[i] || "");
    strings.push(choice.both_text);
  }
  return strings;
}
// A block with its Types and Attributes as engine numbers (randomizer._piece_bits).
function pieceBits(block) {
  if (typeof block.race === "string") block.race = RACES[block.race] || 0;
  if (typeof block.exclude_race === "string")
    block.exclude_race = RACES[block.exclude_race] || 0;
  if (Array.isArray(block.races)) {
    block.race = block.races.reduce(
      (total, name) => total + (RACES[name] || 0),
      0,
    );
    delete block.races;
  }
  if (typeof block.attr === "string") block.attr = ATTRIBUTES[block.attr] || 0;
  if (typeof block.tk_race === "string")
    block.tk_race = RACES[block.tk_race] || 0;
  if (typeof block.tk_attr === "string")
    block.tk_attr = ATTRIBUTES[block.tk_attr] || 0;
  if (Array.isArray(block.attrs)) {
    block.attr = block.attrs.reduce(
      (total, name) => total + (ATTRIBUTES[name] || 0),
      0,
    );
    delete block.attrs;
  }
  return block;
}
export const engineBlock = (block) => enginePiece(block, pieceBits);
const enginePieces = (blocks) => (blocks || []).map(engineBlock);
function blockRand(card) {
  const effects = splitAlwaysOn(
    (card.effects || []).map((effect) => ({
      kind: effect.kind || "activated",
      ...Object.fromEntries(
        CATS.map((group) => [
          group,
          (effect[group] || []).filter((block) => block && block.k),
        ]),
      ),
    })),
  ).map(bandActs);
  const rand = {
    slot: slotOf(card),
    frame: frameOf(card),
    effects: effects.map((effect) => {
      const copy = Object.fromEntries(
        CATS.map((group) => [group, enginePieces(effect[group])]),
      );
      for (const wrapper of copy.others) {
        if (wrapper.tails_acts)
          wrapper.tails_acts = enginePieces(wrapper.tails_acts);
        if (wrapper.bands)
          wrapper.bands = wrapper.bands.map((band) => ({
            ...band,
            ...Object.fromEntries(
              ["acts", "costs", "limits"]
                .filter((group) => band[group])
                .map((group) => [group, enginePieces(band[group])]),
            ),
          }));
      }
      return copy;
    }),
  };
  // Materials as the game's Lua reads them (mod_hooks.summon_spec): engine numbers, an archetype's set code.
  if (card.materials?.length && rand.frame === "fusion")
    rand.mats = card.materials
      .map(({ text, set, ...material }) =>
        material.k === "race"
          ? { k: "race", v: RACES[material.v] ?? material.v }
          : material.k === "attr"
            ? { k: "attr", v: ATTRIBUTES[material.v] ?? material.v }
            : material.k === "code" || material.k === "mentions"
              ? { k: material.k, v: Number(material.v) }
              : material.k === "arch"
                ? {
                    k: "arch",
                    v: String(material.v || "").trim()
                      ? ownArchetypeCode(material.v)
                      : 0,
                  }
                : material,
      )
      .filter(
        (material) =>
          !["code", "mentions", "arch"].includes(material.k) || material.v,
      );
  if (card.type === "Spell Card" && card.ritual_for) {
    rand.ritual_for = Number(card.ritual_for);
    rand.ritual_level = ritualLevel(card.ritual_for);
  }
  if (card.monster_kind === "union" && card.union)
    ((rand.kind = "union"),
      (rand.union = { race: RACES[card.union.race], n: card.union.n }));
  return rand;
}
// A mod card's EDOPro row (the same numbers the game gives it, mod-merge.js normalizeCard).
function cdbRow(card) {
  const monster = !["Spell Card", "Trap Card"].includes(card.type),
    data = card.data || {};
  // A kept type number counts only when it is still the card's kind (a Field Spell set in the form after an import).
  let type = data.type;
  if (type != null && !monster) type = null;
  if (type == null) {
    type =
      card.type === "Spell Card"
        ? TYPE_SPELL | (SPELL_KINDS[card.race] ?? 0)
        : card.type === "Trap Card"
          ? TYPE_TRAP | (TRAP_KINDS[card.race] ?? 0)
          : (MONSTER_TYPES[card.type] ?? DEFAULT_MONSTER_TYPE) |
            ({
              spirit: 0x200,
              union: 0x400,
              gemini: 0x800,
              tuner: 0x1000,
              flip: 0x200000,
              toon: 0x400000,
            }[
              String(card.subtype || "")
                .trim()
                .toLowerCase()
            ] ?? 0);
    if (
      card.type === "Fusion Monster" &&
      (card.effects?.length || project.text[`cards/scripts/c${card.id}.lua`])
    )
      type |= TYPE_EFFECT;
  }
  // Its archetypes as the game gives them: picked, and those its name says (archetypes.js).
  let setcode = 0n;
  cardSetcodes(card).forEach((code, i) => {
    setcode |= BigInt(Number(code) & SETCODE_MASK) << BigInt(SETCODE_BITS * i);
  });
  const numbers = databaseNumbers(card);
  return {
    id: Number(card.id),
    ot: OT_OCG_AND_TCG,
    alias: Number(data.alias) || 0,
    setcode,
    type,
    atk: monster ? Number(card.atk) || 0 : 0,
    def: monster ? numbers.def : 0,
    level: monster ? numbers.level : 0,
    race: monster ? Number(data.race) || RACES[card.race] || 0 : 0,
    attribute: monster
      ? Number(data.attribute) || ATTRIBUTES[card.attribute] || 0
      : 0,
    category: 0,
    name: card.name || "",
    desc: card.desc || cardText(card) || "",
    strings: builtFromBlocks(card) ? nameChoices(card) : card.strings || [],
  };
}
// "Export for EDOPro": builds the ZIP described in the file header and downloads it. Only the mod's own cards (ids 201,000,000 - 299,999,999) are exported; cards taken from EDOPro or the game are already there.
export async function exportEdopro() {
  const cards = (file("cards/cards.json").add || []).filter(
    (card) => card.id && card.name && isOwn(card.id),
  );
  const skipped = (file("cards/cards.json").add || []).length - cards.length;
  if (!cards.length) {
    toast(
      skipped
        ? "The mod has no cards of its own: cards added from EDOPro are already in EDOPro."
        : "The mod has no cards yet.",
      { level: "error" },
    );
    return;
  }
  await storeAllCardImages();
  const manifest = project.files["mod.json"] || {},
    id = String(manifest.id || "mod").replace(/[^\w-]/g, "") || "mod",
    out = new Map(),
    encoder = new TextEncoder(),
    noScript = [];
  out.set(`expansions/${id}.cdb`, writeCdb(cards.map(cdbRow)));
  let blocks = false;
  for (const card of cards) {
    const pic =
      project.assets[`cards/art/${card.id}.jpg`] ||
      project.assets[`cards/art/${card.id}.png`];
    if (pic)
      out.set(
        `expansions/pics/${card.id}.jpg`,
        pic.bytes instanceof Uint8Array ? pic.bytes : new Uint8Array(pic.bytes),
      );
    const own = project.text[`cards/scripts/c${card.id}.lua`];
    if (own && own.trim())
      out.set(`expansions/script/c${card.id}.lua`, encoder.encode(own));
    else if (builtFromBlocks(card)) {
      out.set(
        `expansions/script/c${card.id}.lua`,
        encoder.encode(blockScript(card)),
      );
      blocks = true;
    } else if (card.type !== "Normal Monster" && card.type !== "Token")
      noScript.push(card.name);
  }
  if (blocks) {
    const response = await fetch("game/lua/randomizer.lua");
    if (!response.ok) {
      toast("The block helper (randomizer.lua) could not be loaded.", {
        level: "error",
      });
      return;
    }
    out.set(
      "expansions/script/randomizer.lua",
      new Uint8Array(await response.arrayBuffer()),
    );
    // The newer blocks' library, only when a card uses it.
    if (cards.some((card) => usesModBlocks(card.effects || []))) {
      const library = await fetch("game/lua/mod-blocks.lua");
      if (!library.ok) {
        toast("The block helper (mod-blocks.lua) could not be loaded.", {
          level: "error",
        });
        return;
      }
      out.set(
        "expansions/script/mod-blocks.lua",
        new Uint8Array(await library.arrayBuffer()),
      );
    }
  }
  out.set(
    "README.txt",
    encoder.encode(
      [
        `${manifest.name || id} for EDOPro (made with the YGO Rogue Duelist Mod Maker)`,
        "",
        "Unzip this into your EDOPro folder (the one with EDOPro.exe), keeping the folders: the cards go in expansions/,",
        "their pictures in expansions/pics/ and their scripts in expansions/script/. Restart EDOPro and search for the cards",
        "by name or ID in the deck editor.",
        "",
        blocks
          ? "Cards made from effect blocks load expansions/script/randomizer.lua (and mod-blocks.lua, when it is there), the game's helpers for them. Keep them together."
          : "",
        noScript.length
          ? `These cards have no script yet, so they have no effect in EDOPro: ${noScript.join(", ")}.`
          : "",
        ownArchetypes().length
          ? `The mod's own archetypes have these set codes (for scripts, or as "!setname" lines in a strings.conf): ${ownArchetypes()
              .map(([code, name]) => `0x${code.toString(16)} ${name}`)
              .join(", ")}.`
          : "",
        skipped
          ? `${skipped} card${skipped === 1 ? "" : "s"} added from EDOPro ${skipped === 1 ? "is" : "are"} left out: EDOPro already has ${skipped === 1 ? "it" : "them"}.`
          : "",
      ]
        .filter((line, i, lines) => line || lines[i - 1])
        .join("\r\n") + "\r\n",
    ),
  );
  const blob = await writeZip(out),
    name = `${id}-${manifest.version || "1.0.0"}-edopro.zip`;
  const link = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  toast(
    `Exported ${name}: ${cards.length} card${cards.length === 1 ? "" : "s"} for EDOPro.`,
    { level: "ok" },
  );
}
// ---- Custom cards from a JSON list -------------------------------------------------------------------------------------
// Shanel1997 on Discord, Dec 10: bulk import of custom cards from JSON. A JSON list of cards (this Maker's cards.json, a
// plain list, or YGOPRODeck-style {"data": [...]}, with type as words or EDOPro's numbers), their pictures (<id>.jpg or
// .png: whole card pictures) and scripts (c<id>.lua), as loose files or inside ZIPs, all picked at once.
const KEEP = (name) => /\.(json|jpe?g|png|lua)$/i.test(name);
// Card kinds the game has no rules for: they are refused on custom card import. Synchro and Xyz Monsters are imported
// since Dec 27 (Pending input item 69), Pendulum and Link Monsters since Dec 29 (card-kinds.js).
const NOT_HERE = /Skill/;
// Maps a type name from an imported file to one of CARD_TYPES, or null if unsupported.
function cardType(type) {
  if (CARD_TYPES.includes(type)) return type;
  type = String(type || "");
  if (NOT_HERE.test(type)) return null;
  if (/Spell/i.test(type)) return "Spell Card";
  if (/Trap/i.test(type)) return "Trap Card";
  if (/Fusion/i.test(type)) return "Fusion Monster";
  if (/Ritual/i.test(type))
    return /Effect/i.test(type) ? "Ritual Effect Monster" : "Ritual Monster";
  if (/Synchro/i.test(type))
    return /Tuner/i.test(type) ? "Synchro Tuner Monster" : "Synchro Monster";
  if (/Xyz/i.test(type)) return "Xyz Monster";
  if (/Link/i.test(type)) return LINK_MONSTER;
  if (/Pendulum/i.test(type))
    return /Normal/i.test(type)
      ? "Pendulum Normal Monster"
      : "Pendulum Effect Monster";
  for (const kind of ["Flip", "Toon", "Spirit", "Union", "Gemini", "Token"])
    if (new RegExp(kind, "i").test(type))
      return {
        Flip: "Flip Effect Monster",
        Toon: "Toon Monster",
        Spirit: "Spirit Monster",
        Union: "Union Effect Monster",
        Gemini: "Gemini Monster",
        Token: "Token",
      }[kind];
  if (/Normal/i.test(type)) return "Normal Monster";
  return /Monster|Effect/i.test(type) ? "Effect Monster" : null;
}
// One card of the list as a mod card, or the reason it cannot be one.
function customCard(entry) {
  if (!entry || typeof entry !== "object") return "not a card";
  const id = Number(
    entry.id ?? entry.passcode ?? entry.code ?? entry.konami_id,
  );
  if (!entry.name) return "no name";
  if (typeof entry.type === "number") {
    return edoproCard({
      id,
      name: entry.name,
      desc: entry.desc || "",
      type: entry.type,
      race: Number(entry.race) || 0,
      attribute: Number(entry.attribute ?? entry.attr) || 0,
      level: Number(entry.level) || 0,
      atk: Number(entry.atk) || 0,
      def: Number(entry.def ?? entry.defense) || 0,
      setcodes: entry.setcodes || [],
      alias: entry.alias || 0,
    });
  }
  const type = cardType(entry.type);
  if (!type)
    return `${entry.name}: its card type "${entry.type}" is not in this game`;
  const monster = !/Spell|Trap/.test(type);
  // This Maker's own cards (cards.json: "defense", packs, effects...) keep everything they have; other lists (YGOPRODeck's
  // "def", card_images, prices...) give only the card itself.
  const own =
    CARD_TYPES.includes(entry.type) &&
    ("defense" in entry || entry.packs || entry.effects || entry.data)
      ? { ...entry }
      : {};
  const numbers = own.data ? {} : kindNumbersInWords(entry, type);
  // "Synchro Pendulum Effect Monster" is a Synchro Monster here, and a Pendulum one by its type number.
  if (numbers.data && /Pendulum/i.test(entry.type) && !/Pendulum/.test(type))
    numbers.data.type = MONSTER_TYPES[type] | TYPE_PENDULUM | TYPE_EFFECT;
  return {
    ...own,
    ...(numbers.data ? { data: numbers.data } : {}),
    id,
    name: String(entry.name),
    type,
    race: String(
      entry.race || entry.property || (monster ? "Warrior" : "Normal"),
    ),
    attribute: monster ? String(entry.attribute || "DARK").toUpperCase() : "",
    // An Xyz Monster's Rank, a Link Monster's Link Rating.
    level: monster
      ? (numbers.level ?? (Number(entry.level ?? entry.rank) || 0))
      : 0,
    atk: monster ? Number(entry.atk) || 0 : 0,
    defense: monster ? Number(entry.def ?? entry.defense) || 0 : 0,
    desc: String(entry.desc ?? entry.text ?? entry.description ?? ""),
  };
}
// Finds the card list in an imported JSON file: a plain array, or under add / cards / data, or a single card object.
const listOf = (json) =>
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
// findCard(name) for import-summons.js: a card of the mod, the game or EDOPro by its exact name, as {id, name, type,
// race, desc}. game.cards rows are [id, name, type, race, attribute, level, atk, def, desc].
function cardFinder(modCards, edoMap) {
  const byName = new Map();
  for (const row of edoMap.values())
    if (!row.token) byName.set(row.name, edoproCard(row));
  for (const [id, name, type, race, , , , , desc] of game.cards)
    byName.set(name, { id, name, type, race, desc });
  for (const card of modCards) byName.set(card.name, card);
  return (name) => byName.get(name) || null;
}
// Imports a custom card list from other tools: JSON card lists with pictures and scripts (c<id>.lua), loose or zipped.
export async function importCustomCards(files) {
  const all = new Map();
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      const entries = await readZip(file, {
        maxFiles: 65535,
        keep: KEEP,
        blobs: false,
      });
      for (const [path, content] of entries) all.set(path, content);
    } else if (KEEP(file.name))
      all.set(
        file.name,
        /\.(json|lua)$/i.test(file.name)
          ? await file.text()
          : new Uint8Array(await file.arrayBuffer()),
      );
  }
  // Entries read from a ZIP are bytes; loose .json/.lua files are already text.
  const text = (content) =>
    typeof content === "string" ? content : new TextDecoder().decode(content);
  const data = file("cards/cards.json");
  data.add ??= [];
  const gameIds = new Set(game.cards.map((card) => card[0])),
    moved = new Map(),
    problems = [],
    real = [],
    keptReal = [],
    imported = [];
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
      json = JSON.parse(text(content).replace(/^\uFEFF/, ""));
    } catch {
      problems.push(`${name} is not valid JSON`);
      continue;
    }
    for (const entry of listOf(json)) {
      const card = customCard(entry);
      if (typeof card === "string") {
        problems.push(card);
        continue;
      }
      const inWords = !entry.data && typeof entry.type !== "number",
        row = inWords && edoMap.get(card.id);
      if (row) {
        const official = edoproCard(row);
        card.data = official.data;
        if (official.strings && !card.strings) card.strings = official.strings;
      } else giveOfficialArchetypes([card], edoMap);
      // A game card's ID (or none) gets a free ID of this mod's own; its picture and script follow it.
      if (!(card.id > 0) || gameIds.has(card.id)) {
        const old = card.id;
        card.id = nextCardId();
        if (old > 0) moved.set(old, card.id);
        // A copy of a game card stays in that card's archetypes.
        if (gameCardSetcodes(old).length && !card.data?.setcodes?.length)
          card.data = { ...card.data, setcodes: [...gameCardSetcodes(old)] };
      }
      const i = data.add.findIndex((other) => Number(other.id) === card.id);
      if (i >= 0) {
        data.add[i] = card;
        replaced++;
      } else {
        data.add.push(card);
        added++;
      }
      if (row) real.push(row.id);
      if (isRealCard(card.id)) keptReal.push(card);
      imported.push(card);
    }
  }
  // Real cards bring the tokens their effects make; card-studio.js fetchRealPictures gets those tokens' pictures.
  const tokens = addTokens(data, real, edoMap);
  const ids = new Set(data.add.map((card) => Number(card.id))),
    target = (id) => {
      id = Number(id);
      return moved.get(id) ?? (ids.has(id) ? id : null);
    };
  for (const [name, content] of all) {
    const base = name.split("/").pop();
    let match;
    if ((match = /^c?(\d+)\.(jpe?g|png)$/i.exec(base))) {
      const id = target(match[1]);
      if (id == null) continue;
      const png = /png/i.test(match[2]);
      removeAsset(`cards/art/${id}.jpg`);
      removeAsset(`cards/art/${id}.png`);
      await addAsset(
        `cards/art/${id}.${png ? "png" : "jpg"}`,
        new Blob([content], { type: png ? "image/png" : "image/jpeg" }),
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
  // Discord Dec 19 #53 (Farn Magi): a real card that kept its ID but whose script the game does not ship (pre-release
  // cards, cards newer than the game's EDOPro scripts, edopro-cards.json script 0) did nothing in a duel until it was
  // switched to "One Lua script", which fetched the script. It now comes with the import, as "Add cards" does
  // (fetchEdoproFiles). Cards with blocks or a script of their own, and Normal Monsters, need none.
  const lacking = keptReal.filter((c) => {
    const row = edoMap.get(Number(c.id));
    return (
      !c.effects?.length &&
      c.type !== "Normal Monster" &&
      !(row && (row.script || !hasEffect(row))) &&
      !project.text[`cards/scripts/c${c.id}.lua`]
    );
  });
  let nextScript = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (nextScript < lacking.length) {
        const c = lacking[nextScript++],
          official = await officialScript(c.id).catch(() => null);
        if (official) {
          project.text[`cards/scripts/c${c.id}.lua`] = official;
          scripts++;
        } else
          problems.push(
            `${c.name}: no script for ${c.id} in EDOPro (no internet?); it has no effect in duels until it gets one.`,
          );
      }
    }),
  );
  // Fusion Materials and Ritual Spells' monsters from the cards' texts, for the cards the game builds itself: no script
  // of their own (an imported c<ID>.lua, or a real card's official one) to summon them.
  const summonsLeft = fillSummons(
    imported,
    (card) =>
      !isRealCard(card.id) && !project.text[`cards/scripts/c${card.id}.lua`],
    cardFinder(data.add, edoMap),
  );
  // Its real picture too, unless the import brought one (user, Dec 12: imported cards get their pictures by themselves;
  // cards that kept a real ID get theirs from card-studio.js fetchRealPictures).
  const art = (id) =>
    project.assets[`cards/art/${id}.jpg`] ||
    project.assets[`cards/art/${id}.png`];
  await Promise.all(
    [...moved]
      .filter(([old, id]) => isRealCard(old) && !art(id))
      .map(([old, id]) =>
        fetchPicture(old, id).then(
          () => pics++,
          () => {},
        ),
      ),
  );
  await storeAllCardImages();
  saveSoon();
  return {
    added,
    replaced,
    tokens,
    pics,
    scripts,
    moved: moved.size,
    note: kindNote(imported),
    problems,
    summonsLeft,
    jsonFiles: [...all.keys()].filter((path) => /\.json$/i.test(path)).length,
  };
}
// "Import custom cards": picks files and runs importCustomCards, then says what was added or replaced.
async function openImportCustom(rerender, changed) {
  const files = await pickFiles(
    ".json,.zip,.jpg,.jpeg,.png,.lua,application/json,application/zip,image/*",
  );
  if (!files.length) return;
  let result;
  try {
    result = await importCustomCards(files);
  } catch (error) {
    toast(error.message, { level: "error" });
    return;
  }
  changed();
  rerender();
  if (!result.added && !result.replaced) {
    toast(
      result.jsonFiles
        ? `No cards found in the JSON${result.problems.length ? ": " + result.problems.slice(0, 3).join("; ") : ""}.`
        : "Pick a JSON list of cards (with their pictures and c<ID>.lua scripts, or a ZIP of them).",
      { level: "error", seconds: 10 },
    );
    return;
  }
  toast(
    [
      `Imported ${result.added} card${result.added === 1 ? "" : "s"}${result.replaced ? ` and updated ${result.replaced}` : ""}.`,
      result.pics
        ? `${result.pics} picture${result.pics === 1 ? "" : "s"}.`
        : "No pictures in it: real cards get theirs from EDOPro, the Maker draws the rest.",
      result.scripts
        ? `${result.scripts} script${result.scripts === 1 ? "" : "s"}.`
        : "",
      tokensText(result.tokens),
      result.moved
        ? `${result.moved} had a game card's ID and got a new one.`
        : "",
      result.note,
      result.summonsLeft.length
        ? `Still to set by hand: ${result.summonsLeft.slice(0, 3).join("; ")}${result.summonsLeft.length > 3 ? "…" : ""}.`
        : "",
      result.problems.length
        ? `Left out ${result.problems.length}: ${result.problems.slice(0, 3).join("; ")}${result.problems.length > 3 ? "…" : ""}.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    {
      level:
        result.problems.length || result.summonsLeft.length ? "warning" : "ok",
      seconds: result.problems.length || result.summonsLeft.length ? 12 : 6,
    },
  );
}
// The Add cards / Export / Import buttons shown on the Cards page.
export const edoproButtons = (rerender, changed) =>
  el(
    "div",
    { class: "row wrap" },
    el(
      "button",
      {
        type: "button",
        class: "add",
        onclick: () => openAddCards(rerender, changed),
      },
      icon("plus"),
      el("span", { text: "Add cards (many, or from EDOPro)…" }),
    ),
    el(
      "button",
      {
        type: "button",
        title:
          "A JSON list of cards, with their pictures (<ID>.jpg or .png) and scripts (c<ID>.lua), or a ZIP of them",
        onclick: () => openImportCustom(rerender, changed),
      },
      icon("open"),
      el("span", { text: "Import custom cards (JSON)…" }),
    ),
    el(
      "button",
      {
        type: "button",
        onclick: () =>
          exportEdopro().catch((error) =>
            toast(error.message, { level: "error" }),
          ),
      },
      icon("export"),
      el("span", { text: "Export the cards for EDOPro" }),
    ),
  );
