// How mods change the game's files (docs/modding/DESIGN.md). Pure functions over plain objects: mod-loader.js runs them
// on the bundles as they load, and tools/tests run them on the real data files to check the campaign with a mod.
// mods: [{id, manifest, trusted, files: Map(path -> Uint8Array)}] in load order.
import { applyPatch, readJSON } from "./mod-format.js";
import { patchEventFiles } from "./mod-events-merge.js";
import { attachCpuHints, cpuHintProblems } from "./mod-cpu.js";
import { patchSleeveFile, patchCosmeticsContent } from "./mod-cosmetics.js";
import { ARCHETYPES } from "../generated/archetype-names.js";
import { isExtraType } from "../engine/extra-deck.js";

const decoder = new TextDecoder(),
  utf8 = (b) => decoder.decode(b).replace(/^﻿/, "");

// ---- Cards ---------------------------------------------------------------------------------------------------------
// EDOPro bits, so a mod can write "race": "Dragon" instead of "race": "8192".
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
export const ATTRIBUTES = {
  EARTH: 0x1,
  WATER: 0x2,
  FIRE: 0x4,
  WIND: 0x8,
  LIGHT: 0x10,
  DARK: 0x20,
  DIVINE: 0x40,
};
// "Token": a card only effects make (Duel.CreateToken); it lives in the duel data and the duel screen, never in packs,
// decks or the Collection, like the game's own tokens (content.tokenCards).
export const isToken = (card) => card?.type === "Token";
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
};
const SPELL_KINDS = {
  Normal: 0,
  "Quick-Play": 0x10000,
  Continuous: 0x20000,
  Equip: 0x40000,
  Field: 0x80000,
  Ritual: 0x80,
};
const TRAP_KINDS = { Normal: 0, Continuous: 0x20000, Counter: 0x100000 };
// Keys that only say where a card goes; they are not stored with the card.
const PLACEMENT = ["packs", "decks"];

export function typeBits(card) {
  if (card.type === "Spell Card") return 0x2 | (SPELL_KINDS[card.race] ?? 0);
  if (card.type === "Trap Card") return 0x4 | (TRAP_KINDS[card.race] ?? 0);
  const base = MONSTER_TYPES[card.type];
  if (base === undefined)
    throw Error(`card ${card.id}: unknown type "${card.type}"`);
  // A Fusion Monster with an effect (blocks or a script) is an Effect Fusion, as on real cards.
  return card.type === "Fusion Monster" && (card.effects?.length || card.script)
    ? base | 0x20
    : base;
}

// ---- Archetypes -----------------------------------------------------------------------------------------------------
// User, Dec 11: "archetypes should work with names only" (OCTO on Discord: a mod's "Red-Eyes" Fusion in the "Red-Eyes"
// archetype) "it should also work with new archetypes". A mod card is in every archetype its name says (archetype-names.js,
// tools/archetype_names.py: the EDOPro names real cards follow, like "Red-Eyes" or "Harpie"), every one it lists in
// "archetypes" (set codes or names; "archetypes_by_name": false keeps it to those) and the mods' own archetypes:
// cards/cards.json "archetypes" names, and names in a card's list that EDOPro does not have. A new name gets a set code
// of its own (archetypeCode), the same in every mod, so relics, card effects and Lua scripts can name it; a mod may give
// the code itself instead (modArchetypes).
const isWord = (ch) => !!ch && /[\p{L}\p{N}]/u.test(ch);
// The name as whole words: "Red-Eyes" is in "Red-Eyes Black Dragon", "Harpie" in "Harpie's Brother", "Cat" not in
// "Catapult Turtle" (tools/archetype_names.py name_has, the same rule).
export function nameHas(cardName, arch) {
  const name = String(cardName || "");
  if (!arch) return false;
  for (let i = name.indexOf(arch); i >= 0; i = name.indexOf(arch, i + 1))
    if (
      (!isWord(name[i - 1]) || !isWord(arch[0])) &&
      (!isWord(name[i + arch.length]) || !isWord(arch[arch.length - 1]))
    )
      return true;
  return false;
}
const ARCHETYPE_CODES = new Map(),
  EDOPRO_BASES = new Set(ARCHETYPES.map(([code]) => code & 0xfff));
for (const [code, name] of ARCHETYPES)
  if (!ARCHETYPE_CODES.has(name.toLowerCase()))
    ARCHETYPE_CODES.set(name.toLowerCase(), code);
// EDOPro's set code for a name it knows; a new name gets one from 0xa00 to 0xfff (EDOPro's own end near 0x600).
export function archetypeCode(name) {
  const key = String(name).trim().toLowerCase();
  if (ARCHETYPE_CODES.has(key)) return ARCHETYPE_CODES.get(key);
  let h = 0x811c9dc5;
  for (const ch of key) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let code = 0xa00 + (h % 0x600);
  while (EDOPRO_BASES.has(code)) code = 0xa00 + ((code - 0xa00 + 1) % 0x600);
  return code;
}
const isCode = (a) =>
  typeof a === "number" || /^\s*(0x[\da-f]+|\d+)\s*$/i.test(String(a));
// A set code a mod gives an archetype of its own (user, Dec 14: name-made codes "could become an issue with multiple mods
// loaded"): cards/cards.json "archetypes": [{"name": "Crew Member", "code": "0xa42"}], a number or "0x..." from 1 to 0xffff.
// It may not be an EDOPro archetype's code, nor a bare EDOPro base (0x3b is "Red-Eyes"); 0x103b, a new sub-archetype of
// "Red-Eyes", is fine. A plain name keeps its name-made code (archetypeCode).
export function parseArchetypeCode(value) {
  const text = String(value ?? "").trim(),
    n =
      typeof value === "number"
        ? value
        : /^0x[\da-f]+$/i.test(text)
          ? parseInt(text, 16)
          : /^\d+$/.test(text)
            ? Number(text)
            : NaN;
  return Number.isInteger(n) && n > 0 && n <= 0xffff ? n : null;
}
const EDOPRO_NAMES = new Map(ARCHETYPES.map(([code, name]) => [code, name]));
export function archetypeCodeProblem(code) {
  if (EDOPRO_NAMES.has(code)) return `is EDOPro's "${EDOPRO_NAMES.get(code)}"`;
  if (!(code & 0xf000) && EDOPRO_BASES.has(code))
    return `is an EDOPro archetype's code`;
  return "";
}
const hex = (code) => "0x" + code.toString(16);
// The mods' own archetypes, [[set code, name]]: a card joins them by its name too. Codes a mod gives come first (the
// first mod to give one for a name wins); every other name gets its name-made code. Two different names on one code
// would be one archetype in the duel, so each clash is listed in problems (the Mod Manager shows them).
export function modArchetypes(mods, problems = []) {
  const out = new Map(),
    from = new Map(),
    note = (text) => {
      if (!problems.includes(text)) problems.push(text);
    },
    modName = (mod) => mod.manifest?.name || mod.id || "A mod";
  const files = mods
    .map((mod) => [mod, readJSON(mod.files, "cards/cards.json")])
    .filter(([, file]) => file);
  for (const [mod, file] of files)
    for (const entry of Array.isArray(file.archetypes) ? file.archetypes : []) {
      if (!entry || typeof entry !== "object") continue;
      const name = String(entry.name ?? "").trim(),
        key = name.toLowerCase();
      if (!name) continue;
      if (ARCHETYPE_CODES.has(key)) {
        note(
          `${modName(mod)}: "${name}" is an EDOPro archetype (${hex(ARCHETYPE_CODES.get(key))}); its set code cannot change.`,
        );
        continue;
      }
      const code = parseArchetypeCode(entry.code);
      if (code === null) {
        note(
          `${modName(mod)}: the archetype "${name}" needs a set code from 0x1 to 0xffff (got ${JSON.stringify(entry.code ?? null)}).`,
        );
        continue;
      }
      const why = archetypeCodeProblem(code);
      if (why) {
        note(
          `${modName(mod)}: the set code ${hex(code)} of "${name}" ${why}; pick another.`,
        );
        continue;
      }
      if (out.has(key)) {
        if (out.get(key)[0] !== code)
          note(
            `${modName(mod)}: "${name}" already has the set code ${hex(out.get(key)[0])} from ${from.get(key)}; ${hex(code)} is not used.`,
          );
        continue;
      }
      out.set(key, [code, name]);
      from.set(key, modName(mod));
    }
  const add = (name, mod) => {
    const n = String(name ?? "").trim();
    if (n && !out.has(n.toLowerCase())) {
      out.set(n.toLowerCase(), [archetypeCode(n), n]);
      from.set(n.toLowerCase(), modName(mod));
    }
  };
  for (const [mod, file] of files) {
    // A code that was refused above leaves the name its name-made code, so its cards still share an archetype.
    for (const entry of Array.isArray(file.archetypes) ? file.archetypes : [])
      if (typeof entry === "string") add(entry, mod);
      else if (
        entry &&
        typeof entry === "object" &&
        !ARCHETYPE_CODES.has(
          String(entry.name ?? "")
            .trim()
            .toLowerCase(),
        )
      )
        add(entry.name, mod);
    for (const card of file.add || [])
      for (const a of Array.isArray(card?.archetypes) ? card.archetypes : [])
        if (!isCode(a) && !ARCHETYPE_CODES.has(String(a).trim().toLowerCase()))
          add(a, mod);
  }
  const byCode = new Map();
  for (const [key, [code, name]] of out) {
    const other = byCode.get(code);
    if (other)
      note(
        `The archetypes "${other[1]}" (${from.get(other[0])}) and "${name}" (${from.get(key)}) get the same set code ${hex(code)}, so the duel counts them as one: give one of them its own code in cards/cards.json ("archetypes": [{"name": "${name}", "code": "0x..."}]).`,
      );
    else byCode.set(code, [key, name]);
  }
  return [...out.values()];
}
// The set code of an archetype written by name: the mods' own (with the codes they give) first, then EDOPro's or name-made.
export function ownArchetypeCode(name, own = []) {
  const key = String(name ?? "")
    .trim()
    .toLowerCase();
  return (
    own.find(([, n]) => n.toLowerCase() === key)?.[0] ?? archetypeCode(name)
  );
}
const inSet = (base, code) =>
  (code & 0xfff) === (base & 0xfff) && (code & base) === base;
const BY_NAME = ARCHETYPES.filter((r) => r[2]).map(([code, name]) => [
  code,
  name,
]);
// A card's set codes: its engine data's, the archetypes it lists, then those its name says (longest name first). A base
// archetype goes when one of its sub-archetypes is there ("Elemental HERO" is a "HERO"). At most 4, as EDOPro keeps.
export function cardSetcodes(card, own = []) {
  const codes = (card.data?.setcodes || []).map(Number);
  for (const a of Array.isArray(card.archetypes) ? card.archetypes : [])
    codes.push(isCode(a) ? Number(a) : ownArchetypeCode(a, own));
  if (card.archetypes_by_name !== false)
    codes.push(
      ...[...BY_NAME, ...own]
        .filter(([, name]) => nameHas(card.name, name))
        .sort((a, b) => b[1].length - a[1].length)
        .map((r) => r[0]),
    );
  const valid = [
    ...new Set(
      codes.filter((n) => Number.isInteger(n) && n > 0 && n <= 0xffff),
    ),
  ];
  return valid
    .filter((c) => !valid.some((o) => o !== c && inSet(c, o)))
    .slice(0, 4);
}

// A card as the game stores it (data/custom-cards.json shape), with its engine data filled in from the readable fields
// when the mod leaves it out. Returns {card, placement}.
export function normalizeCard(input, own = []) {
  const id = Number(input.id);
  if (!Number.isInteger(id) || id <= 0)
    throw Error(`a card needs a whole-number "id" (got ${input.id})`);
  // 191,000,000-200,999,999 are randomized cards (random_cards.py): the game drops them from collections and run history.
  if (id >= 191000000 && id < 201000000)
    throw Error(
      `card ${id}: IDs 191,000,000 to 200,999,999 belong to the game's randomized cards; use 201,000,000 to 299,999,999 (opening the mod in the Mod Maker moves them)`,
    );
  if (typeof input.name !== "string" || !input.name.trim())
    throw Error(`card ${id} needs a "name"`);
  const card = { ...input, id, name: input.name.trim() };
  const placement = {};
  for (const key of PLACEMENT)
    if (key in card) {
      placement[key] = card[key];
      delete card[key];
    }
  const monster = !["Spell Card", "Trap Card"].includes(card.type);
  card.desc = String(card.desc ?? "");
  card.sets = card.sets || [];
  card.strings = card.strings || [];
  card.date = card.date || "2026-01-01";
  card.image = `assets/cards/${id}.jpg`;
  if (monster) {
    if (card.race && !(card.race in RACES))
      throw Error(`card ${id}: unknown Type "${card.race}"`);
    if (card.attribute && !(card.attribute in ATTRIBUTES))
      throw Error(`card ${id}: unknown Attribute "${card.attribute}"`);
    card.level = Number(card.level) || 0;
    card.atk = Number(card.atk) || 0;
    card.defense = Number(card.defense ?? card.def) || 0;
    delete card.def;
  } else {
    card.attribute = "";
    card.level = 0;
    card.atk = 0;
    card.defense = 0;
    card.race = card.race || "Normal";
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
    link_marker: 0,
  };
  card.data = { ...made, ...(card.data || {}), code: id };
  // Its archetypes: listed ones and those its name says (cardSetcodes above).
  card.data.setcodes = cardSetcodes(card, own);
  // An archetype Fusion Material ("1 'Elemental HERO' monster") carries its set code for the Fusion procedure.
  if (Array.isArray(card.materials))
    card.materials = card.materials.map((m) =>
      m?.k === "arch" && String(m.v ?? "").trim()
        ? { ...m, set: ownArchetypeCode(m.v, own) }
        : m,
    );
  return { card, placement };
}

// Every card a mod adds or changes, in load order: {mod, card, placement} and {mod, id, change}.
export function modCards(mods, problems = []) {
  const added = [],
    changed = [],
    own = modArchetypes(mods, problems);
  for (const mod of mods) {
    const file = readJSON(mod.files, "cards/cards.json");
    if (!file) continue;
    for (const raw of file.add || []) {
      try {
        added.push({ mod, raw, ...normalizeCard(raw, own) });
      } catch (error) {
        problems.push(`${mod.manifest.name}: ${error.message}`);
      }
    }
    for (const [id, change] of Object.entries(file.change || {}))
      changed.push({ mod, id: Number(id), change });
  }
  return { added, changed };
}
// The cards made from effect blocks (code-free): Python writes their script and text at start (mod_hooks.py).
// Also Fusion Monsters with Fusion Materials, Ritual Spells that name their monster and Ritual Monsters (mod_hooks.card_frame),
// which need a script to be summoned properly even without an effect (Mod Maker, Dec 10).
// A real card (an EDOPro card's ID) with no effect blocks keeps its official script, which already has its Fusion
// Materials, Ritual Summon and effects (itch.io, Dec 11: imported Elemental HERO Fusions "need manual fixing"; filling in
// their materials made a script with the materials only, and every imported Ritual Monster lost its effects).
export const isRealCardId = (id) => Number(id) > 0 && Number(id) < 191000000;
export const builtFromBlocks = (card) =>
  !isToken(card) &&
  ((Array.isArray(card.effects) && card.effects.length > 0) ||
    (!isRealCardId(card.id) &&
      ((/Fusion/.test(card.type || "") && card.materials?.length > 0) ||
        (card.type === "Spell Card" &&
          card.race === "Ritual" &&
          !!card.ritual_for) ||
        (/Ritual/.test(card.type || "") && card.type !== "Spell Card"))));
export const blockCards = (mods) =>
  modCards(mods)
    .added.filter(({ card }) => builtFromBlocks(card))
    .map(({ card }) => card.id);

// ---- Packs ---------------------------------------------------------------------------------------------------------
const RARITY_SLOT = (rarity) =>
  /^common$/i.test(rarity || "Common") ? "common" : "rare";
// Rarities a mod names beyond Common and Rare (Super, Ultra, Secret, Starlight...): "mod_rarity" {id: name} gives the
// pack opening its label and look (pack-opening.js shineOf). Rare-slot cards a mod adds also shine as Rare
// (rare_display), which mod cards never did (user, Dec 10: "add more rarity options to packs").
// The rarity also sets how often the card is pulled (user, Dec 10: "the rarities should also change how likely they are
// to be pulled"): its weight in the pack's rarity_weights (card_rarity.choose, shown by pack_odds.py) against a Rare's 1,
// unless the mod set that card's weight itself. Unlisted names go by their kind. The Mod Maker shows the same table
// (mod-maker/pack-pick.js RARITY_ODDS).
export const RARITY_ODDS = {
  "Super Rare": 0.5,
  "Super Parallel Rare": 0.4,
  "Ultra Rare": 0.25,
  "Ultra Parallel Rare": 0.2,
  "Ultimate Rare": 0.15,
  "Gold Rare": 0.2,
  "Platinum Rare": 0.12,
  "Secret Rare": 0.1,
  "Prismatic Secret Rare": 0.08,
  "Collector's Rare": 0.06,
  "Quarter Century Secret Rare": 0.05,
  "Ghost Rare": 0.04,
  "Starlight Rare": 0.025,
};
export const rarityOdds = (name) => {
  const key = Object.keys(RARITY_ODDS).find(
    (k) => k.toLowerCase() === String(name).trim().toLowerCase(),
  );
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
const markRarity = (pack, id, rarity) => {
  if (!rarity || /^(common|rare)$/i.test(rarity)) return;
  pack.mod_rarity = {
    ...(pack.mod_rarity || {}),
    [String(id)]: String(rarity),
  };
  const weights = pack.rarity_weights || {};
  if (!(String(id) in weights))
    pack.rarity_weights = { ...weights, [String(id)]: rarityOdds(rarity) };
};
const showRare = (pack, id) => {
  pack.rare_display = pack.rare_display || [];
  if (!pack.rare_display.includes(id)) pack.rare_display.push(id);
};
function addToPack(pack, id, rarity = "Common") {
  const slot = RARITY_SLOT(rarity);
  if (!pack[slot].includes(id)) pack[slot].push(id);
  pack.rarities = { ...(pack.rarities || {}), [String(id)]: [rarity] };
  if (slot === "rare") showRare(pack, id);
  markRarity(pack, id, rarity);
}
// After a packs.json patch: the rare cards it put in game packs shine as Rare, and the rarities it names are marked.
function markPackPatch(packs, patch, before) {
  for (const [id, change] of Object.entries(patch.change || {})) {
    const pack = packs.find((p) => p.id === id);
    if (!pack) continue;
    const old = before.get(id) || new Set();
    for (const cid of Array.isArray(pack.rare) ? pack.rare : [])
      if (!old.has(cid)) showRare(pack, cid);
    for (const [cid, r] of Object.entries(change?.rarities || {}))
      markRarity(pack, cid, Array.isArray(r) ? r[0] : r);
    if (change && "shop_chance" in change) pack.shop_chance_slot = true;
  }
  return packs;
}
// A new pack only needs id, name and cards; the rest takes the game's defaults.
export function normalizePack(pack) {
  const out = {
    region: "EN",
    code: pack.id,
    date: "2026-01-01",
    image: "",
    size: 9,
    common: [],
    rare: [],
    rarities: {},
    ...pack,
  };
  for (const slot of ["common", "rare"])
    out[slot] = (out[slot] || []).map(Number);
  for (const slot of ["common", "rare"])
    for (const id of out[slot])
      if (!out.rarities[String(id)])
        out.rarities[String(id)] = [slot === "common" ? "Common" : "Rare"];
  if (!Array.isArray(out.rare_display)) out.rare_display = [...out.rare];
  for (const [id, r] of Object.entries(out.rarities))
    markRarity(out, id, Array.isArray(r) ? r[0] : r);
  // A shop chance a mod sets is the share of shops that stock the pack (campaign_expansion.py: it takes a random slot).
  if ("shop_chance" in out) out.shop_chance_slot = true;
  delete out.starting;
  return out;
}

// ---- The campaign files (campaign-files.json: {path: text}) -----------------------------------------------------------
export function patchCampaign(
  files,
  mods,
  problems = [],
  { trusted = (m) => !!m.trusted } = {},
) {
  const read = (name) => (name in files ? JSON.parse(files[name]) : undefined);
  const write = (name, value) => {
    files[name] = JSON.stringify(value);
  };
  const edit = (name, fn) => {
    if (name in files) write(name, fn(read(name)));
  };
  // Any data/*.json file (and data/decks/index.json) takes add/change/remove patches.
  for (const mod of mods)
    for (const [path] of mod.files)
      if (/^data\/.+\.json$/.test(path) && path in files)
        edit(path, (value) => applyPatch(value, readJSON(mod.files, path)));
  // Card sleeves (sleeves.json, mod-cosmetics.js): their unlock rules for sleeve_progress.py.
  patchSleeveFile(files, mods, problems);
  // Decks: whole .ydk files.
  for (const mod of mods)
    for (const [path, bytes] of mod.files) {
      const deck = /^(?:data\/)?decks\/([\w .-]+\.ydk)$/i.exec(path);
      if (deck) files["data/decks/" + deck[1]] = utf8(bytes);
    }
  // Packs: packs.json patches; new packs filled with defaults; "starting" gives a pack to characters' loadouts.
  for (const mod of mods) {
    const patch = readJSON(mod.files, "packs.json");
    if (!patch) continue;
    const starting = (patch.add || []).flatMap((p) =>
      (p.starting || []).map((s) => ({ pack: p.id, ...s })),
    );
    const before = new Map(
      (read("data/packs.json") || []).map((p) => [p.id, new Set(p.rare || [])]),
    );
    edit("data/packs.json", (packs) =>
      markPackPatch(
        applyPatch(packs, {
          ...patch,
          add: (patch.add || []).map(normalizePack),
        }),
        patch,
        before,
      ),
    );
    for (const s of starting) giveStartingPack(files, s, problems, mod);
  }
  // Starter and Structure Decks (starter-decks.json; user, 2026-12-09): the shop's deck offers, the Collection's
  // decks and the Dueling Engine's starting decks.
  edit("data/preconstructed.json", (pre) => ({
    ...pre,
    decks: starterDecks(pre.decks || [], mods, problems),
  }));
  // Cards: new ones join the custom-card pool, changes apply to whichever file holds the card.
  const { added, changed } = modCards(mods, problems);
  const pooled = added.filter((a) => !isToken(a.card));
  if (pooled.length)
    edit("data/custom-cards.json", (cards) =>
      applyPatch(cards, { add: pooled.map((a) => a.card) }),
    );
  for (const { id, change } of changed) {
    const { data, ...fields } = change;
    for (const name of ["data/era-cards.json", "data/custom-cards.json"])
      edit(name, (cards) =>
        applyPatch(cards, {
          change: { [id]: { ...fields, ...(data ? { data } : {}) } },
        }),
      );
  }
  // Card placement: packs and opponent decks named on the card.
  if (added.length) {
    const packs = read("data/packs.json"),
      index = read("data/decks/index.json") || {};
    for (const { mod, card, placement } of added) {
      if (isToken(card)) {
        if (placement.packs?.length || placement.decks?.length)
          problems.push(
            `${mod.manifest.name}: token ${card.id} is made by card effects, so it goes in no pack or deck.`,
          );
        continue;
      }
      for (const entry of placement.packs || []) {
        const { pack: id, rarity } =
            typeof entry === "string" ? { pack: entry } : entry,
          pack = packs?.find((p) => p.id === id);
        if (pack) addToPack(pack, card.id, rarity);
        else
          problems.push(
            `${mod.manifest.name}: card ${card.id} names the pack ${id}, which does not exist.`,
          );
      }
      for (const entry of placement.decks || []) {
        const {
            deck,
            copies = 1,
            section = "main",
          } = typeof entry === "string" ? { deck: entry } : entry,
          name = `data/decks/${index[deck] || deck}.ydk`;
        if (!(name in files)) {
          problems.push(
            `${mod.manifest.name}: card ${card.id} names the deck ${deck}, which does not exist.`,
          );
          continue;
        }
        // A deck holds at most 3 copies in all (more makes the game refuse the whole deck), and only Extra Deck monsters
        // (Fusion, Synchro, Xyz, Link: extra-deck.js) go in the Extra Deck.
        const extra = section === "extra";
        if (extra && !isExtraType(card.data?.type)) {
          problems.push(
            `${mod.manifest.name}: card ${card.id} is not a Fusion, Synchro, Xyz or Link Monster, so it cannot go in the Extra Deck of ${deck}.`,
          );
          continue;
        }
        const have = files[name]
            .split(/\r?\n/)
            .filter((l) => l.trim() === String(card.id)).length,
          room = 3 - have;
        if (room <= 0) {
          problems.push(
            `${mod.manifest.name}: the deck ${deck} already holds 3 copies of card ${card.id}.`,
          );
          continue;
        }
        files[name] = addToDeck(
          files[name],
          card.id,
          Math.min(room, Math.max(1, Math.min(3, Number(copies) || 1))),
          extra ? "extra" : "main",
        );
      }
    }
    if (packs) write("data/packs.json", packs);
  }
  // A pack needs at least nine different cards, or opening it stops the run (campaign_expansion.open_pack). The Mod Maker
  // refuses smaller packs before export; hand-made mods hear it here, in the Mods window (docs/modding/README.md).
  for (const mod of mods) {
    const patch = readJSON(mod.files, "packs.json");
    if (!patch) continue;
    const packs = read("data/packs.json") || [];
    for (const id of new Set([
      ...(patch.add || []).map((p) => p?.id),
      ...Object.keys(patch.change || {}),
    ])) {
      const pack = packs.find((p) => p.id === id);
      if (!pack) continue;
      const n = new Set(
        ["common", "rare", "basic"]
          .flatMap((slot) => pack[slot] || [])
          .map(Number),
      ).size;
      if (n < 9)
        problems.push(
          `${mod.manifest.name}: the pack ${id} has ${n} different card${n === 1 ? "" : "s"}; a pack needs at least 9.`,
        );
    }
  }
  // Relics (relics.json, relic Lua in relics/<key>.lua from trusted mods) and relic weights (weights.json): mod_hooks.py.
  files["mods/relics.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, "relics.json") || {},
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([p]) => /^relics\/[a-z0-9_]{2,40}\.lua$/.test(p))
                .map(([p, b]) => [p.slice(7, -4), utf8(b)]),
            )
          : {},
        // A relic's Python (relics/<key>.py, user 2026-12-07): its moments outside duels and run-wide totals; trusted mods only.
        python: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([p]) => /^relics\/[a-z0-9_]{2,40}\.py$/.test(p))
                .map(([p, b]) => [p.slice(7, -3), utf8(b)]),
            )
          : {},
      }))
      .filter(
        (e) =>
          Object.keys(e.data).length ||
          Object.keys(e.lua).length ||
          Object.keys(e.python).length,
      ),
  );
  // Curses (curses.json, user 2026-12-07): new ones join the bosses' curse pool; Lua in curses/<key>.lua from trusted mods.
  files["mods/curses.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, "curses.json") || {},
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([p]) => /^curses\/[a-z0-9_]{2,40}\.lua$/.test(p))
                .map(([p, b]) => [p.slice(7, -4), utf8(b)]),
            )
          : {},
      }))
      .filter((e) => Object.keys(e.data).length || Object.keys(e.lua).length),
  );
  files["mods/weights.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, "weights.json"),
      }))
      .filter((e) => e.data),
  );
  // The card randomizer's settings (randomizer.json, mod_randomizer.py; 2026-12-09).
  files["mods/randomizer.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, "randomizer.json"),
      }))
      .filter((e) => e.data),
  );
  // Deck rules (deck-rules.json, user 2026-12-09): deck sizes, copies and banlists that change during a run (mod_deck_rules.py).
  files["mods/deck-rules.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, "deck-rules.json"),
      }))
      .filter((e) => e.data),
  );
  // Run rules, progression, bosses, Challenge Levels and achievements (mod_hooks.py); rule Lua and Python only from
  // trusted mods.
  files["mods/rules.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        run: readJSON(mod.files, "run.json"),
        bosses: readJSON(mod.files, "bosses.json"),
        challenges: readJSON(mod.files, "challenges.json"),
        achievements: readJSON(mod.files, "achievements.json"),
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([p]) =>
                  /^(rules|bosses|challenges)\/[\w-]+\.(lua|py)$/.test(p),
                )
                .map(([p, b]) => [p, utf8(b)]),
            )
          : {},
      }))
      .filter((e) => e.run || e.bosses || e.challenges || e.achievements),
  );
  // Modes (modes.json, 2026-12-09): Easy / Endless tuning and new modes (mod_modes.py); modes/*.lua|py and rules/*.lua|py
  // of trusted mods are the Lua and Python their rules name (the Mod Maker's rule editor suggests rules/).
  files["mods/modes.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, "modes.json"),
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([p]) => /^(modes|rules)\/[\w-]+\.(lua|py)$/.test(p))
                .map(([p, b]) => [p, utf8(b)]),
            )
          : {},
      }))
      .filter((e) => e.data),
  );
  // Run timelines (timeline.json, user 2026-12-13): the run's duels, their tiers, bosses and opponents, and the stops
  // between them (run_timeline.py); timeline/*.lua|py and rules/*.lua|py of trusted mods are what its stops name.
  files["mods/timeline.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        id: mod.id,
        data: readJSON(mod.files, "timeline.json"),
        lua: trusted(mod)
          ? Object.fromEntries(
              [...mod.files]
                .filter(([p]) => /^(timeline|rules)\/[\w-]+\.(lua|py)$/.test(p))
                .map(([p, b]) => [p, utf8(b)]),
            )
          : {},
      }))
      .filter((e) => e.data),
  );
  // Characters (characters.json): mod_hooks.py adds and changes them while content.py loads.
  files["mods/characters.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        data: readJSON(mod.files, "characters.json"),
      }))
      .filter((e) => e.data),
  );
  // Python from trusted mods, and the list mod_hooks.py reads.
  // Its .py modules and the data they read (.json, .txt, .csv), also in subfolders (code/python/data/table.json is
  // Path(__file__).parent / 'data' / 'table.json' from commands.py).
  for (const mod of mods)
    if (trusted(mod))
      for (const [path, bytes] of mod.files)
        if (
          /^code\/python\/(?:[\w-]+\/){0,3}[\w-]+\.(?:py|json|txt|csv)$/.test(
            path,
          )
        )
          files[`mods/${pythonPackage(mod.id)}/${path.slice(12)}`] =
            utf8(bytes);
  files["mods/enabled.json"] = JSON.stringify(
    mods.map((m) => ({
      id: m.id,
      package: pythonPackage(m.id),
      name: m.manifest.name,
      version: m.manifest.version,
      trusted: trusted(m),
    })),
  );
  files["mods/block-cards.json"] = JSON.stringify(blockCards(mods));
  // The shop (shop.json, user 2026-12-10): items, prices and hooks in mod_shop_items.py; its "ui" in patchContent.
  files["mods/shop.json"] = JSON.stringify(
    mods
      .map((mod) => ({
        mod: mod.manifest.name,
        id: mod.id,
        data: readJSON(mod.files, "shop.json"),
      }))
      .filter((e) => e.data),
  );
  // Events and menus (their rewards and in-duel events), duel feats and the players' mod options (mod-events-merge.js).
  patchEventFiles(files, mods);
  edit("data/archetypes.json", (value) => ({
    ...value,
    archetypes: withModArchetypes(value.archetypes || [], mods),
  }));
  return files;
}
// The game's archetype list (data/archetypes.json, content.archetypes) plus the mods' own archetypes and the EDOPro ones
// mod cards are in: relic blocks ("set:<name>", mod_relic_blocks.py), effect texts and pack summaries then know them by
// name. Name Changer never offers them (name_changer false).
export function withModArchetypes(list, mods) {
  const have = new Set(list.map((a) => Number(a.setcode))),
    names = new Map(ARCHETYPES.map(([code, name]) => [code, name])),
    monsters = new Map(),
    own = modArchetypes(mods);
  for (const [code, name] of own) names.set(code, name);
  for (const { card } of modCards(mods).added)
    for (const code of card.data.setcodes || [])
      monsters.set(
        code,
        (monsters.get(code) || 0) + (card.data.type & 1 ? 1 : 0),
      );
  const codes = [
    ...new Set([...own.map((r) => r[0]), ...monsters.keys()]),
  ].filter((code) => !have.has(code) && names.has(code));
  return [
    ...list,
    ...codes.map((code) => ({
      setcode: code,
      name: names.get(code),
      monsters: monsters.get(code) || 0,
      name_changer: false,
      mod: true,
    })),
  ];
}
export const pythonPackage = (id) => "m_" + id.replace(/-/g, "_");

// starter-decks.json: {"add": [{"id", "name", "cards": [ids, 40-60]}], "change": {"<id>": {...}}, "remove": [ids]}. A new
// deck's box picture is assets/decks/<id>.jpg ("art" names another). A deck under 40 cards would leave the player who
// takes it unable to duel, so it is left out and named.
export function starterDecks(decks, mods, problems = []) {
  let out = decks;
  for (const mod of mods) {
    const patch = readJSON(mod.files, "starter-decks.json");
    if (!patch) continue;
    const add = [];
    for (const raw of patch.add || []) {
      const deck = {
        date: "2026-01-01",
        ...raw,
        id: String(raw?.id || "").trim(),
        cards: (raw?.cards || []).map(Number).filter(Number.isInteger),
      };
      if (!deck.id || !deck.name) {
        problems.push(
          `${mod.manifest.name}: a starter deck needs an "id" and a "name".`,
        );
        continue;
      }
      if (deck.cards.length < 40) {
        problems.push(
          `${mod.manifest.name}: the starter deck ${deck.name} has ${deck.cards.length} cards; it needs at least 40.`,
        );
        continue;
      }
      deck.art = deck.art || deck.id;
      add.push(deck);
    }
    out = applyPatch(out, { ...patch, add });
  }
  return out;
}

function giveStartingPack(
  files,
  { pack, character, loadout = 0, copies = 1 },
  problems,
  mod,
) {
  const n = Math.max(1, Math.min(4, Number(copies) || 1)),
    key = String(character);
  if (Number(loadout) === 0) {
    if (!("data/character-drafts.json" in files)) return;
    const drafts = JSON.parse(files["data/character-drafts.json"]);
    if (!drafts[key]) {
      problems.push(
        `${mod.manifest.name}: character ${character} has no starting packs to add to.`,
      );
      return;
    }
    drafts[key] = [...drafts[key], ...Array(n).fill(pack)];
    files["data/character-drafts.json"] = JSON.stringify(drafts);
  } else if (Number(loadout) === 1) {
    const variants = JSON.parse(files["data/character-variants.json"] || "{}"),
      v = variants.variants?.[key];
    if (!v) {
      problems.push(
        `${mod.manifest.name}: character ${character} has no second loadout.`,
      );
      return;
    }
    v.supporting_packs = [
      ...(v.supporting_packs || []),
      ...Array(n).fill(pack),
    ];
    files["data/character-variants.json"] = JSON.stringify(variants);
  } else
    problems.push(
      `${mod.manifest.name}: loadout ${loadout} does not exist yet (loadouts 3 and 4 come with the roster step).`,
    );
}
export function addToDeck(text, id, copies, section) {
  const lines = text.replace(/\r\n/g, "\n").split("\n"),
    marker = section === "extra" ? "#extra" : "#main";
  let at = lines.findIndex((l) => l.trim() === marker);
  if (at < 0) {
    lines.push(marker);
    at = lines.length - 1;
  }
  let end = at + 1;
  while (end < lines.length && /^\d+$/.test(lines[end].trim())) end++;
  lines.splice(end, 0, ...Array(copies).fill(String(id)));
  return lines.join("\n");
}

// ---- The interface's content.json ------------------------------------------------------------------------------------
// The shop screen's looks of every mod's shop.json "ui" (android/web/src/mods/mod-shop-ui.js draws them): later mods' values win,
// "hide" lists add up.
const SHOP_HIDE = [
  "reroll",
  "buy_all",
  "singles",
  "packs",
  "relics",
  "balance",
  "scorecard",
  "relic_ledger",
  "tour",
  "keeper",
];
export function mergeShopLooks(list) {
  const out = { labels: {}, hide: [] };
  for (const ui of list)
    if (ui && typeof ui === "object") {
      for (const k of ["keeper", "keeper_name", "background", "accent"])
        if (ui[k] != null) out[k] = String(ui[k]);
      Object.assign(out.labels, ui.labels || {});
      if (ui.lines && typeof ui.lines === "object")
        out.lines = { ...(out.lines || {}), ...ui.lines };
      out.hide.push(
        ...(Array.isArray(ui.hide) ? ui.hide : []).filter((h) =>
          SHOP_HIDE.includes(h),
        ),
      );
    }
  out.hide = [...new Set(out.hide)];
  return out;
}
export function patchContent(
  content,
  mods,
  problems = [],
  cardArt = new Set(),
) {
  const known = new Set(content.cards.map((c) => Number(c.id)));
  const { added, changed } = modCards(mods);
  for (const t of content.tokenCards || []) known.add(Number(t.id));
  const fresh = added
    .map((a) => a.card)
    .filter((card) => {
      if (known.has(card.id)) {
        problems.push(
          `Card ${card.id} already exists; change it with "change" instead of "add".`,
        );
        return false;
      }
      known.add(card.id);
      return true;
    });
  // "mod_card" marks the cards a mod adds: on Chain sometimes they ask when a monster is Summoned, an attack is declared
  // or an effect is activated, unless they set their own moments (duel-presentation.js MOD_CARD_MOMENTS; user, Dec 11).
  content.cards = applyPatch(content.cards, {
    add: fresh
      .filter((c) => !isToken(c))
      .map((c) => ({ ...c, mod_card: true })),
  });
  const tokens = fresh.filter(isToken);
  if (tokens.length)
    content.tokenCards = [...(content.tokenCards || []), ...tokens];
  for (const { id, change } of changed)
    content.cards = applyPatch(content.cards, { change: { [id]: change } });
  if (content.preconstructedDecks)
    content.preconstructedDecks = starterDecks(
      content.preconstructedDecks,
      mods,
    );
  if (Array.isArray(content.archetypes))
    content.archetypes = withModArchetypes(content.archetypes, mods);
  // The shop screen's looks (shop.json "ui", mod-shop-ui.js).
  const shopLooks = mods
    .map((mod) => readJSON(mod.files, "shop.json")?.ui)
    .filter(Boolean);
  if (shopLooks.length) content.modShop = mergeShopLooks(shopLooks);
  for (const card of [...content.cards, ...(content.tokenCards || [])])
    if (cardArt.has(Number(card.id)))
      card.image = `assets/cards/${card.id}.jpg`;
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
// loadIndex() and loadBucket(n) fetch the files; a full local copy of the game has no index, and needs nothing.
const CARD_NUMBER = /(?<![A-Za-z0-9_.])c?(\d{4,9})(?![0-9])/g;
export async function officialCardExtras(ids, loadIndex, loadBucket) {
  const out = { scripts: {}, data: {} },
    index = await loadIndex();
  if (!index?.ids?.length) return out;
  const listed = new Set(index.ids),
    n = index.buckets,
    buckets = new Map(),
    done = new Set();
  let wave = [...new Set([...ids].map(Number))].filter((id) => listed.has(id));
  while (wave.length) {
    const need = [...new Set(wave.map((id) => id % n))].filter(
      (b) => !buckets.has(b),
    );
    await Promise.all(
      need.map(async (b) => buckets.set(b, await loadBucket(b))),
    );
    const next = [];
    for (const id of wave) {
      if (done.has(id)) continue;
      done.add(id);
      const bucket = buckets.get(id % n) || {},
        row = bucket.d?.[id],
        script = bucket.s?.[`c${id}.lua`];
      if (row) {
        out.data[id] = row;
        if (row.alias) next.push(Number(row.alias));
      }
      if (script) {
        out.scripts[`c${id}.lua`] = script;
        for (const m of script.matchAll(CARD_NUMBER)) next.push(Number(m[1]));
      }
    }
    wave = [...new Set(next)].filter((id) => listed.has(id) && !done.has(id));
  }
  return out;
}
// A mod card with a real card's ID but no engine numbers of its own ("data"), as a card list from YGOPRODeck gives:
// the official card's Type bits (Tuner, Flip...), archetypes (setcodes: "Elemental HERO" searches) and alias, which the
// readable fields cannot say.
const OFFICIAL_KEYS = ["type", "setcodes", "alias"];
export function patchEngineData(data, mods) {
  const { added, changed } = modCards(mods);
  for (const { card, raw } of added) {
    const official = data[String(card.id)];
    // The Type bits only when the card stays a Monster, Spell or Trap as the mod wrote it.
    const keys = OFFICIAL_KEYS.filter(
      (k) =>
        k in (official || {}) &&
        (k !== "type" ||
          (Number(official.type) & 7) === (Number(card.data.type) & 7)),
    );
    data[String(card.id)] =
      official && !raw?.data
        ? {
            ...card.data,
            ...Object.fromEntries(keys.map((k) => [k, official[k]])),
          }
        : card.data;
  }
  for (const { id, change } of changed)
    if (change.data && data[id]) data[id] = { ...data[id], ...change.data };
  // CPU hints (cpu.json, mod-cpu.js): on each card's duel data as data[id].cpu.
  attachCpuHints(data, mods);
  return data;
}
// generated: {"c<id>.lua": text} written by Python for cards made from blocks.
// The Mod Maker's example card script (card-studio.js LUA_TEMPLATE): left on an imported real card it replaced the card's
// own effect (Kageaki on Discord, Dec 12: imported Mitsurugi Ritual Monsters were "bricks with no effect"), so such a
// card keeps the game's official script.
const MAKER_EXAMPLE =
  /-- Example: when this card is Normal Summoned, draw 1 card\./;
export function patchScripts(
  scripts,
  mods,
  generated = {},
  { trusted = (m) => !!m.trusted } = {},
) {
  Object.assign(scripts, generated);
  const global = [];
  for (const mod of mods)
    for (const [path, bytes] of mod.files) {
      if (!trusted(mod)) continue;
      const card = /^cards\/scripts\/(c(\d+)\.lua)$/.exec(path);
      if (card) {
        const text = utf8(bytes);
        if (!(
          isRealCardId(card[2]) &&
          scripts[card[1]] &&
          MAKER_EXAMPLE.test(text)
        ))
          scripts[card[1]] = text;
      }
      const rule = /^code\/lua\/([\w-]+\.lua)$/.exec(path);
      if (rule) {
        const name = `mod-${mod.id}-${rule[1]}`;
        scripts[name] = utf8(bytes);
        global.push(name);
      }
    }
  // Global Lua rules load with the game's own helpers (like rogue-rng.lua). Only the chunk that has utility.lua.
  if ("utility.lua" in scripts)
    for (const name of global)
      if (!scripts["utility.lua"].includes(`"${name}"`))
        scripts["utility.lua"] += `\nDuel.LoadScript("${name}")\n`;
  return scripts;
}

// ---- Texts ----------------------------------------------------------------------------------------------------------
// i18n/<lang>.json in a mod: {"ui": {"English": "translation"}, "cards": {"<id>": [name, text]}}.
export function patchLanguage(bundle, lang, mods) {
  for (const mod of mods) {
    const add = readJSON(mod.files, `i18n/${lang}.json`);
    if (!add) continue;
    if (add.ui) bundle.ui = { ...(bundle.ui || {}), ...add.ui };
    if (add.cards) bundle.cards = { ...(bundle.cards || {}), ...add.cards };
  }
  return bundle;
}
