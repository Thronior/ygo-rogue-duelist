// What each mod file holds, as forms (form.js), and how the pages are grouped. The names and rules follow
// docs/modding/MODDING.md in the game. Pictures, sounds and code sit on the thing they belong to.
// This is the biggest file of the Maker: every page (EDITORS near the end) declares the fields of one mod file, and the
// field `key`s ARE the names written into mod.json, cards/cards.json, packs.json, characters.json, relics.json,
// curses.json, weights.json, run.json, bosses.json, challenges.json, achievements.json, events.json, menus.json,
// ui/layout.json and the others. The game's mod loader (android/web/mod-*.js) and Python modules (mod_*.py) read those
// names, so never rename a key here. Field kinds (text, number, select, list, map, custom, ...) are drawn by form.js.
// Imported by app.js and nearly every editor module; it imports the editors, so keep new shared helpers out of cycles.
import {
  project,
  followKey,
  renameDeck,
  deckUsers,
  saveSoon,
} from "./store.js";
import { el } from "./form.js";
import { KIND_FIELDS, forgetKind, isLink } from "./card-kinds.js";
import { peekable } from "./card-peek.js";
import { folderField } from "./folders.js";
import { assetURL, moveAsset, removeAsset } from "./assets.js";
import { cardPicker } from "./card-picker.js";
import {
  cardPacksField,
  pickPacks,
  packPicture,
  RARITIES,
  rarityOption,
} from "./pack-pick.js";
import { duelistsField } from "./duelist-grid.js";
import { SHOP_PAGE, setShopChange } from "./pages/shop.js";
import { icon } from "./icons.js";
import {
  relicChips,
  duelistOptions,
  loadoutOptions,
  namePicker,
  relicList,
  relicOptions,
  relicKind,
} from "./pickers.js";
import { ask, toast as say } from "./ui.js";
import {
  addedToCard,
  allArchetypes,
  archetypeCode,
  cardArchetypes,
  customArchetypes,
  knownArchetype,
  ownArchetypes,
  parseArchetypeCode,
  archetypeCodeProblem,
  requiredArchetypes,
} from "./archetypes.js";
import {
  dropTranslations,
  moveTranslations,
  translationFields,
} from "./translations.js";
import {
  weightsSections,
  setWeightsChange,
  categoryOptions,
} from "./weights-editor.js";
import { opponentScene, duelScenes } from "./lib/opponent-backgrounds.js";
import { gameURL } from "./test-in-game.js";
import { depMenus, depText } from "./deps.js";
import { cosmeticEditors, COSMETIC_PAGES } from "./pages/cosmetics.js";
import { RANDOMIZER_PAGES, setRandomizerChange } from "./randomizer-editor.js";
import { eventsPlus } from "./pages/events-plus.js";
import { modesEditor, modeOptions } from "./pages/modes.js";
import { timelineEditor, timelineOptions } from "./pages/timeline.js";
import { starterDeckFields } from "./pages/starter-decks.js";
import { updateFields } from "./pages/mod-updates.js";
import {
  deckRulesEditor,
  packShopFields,
  relicShopFields,
  unlockField,
  achievementUnlocksField,
  setDeckShopChange,
} from "./deck-shop-editor.js";

// The game's exported data (cards, packs, relics, blocks, opponents...) that the pickers list; set by app.js at start.
// The first card id of the range reserved for mod cards (201,000,001 to 299,999,999).
const FIRST_MOD_CARD_ID = 201000001;
// Copies of one card a deck may hold.
const MAX_DECK_COPIES = 3;
// A Main Deck holds 40 to 60 cards.
const MIN_MAIN_DECK = 40;
const MAX_MAIN_DECK = 60;
// Most starting packs a loadout can have.
const MAX_STARTING_PACKS = 8;
// Most copies of a pack an old pack-side "starting" entry gives when it is moved to the duelist.
const MAX_MIGRATED_PACK_COPIES = 4;
// The highest Challenge Level of the game (levels 0-6); a higher one is the mod's own.
const LAST_GAME_LEVEL = 6;
// The mod icon: a square of this many px at most, and at most 1 MB (1024 * 1024 bytes).
const MOD_ICON_SIZE = 256;
const MAX_MOD_ICON_BYTES = 1048576;
// How many changed cards a changed game deck lists, and unknown cards a deck upload names.
const DECK_CHANGES_SHOWN = 12;
const UNKNOWN_CARDS_SHOWN = 5;
// Characters of a menu item's text shown in its one-line title.
const MENU_TEXT_PREVIEW = 40;
export let game = null;
// Called by app.js once the game's data has loaded.
export function setGame(data) {
  game = data;
}
// The Blockly editors (blocks-editor.js), set by app.js: open(...) opens one, text(...) describes a block effect in words.
let openBlocksFn = () => {},
  relicBlockText = () => "";
export function setBlockEditor(open, text) {
  openBlocksFn = open;
  relicBlockText = text;
}
// Opens the block editor for a card or relic effect.
export const openBlocks = (...args) => openBlocksFn(...args);
// "Test in a duel" (test-duel.js), set by app.js.
let duelTestFn = () => {};
export function setDuelTester(fn) {
  duelTestFn = fn;
}
// Opens "Test in a duel" for subject ({card: id} or {relic: key}).
export const testDuelFor = (subject) => duelTestFn(subject);

// ---- Lists to choose from (the game's own plus what this mod adds) --------------------------------------------------
// Card type names the game and the mod format use (cards.json "type"); "Token" counts as a monster here.
export const MONSTER_TYPES = [
  "Normal Monster",
  "Effect Monster",
  "Flip Effect Monster",
  "Fusion Monster",
  "Ritual Monster",
  "Ritual Effect Monster",
  "Spirit Monster",
  "Toon Monster",
  "Union Effect Monster",
  "Gemini Monster",
  // Load in the game since Dec 21 (mod-merge.js MONSTER_TYPES); summoned by their scripts (Pending input item 69;
  // Pendulum and Link: user, Dec 29, card-kinds.js).
  "Synchro Monster",
  "Synchro Tuner Monster",
  "Xyz Monster",
  "Pendulum Normal Monster",
  "Pendulum Effect Monster",
  "Link Monster",
  "Token",
];
export const CARD_TYPES = [...MONSTER_TYPES, "Spell Card", "Trap Card"];
// Monster Types (cards.json "race"); for Spells and Traps "race" holds the kind (SPELL_KINDS / TRAP_KINDS) instead.
export const RACES = [
  "Warrior",
  "Spellcaster",
  "Fairy",
  "Fiend",
  "Zombie",
  "Machine",
  "Aqua",
  "Pyro",
  "Rock",
  "Winged Beast",
  "Plant",
  "Insect",
  "Thunder",
  "Dragon",
  "Beast",
  "Beast-Warrior",
  "Dinosaur",
  "Fish",
  "Sea Serpent",
  "Reptile",
  "Psychic",
  "Divine-Beast",
  "Creator God",
  "Wyrm",
  "Cyberse",
  "Illusion",
];
export const ATTRIBUTES = [
  "DARK",
  "LIGHT",
  "EARTH",
  "WATER",
  "FIRE",
  "WIND",
  "DIVINE",
];
const SPELL_KINDS = [
    "Normal",
    "Quick-Play",
    "Continuous",
    "Equip",
    "Field",
    "Ritual",
  ],
  TRAP_KINDS = ["Normal", "Continuous", "Counter"];
// Relic categories (relics.json "tag").
const TAGS = ["offense", "healing", "draw", "economy", "other"];
// Game screens a mod's menus, buttons and screen styles can name.
const SCREENS = [
  "title",
  "characters",
  "draft",
  "routes",
  "shop",
  "duel",
  "ending",
  "collection",
  "achievements",
  "settings",
  "gallery",
  "stats",
  "relics",
  "cosmetics",
  "tutorial",
];
// The mod's JSON file at `path`, or {}.
const mine = (path) => project.files[path] || {};
// [id, label] option lists for pickers: the game's entries plus this mod's own (labelled "this mod").
const packs = () => [
  ...game.packs.map((pack) => [pack.id, `${pack.name} (${pack.id})`]),
  ...(mine("packs.json").add || [])
    .filter((pack) => pack.id)
    .map((pack) => [pack.id, `${pack.name || pack.id} (this mod)`]),
];
const characters = () => [
  ...game.characters.map((character) => [
    String(character.id),
    `${character.name} (${character.id})`,
  ]),
  ...(mine("characters.json").add || [])
    .filter((character) => character.key)
    .map((character) => [
      character.key,
      `${character.name || character.key} (this mod)`,
    ]),
];
// Opponents: the game's, plus this mod's duelists that are opponents (characters.json add[] with "opponent").
const opponents = () => [
  ...game.opponents.map((opponent) => [
    String(opponent.id),
    `${opponent.name} (${opponent.id})`,
  ]),
  ...(mine("characters.json").add || [])
    .filter((character) => character.key && character.opponent)
    .map((character) => [
      character.key,
      `${character.name || character.key} (this mod)`,
    ]),
];
// (relic options come from pickers.js)
const relics = () => relicOptions();
// The shop boost categories an opponent can give (the game's, then the mod's own from weights.json).
const shopCategoryOptions = () => {
  const own = Object.entries(mine("weights.json").shop_categories || {}).filter(
    ([k]) => !(game.shop?.categories || []).some((c) => c.key === k),
  );
  return [
    ...(game.shop?.categories || []).map((c) => [c.key, c.name]),
    ...own.map(([k, c]) => [k, `${c?.name || k} (this mod)`]),
  ];
};
// run.json duels "fill": false offers only the opponents named; left out, random ones fill the screen.
const fillField = {
  key: "fill",
  label: "Other opponents",
  type: "custom",
  narrow: true,
  render: (obj) => {
    const s = el(
      "select",
      {},
      el("option", { value: "", text: "Random ones fill up" }),
      el("option", { value: "false", text: "Only the named ones" }),
    );
    s.value = obj.fill === false ? "false" : "";
    s.onchange = () => {
      if (s.value) obj.fill = false;
      else delete obj.fill;
      changed();
    };
    return el(
      "div",
      { class: "field" },
      el("label", { text: "Other opponents" }),
      s,
    );
  },
};
// The mod's own menus (Menus page) and its dependencies', to pick instead of typing a menu ID (UX pass, Dec 10).
const menuIds = () => [
  ...Object.entries(project.files["menus.json"]?.menus || {}).map(
    ([id, menu]) => [id, menu?.title ? `${menu.title} (${id})` : id],
  ),
  ...depMenus(),
];
// Opponent decks by name (data/decks/index.json keys): "Tea Gardner · Tier 1", grouped by tier; tutorial-N are the
// Opening Duel decks (main deck only).
// Decks the game reads by file name (Tier 4, WCT 2004...) are named from game.gameDecks: "Aknadin · Tier 2".
const gameDeckOf = (key) =>
  (game.gameDecks || []).find((deck) => deck.name === key || deck.file === key);
// Readable name of a deck key ("Tea Gardner · Tier 1").
export const deckLabel = (key) => {
  let match = /^opponent-(\d+)-tier-(\d+)$/.exec(key);
  if (match)
    return `${game.opponents.find((opponent) => String(opponent.id) === match[1])?.name || "Opponent " + match[1]} · Tier ${match[2]}`;
  match = /^tutorial-(\d+)$/.exec(key);
  if (match) return `Opening Duel deck ${match[1]}`;
  const gameDeck = gameDeckOf(key);
  return gameDeck ? `${gameDeck.opponent} · Tier ${gameDeck.tier}` : key;
};
// The heading a deck is listed under in a picker.
const deckGroup = (key) => {
  const match = /-tier-(\d+)$/.exec(key);
  if (match) return `Tier ${match[1]}`;
  if (/^tutorial-/.test(key)) return "Opening Duel (first duel of a run)";
  const gameDeck = gameDeckOf(key);
  return gameDeck ? `Tier ${gameDeck.tier}` : "Other decks";
};
// [key, label, group] for every game deck, ordered by tier then name.
const decks = () =>
  game.decks
    .map((key) => [key, deckLabel(key), deckGroup(key)])
    .sort(
      (a, b) =>
        a[2].localeCompare(b[2]) ||
        a[1].localeCompare(b[1], undefined, { numeric: true }),
    );
// The Opening Duel picks 1 of these decks at random, so a card meant for it goes in all of them.
const openingDecks = () =>
  game.decks
    .filter((key) => /^tutorial-\d+$/.test(key))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
// A button that adds a card to every Opening Duel deck (card.decks = [{deck, copies}]).
const openingField = {
  key: "_opening",
  type: "custom",
  show: (card) => card.type !== "Token",
  render: (card, rerender) => {
    const all = openingDecks(),
      have = new Set((card.decks || []).map((entry) => entry.deck)),
      missing = all.filter((deckKey) => !have.has(deckKey));
    return el(
      "div",
      { class: "row" },
      el(
        "button",
        {
          type: "button",
          class: "add",
          disabled: !missing.length,
          onclick: () => {
            (card.decks ??= []).push(
              ...missing.map((deck) => ({ deck, copies: 1 })),
            );
            changed();
            rerender();
          },
        },
        icon("plus"),
        el("span", {
          text: missing.length
            ? `Put it in every Opening Duel deck (${missing.length} more)`
            : "In every Opening Duel deck",
        }),
      ),
      el("small", {
        class: "hint",
        text: `The first duel of a run uses 1 of ${all.length} decks at random.`,
      }),
    );
  },
};
// [kind, label] of the game's effect kinds a relic's "effect" can name.
const effectKinds = () =>
  game.effectKinds.map((effectKind) => [
    effectKind.kind,
    `${effectKind.kind}${effectKind.sample ? " — " + effectKind.sample : ""}`,
  ]);
// effectKinds plus effects only game relics use.
const relicEffects = () => [
  ...effectKinds(),
  ...[
    ...new Set(
      game.relics
        .map((relic) => relic.effect)
        .filter(
          (effect) =>
            effect &&
            !game.effectKinds.some((effectKind) => effectKind.kind === effect),
        ),
    ),
  ]
    .sort()
    .map((effect) => [effect, `${effect} (a game relic's effect)`]),
];
// Text -> lowercase id with "-" between words ("file" when empty), for suggested file names.
const slug = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "file";

// ---- Pictures and sounds on the things they belong to ---------------------------------------------------------------
// Paths "under assets/" (duelist portraits, achievement pictures) are stored without the "assets/" part, because
// the game adds it itself; toPath/toValue convert between the stored value and the file path.
const underAssets = {
  toPath: (value) => "assets/" + String(value).replace(/^assets\//, ""),
  toValue: (path) => path.replace(/^assets\//, ""),
};
// A sound picker field; new files are suggested under `folder`.
const sound = (key, label, folder = "assets/sfx/") => ({
  key,
  label,
  type: "asset",
  kind: "audio",
  placeholder: folder + "my-sound.mp3",
  suggest: (o, upload) => folder + upload.name,
});
// A picture picker field; new files are suggested under `folder`.
const picture = (key, label, folder) => ({
  key,
  label,
  type: "asset",
  kind: "image",
  placeholder: folder + "my-picture.png",
  suggest: (o, upload) => folder + upload.name,
});
// Preview URL of a mod file path, or null.
export const thumbOf = (path) => (path ? assetURL(path) : null);

// ---- Shared field kinds ---------------------------------------------------------------------------------------------
// A number that adds, or {"set": n} / {"multiply": f}: the way run rules change LP, coins, hands (run.json do.*).
const amount = (key, label) => ({
  key,
  label,
  type: "custom",
  render: (obj) => {
    const stored = obj[key],
      how =
        stored && typeof stored === "object"
          ? "set" in stored
            ? "set"
            : "multiply" in stored
              ? "multiply"
              : "add"
          : "add",
      number =
        stored && typeof stored === "object"
          ? (stored.set ?? stored.multiply ?? stored.add)
          : stored;
    const select = el(
        "select",
        { "aria-label": label + ": how" },
        ...["add", "set", "multiply"].map((how) =>
          el("option", {
            value: how,
            text: { add: "add", set: "set to", multiply: "multiply by" }[how],
          }),
        ),
      ),
      input = el("input", {
        type: "number",
        step: "any",
        value: number ?? "",
        "aria-label": label,
      });
    select.value = how;
    // "add" stores the plain number; "set" and "multiply" store {set: n} or {multiply: n}.
    const update = () => {
      const value = input.value === "" ? undefined : Number(input.value);
      if (value === undefined) delete obj[key];
      else
        obj[key] = select.value === "add" ? value : { [select.value]: value };
      changed();
    };
    select.onchange = update;
    input.oninput = update;
    return el(
      "div",
      { class: "field field-amount" },
      el("label", { text: label }),
      el("div", { class: "row" }, select, input),
    );
  },
  narrow: true,
});
// A number, or a range {"min", "max"}.
const range = (key, label, hint) => ({
  key,
  label,
  type: "custom",
  narrow: true,
  render: (obj) => {
    const stored = obj[key],
      min = el("input", {
        type: "number",
        placeholder: "from",
        value:
          stored && typeof stored === "object"
            ? (stored.min ?? "")
            : (stored ?? ""),
      }),
      max = el("input", {
        type: "number",
        placeholder: "to",
        value:
          stored && typeof stored === "object"
            ? (stored.max ?? "")
            : (stored ?? ""),
      });
    // Equal ends store one number; otherwise {min, max} with either one missing.
    const update = () => {
      const low = min.value === "" ? undefined : Number(min.value),
        high = max.value === "" ? undefined : Number(max.value);
      if (low === undefined && high === undefined) delete obj[key];
      else if (low === high) obj[key] = low;
      else
        obj[key] = {
          ...(low !== undefined ? { min: low } : {}),
          ...(high !== undefined ? { max: high } : {}),
        };
      changed();
    };
    min.oninput = update;
    max.oninput = update;
    return el(
      "div",
      { class: "field field-range" },
      el("label", { text: label }),
      el("div", { class: "row" }, min, max),
      hint ? el("small", { class: "hint", text: hint }) : null,
    );
  },
});
// A tick box whose state is read with on(obj) and stored with off(obj, checked).
const checkbox = (key, label, on, off) => ({
  key,
  label,
  type: "custom",
  narrow: true,
  render: (obj) => {
    const tick = el("input", { type: "checkbox" });
    tick.checked = on(obj);
    tick.onchange = () => {
      off(obj, tick.checked);
      changed();
    };
    return el(
      "div",
      { class: "field field-inline" },
      tick,
      el("label", { text: label }),
    );
  },
});
// Marks the project changed; onSchemaChange hands in the real function.
let changed = () => {};
// The archetypes a card is in besides those picked: what its name says, and which of them do not fit (EDOPro keeps 4).
function archetypeNote(card) {
  const all = cardArchetypes(card),
    named = all.filter(
      (archetype) => archetype.how === "name" && !archetype.dropped,
    ),
    official = all.filter(
      (archetype) => archetype.how === "data" && !archetype.dropped,
    ),
    dropped = all.filter((archetype) => archetype.dropped);
  return [
    official.length ? `Officially in ${quoted(official)}.` : "",
    named.length ? `By its name, also in ${quoted(named)}.` : "",
    dropped.length ? `Left out (4 at most): ${quoted(dropped)}.` : "",
    ownCodes(all),
  ]
    .filter(Boolean)
    .join(" ");
}
// The button under an Archetypes field. Loaded when tapped: archetype-list.js needs this module first.
const ARCHETYPE_LIST = {
  label: "All archetypes and set codes…",
  run: async () => (await import("./archetype-list.js")).openArchetypeList(),
};
const quoted = (list) =>
  list.map((archetype) => `"${archetype.name}"`).join(", ");
// The set codes of the mod's own archetypes among a card's: Lua scripts need them.
function ownCodes(list) {
  const own = new Set(ownArchetypes().map(([code]) => code)),
    mine = list.filter((entry) => !entry.dropped && own.has(entry.code));
  return mine.length
    ? `This mod's set code${mine.length > 1 ? "s" : ""}: ${mine.map(({ code, name }) => `"${name}" 0x${code.toString(16)}`).join(", ")}.`
    : "";
}
// The same line for a game card: what it is in already, and what does not fit.
function changedArchetypeNote(id, change) {
  const { official, joined, left } = addedToCard(id, change);
  return [
    official.length ? `Already in ${quoted(official)}.` : "",
    left.length ? `Left out (4 at most): ${quoted(left)}.` : "",
    ownCodes(joined),
  ]
    .filter(Boolean)
    .join(" ");
}
// Whose archetype a known name is: a required mod's, or EDOPro's.
const archetypeOwner = (name) => {
  const required = requiredArchetypes().find(
    (entry) => entry.name.toLowerCase() === name.toLowerCase(),
  );
  return required ? `"${required.mod}"'s` : "EDOPro's";
};
// "New archetype…": a name EDOPro does not have becomes the mod's own archetype, saved by name. Every card of the mod
// whose name holds it joins it, and relics and card effects can name it. Its set code is made from its name unless the
// box below gives one (user, Dec 14: made codes "could become an issue with multiple mods loaded"): saved in
// cards/cards.json "archetypes" as {name, code}. The same dialog with an archetype the mod already has changes its code.
// startName: the archetype whose code is to change (archetype-list.js).
export async function newArchetype(startName = "") {
  const input = el("input", {
    type: "text",
    value: startName,
    placeholder: "Shadow Knight",
    "aria-label": "Archetype name",
    spellcheck: "false",
  });
  const codeInput = el("input", {
    type: "text",
    placeholder: "0xa42",
    "aria-label": "Set code (optional)",
    spellcheck: "false",
  });
  const made = el("p", { class: "hint" });
  const own = () =>
    ownArchetypes().find(
      ([, n]) =>
        n.toLowerCase() ===
        input.value.trim().replace(/^"|"$/g, "").toLowerCase(),
    );
  const describe = () => {
    const name = input.value.trim().replace(/^"|"$/g, "");
    made.textContent = !name
      ? ""
      : knownArchetype(name)
        ? `${archetypeOwner(name)} archetype, set code 0x${archetypeCode(name).toString(16)}.`
        : own()
          ? `This mod's archetype, set code 0x${own()[0].toString(16)} now.`
          : `Made from its name: 0x${archetypeCode(name).toString(16)}.`;
  };
  input.oninput = describe;
  describe();
  queueMicrotask(() => (startName ? codeInput : input).focus());
  for (const box of [input, codeInput])
    box.onkeydown = (e) => {
      if (e.key === "Enter")
        box.closest(".modal")?.querySelector(".primary")?.click();
    };
  const ok = await ask({
    title: "New archetype",
    text: [
      'Its name, as cards write it in quotes: cards whose name holds it are in it (Shadow Knight: "Shadow Knight Captain").',
      input,
      "Set code (optional): leave it empty and the game makes one from the name, the same in every mod. Give your own (0xa00 to 0xfff is free of EDOPro's) when your Lua scripts use it, or when the Mod Manager says two archetypes share one.",
      codeInput,
      made,
    ],
    buttons: [
      { label: "Cancel", value: false },
      { label: "Make it", value: true, kind: "primary" },
    ],
  });
  const name = input.value.trim().replace(/^"|"$/g, "");
  if (!ok || !name) return null;
  if (knownArchetype(name)) {
    if (codeInput.value.trim())
      say(
        `"${name}" is ${archetypeOwner(name)} archetype: its set code stays 0x${archetypeCode(name).toString(16)}.`,
      );
    return archetypeCode(name);
  } // EDOPro has it already: that one
  if (codeInput.value.trim()) {
    const code = parseArchetypeCode(codeInput.value),
      why =
        code === null
          ? "is not a set code from 0x1 to 0xffff"
          : archetypeCodeProblem(code);
    if (why) {
      say(`"${codeInput.value.trim()}" ${why}: the archetype was not made.`);
      return null;
    }
    const other = customArchetypes().find(
      (entry) =>
        entry.code === code && entry.name.toLowerCase() !== name.toLowerCase(),
    );
    if (other)
      say(
        `"${other.name}" has the set code 0x${code.toString(16)} too: the duel would count them as one archetype.`,
      );
    const cards = (project.files["cards/cards.json"] ??= {}),
      list = Array.isArray(cards.archetypes)
        ? cards.archetypes
        : (cards.archetypes = []);
    const at = list.findIndex(
      (x) =>
        String(typeof x === "string" ? x : (x?.name ?? ""))
          .trim()
          .toLowerCase() === name.toLowerCase(),
    );
    const before = own()?.[0];
    const entry = { name, code: `0x${code.toString(16)}` };
    if (at >= 0) list[at] = entry;
    else list.push(entry);
    // Card effect blocks save an archetype as its set code ("setcode"): move this mod's to the new one. Relic blocks
    // ("set:<name>") and Fusion materials keep the name, so they follow by themselves; Lua scripts are the writer's.
    if (before !== undefined && before !== code) {
      let moved = 0;
      const walk = (v) => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object")
          for (const k of Object.keys(v)) {
            if (k === "setcode" && Number(v[k]) === before) {
              v[k] = code;
              moved++;
            } else walk(v[k]);
          }
      };
      for (const [path, value] of Object.entries(project.files))
        if (path.endsWith(".json")) walk(value);
      say(
        `"${name}" is 0x${code.toString(16)} now${moved ? `; ${moved} card effect setting${moved > 1 ? "s" : ""} moved with it` : ""}. Lua scripts that check 0x${before.toString(16)} need 0x${code.toString(16)}.`,
      );
    }
    saveSoon();
  }
  return own()?.[1] ?? name;
}
// After a rename followed into other settings, say so once.
const followed = (count) => {
  if (count)
    say(`Also changed it in ${count} other place${count > 1 ? "s" : ""}.`);
};
// app.js calls this once; it also passes the function on to the editors that keep their own copy.
export function onSchemaChange(fn) {
  changed = fn;
  setWeightsChange(fn);
  setRandomizerChange(fn);
  setDeckShopChange(fn);
  setShopChange(fn);
}

// Rewards, more moments, in-duel events, more conditions, options, feats, boss intros and curses (pages/events-plus.js).
const PLUS = eventsPlus({
  el,
  range,
  amount,
  picture,
  sound,
  changed: () => changed(),
  project,
  game: () => game,
  packs,
  relics: () => relics(),
  group: (...args) => group(...args),
});
// The "Only when" conditions of run.json rules, bosses and events (all must hold): duelist, opponent, loadout (stored
// as a number), Challenge Level range, duel number, boss duel, relic owned, mode, chance, plus those from events-plus.js.
const CONDITIONS = [
  {
    key: "character",
    label: "Character",
    type: "select",
    options: characters,
    rerender: true,
  },
  { key: "opponent", label: "Opponent", type: "select", options: opponents },
  // The picked duelist's own loadout names, as the weights rules show them (UX pass, Dec 10).
  {
    key: "loadout",
    label: "Loadout",
    type: "select",
    numeric: true,
    options: (o) => loadoutOptions(o.character),
  },
  range(
    "challenge_level",
    "Challenge Level",
    "Same number twice for one level.",
  ),
  range("duel", "Duel number (1-9, more with a run timeline)"),
  {
    key: "boss",
    label: "Boss duel",
    type: "custom",
    narrow: true,
    render: (obj) => {
      const select = el(
        "select",
        {},
        el("option", { value: "", text: "—" }),
        el("option", { value: "true", text: "Only boss duels" }),
        el("option", { value: "false", text: "Never boss duels" }),
      );
      select.value = obj.boss === undefined ? "" : String(obj.boss);
      select.onchange = () => {
        if (select.value === "") delete obj.boss;
        else obj.boss = select.value === "true";
        changed();
      };
      return el(
        "div",
        { class: "field" },
        el("label", { text: "Boss duel" }),
        select,
      );
    },
  },
  {
    key: "relic",
    label: "Only if the player owns this relic",
    type: "select",
    options: relics,
  },
  ...PLUS.conditions,
  { key: "mode", label: "Mode", type: "select", options: modeOptions },
  // The run timeline the run plays (timeline.json, pages/timeline.js).
  {
    key: "timeline",
    label: "Run timeline",
    type: "select",
    options: timelineOptions,
  },
  {
    key: "chance",
    label: "Chance (0-1)",
    type: "number",
    min: 0,
    max: 1,
    step: 0.05,
  },
];
// form.js's form(), set by app.js (avoids an import cycle).
let formOf = null;
export function setForm(formFn) {
  formOf = formFn;
}
// A custom field editing obj[key] (created when missing) as a titled box of fields from make(obj).
const group = (title, make, iconName) => (obj, rerender, key) => {
  const box = el(
    "fieldset",
    { class: "list group" },
    el("div", { class: "list-head" }, el("strong", { text: title })),
  );
  obj[key] ??= {};
  box.append(formOf(make(obj), obj[key], rerender));
  return box;
};
// The card that dealt the final blow of the duel won (duel_won / boss_won; user, Dec 12: "if a player used blue eyes to
// deal the final blow, the next opponent is kisara").
const pickBool = (key, label, blank, yes, no) => ({
  key,
  label,
  type: "custom",
  narrow: true,
  render: (obj) => {
    const s = el(
      "select",
      {},
      el("option", { value: "", text: blank }),
      el("option", { value: "true", text: yes }),
      el("option", { value: "false", text: no }),
    );
    s.value = obj[key] === undefined ? "" : String(obj[key]);
    s.onchange = () => {
      if (s.value === "") delete obj[key];
      else obj[key] = s.value === "true";
      changed();
    };
    return el("div", { class: "field" }, el("label", { text: label }), s);
  },
});
const FINAL_BLOW = {
  key: "final_blow",
  type: "custom",
  render: (obj, rerender) =>
    group("The final blow was dealt by", () => [
      {
        key: "card",
        label: "This card",
        type: "text",
        list: "dl-cards",
        numeric: true,
      },
      {
        key: "race",
        label: "or a monster of this Type",
        type: "select",
        empty: "Any",
        options: RACES,
      },
      {
        key: "attribute",
        label: "and Attribute",
        type: "select",
        empty: "Any",
        options: ATTRIBUTES,
      },
      {
        key: "archetype",
        label: "and archetype",
        type: "text",
        placeholder: "Blue-Eyes",
      },
      pickBool(
        "battle",
        "How",
        "By battle or an effect",
        "By battle",
        "By an effect",
      ),
    ])(obj, rerender, "final_blow"),
};
// The shared "Only when" box (stored as the object's "if").
const ifFields = {
  key: "if",
  label: "Only when",
  type: "custom",
  render: (obj, rerender) =>
    group("Only when (empty: always)", () =>
      ["duel_won", "boss_won"].includes(obj.when)
        ? [...CONDITIONS, FINAL_BLOW]
        : CONDITIONS,
    )(obj, rerender, "if"),
};

// [trigger, label] of the moments a run rule can fire at (run.json rules[].when).
const WHEN = [
  ["run_start", "A run starts"],
  ["duel_start", "A duel starts"],
  ["duel_won", "A duel is won"],
  ["duel_lost", "A duel is lost"],
  ["boss_won", "A boss is beaten"],
  ["run_won", "A run is won"],
  ["run_lost", "A run is lost"],
  ...PLUS.moments,
];
// Starting text of a new Lua / Python file the author creates for a rule or menu (not part of the format).
const RULE_LUA = () =>
  "-- Runs at the start of the duels this rule applies to.\n-- Player 0 is the player, 1 the opponent.\nDuel.Recover(0,500,REASON_EFFECT)\n";
// A removed relic or curse takes its Lua, Python and picture with it (Dragunfire's mod, Dec 14: a removed relic's Lua
// stayed, so players were asked to trust code that does nothing). Returns an undo.
function dropOwnFiles(dir, x) {
  if (!x?.key) return null;
  const texts = [`${dir}/${x.key}.lua`, `${dir}/${x.key}.py`]
    .filter((p) => project.text[p] != null)
    .map((p) => [p, project.text[p]]);
  const pics = (
    dir === "relics" && x.art && /\.(png|jpe?g|webp|gif)$/i.test(x.art)
      ? [`assets/relics/${x.art}`]
      : []
  )
    .filter((p) => project.assets[p])
    .map((p) => [p, project.assets[p]]);
  for (const [p] of texts) delete project.text[p];
  for (const [p] of pics) removeAsset(p);
  const restoreTexts = dropTranslations(dir, x.key);
  return () => {
    restoreTexts();
    for (const [p, t] of texts) project.text[p] = t;
    for (const [p, a] of pics) project.assets[p] = a;
  };
}
// A free file name rules/rule-<n>.lua (or .py) in the mod.
const ruleLuaPath = () => {
  let number = 1;
  while (project.text[`rules/rule-${number}.lua`] != null) number++;
  return `rules/rule-${number}.lua`;
};
// A rule's own Python (do.python): apply(run, info) runs at the rule's trigger in the game (mod_hooks.py _code).
const RULE_INFO = {
  run_start: "info: {'when': 'run_start'}",
  duel_start:
    "info: 'duel', 'boss', 'opponent', and 'lp', 'enemy_lp', 'hand', 'enemy_hand' (change these)",
  duel_won: "info: 'when', 'duel', 'boss', 'opponent', 'won'",
  duel_lost: "info: 'when', 'duel', 'boss', 'opponent', 'won'",
  boss_won: "info: 'when', 'duel', 'boss', 'opponent', 'won'",
  run_won:
    "info: 'when', 'won', 'profile' (the save: achievements and unlocks read 'mod:<name>' keys)",
  run_lost: "info: 'when', 'won', 'profile'",
};
// A one-line example body for each trigger's Python template.
const RULE_PY_EXAMPLE = {
  run_start: "    run['gold'] += 10  # 10 more coins\n",
  duel_start:
    "    info['enemy_lp'] -= 500  # the opponent starts with 500 LP less\n",
  duel_won: "    run['gold'] += 5\n",
  duel_lost: "    run['lp'] = max(1, run['lp'] - 500)\n",
  boss_won: "    run['gold'] += 25\n",
  run_won:
    "    info['profile']['mod:my_wins'] = info['profile'].get('mod:my_wins', 0) + 1\n",
  run_lost: "    pass\n",
};
// The Python template text for a trigger: explains what run and info hold.
const rulePy = (when) => () =>
  `# Runs when this rule's trigger happens (after the fields above).\n# run: the run (run['lp'], run['gold'] = coins, run['artifacts'] = relic keys, run['pool'] = card IDs, run['round']...)\n# ${RULE_INFO[when] || "info: what the trigger knows"}\ndef apply(run, info):\n${RULE_PY_EXAMPLE[when] || "    pass\n"}`;
// The first free rules/rule-<n>.py path for a new rule's Python file.
const rulePyPath = () => {
  let number = 1;
  while (project.text[`rules/rule-${number}.py`] != null) number++;
  return `rules/rule-${number}.py`;
};
// Starting text of a menu's JavaScript file.
const MENU_JS = () =>
  `// Runs each time this menu opens. root is the menu's box: add anything to it.\n// Also: close(), actions([...]) (the same actions as buttons), asset(path), toast(text), go(screen).\nexport default function({root, close, toast}) {\n  const button = document.createElement('button');\n  button.textContent = 'Say hello';\n  button.onclick = () => { toast('Hello from my mod!'); close(); };\n  root.append(button);\n}\n`;
// ---- Card lists picked like a deck (card-picker.js) -------------------------------------------------------------------
// A plain list (a new pack's "common"), or a change to a game list: {"+": [...], "-": [...]} (a changed pack) or two keys
// (a shop category's add_cards / remove_cards). The picker shows the result either way.
// A card-picker group over a plain list (get() reads it, set(list) writes it; undefined removes it).
const listGroup = (label, short, get, set) => ({
  label,
  short,
  ids: () => get() || [],
  add: (id) => {
    const list = [...(get() || [])];
    if (!list.includes(id)) list.push(id);
    set(list);
  },
  remove: (id) => {
    const list = (get() || []).filter((listed) => Number(listed) !== id);
    set(list.length ? list : undefined);
  },
});
// A card-picker group over "the game's list plus/minus this mod's changes": get() -> {plus, minus}, set({plus, minus}).
// Adding a card the mod removed earlier undoes the removal, and removing a game card records it in minus.
export function diffGroup(label, short, base, get, set) {
  base = (base || []).map(Number);
  const read = () => {
    const stored = get() || {};
    return {
      plus: (stored.plus || []).map(Number),
      minus: (stored.minus || []).map(Number),
    };
  };
  return {
    label,
    short,
    ids: () => {
      const diff = read(),
        minus = new Set(diff.minus);
      return [
        ...base.filter((id) => !minus.has(id)),
        ...diff.plus.filter((id) => !base.includes(id)),
      ];
    },
    add: (id) => {
      const diff = read();
      if (diff.minus.includes(id))
        diff.minus = diff.minus.filter((listed) => listed !== id);
      else if (!base.includes(id) && !diff.plus.includes(id))
        diff.plus.push(id);
      set(diff);
    },
    remove: (id) => {
      const diff = read();
      if (diff.plus.includes(id))
        diff.plus = diff.plus.filter((listed) => listed !== id);
      else if (base.includes(id) && !diff.minus.includes(id))
        diff.minus.push(id);
      set(diff);
    },
  };
}
// Picker group for one zone (common or rare) of a pack: a plain list for a new pack, or {"+": [...], "-": [...]}
// against the game's list for a changed game pack.
const packZone = (pack, zone, base, label, short) =>
  Array.isArray(pack[zone]) || !base
    ? listGroup(
        label,
        short,
        () => pack[zone],
        (list) => {
          if (list) pack[zone] = list;
          else delete pack[zone];
        },
      )
    : diffGroup(
        label,
        short,
        base[zone],
        () => ({ plus: pack[zone]?.["+"], minus: pack[zone]?.["-"] }),
        (diff) => {
          const change = {};
          if (diff.plus.length) change["+"] = diff.plus;
          if (diff.minus.length) change["-"] = diff.minus;
          if (Object.keys(change).length) pack[zone] = change;
          else delete pack[zone];
        },
      );
// A pack's cards come from two places: the pack's own lists and each mod card's "In packs" (mod-merge.js addToPack:
// Common goes to common, every other rarity to rare). The pack's picker shows both, so both screens agree (UX pass,
// Dec 10); taking out a card placed from its own screen removes that placement.
const placedIn = (packId, zone) =>
  (project.files["cards/cards.json"]?.add || [])
    .filter((card) =>
      (card.packs || []).some(
        (placement) =>
          (placement?.pack ?? placement) === packId &&
          ((placement?.rarity || "Common") === "Common") ===
            (zone === "common"),
      ),
    )
    .map((card) => Number(card.id));
// packId: a changed game pack's entry has no id of its own (its key is the id), so cards placed in a game pack from
// their own screen did not show on its page (player report, Dec 10).
const withPlacements = (pickerGroup, pack, zone, packId = pack.id) => ({
  ...pickerGroup,
  ids: () => [
    ...new Set([
      ...pickerGroup.ids().map(Number),
      ...(packId ? placedIn(packId, zone) : []),
    ]),
  ],
  remove: (id) => {
    if (packId && placedIn(packId, zone).includes(id)) {
      const card = project.files["cards/cards.json"].add.find(
        (candidate) => Number(candidate.id) === id,
      );
      card.packs = card.packs.filter(
        (placement) => (placement?.pack ?? placement) !== packId,
      );
      if (!card.packs.length) delete card.packs;
    }
    pickerGroup.remove(id);
  },
});
// The rarity of each card the mod puts in a pack's Rare slot: Rare, Super, Ultra or Secret Rare (player report, Dec 10:
// the pack page only offered Common and Rare). Pack-list cards keep it in the pack's "rarities" (mod-merge.js), cards
// placed from their own screen on the card. The game's own cards keep the game's rarities.
function rareRarities(pack, base, packId, rerender) {
  const listed = Array.isArray(pack.rare)
    ? pack.rare.map(Number)
    : (pack.rare?.["+"] || []).map(Number);
  const placed = (project.files["cards/cards.json"]?.add || []).filter((card) =>
    (card.packs || []).some(
      (placement) =>
        (placement?.pack ?? placement) === packId &&
        (placement?.rarity || "Common") !== "Common",
    ),
  );
  if (!listed.length && !placed.length) return el("span");
  const names = allCardNames();
  // A rarity select (every rarity above Common) that calls set on change.
  const pick = (value, set) => {
    const select = el(
      "select",
      { "aria-label": "Rarity" },
      ...RARITIES.slice(1).map(rarityOption),
    );
    select.value = value || "Rare";
    select.onchange = () => {
      set(select.value);
      changed();
    };
    return select;
  };
  const rows = [
    ...listed.map((id) => [
      id,
      pick(pack.rarities?.[String(id)]?.[0], (rarity) => {
        pack.rarities ??= {};
        if (rarity === "Rare") delete pack.rarities[String(id)];
        else pack.rarities[String(id)] = [rarity];
        if (!Object.keys(pack.rarities).length) delete pack.rarities;
      }),
    ]),
    ...placed.map((card) => {
      const placement = card.packs.find(
        (candidate) => (candidate?.pack ?? candidate) === packId,
      );
      return [
        Number(card.id),
        pick(placement.rarity, (rarity) => {
          placement.rarity = rarity;
        }),
      ];
    }),
  ];
  return el(
    "div",
    { class: "field wide pack-rarities" },
    el("label", { text: "Rarity of the Rare cards this mod adds" }),
    ...rows.map(([id, select]) =>
      el(
        "div",
        { class: "row" },
        el("span", { text: names.get(id) || `Card ${id}` }),
        select,
      ),
    ),
    el("small", {
      class: "hint",
      text: "Every rarity above Common comes from the pack's rare slot. The rarity is the card's label when the pack opens, sets its shine (Super, Ultra or Secret) and how often it is pulled: the % is its chance against a Rare card of the pack. Common cards go in the Common list above.",
    }),
  );
}
// Map(card id -> name) of the game's cards and this mod's.
const allCardNames = () =>
  new Map([
    ...game.cards.map((row) => [row[0], row[1]]),
    ...(project.files["cards/cards.json"]?.add || []).map((card) => [
      Number(card.id),
      card.name || "New card",
    ]),
  ]);
// The "Cards in the pack" picker.
function packCards(pack, base) {
  const box = el(
    "div",
    { class: "field" },
    el("label", { text: "Cards in the pack" }),
    el("small", {
      class: "hint",
      text: base
        ? "The game's cards are already in. Tap a card on the left to take it out, or drag it between Common and Rare; add others from All cards."
        : "At least nine different cards, with Level 1-4 monsters a Duelist can Normal Summon. Rare cards come less often. Drag a chosen card between Common and Rare to move it.",
    }),
  );
  const packId = base?.id ?? pack.id,
    lists = {
      common: packZone(pack, "common", base, "Common", "C"),
      rare: packZone(pack, "rare", base, "Rare", "R"),
    };
  const common = withPlacements(lists.common, pack, "common", packId),
    rare = withPlacements(lists.rare, pack, "rare", packId);
  // Dragging a card between Common and Rare (Dec 14): a card placed from its own screen changes its placement's rarity;
  // a card of the pack's lists moves list, and one moved to Common loses its Rare-slot rarity.
  const move = (id, from, to) => {
    const zone = to === rare ? "rare" : "common",
      was = zone === "rare" ? "common" : "rare";
    const c =
      packId &&
      (project.files["cards/cards.json"]?.add || []).find(
        (x) => Number(x.id) === id,
      );
    const at = c
      ? (c.packs || []).findIndex((x) => (x?.pack ?? x) === packId)
      : -1;
    if (at >= 0)
      c.packs[at] = {
        ...(typeof c.packs[at] === "object" ? c.packs[at] : { pack: packId }),
        rarity: zone === "rare" ? "Rare" : "Common",
      };
    if (lists[was].ids().map(Number).includes(id)) {
      lists[was].remove(id);
      lists[zone].add(id);
    } else if (at < 0) {
      lists[zone].add(id);
      lists[was].remove(id);
    }
    if (zone === "common" && pack.rarities?.[String(id)]) {
      delete pack.rarities[String(id)];
      if (!Object.keys(pack.rarities).length) delete pack.rarities;
    }
  };
  box.append(
    cardPicker({ groups: [common, rare], move, onChange: () => changed() }),
  );
  return box;
}
// ---- The game's shop categories (weights.json shop_categories, shop_category_boost; game: shop_rewards.py) --------------
// The category picked after a Duel features its cards in the shop, and its relics come shop_category_boost times as often.
const shopCat = (k) => game.shop?.categories.find((c) => c.key === k);
function shopBoost(o) {
  const input = el("input", {
    type: "number",
    min: "0",
    step: "0.5",
    placeholder: String(game.shop?.boost ?? 5),
  });
  if (o.shop_category_boost != null) input.value = o.shop_category_boost;
  input.onchange = () => {
    if (input.value === "") delete o.shop_category_boost;
    else o.shop_category_boost = Math.max(0, Number(input.value));
    changed();
  };
  return el(
    "div",
    { class: "field" },
    el("label", {
      text: "After a Duel, the picked category's relics come this many times as often",
    }),
    input,
    el("small", {
      class: "hint",
      text: `Empty: the game's ${game.shop?.boost ?? 5}. 1 turns the boost off.`,
    }),
  );
}
function shopCards(o, k) {
  const base = shopCat(k)?.cards;
  if (!base) o.only_cards = true;
  else delete o.only_cards;
  const group = diffGroup(
    "In this category",
    "",
    base,
    () => ({ plus: o.add_cards, minus: o.remove_cards }),
    (d) => {
      if (d.plus.length) o.add_cards = d.plus;
      else delete o.add_cards;
      if (d.minus.length) o.remove_cards = d.minus;
      else delete o.remove_cards;
    },
  );
  return el(
    "div",
    { class: "field" },
    el("label", { text: "Cards" }),
    el("small", {
      class: "hint",
      text: base
        ? "Cards the shop can feature for this category. The game's are already in: tap one to take it out."
        : "A new category holds exactly the cards you pick.",
    }),
    cardPicker({
      groups: [group],
      onChange: () => changed(),
      empty: "No cards: pick some from All cards.",
    }),
  );
}
// Each relic of a category has a strength (game 2026-12-07): strong takes the whole boost, medium and light a share of it
// (x5 / x3 / x2 at the game's 5). A relic new to a category is strong; "relic_tiers" in the mod sets the others.
const TIER_NAMES = { strong: "Strong", medium: "Medium", light: "Light" };
function shopRelics(o, k) {
  const base = shopCat(k)?.relics || [],
    baseTiers = shopCat(k)?.tiers || {};
  const shares = game.shop?.tier_shares || {
      strong: 1,
      medium: 0.5,
      light: 0.25,
    },
    boost = game.shop?.boost ?? 5;
  const times = (t) =>
    Math.round((1 + (boost - 1) * (shares[t] ?? 1)) * 10) / 10;
  const name = (r) => relicList().find((x) => x.key === r)?.name || r;
  const tiers = el("div");
  const drawTiers = () => {
    const list = o.relics || base;
    tiers.replaceChildren(
      ...list.map((r) => {
        const s = el(
          "select",
          { "aria-label": `${name(r)}: strength` },
          ...Object.keys(TIER_NAMES).map((t) =>
            el("option", { value: t, text: `${TIER_NAMES[t]} ×${times(t)}` }),
          ),
        );
        s.value = o.relic_tiers?.[r] || baseTiers[r] || "strong";
        s.onchange = () => {
          const t = { ...(o.relic_tiers || {}) };
          if (s.value === (baseTiers[r] || "strong")) delete t[r];
          else t[r] = s.value;
          if (Object.keys(t).length) o.relic_tiers = t;
          else delete o.relic_tiers;
          changed();
        };
        return el("div", { class: "row" }, el("span", { text: name(r) }), s);
      }),
    );
  };
  drawTiers();
  return el(
    "div",
    { class: "field" },
    el("label", { text: "Relics boosted after a Duel in this category" }),
    relicChips(
      () => o.relics || base,
      (next) => {
        if (
          JSON.stringify([...next].sort()) === JSON.stringify([...base].sort())
        )
          delete o.relics;
        else o.relics = next;
        delete o.add_relics;
        delete o.remove_relics;
        if (o.relic_tiers) {
          for (const r of Object.keys(o.relic_tiers))
            if (!next.includes(r)) delete o.relic_tiers[r];
          if (!Object.keys(o.relic_tiers).length) delete o.relic_tiers;
        }
        drawTiers();
        changed();
      },
      { label: "Add a relic…" },
    ),
    el("small", {
      class: "hint",
      text: "How strongly each relic is boosted: strong for relics about exactly this category, medium for close fits, light for loose ones.",
    }),
    tiers,
  );
}
// One-line title of a weights rule (relic, card category, single card or group, plus the duelist and multiplier).
function ruleTitle(rule) {
  const what = rule.relic
    ? relicList().find((relic) => relic.key === rule.relic)?.name || rule.relic
    : rule.card_category
      ? `Cards: ${categoryOptions(project.files["weights.json"]).find((option) => option[0] === rule.card_category)?.[1] || rule.card_category}`
      : rule.single
        ? `Card ${rule.single}`
        : rule.category
          ? `Group ${rule.category}`
          : "Rule";
  const who =
    rule.character != null
      ? ` · ${duelistOptions().find((option) => option[0] === String(rule.character))?.[1] || rule.character}`
      : "";
  return `${what}${who} · ×${rule.multiplier ?? 1}`;
}
// The "Do" fields of a run rule for its trigger: what it changes (run.json rules[].do.*). "count" adds 1 to a mod
// counter that achievements and unlocks read as mod:<name>; "lua" and "python" name files of the mod that run code.
const doFields = (when) => [
  ...(when === "run_start"
    ? [
        amount("lp", "Life points"),
        amount("coins", "Coins"),
        {
          key: "relics",
          label: "Relics to start with",
          type: "chips",
          options: relics,
          addLabel: "Add a relic…",
        },
        {
          key: "cards",
          label: "Cards added to the card pool",
          type: "ids",
          list: "dl-cards",
        },
      ]
    : []),
  ...(when === "duel_start"
    ? [
        amount("lp", "Your LP this duel"),
        amount("enemy_lp", "Opponent LP"),
        amount("hand", "Your opening hand"),
        amount("enemy_hand", "Opponent opening hand"),
        { key: "atk", label: "Your monsters gain ATK", type: "number" },
        { key: "def", label: "Your monsters gain DEF", type: "number" },
        {
          key: "enemy_atk",
          label: "Opponent monsters gain ATK",
          type: "number",
        },
        {
          key: "enemy_def",
          label: "Opponent monsters gain DEF",
          type: "number",
        },
        {
          key: "master_rule",
          label: "Master Rule",
          type: "select",
          numeric: true,
          options: [
            [1, "Master Rule 1 (the game's)"],
            [2, "Master Rule 2"],
          ],
        },
        {
          key: "lua",
          label: "Lua for this rule (code)",
          type: "code",
          pathKey: "lua",
          newPath: ruleLuaPath,
          template: RULE_LUA,
          placeholder: "rules/storm.lua",
          hint: "Runs at the start of each duel this rule applies to. Paste an EDOPro Lua snippet.",
        },
      ]
    : []),
  ...(["duel_won", "duel_lost", "boss_won"].includes(when)
    ? [
        amount("coins", "Coins"),
        { key: "heal", label: "Heal LP", type: "number" },
        amount("lp", "Life points"),
        {
          key: "next_opponent",
          type: "custom",
          render: (obj, rerender) =>
            group("Put on the next opponent screen", () => [
              {
                key: "opponents",
                label: "These opponents",
                type: "chips",
                options: opponents,
                addLabel: "Add an opponent…",
              },
              {
                key: "only",
                label: "Only them (no other opponents)",
                type: "bool",
                hint: "On a boss duel they replace the boss.",
              },
            ])(obj, rerender, "next_opponent"),
        },
      ]
    : []),
  ...PLUS.ruleRewards(when),
  {
    key: "count",
    label: "Add 1 to the counter",
    type: "text",
    placeholder: "bosses_beaten",
    hint: "Achievements and unlocks read it as mod:<name>.",
  },
  {
    key: "python",
    label:
      when === "duel_start"
        ? "Python for this rule, before the duel (code)"
        : "Python for this rule (code)",
    type: "code",
    pathKey: "python",
    ext: ".py",
    newPath: rulePyPath,
    template: rulePy(when),
    placeholder: "rules/my-rule.py",
    hint:
      when === "duel_start"
        ? "Runs as the duel is set up (LP, opening hands), before the Lua above runs in the duel. Anything the fields above cannot do."
        : "Runs at this trigger, after the fields above: anything they cannot do. Players are asked to trust the mod.",
  },
];
// Fields of one run rule: when, only-when conditions ("if") and what to do ("do").
const RULE = [
  { key: "when", label: "When", type: "select", options: WHEN, rerender: true },
  ifFields,
  {
    key: "do",
    label: "Do",
    type: "custom",
    render: (obj, rerender) =>
      group("Do", (rule) => doFields(rule.when))(obj, rerender, "do"),
  },
];

// ---- Cards (the Cards tab, card-studio.js) ----------------------------------------------------------------------------
// A card id from a typed id, "Name (id)" (from the datalist) or an exact game card name; null when unknown.
export const cardId = (value) => {
  const text = String(value || "").trim();
  if (/^\d+$/.test(text)) return Number(text);
  const match = /\((\d+)\)\s*$/.exec(text);
  if (match) return Number(match[1]);
  const row = game.cards.find(
    (candidate) => candidate[1].toLowerCase() === text.toLowerCase(),
  );
  return row ? row[0] : null;
};
// True for card types that are monsters.
const isMonster = (card) => MONSTER_TYPES.includes(card.type);
// A new card's art (cards/art-source/<id>.png or .jpg, kept in the Maker only): the card picture the game shows,
// cards/art/<id>.jpg, is made from it like the game's randomized cards (card-art.js). A changed game card's picture is
// a whole card picture that replaces the official one.
const ART_SOURCE = (id) =>
  ["png", "jpg"].map((extension) => `cards/art-source/${id}.${extension}`);
// The stored art-source file of a mod card, if any (png or jpg).
export const artSourcePath = (id) =>
  ART_SOURCE(id).find((path) => project.assets[path]);
// The picture field of a card. With an id (a changed game card): the whole card picture, stored as cards/art/<id>.jpg or
// .png. Without (a new card): the illustration alone, stored as cards/art-source/<id>.* inside the Maker only; the exported
// cards/art/<id>.jpg is made from it (card-art.js). `uploaded` removes the other extension so only one file stays.
const cardArt = (id) =>
  id != null
    ? {
        key: "_art",
        label: "Card picture (the whole card)",
        type: "asset",
        kind: "image",
        own: true,
        fixed: () =>
          ["jpg", "png"]
            .map((extension) => `cards/art/${id}.${extension}`)
            .find((path) => project.assets[path]) || `cards/art/${id}.jpg`,
        suggest: (o, f, ext) =>
          `cards/art/${id}.${ext === "png" ? "png" : "jpg"}`,
        uploaded: (o, path) => {
          for (const extension of ["jpg", "png"]) {
            const otherPath = path.replace(/\.(jpg|png)$/, "." + extension);
            if (otherPath !== path) delete project.assets[otherPath];
          }
        },
        hint: "A whole card picture (288 × 420 or larger) that replaces the official one.",
      }
    : {
        key: "_art",
        label: "Card art",
        type: "asset",
        kind: "image",
        own: true,
        fixed: (card) => artSourcePath(card.id) || ART_SOURCE(card.id)[0],
        suggest: (card, f, ext) =>
          card.id
            ? `cards/art-source/${card.id}.${ext === "png" ? "png" : "jpg"}`
            : null,
        need: "Give the card an ID first.",
        uploaded: (card, path) => {
          for (const candidate of ART_SOURCE(card.id))
            if (candidate !== path) delete project.assets[candidate];
        },
        hint: "Only the illustration: the card is drawn around it with the game's own frames, like its randomized cards. Until then the art box stays empty.",
      };
// Dec 23b: a card whose effect wins the duel picks the finale (docs/modding/MODDING.md "Win animations"). The names
// a mod's code/main.js registers with api.winAnimation({id: ...}) are offered too.
const WIN_ANIMATIONS = [
  ["pieces", "The Exodia finale with these cards"],
  ["countdown", "The Final Countdown finale with this card"],
  ["none", "No finale (the usual end of a duel)"],
];
const codeWinAnimations = () =>
  [
    ...String(project.text?.["code/main.js"] || "").matchAll(
      /winAnimation\(\s*\{[^}]*?\bid\s*:\s*["'`]([\w-]+)["'`]/g,
    ),
  ].map((m) => [m[1], `${m[1]} (code/main.js)`]);
const winFields = [
  {
    key: "win_animation",
    label: "Win animation",
    type: "select",
    empty: "The Exodia finale (the default)",
    options: () => [...WIN_ANIMATIONS, ...codeWinAnimations()],
    hint: 'When this card\'s effect wins the duel (Duel.Win in its Lua script). The script can also name one: Duel.Win(tp,WIN_REASON_EXODIA,"name").',
  },
  {
    key: "win_cards",
    label: "Cards the finale shows",
    type: "ids",
    hint: "Card IDs, in order. Empty: the cards the effect revealed (Duel.ConfirmCards) before the win, else this card.",
  },
];
// Field lists for the card studio's tabs (basics, stats, ...). renamed(old) is called when the id changes and
// retitled(old) when the name changes.
export const CARD_FIELDS = ({ renamed, retitled = () => {} }) => ({
  win: winFields,
  basics: [
    // The Archetypes note follows the name ("Red-Eyes ..." is a "Red-Eyes" card): its chips redraw (form.js box.redraw).
    {
      key: "name",
      label: "Name",
      type: "text",
      placeholder: "Skybound Dragon",
      after: (card, old) => {
        if (old && old !== card.name) retitled(old);
        document
          .querySelectorAll(".relic-chips")
          .forEach((chips) => chips.redraw?.());
      },
    },
    {
      key: "id",
      label: "Card ID",
      type: "number",
      hint: "Your own range: 201,000,000 to 299,999,999.",
      after: (card, old) => {
        if (old && old !== card.id) renamed(old);
      },
    },
    {
      key: "type",
      label: "Card type",
      type: "select",
      options: CARD_TYPES,
      rerender: true,
      after: (card) => {
        // A Spell or Trap has no Attribute, Level or stats, and its "race" is its kind; a monster's is its Type.
        if (isMonster(card)) {
          if (!RACES.includes(card.race)) card.race = "Warrior";
          card.attribute ??= "DARK";
        } else {
          for (const field of ["attribute", "level", "atk", "defense"])
            delete card[field];
          if (
            !(card.type === "Spell Card" ? SPELL_KINDS : TRAP_KINDS).includes(
              card.race,
            )
          )
            card.race = "Normal";
        }
        forgetKind(card);
        // Summon settings that only fit the old type go with it (card-studio.js summonBox).
        if (!/Fusion/.test(card.type)) delete card.materials;
        if (card.type !== "Spell Card" || card.race !== "Ritual")
          delete card.ritual_for;
      },
    },
    {
      key: "race",
      label: "Type",
      type: "select",
      options: RACES,
      show: isMonster,
    },
    // Eriko on Discord, Dec 17 (user, Dec 19: "yes"): new subtypes like Toon or Spirit (mod-merge.js cardSubtype).
    {
      key: "subtype",
      label: "Subtype",
      type: "text",
      placeholder: "None",
      show: (c) => isMonster(c) && c.type !== "Token",
      hint: "Like Toon or Spirit. Spirit, Toon, Union, Gemini, Tuner or Flip make it one for real. Any other name is your own: the type line says it ([Dragon/Manga/Effect]) and blocks, relics and Lua pick it by name, like an archetype.",
    },
    {
      key: "race",
      label: "Spell kind",
      type: "select",
      options: SPELL_KINDS,
      show: (card) => card.type === "Spell Card",
      rerender: true,
      after: (card) => {
        if (card.race !== "Ritual") delete card.ritual_for;
      },
    },
    {
      key: "race",
      label: "Trap kind",
      type: "select",
      options: TRAP_KINDS,
      show: (card) => card.type === "Trap Card",
    },
    {
      key: "attribute",
      label: "Attribute",
      type: "select",
      options: ATTRIBUTES,
      show: isMonster,
    },
    {
      key: "level",
      label: "Level",
      type: "number",
      min: 0,
      max: 13,
      show: isMonster,
      hint: (card) =>
        isLink(card)
          ? "Its Link Rating."
          : card.type === "Xyz Monster"
            ? "Its Rank."
            : "",
    },
    { key: "atk", label: "ATK", type: "number", step: 50, show: isMonster },
    {
      key: "defense",
      label: "DEF",
      type: "number",
      step: 50,
      show: (card) => isMonster(card) && !isLink(card),
    },
    ...KIND_FIELDS,
    cardArt(),
    {
      key: "desc",
      label: "Card text",
      type: "textarea",
      hint: "Leave it empty when the effect is made of blocks: the game writes the text, in every language.",
    },
    // OCTO on Discord, Dec 11: "when you create a "Red-Eyes" Fusion card ... easily assign it to the "Red-Eyes" archetype".
    // Saved as set codes, or as names for the mod's own new archetypes (mod-merge.js normalizeCard). User, Dec 11:
    // "archetypes should work with names only ... it should also work with new archetypes": the name counts too (archetypes.js).
    {
      key: "archetypes",
      label: "Archetypes",
      type: "chips",
      options: () => allArchetypes().map(([code, name]) => [code, name]),
      addLabel: "Add an archetype…",
      empty: "None picked",
      create: { label: "New archetype…", run: () => newArchetype() },
      more: ARCHETYPE_LIST,
      note: archetypeNote,
      hint: 'Its name counts already ("Red-Eyes Inferno Dragon" is a "Red-Eyes" card): pick only what the name does not say.',
    },
    {
      ...checkbox(
        "archetypes_by_name",
        "Not in the archetypes its name says",
        (card) => card.archetypes_by_name === false,
        (card, checked) => {
          if (checked) card.archetypes_by_name = false;
          else delete card.archetypes_by_name;
        },
      ),
      show: (card) =>
        card.archetypes_by_name === false ||
        cardArchetypes({
          ...card,
          archetypes: [],
          archetypes_by_name: true,
        }).some((archetype) => archetype.how === "name"),
    },
  ],
  where: [
    {
      key: "_token",
      type: "custom",
      show: (card) => card.type === "Token",
      render: (card) =>
        el("p", {
          class: "hint wide",
          text: `A token is in no pack or deck: card effects make it, e.g. Duel.CreateToken(tp,${card.id || "<its ID>"}) in a card's Lua script. Give it the name, Type, Attribute, Level, ATK and DEF the token should have.`,
        }),
    },
    {
      key: "_packLists",
      type: "custom",
      show: (card) => card.type !== "Token",
      render: (card) => {
        const id = Number(card.id),
          inPacks = (project.files["packs.json"]?.add || []).filter((pack) =>
            [
              ...(Array.isArray(pack.common) ? pack.common : []),
              ...(Array.isArray(pack.rare) ? pack.rare : []),
            ]
              .map(Number)
              .includes(id),
          );
        return inPacks.length
          ? el("p", {
              class: "hint wide",
              text: `Also in ${inPacks.map((pack) => `${pack.name || pack.id} (${(pack.rare || []).map(Number).includes(id) ? "Rare" : "Common"})`).join(", ")}: set on the Packs page.`,
            })
          : el("span");
      },
    },
    // Several packs at once, picked by their pictures, each with its rarity (user, Dec 10; pack-pick.js).
    {
      key: "packs",
      show: (card) => card.type !== "Token",
      type: "custom",
      render: (card, rerender) => cardPacksField(card, rerender, changed),
    },
    {
      key: "decks",
      show: (card) => card.type !== "Token",
      label: "In opponent decks",
      icon: "deck",
      type: "list",
      itemLabel: "Deck",
      addLabel: "Put it in a deck",
      fields: [
        { key: "deck", label: "Deck", type: "select", options: decks },
        { key: "copies", label: "Copies", type: "number", min: 1, max: 3 },
        {
          key: "section",
          label: "Section",
          type: "select",
          empty: "Main Deck",
          options: [["extra", "Extra Deck (Fusion Monsters only)"]],
        },
      ],
      title: (entry) =>
        entry.deck
          ? `${deckLabel(entry.deck)} × ${entry.copies || 1}${entry.section === "extra" ? " (Extra Deck)" : ""}`
          : "Deck",
      copy: false,
    },
    openingField,
  ],
});
// A changed game card's "Only the artwork" (Discord, Dec 10: an uploaded picture replaced the whole card; "will add an
// option for just changing the card artwork"): the art is kept in the Maker (cards/art-source/<id>), and the card's
// picture, cards/art/<id>.jpg, is its own picture with that art in the art box (card-studio.js storeChangedArt, through
// onArt). A changed card uses one or the other: each field hides while the other one holds a picture.
// True when the card's picture was made from an art-only upload (so the whole-picture field hides).
const artOnly = (id) => project.assets[`cards/art/${id}.jpg`]?.artOnly;
// The "Only the artwork" field of a changed game card; onArt() redraws the card picture after an upload or removal.
const cardArtOnly = (id, onArt) => ({
  key: "_artonly",
  label: "Only the artwork",
  type: "asset",
  kind: "image",
  own: true,
  fixed: () => artSourcePath(id) || ART_SOURCE(id)[0],
  // Discord Dec 19 #52 (Yoshi, Dec 17: "is it possible to just change a card image and leave the rest untouched? ... i dont
  // find it"): a card picture made from art whose art file was then deleted (Pictures & sounds) hid both picture fields.
  // This one now also shows then, and the whole-card one shows whenever no art file is there.
  show: () =>
    !!artSourcePath(id) ||
    artOnly(id) ||
    !["jpg", "png"].some(
      (extension) => project.assets[`cards/art/${id}.${extension}`],
    ),
  suggest: (o, f, ext) =>
    `cards/art-source/${id}.${ext === "png" ? "png" : "jpg"}`,
  uploaded: (o, path) => {
    for (const candidate of ART_SOURCE(id))
      if (candidate !== path) delete project.assets[candidate];
    onArt?.();
  },
  removed: () => onArt?.(true),
  hint: "Art for the art box: the card keeps its own name, frame, stars and text, and only its artwork changes.",
});
// The pictures come first (Discord Dec 19 #52): changing only a card's picture is the most common change.
export const CHANGE_FIELDS = (base, id, { onArt } = {}) => [
  cardArtOnly(id, onArt),
  { ...cardArt(id), show: () => !artSourcePath(id) },
  { key: "name", label: "Name", type: "text", placeholder: base.name || "" },
  // User, Dec 26: a game card in a mod's archetype on top of its own (mod-merge.js addedArchetypes).
  {
    key: "archetypes",
    label: "Archetypes",
    type: "chips",
    options: () => allArchetypes(),
    addLabel: "Add an archetype…",
    empty: "None added",
    create: { label: "New archetype…", run: () => newArchetype() },
    more: ARCHETYPE_LIST,
    note: (change) => changedArchetypeNote(id, change),
    hint: "Added to the ones the card is in already, while your mod is on. A card is in 4 at most.",
  },
  {
    key: "atk",
    label: "ATK (text)",
    type: "number",
    placeholder: base.atk ?? "",
    show: () => MONSTER_TYPES.includes(base.type),
  },
  {
    key: "defense",
    label: "DEF (text)",
    type: "number",
    placeholder: base.defense ?? "",
    show: () => MONSTER_TYPES.includes(base.type),
  },
  {
    key: "desc",
    label: "Card text",
    type: "textarea",
    rows: 6,
    base: base.desc || "",
    placeholder: base.desc || "",
    hint: "Starts as the game's text: edit it here. Empty it to go back to the game's text.",
  },
  {
    key: "data",
    label: "What duels use (EDOPro data)",
    type: "json",
    hint: 'Change it with the text and stats, e.g. {"attack": 500, "defense": 400, "level": 4}.',
  },
];
// The lowest free id from 201,000,001 (the range reserved for mod cards).
export function nextCardId() {
  const used = new Set(
    (mine("cards/cards.json").add || []).map((card) => Number(card.id)),
  );
  let id = FIRST_MOD_CARD_ID;
  while (used.has(id)) id++;
  return id;
}

// ---- Relics -----------------------------------------------------------------------------------------------------------
// A picker of card names for a relic's signature cards (stored under `key`).
const signatures = (key = "cards", label = "Signature cards") => ({
  key,
  label,
  type: "custom",
  render: (entry) =>
    el(
      "div",
      { class: "field wide" },
      el("label", { text: label }),
      namePicker(
        () => entry[key],
        (names) => {
          if (names.length) entry[key] = names;
          else delete entry[key];
          changed();
        },
        { label },
      ),
    ),
});
// A new relic's Lua starts with a working example in today's relic API (Discord, Dec 12: a player's relic added its card
// with no animation, and ChatGPT's tries at a start-of-duel trigger failed; Dec 27, item 69: the old start-of-duel example
// picked a random card and never checked first). It checks in its condition that there is a card to take, lets the
// player choose it and shows the relic when it acts. Relic.Show / Relic.Forecast: the game's mod_hooks.relic_block; the
// guide's "Writing Lua relic scripts" has the other moments and a stat example.
// Starting text of a relic's Lua file (runs in every duel while the relic is owned; player 0 is the human).
const RELIC_LUA = (key) =>
  [
    `-- Relic ${key}: runs as each duel is set up, while the player owns it. The player is 0, the opponent 1.`,
    "-- Relic.Show(): this relic's picture appears over the field; call it when the relic acts.",
    "-- ATK/DEF effects (EFFECT_UPDATE_ATTACK...) show in monster windows and the deck builder by themselves; a boost",
    '-- given when a monster is Summoned also needs Relic.Forecast. Guide: "Writing Lua relic scripts".',
    '-- Example: once per duel, during your Standby Phase, add 1 "Dark Magician" (card ID 46986414) from your Deck to',
    "-- your hand. The condition checks first that there is one, so the relic never acts with nothing to show.",
    "local used=false",
    "local function wanted(c) return c:IsCode(46986414) and c:IsAbleToHand() end",
    "local e=Effect.GlobalEffect()",
    "e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)",
    "e:SetCode(EVENT_PHASE_START|PHASE_STANDBY)",
    "e:SetCondition(function()",
    "\treturn not used and Duel.GetTurnPlayer()==0",
    "\t\tand Duel.IsExistingMatchingCard(wanted,0,LOCATION_DECK,0,1,nil)",
    "end)",
    "e:SetOperation(function(e)",
    "\tused=true",
    "\tRelic.Show()",
    "\tDuel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND)",
    "\tlocal g=Duel.SelectMatchingCard(0,wanted,0,LOCATION_DECK,0,1,1,nil)",
    "\tDuel.SendtoHand(g,nil,REASON_EFFECT)",
    "\tDuel.ConfirmCards(1,g)",
    "\tDuel.ShuffleDeck(0)",
    "end)",
    "Duel.RegisterEffect(e,0)",
    "",
  ].join("\n");
// A relic's picture: a file in assets/relics/ (stored as the file name) or a card's name to use that card's art.
const relicArt = {
  key: "art",
  label: "Picture (square)",
  type: "asset",
  kind: "image",
  own: true,
  square: true,
  toPath: (value) =>
    /\.(png|jpe?g|webp|gif)$/i.test(value) ? `assets/relics/${value}` : null,
  toValue: (path) => path.replace(/^assets\/relics\//, ""),
  suggest: (relic, f, ext) =>
    relic.key ? `assets/relics/${relic.key}.${ext}` : null,
  need: "Give the relic a key first.",
  placeholder: "storm-charm.png, or a card's name",
  list: "dl-card-names",
  hint: "Upload a picture (assets/relics/), make one from any card's art (From a card…), or write a card's name. With none, the game shows Time Wizard's art.",
  make: async (r) => (await import("./pack-art.js")).makeRelicPicture(r),
  makeLabel: "From a card…",
  makeTitle:
    "Use the art of any card (the game's or this mod's) as the relic's picture",
};
// Relic kinds (user, 2026-12-07): a shadow relic's key starts with "cursed_" (the game knows them by it); a fused relic
// lists the relics it is made of in "fused_from".
const kindOf = (relic) =>
  relic.shadow || String(relic.key || "").startsWith("cursed_")
    ? "shadow"
    : Array.isArray(relic.fused_from)
      ? "fused"
      : "normal";
const KIND_HINT = {
  normal: "Sold in shops and offered as rewards.",
  fused:
    "The player never buys it: once they own its pieces, the pieces fuse into it, like the game's fused relics.",
  shadow:
    "Offered after boss duels beside the game's shadow relics, never sold in shops. Its key starts with cursed_.",
};
// A relic's picture and code files follow its key, and so does every use of the key (store.js followKey).
// Called when a relic's key changes.
function moveRelicFiles(relic, old) {
  if (!old || old === relic.key) return;
  followed(followKey(old, relic.key, { skip: relic }));
  moveTranslations("relics", old, relic.key);
  for (const extension of ["png", "jpg", "jpeg", "webp", "gif"])
    if (relic.art === `${old}.${extension}`) {
      moveAsset(
        `assets/relics/${old}.${extension}`,
        `assets/relics/${relic.key}.${extension}`,
      );
      relic.art = `${relic.key}.${extension}`;
    }
  for (const extension of ["lua", "py"])
    if (project.text[`relics/${old}.${extension}`] != null) {
      project.text[`relics/${relic.key}.${extension}`] =
        project.text[`relics/${old}.${extension}`];
      delete project.text[`relics/${old}.${extension}`];
    }
}
// The Kind buttons. Shadow adds the "cursed_" key prefix and drops the price (never sold); leaving shadow strips the
// prefix; fused starts an empty fused_from. The relic's files and every use of its key follow (moveRelicFiles).
const relicKindField = {
  key: "_kind",
  type: "custom",
  render: (relic, rerender) => {
    const now = kindOf(relic);
    const setKind = (kind) => {
      if (kind === now) return;
      const old = relic.key;
      delete relic.shadow;
      delete relic.needed;
      if (kind === "fused") relic.fused_from ??= [];
      else delete relic.fused_from;
      if (kind === "shadow") {
        relic.shadow = true;
        delete relic.price;
        if (relic.key && !relic.key.startsWith("cursed_"))
          relic.key = "cursed_" + relic.key;
      } else if (relic.key?.startsWith("cursed_") && relic.key.length > 9)
        relic.key = relic.key.slice(7); // drops "cursed_" (7 characters)
      moveRelicFiles(relic, old);
      changed();
      rerender();
    };
    const kindButton = (kind, label, tip) =>
      el(
        "button",
        {
          type: "button",
          class: "kind-" + kind,
          "aria-pressed": String(now === kind),
          title: tip,
          onclick: () => setKind(kind),
        },
        el("span", { text: label }),
      );
    return el(
      "div",
      { class: "field wide" },
      el("label", { text: "Kind" }),
      el(
        "div",
        { class: "kind-switch", role: "group", "aria-label": "Kind of relic" },
        kindButton("normal", "Normal relic", KIND_HINT.normal),
        kindButton("fused", "Fused relic", KIND_HINT.fused),
        kindButton("shadow", "Shadow relic", KIND_HINT.shadow),
      ),
      el("small", { class: "hint", text: KIND_HINT[now] }),
    );
  },
};
const fusedFields = [
  {
    key: "_pieces",
    type: "custom",
    show: (relic) => kindOf(relic) === "fused",
    render: (relic, rerender) =>
      el(
        "div",
        { class: "field wide" },
        el("label", { text: "Made of (2 relics or more)" }),
        relicChips(
          () => relic.fused_from || [],
          (pieces) => {
            relic.fused_from = pieces;
            if (
              relic.needed != null &&
              !(relic.needed >= 2 && relic.needed < pieces.length)
            )
              delete relic.needed;
            changed();
            rerender();
          },
          {
            label: "Add a piece…",
            empty: "No pieces yet: pick the relics it is made of.",
            filter: (candidate) => candidate.key !== relic.key,
          },
        ),
        el("small", {
          class: "hint",
          text:
            (relic.fused_from?.length || 0) < 2
              ? "Pick at least 2 relics."
              : "They leave the player's relics when they fuse.",
        }),
      ),
  },
  {
    key: "needed",
    label: "Pieces needed (empty: all of them)",
    type: "number",
    min: 2,
    show: (relic) =>
      kindOf(relic) === "fused" && (relic.fused_from?.length || 0) > 2,
    hint: (relic) =>
      relic.needed
        ? `Any ${relic.needed} of its ${relic.fused_from.length} pieces fuse into it.`
        : `All ${relic.fused_from.length} pieces are needed. 2 here lets any 2 of them fuse.`,
  },
];
// What a relic's Python can do outside duels (mod_hooks.relic_moment and relic_amount in the game).
// Kinds of amount a relic's Python can add to (mod_hooks.relic_amount).
const amountKinds = () =>
  [
    ...new Set(
      game.relics
        .filter((relic) => relic.amountKind)
        .map((relic) => relic.effect),
    ),
  ].sort();
// Starting text of a relic's Python file; lists the optional hook functions the game calls.
const RELIC_PY = (
  name,
  base = null,
) => `# Runs outside duels while the player owns ${name}. run is the run's save:
# run['gold'] (coins), run['lp'] (Life Points), run['shop_rerolls']... Every function is optional.

def amount(run, kind):
    # Adds to the totals the game reads outside duels. kind is one of:
    # ${amountKinds().join(", ")}
${base?.amountKind ? `    return ${base.amount} if kind == '${base.effect}' else 0  # what ${base.name} itself gives` : "    return 20 if kind == 'discount' else 0  # e.g. 20% off in shops"}

def on_duel_won(run, info):
    # info['rng'] gives random numbers, info['relic'] is this relic's key. Also: on_boss_won, on_duel_lost.
    pass

def on_shop_opened(run, info):
    # Also: on_shop_rerolled, on_acquired (the moment the player gets it), on_item_bought, on_relic_bought,
    # on_pack_bought, on_single_bought (info['item'] is what was bought).
    pass
`;
// The code field for a relic's Python (relics/<key>.py).
const relicPyField = (path, name, base, hint) => ({
  key: "_py",
  label: "Python outside duels (code)",
  type: "code",
  path,
  template: (relic) => RELIC_PY(name(relic), base),
  need: "Give the relic a key first.",
  hint,
});
// A relic's name and text in other languages (translations.js). english(relic): its [name, text] in English.
const relicTranslations = (key, english) => ({
  key: "_translations",
  type: "custom",
  render: (relic) =>
    translationFields("relics", key(relic), {
      need: "Give the relic a key first.",
      textLabel: "Text",
      english: english(relic),
    }),
});
// Fields of a new relic (relics.json "add"): name, key (2-40 lowercase letters, digits or _), price, tag, picture, then
// the effect as blocks ("blocks"), or an effect kind ("effect" + "amount" + "filter"), or Lua / Python files in relics/.
const relicFields = [
  { key: "name", label: "Name", type: "text", placeholder: "Storm Charm" },
  relicKindField,
  folderField(() => project.files["relics.json"]?.add || []),
  {
    key: "key",
    label: "Key",
    type: "text",
    placeholder: (relic) =>
      kindOf(relic) === "shadow" ? "cursed_storm_charm" : "storm_charm",
    hint: (relic) =>
      kindOf(relic) === "shadow"
        ? "Starts with cursed_, then lowercase letters, digits or _."
        : "2-40 lowercase letters, digits or _.",
    after: (relic, old) => {
      if (!old || old === relic.key) return;
      if (kindOf(relic) !== "shadow" && relic.key.startsWith("cursed_"))
        relic.shadow = true;
      moveRelicFiles(relic, old);
      changed();
    },
  },
  ...fusedFields,
  {
    key: "price",
    label: "Price",
    type: "number",
    min: 0,
    show: (relic) => kindOf(relic) !== "shadow",
    placeholder: (relic) =>
      kindOf(relic) === "fused" ? "Empty: what its pieces cost" : "",
  },
  { key: "tag", label: "Group", type: "select", options: TAGS },
  relicArt,
  { type: "section", label: "Effect", icon: "event" },
  {
    key: "_blocks",
    type: "custom",
    render: (relic, rerender) =>
      el(
        "div",
        { class: "field" },
        el("p", {
          class: "effect-preview" + (relic.blocks?.length ? "" : " empty"),
          text: relic.blocks?.length
            ? relicBlockText(relic.blocks)
            : 'No block effect yet. Build one from "when", "if" and "do" blocks, or pick an effect kind below.',
        }),
        el(
          "div",
          { class: "row wrap" },
          el("button", {
            type: "button",
            class: "primary",
            text: relic.blocks?.length
              ? "Edit the blocks…"
              : "Build the effect from blocks…",
            onclick: () =>
              openBlocks("relic", relic, (blocks) => {
                if (blocks.length) {
                  relic.blocks = blocks;
                  delete relic.effect;
                  delete relic.amount;
                  delete relic.filter;
                } else delete relic.blocks;
                changed();
                rerender();
              }),
          }),
          el(
            "button",
            {
              type: "button",
              title: "Opens the game in a duel set up for this test",
              onclick: () => testDuelFor({ relic: relic.key }),
            },
            icon("play"),
            el("span", { text: "Test in a duel…" }),
          ),
        ),
      ),
  },
  {
    key: "effect",
    label: "Or an effect kind (no code)",
    type: "select",
    options: relicEffects,
    show: (relic) => !relic.blocks?.length,
  },
  {
    key: "amount",
    label: "Amount",
    type: "number",
    show: (relic) => !relic.blocks?.length && !!relic.effect,
  },
  {
    key: "filter",
    label: "Only for (Type or Attribute)",
    type: "text",
    list: "dl-filters",
    show: (relic) => !relic.blocks?.length && !!relic.effect,
  },
  {
    key: "_lua",
    label: "Or a Lua script (code)",
    type: "code",
    path: (relic) => (relic.key ? `relics/${relic.key}.lua` : null),
    template: (relic) => RELIC_LUA(relic.key),
    need: "Give the relic a key first.",
    hint: "Runs in every duel while the player owns the relic.",
  },
  relicPyField(
    (relic) => (relic.key ? `relics/${relic.key}.py` : null),
    (relic) => relic.name || relic.key,
    null,
    "Coins, Life Points and shop amounts outside duels, beside the effect above. Players are asked to trust the mod.",
  ),
  {
    key: "description",
    label: "Text (empty: written from the blocks or effect)",
    type: "textarea",
  },
  relicTranslations(
    (relic) => relic.key,
    (relic) => [
      relic.name,
      relic.description ||
        (relic.blocks?.length ? relicBlockText(relic.blocks) : ""),
    ],
  ),
  ...relicShopFields,
];

// ---- Curses (curses.json, user 2026-12-07): the same blocks or Lua as relics, for one duel ------------------------------
// Starting text of a curse's Lua file (runs in the boss duel the curse is on; player 0 is the human, 1 the boss).
const CURSE_LUA = (name) =>
  `-- Runs in the boss duel ${name} is on (the player is 0, the boss is 1).\n-- Example: the boss gains 1000 LP at the start of the duel.\nDuel.Recover(1,1000,REASON_EFFECT)\n`;
// The block-effect box of a curse (stored in curse.blocks); `empty` is the text shown before any block exists.
const curseBlocks = (empty) => ({
  key: "_blocks",
  type: "custom",
  render: (curse, rerender) =>
    el(
      "div",
      { class: "field" },
      el("p", {
        class: "effect-preview" + (curse.blocks?.length ? "" : " empty"),
        text: curse.blocks?.length ? relicBlockText(curse.blocks) : empty,
      }),
      el(
        "div",
        { class: "row wrap" },
        el("button", {
          type: "button",
          class: "primary",
          text: curse.blocks?.length
            ? "Edit the blocks…"
            : "Build the effect from blocks…",
          onclick: () =>
            openBlocks("curse", curse, (blocks) => {
              if (blocks.length) curse.blocks = blocks;
              else delete curse.blocks;
              changed();
              rerender();
            }),
        }),
      ),
    ),
});
// A curse's icon (mod_hooks.CURSE_ICONS): one of the game's curse icons (data/curse-icons/, picked from a grid) or the
// mod's own picture in assets/curses/.
// File names that count as a picture of the mod (otherwise an icon value is one of the game's icon names).
const PICTURE = /\.(png|jpe?g|webp|svg)$/i;
// Icon fields of a curse: a grid of the game's curse icons (stored as the icon name) or an own picture (stored as the
// file name in assets/curses/). `fallback` describes the default icon.
const curseIcon = (fallback) => [
  {
    key: "_icons",
    type: "custom",
    render: (curse, rerender) =>
      el(
        "div",
        { class: "field" },
        el("span", { class: "label", text: "Icon" }),
        el(
          "div",
          {
            class: "icon-grid",
            role: "radiogroup",
            "aria-label": "Curse icon",
          },
          el(
            "button",
            {
              type: "button",
              class: "icon-pick" + (!curse.icon ? " on" : ""),
              role: "radio",
              "aria-checked": String(!curse.icon),
              title: fallback,
              onclick: () => {
                delete curse.icon;
                changed();
                rerender();
              },
            },
            el("span", { class: "icon-none", text: "Default" }),
          ),
          ...(game.curseIcons || []).map((name) =>
            el(
              "button",
              {
                type: "button",
                class: "icon-pick" + (curse.icon === name ? " on" : ""),
                role: "radio",
                "aria-checked": String(curse.icon === name),
                title: name.replace(/-/g, " "),
                onclick: () => {
                  curse.icon = name;
                  changed();
                  rerender();
                },
              },
              el("img", {
                src: `data/curse-icons/${name}.png`,
                alt: name.replace(/-/g, " "),
                loading: "lazy",
              }),
            ),
          ),
        ),
        el("small", {
          class: "hint",
          text: PICTURE.test(curse.icon || "")
            ? `Your picture: assets/curses/${curse.icon}.`
            : "Pick one of the game’s icons, or upload your own picture below.",
        }),
      ),
  },
  {
    key: "icon",
    label: "Or your own picture (square)",
    type: "asset",
    kind: "image",
    own: true,
    square: true,
    toPath: (value) =>
      PICTURE.test(value || "") ? `assets/curses/${value}` : null,
    toValue: (path) => path.replace(/^assets\/curses\//, ""),
    suggest: (curse, f, ext) => `assets/curses/${curse.key || "curse"}.${ext}`,
    placeholder: "heavy-chains.png",
    hint: "A picture in assets/curses/. Square pictures look best.",
  },
];
// Fields of a new curse (curses.json "add"); renaming the key moves its Lua file and picture along.
const curseFields = [
  { key: "name", label: "Name", type: "text", placeholder: "Heavy Chains" },
  {
    key: "key",
    label: "Key",
    type: "text",
    placeholder: "heavy_chains",
    hint: "2-40 lowercase letters, digits or _.",
    after: (curse, old) => {
      if (!old || old === curse.key) return;
      if (project.text[`curses/${old}.lua`] != null) {
        project.text[`curses/${curse.key}.lua`] =
          project.text[`curses/${old}.lua`];
        delete project.text[`curses/${old}.lua`];
      }
      for (const extension of ["png", "jpg", "jpeg", "webp", "svg"])
        if (curse.icon === `${old}.${extension}`) {
          moveAsset(
            `assets/curses/${old}.${extension}`,
            `assets/curses/${curse.key}.${extension}`,
          );
          curse.icon = `${curse.key}.${extension}`;
        }
      changed();
    },
  },
  ...curseIcon("The game’s default curse icon"),
  { type: "section", label: "Effect", icon: "event" },
  curseBlocks(
    'No effect yet. Build one from "when", "if" and "do" blocks (it is the player\'s, e.g. "you lose 500 LP"), or write Lua below.',
  ),
  {
    key: "_lua",
    label: "Or a Lua script (code)",
    type: "code",
    path: (curse) => (curse.key ? `curses/${curse.key}.lua` : null),
    template: (curse) => CURSE_LUA(curse.name || curse.key),
    need: "Give the curse a key first.",
    hint: "Runs in the duel the curse is on. Players are asked to trust the mod.",
  },
  {
    key: "description",
    label: "Text (empty: written from the blocks)",
    type: "textarea",
  },
];

// The game's own code of a relic (data/relic-code.json, loaded the first time one is opened): read it, or edit a copy
// that replaces the relic's effect.
// Promise of data/relic-code.json ({relic key: Lua text}), fetched the first time it is needed.
let relicCode = null;
const loadRelicCode = () =>
  (relicCode ??= fetch("data/relic-code.json")
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({})));
// Read-only view of a game relic's Lua, with a button that copies it into relics/<key>.lua and sets relic.replace so the
// mod's copy replaces the game's effect.
function gameRelicCode(key, relic, rerender) {
  const base = game.relics.find((gameRelic) => gameRelic.key === key),
    path = `relics/${key}.lua`;
  const box = el(
    "details",
    { class: "code-field" },
    el(
      "summary",
      {},
      icon("code"),
      el("span", { text: "The game's code (Lua)" }),
      el("span", { class: "muted", text: "read only" }),
    ),
  );
  // Loads the code the first time the box is opened.
  const fill = async () => {
    if (box.dataset.loaded) return;
    box.dataset.loaded = "1";
    const code = (await loadRelicCode())[key] || depText(`relics/${key}.lua`);
    if (!code) {
      box.append(
        el("p", {
          class: "hint",
          text: base?.outside
            ? `${base.name} has no duel code: it works outside duels (shops, rewards, coins). Change that with the Python box below.`
            : `${base?.name || key} has no duel code of its own.`,
        }),
      );
      return;
    }
    // Copies the game's code into the mod's file, asking before replacing code already there.
    const edit = async () => {
      if (
        project.text[path]?.trim() &&
        (await ask({
          title: "Replace your Lua?",
          icon: "code",
          text: `${path} already has code. Put the game's code there instead?`,
          buttons: [
            { label: "Cancel", value: false },
            { label: "Replace it", value: true, kind: "primary" },
          ],
        })) !== true
      )
        return;
      project.text[path] = code + "\n";
      relic.replace = true;
      changed();
      rerender();
      say(
        `The game's code is in ${path}: it now replaces ${base?.name || key}'s effect.`,
        { level: "ok" },
      );
    };
    box.append(
      el("small", {
        class: "hint",
        text: "What the game runs in every duel while the player owns it (the player is 0).",
      }),
      el("pre", { class: "game-code", text: code }),
      el(
        "div",
        { class: "row wrap" },
        el(
          "button",
          { type: "button", class: "primary", onclick: edit },
          icon("code"),
          el("span", { text: "Edit a copy (replaces the game's effect)" }),
        ),
      ),
    );
  };
  box.addEventListener("toggle", () => {
    if (box.open) fill();
  });
  return box;
}

// ---- Duelists ---------------------------------------------------------------------------------------------------------
// The packs a loadout starts a run with, in order (user 2026-12-09: "you can only edit which packs characters start with
// in the duelist screen"). "character" is the duelist's own character pack (mod_hooks._own_pack), so the list follows
// it when it changes. base: the list the game would use; the mod keeps a list only when it differs.
// Special pack id meaning the duelist's own character pack (it follows the duelist when that pack changes).
const OWN_PACK = "character";
// A pack's label in the lists.
const packLabel = (id) =>
  id === OWN_PACK
    ? "The duelist's character pack"
    : packs().find(([packId]) => packId === id)?.[1] || id;
// An ordered list of pack ids (at least one) edited with selects; get() is the mod's list or undefined, base() the
// game's. The list is stored only when it differs from the base.
export function packList(get, set, base) {
  const list = () => get() || base(),
    write = (ids) => {
      set(JSON.stringify(ids) === JSON.stringify(base()) ? undefined : ids);
    };
  const options = () => [
    [OWN_PACK, "The duelist's character pack"],
    ...packs(),
  ];
  const box = el("div", { class: "pack-list" });
  const draw = () => {
    const ids = list();
    box.replaceChildren(
      el(
        "ol",
        { class: "pack-order" },
        ...ids.map((id, i) => {
          const select = el(
            "select",
            { "aria-label": `Starting pack ${i + 1}` },
            ...options().map(([value, label]) =>
              el("option", { value: value, text: label }),
            ),
          );
          if (!options().some(([value]) => value === id))
            select.append(el("option", { value: id, text: id }));
          select.value = id;
          select.onchange = () => {
            const next = [...list()];
            next[i] = select.value;
            write(next);
            draw();
          };
          return el(
            "li",
            { class: "row" },
            select,
            el(
              "button",
              {
                type: "button",
                class: "icon-button",
                title: "Take this pack out",
                "aria-label": `Take out starting pack ${i + 1}`,
                disabled: ids.length <= 1,
                onclick: () => {
                  const next = [...list()];
                  next.splice(i, 1);
                  write(next);
                  draw();
                },
              },
              icon("trash"),
            ),
          );
        }),
      ),
      el(
        "div",
        { class: "row wrap" },
        el(
          "button",
          {
            type: "button",
            class: "add",
            disabled: ids.length >= MAX_STARTING_PACKS,
            onclick: () => {
              write([...list(), OWN_PACK]);
              draw();
            },
          },
          icon("plus"),
          el("span", { text: "Add a pack" }),
        ),
        get()
          ? el(
              "button",
              {
                type: "button",
                onclick: () => {
                  set(undefined);
                  draw();
                },
              },
              icon("undo"),
              el("span", { text: "Back to the usual packs" }),
            )
          : null,
      ),
      el("small", {
        class: "hint",
        text: "Opened in this order at the start of a run (the game's loadouts have 4: the character pack twice, then two supporting packs).",
      }),
    );
  };
  draw();
  return box;
}
// A loadout's own list, from its old "supporting_packs" (the 2 after the character pack) when it has one.
const loadoutPacks = (row) =>
  row.supporting_packs?.length
    ? [OWN_PACK, OWN_PACK, ...row.supporting_packs]
    : [OWN_PACK, OWN_PACK, OWN_PACK, OWN_PACK];
// Mods made before 2026-12-09 gave packs to duelists from the pack ("starting": [{character, loadout, copies}] in
// packs.json). Opening one moves that to the duelist's starting packs, where the Maker now edits them.
// Returns how many were moved.
export function migrateStartingPacks() {
  const packsFile = project.files["packs.json"];
  let moved = 0;
  for (const pack of packsFile?.add || []) {
    for (const grant of pack.starting || []) {
      const key = String(grant.character),
        info = game.characters.find(
          (candidate) => String(candidate.id) === key,
        );
      if (!info || !pack.id) continue;
      const v = Number(grant.loadout) || 0,
        chars = (project.files["characters.json"] ??= {}),
        row = ((chars.change ??= {})[key] ??= {}),
        loadout = ((row.loadouts ??= {})[v] ??= {});
      const base = (info.loadoutInfo?.[v]?.starting_packs || []).map((id) =>
        id === info.pack ? OWN_PACK : id,
      );
      loadout.starting_packs = [
        ...(loadout.starting_packs || base),
        ...Array(
          Math.max(
            1,
            Math.min(MAX_MIGRATED_PACK_COPIES, Number(grant.copies) || 1),
          ),
        ).fill(pack.id),
      ];
      moved++;
    }
    delete pack.starting;
  }
  return moved;
}
// The "Starting packs" field of a duelist or loadout: stored as starting_packs (pack ids in opening order, "character"
// meaning the duelist's own pack); an old "supporting_packs" is dropped when the list is edited.
const startingPacksField = (base, label = "Starting packs") => ({
  key: "_starting_packs",
  label,
  type: "custom",
  render: (row) =>
    el(
      "div",
      { class: "field wide" },
      el("label", { text: label }),
      packList(
        () => row.starting_packs,
        (packIds) => {
          if (packIds) row.starting_packs = packIds;
          else delete row.starting_packs;
          delete row.supporting_packs;
          changed();
        },
        () => (row.supporting_packs ? loadoutPacks(row) : base(row)),
      ),
    ),
});
// More starting relics (Dennis on Discord, Dec 11; user: "fair point will do"): the run starts with them too
// (game: mod_hooks._starting_relics, campaign_expansion.start).
const MORE_RELICS = "More starting relics";
const moreRelicsField = () => ({
  key: "more_starting_relics",
  label: MORE_RELICS,
  type: "custom",
  render: (row) =>
    el(
      "div",
      { class: "field wide" },
      el("label", { text: MORE_RELICS }),
      relicChips(
        () => row.more_starting_relics,
        (keys) => {
          if (keys?.length) row.more_starting_relics = keys;
          else delete row.more_starting_relics;
          changed();
        },
        { empty: "Only the starting relic" },
      ),
    ),
});
// Fields of one extra loadout of a mod duelist (characters.json add[].loadouts).
function LOADOUT() {
  return [
    { key: "name", label: "Name", type: "text" },
    {
      key: "starting_relic",
      label: "Starting relic",
      type: "select",
      options: relics,
    },
    moreRelicsField(),
    startingPacksField((row) => loadoutPacks(row)),
    signatures(),
    {
      key: "unlock_level",
      label: "Unlocks at Challenge Level (0 = open)",
      type: "number",
      min: 0,
      max: 6,
      show: (loadout) => !loadout.unlock,
    },
    unlockField(
      "Or locked until an achievement / condition (instead of a level)",
    ),
    {
      key: "background",
      label: "Background",
      type: "asset",
      kind: "image",
      ...underAssets,
      placeholder: "backgrounds/storm.jpg",
      suggest: (o, upload) => `assets/backgrounds/${upload.name}`,
    },
  ];
}
// Fields of a new duelist (characters.json "add"): key (how other mod files name it), portrait and background under
// assets/, pack, starting packs and relic, and loadouts 2 and 3. Renaming the key follows through the mod (followKey).
const duelistFields = [
  { key: "name", label: "Name", type: "text" },
  {
    key: "key",
    label: "Key (how mods name it)",
    type: "text",
    placeholder: "aria",
    after: (duelist, old) => {
      if (old && old !== duelist.key) {
        followed(followKey(old, duelist.key, { skip: duelist }));
        changed();
      }
    },
  },
  {
    key: "sprite",
    label: "Portrait",
    type: "asset",
    kind: "image",
    own: true,
    ...underAssets,
    placeholder: "characters/aria.png",
    suggest: (duelist, f, ext) =>
      duelist.key ? `assets/characters/${duelist.key}.${ext}` : null,
    need: "Give the duelist a key first.",
  },
  {
    key: "background",
    label: "Background",
    type: "asset",
    kind: "image",
    own: true,
    ...underAssets,
    placeholder: "characters/aria-background.jpg",
    suggest: (duelist, f, ext) =>
      duelist.key ? `assets/characters/${duelist.key}-background.${ext}` : null,
    need: "Give the duelist a key first.",
  },
  // Dec 23b (Pennybags, Discord Dec 22: the duelists of a mod had empty sleeve slots).
  {
    key: "sleeve",
    label: "Card sleeve",
    type: "asset",
    kind: "image",
    own: true,
    ...underAssets,
    placeholder: "sleeves/aria.jpg",
    suggest: (c, f, ext) => (c.key ? `assets/sleeves/${c.key}.${ext}` : null),
    need: "Give the duelist a key first.",
    hint: "Unlocked by winning a run on Challenge Level 6 with this duelist. Card-back shaped (214 × 307 is plenty). Left empty, the game draws one from the portrait.",
  },
  { key: "race", label: "Type", type: "select", options: RACES },
  { key: "attribute", label: "Attribute", type: "select", options: ATTRIBUTES },
  { key: "theme", label: "Theme", type: "text" },
  { key: "bonus", label: "Description", type: "text" },
  { type: "section", label: "Main loadout", icon: "pack" },
  { key: "loadout_name", label: "Name", type: "text" },
  {
    key: "pack",
    label: "Character pack",
    type: "select",
    options: packs,
    hint: "The duelist's own pack: their shop offers it, and \"The duelist's character pack\" in the starting packs below opens it. Left empty, the first pack the starting packs name is the character pack.",
  },
  startingPacksField(() => [OWN_PACK, OWN_PACK, OWN_PACK, OWN_PACK]),
  {
    key: "starting_relic",
    label: "Starting relic",
    type: "select",
    options: () => [
      ["random", "A random relic"],
      ["none", "No relic"],
      ...relics(),
    ],
  },
  moreRelicsField(),
  signatures(),
  {
    key: "loadouts",
    label: "Loadouts 2 and 3",
    icon: "pack",
    type: "list",
    itemLabel: "Loadout",
    addLabel: "Add a loadout",
    fields: LOADOUT(),
    title: (loadout) => loadout.name || "Loadout",
    thumb: (loadout) =>
      loadout.background ? thumbOf("assets/" + loadout.background) : null,
  },
  { type: "section", label: "Unlock", icon: "level" },
  unlockField("Locked until (empty: unlocked from the start)"),
];

// A game duelist's loadouts, picked by name (characters.json change.<id>.loadouts.<n>; game: mod_hooks._change_loadout).
// Which loadout of each changed duelist is open in the editor.
const shownLoadout = new WeakMap();
// The editor of a changed game duelist's loadouts: pick a loadout, then change it (only differences are stored).
function changedLoadouts(duelist, key, rerender) {
  const info =
      game.characters.find((candidate) => String(candidate.id) === key)
        ?.loadoutInfo || [],
    names = loadoutOptions(key);
  const loadoutIndex =
      shownLoadout.get(duelist) ??
      Number(Object.keys(duelist.loadouts || {})[0] ?? 0),
    base = info[loadoutIndex] || {};
  const which = el(
    "select",
    { "aria-label": "Loadout" },
    ...names.map(([index, label]) =>
      el("option", {
        value: String(index),
        text: label + (duelist.loadouts?.[index] ? " (changed)" : ""),
      }),
    ),
  );
  which.value = String(loadoutIndex);
  which.onchange = () => {
    shownLoadout.set(duelist, Number(which.value));
    rerender();
  };
  const row = duelist.loadouts?.[loadoutIndex] || {},
    ensure = () => ((duelist.loadouts ??= {})[loadoutIndex] ??= {}),
    tidy = () => {
      if (
        duelist.loadouts?.[loadoutIndex] &&
        !Object.keys(duelist.loadouts[loadoutIndex]).length
      )
        delete duelist.loadouts[loadoutIndex];
      if (duelist.loadouts && !Object.keys(duelist.loadouts).length)
        delete duelist.loadouts;
      changed();
    };
  const set = (field, val) => {
    if (val === undefined || val === "" || (Array.isArray(val) && !val.length))
      delete ensure()[field];
    else ensure()[field] = val;
    tidy();
  };
  const name = el("input", {
    type: "text",
    placeholder: base.name || "",
    value: row.name || "",
  });
  name.onchange = () => set("name", name.value.trim() || undefined);
  const relic = el(
    "select",
    {},
    el("option", {
      value: "",
      text: `Game's: ${relicList().find((relic) => relic.key === base.starting_relic)?.name || base.starting_relic || "—"}`,
    }),
    el("option", { value: "random", text: "A random relic" }),
    el("option", { value: "none", text: "No relic" }),
    ...relicList().map((relic) =>
      el("option", { value: relic.key, text: relic.name }),
    ),
  );
  relic.value = row.starting_relic || "";
  relic.onchange = () => set("starting_relic", relic.value || undefined);
  const more = relicChips(
    () => duelist.loadouts?.[loadoutIndex]?.more_starting_relics,
    (keys) => set("more_starting_relics", keys),
    { empty: "Only the starting relic" },
  );
  // The game's list with its character pack written as "character", so it follows a new character pack.
  const ownPack = game.characters.find(
    (candidate) => String(candidate.id) === key,
  )?.pack;
  const basePacks = () =>
    (base.starting_packs || []).map((pack) =>
      pack === ownPack ? OWN_PACK : pack,
    );
  // Read live: a loadout with no change yet gets its row on the first pick (X0dia on Discord, Dec 10: a game duelist's
  // starting packs "reverts back to the default upon choosing a new option").
  const live = () => duelist.loadouts?.[loadoutIndex] || {};
  const startPacks = packList(
    () =>
      live().starting_packs ||
      (live().supporting_packs
        ? [OWN_PACK, OWN_PACK, ...live().supporting_packs]
        : undefined),
    (packIds) => {
      delete ensure().supporting_packs;
      set("starting_packs", packIds);
    },
    basePacks,
  );
  const cards = row.cards || base.cards || [];
  return el(
    "fieldset",
    { class: "list group" },
    el("div", { class: "list-head" }, el("strong", { text: "Loadout" }), which),
    el(
      "div",
      { class: "form" },
      el("div", { class: "field" }, el("label", { text: "Name" }), name),
      el(
        "div",
        { class: "field" },
        el("label", { text: "Starting relic" }),
        relic,
      ),
      el(
        "div",
        { class: "field wide" },
        el("label", { text: MORE_RELICS }),
        more,
      ),
      el(
        "div",
        { class: "field wide" },
        el("label", { text: "Starting packs" }),
        startPacks,
      ),
      el(
        "div",
        { class: "field wide" },
        el("label", { text: "Signature cards" }),
        el("small", {
          class: "hint",
          text: row.cards
            ? "Changed from the game's."
            : "The game's signature cards: change them to make the list this mod's.",
        }),
        namePicker(
          () => cards,
          (list) => {
            set(
              "cards",
              JSON.stringify(list) === JSON.stringify(base.cards || [])
                ? undefined
                : list,
            );
            rerender();
          },
        ),
      ),
      duelist.loadouts?.[loadoutIndex]
        ? el(
            "div",
            { class: "row wide" },
            el(
              "button",
              {
                type: "button",
                onclick: () => {
                  delete duelist.loadouts[loadoutIndex];
                  tidy();
                  rerender();
                },
              },
              icon("undo"),
              el("span", { text: "Back to the game's loadout" }),
            ),
          )
        : null,
    ),
  );
}

// ---- Challenge Levels ----------------------------------------------------------------------------------------------------
// The game's levels 0-6 to change, then new levels after the last one (user 2026-12-07: levels past 6). The game adds the
// new ones in order; a skipped number becomes a level with no new modifiers.
// Returns [level, label] options.
function levelOptions() {
  const levelNumbers = Object.keys(
      project.files["challenges.json"]?.levels || {},
    )
      .map(Number)
      .filter(Number.isInteger),
    top = Math.max(game.levels.length - 1, ...levelNumbers);
  return [
    ...game.levels.map((name, i) => [String(i), `Level ${i}: ${name}`]),
    ...Array.from({ length: top - game.levels.length + 2 }, (_, i) => {
      const level = game.levels.length + i;
      return [String(level), `Level ${level} (new)`];
    }),
  ];
}
// A block-effect box stored under spec[key]; it reuses the relic block editor with a stand-in owner.
const levelBlocks = (key, label, hint) => ({
  key,
  type: "custom",
  render: (spec, rerender) => {
    const owner = { name: label, blocks: spec[key] || [] };
    return el(
      "div",
      { class: "field wide" },
      el("label", { text: label }),
      el("p", {
        class: "effect-preview" + (spec[key]?.length ? "" : " empty"),
        text: spec[key]?.length ? relicBlockText(spec[key]) : "None yet.",
      }),
      el(
        "div",
        { class: "row wrap" },
        el("button", {
          type: "button",
          class: spec[key]?.length ? "" : "primary",
          text: spec[key]?.length ? "Edit the blocks…" : "Build from blocks…",
          onclick: () =>
            openBlocks("relic", owner, (blocks) => {
              if (blocks.length) spec[key] = blocks;
              else delete spec[key];
              changed();
              rerender();
            }),
        }),
      ),
      el("small", { class: "hint", text: hint }),
    );
  },
});

// ---- Duel backgrounds -----------------------------------------------------------------------------------------------------
// User, Dec 15: "make it possible to change the duel background for each opponent in the modmaker (choose from the
// existing options or upload a new one)". A value is one of the game's eight backdrops (lib/opponent-backgrounds.js,
// the game's own list) or a picture of the mod under assets/; the game reads it in mod_hooks._duel_background.
const SCENE_NAMES = {
  duel: "Spiral",
  "duel-summoning": "Summoning Circle",
  "duel-glyphs": "Glyphs",
  "duel-embers": "Embers",
  "duel-stars": "Starfield",
  "duel-aurora": "Aurora",
  "duel-ripples": "Ripples",
  "duel-rays": "Light Rays",
};
const scenePicture = (s) => {
  try {
    return new URL(
      s === "duel"
        ? "assets/duel-spiral-still.png"
        : `assets/backgrounds/${s}.jpg`,
      gameURL(),
    ).href;
  } catch {
    return "";
  }
};
const wantsPicture = new WeakMap(); // obj -> keys whose "A picture of this mod…" is picked but has no picture yet
const pictureWanted = (obj, key) => wantsPicture.get(obj)?.has(key);
function want(obj, key, on) {
  let s = wantsPicture.get(obj);
  if (!s) wantsPicture.set(obj, (s = new Set()));
  if (on) s.add(key);
  else s.delete(key);
}
export function duelBackgroundPicker(
  obj,
  key,
  { name = "", rerender, label = "Duel background" },
) {
  const value = obj[key] || "",
    picture = !!value && !duelScenes.includes(value),
    own = opponentScene(name);
  const pick = el(
    "select",
    { "aria-label": label },
    el("option", { value: "", text: `The game's: ${SCENE_NAMES[own] || own}` }),
    ...duelScenes.map((s) =>
      el("option", { value: s, text: SCENE_NAMES[s] || s }),
    ),
    el("option", { value: "picture", text: "A picture of this mod…" }),
  );
  pick.value = picture || pictureWanted(obj, key) ? "picture" : value;
  pick.onchange = () => {
    want(obj, key, pick.value === "picture");
    if (pick.value === "picture") {
      if (!picture) delete obj[key];
    } else if (pick.value) obj[key] = pick.value;
    else delete obj[key];
    changed();
    rerender();
  };
  // The game's backdrops are shown beside the list; a picture of the mod has its own preview in its field below.
  const shown = pick.value === "picture" ? "" : scenePicture(value || own);
  const box = el(
    "div",
    { class: "field duel-bg" },
    el("label", { text: label }),
    el(
      "div",
      { class: "row wrap duel-bg-row" },
      pick,
      shown
        ? el("img", {
            class: "duel-bg-preview",
            src: shown,
            alt: "",
            loading: "lazy",
          })
        : null,
    ),
  );
  if (pick.value === "picture")
    box.append(
      formOf(
        [
          {
            key,
            label: "Picture",
            type: "asset",
            kind: "image",
            ...underAssets,
            placeholder: "backgrounds/my-field.jpg",
            suggest: (o, f) => `assets/backgrounds/${f.name}`,
            hint: "Fills the screen behind the duel field, like the game's backdrops (landscape, about 1920 × 1080).",
          },
        ],
        obj,
        () => {
          want(obj, key, false);
          rerender();
        },
      ),
    );
  box.append(
    el("small", {
      class: "hint",
      text: "The picture behind the duel field when this opponent duels.",
    }),
  );
  return box;
}
// Opponents & decks: any opponent's duel background, the game's opponents included (characters.json "duel_backgrounds",
// keyed by game id or mod key).
const duelBackgroundsField = {
  key: "duel_backgrounds",
  type: "custom",
  render: (obj, rerender) => {
    const map = obj.duel_backgrounds || {};
    const names = new Map(opponents().map(([v, l]) => [v, l]));
    const nameOf = (ref) =>
      game.opponents.find((c) => String(c.id) === ref)?.name ||
      (mine("characters.json").add || []).find((c) => c.key === ref)?.name ||
      ref;
    const box = el(
      "fieldset",
      { class: "list" },
      el(
        "div",
        { class: "list-head" },
        el("strong", { text: "Duel backgrounds" }),
        el("small", {
          class: "muted",
          text: " any opponent's, the game's included",
        }),
      ),
    );
    // A row whose "A picture of this mod…" waits for its picture has no value yet, and stays.
    const refs = [
      ...new Set([...Object.keys(map), ...(wantsPicture.get(map) || [])]),
    ];
    for (const ref of refs) {
      box.append(
        el(
          "div",
          { class: "item duel-bg-item" },
          el(
            "div",
            { class: "row" },
            el("strong", { text: names.get(ref) || nameOf(ref) }),
            el(
              "button",
              {
                type: "button",
                class: "icon-button danger",
                title: "Back to the game's background",
                "aria-label": "Back to the game's background",
                onclick: () => {
                  delete map[ref];
                  want(map, ref, false);
                  if (!Object.keys(map).length) delete obj.duel_backgrounds;
                  changed();
                  rerender();
                },
              },
              icon("trash"),
            ),
          ),
          duelBackgroundPicker(map, ref, { name: nameOf(ref), rerender }),
        ),
      );
    }
    const free = opponents().filter(([v]) => !refs.includes(v));
    const who = el(
      "select",
      { "aria-label": "Opponent" },
      ...free.map(([v, l]) => el("option", { value: v, text: l })),
    );
    box.append(
      el(
        "div",
        { class: "row" },
        who,
        el("button", {
          type: "button",
          class: "add",
          text: "+ Change this opponent's duel background",
          onclick: () => {
            if (!who.value) return;
            (obj.duel_backgrounds ??= map)[who.value] = opponentScene(
              nameOf(who.value),
            );
            changed();
            rerender();
          },
        }),
      ),
    );
    return box;
  },
};

// ---- Opponents and decks ------------------------------------------------------------------------------------------------
// A mod deck is a .ydk file at decks/<name>.ydk (project.text); opponents name decks by that name or a game deck's.
const DECK_RX = /^decks\/(.+)\.ydk$/;
// A deck whose file name is a game deck's (game.gameDecks[].file) replaces that deck (user 2026-12-07: edit existing
// opponent decks); every other one is a new deck of the mod.
// Map(file name -> game deck) for the decks the game reads by file name.
const gameDeckByFile = () =>
  new Map((game.gameDecks || []).map((deck) => [deck.file, deck]));
// Names of every decks/<name>.ydk of the mod.
const allDeckFiles = () =>
  Object.keys(project.text)
    .map((path) => DECK_RX.exec(path)?.[1])
    .filter(Boolean)
    .sort();
// Mod decks that are new (not named like a game deck).
export const modDecks = () => {
  const byFile = gameDeckByFile();
  return allDeckFiles().filter((deck) => !byFile.has(deck));
};
// Mod decks that replace a game deck of the same file name.
export const changedGameDecks = () => {
  const byFile = gameDeckByFile();
  return allDeckFiles().filter((deck) => byFile.has(deck));
};
// "Opponent · Tier n" for a game deck; deckOptions: [name, label] of this mod's decks, then the game's.
const gameDeckLabel = (deck) =>
  `${deck.opponent} · ${deck.tier === 4 ? "Tier 4" : "Tier " + deck.tier}`;
const deckOptions = () => [
  ...modDecks().map((deck) => [deck, `${deck} (this mod)`]),
  ...game.decks.map((deck) => [deck, deck]),
];
// An opponent's three tier decks (characters.json add[].opponent.decks, one name per tier).
const tierDecks = {
  key: "opponent",
  label: "Decks",
  type: "custom",
  render: (character) => {
    const box = el(
      "div",
      { class: "field" },
      el("label", { text: "Deck for each tier (1, 2 and 3)" }),
    );
    const selects = [0, 1, 2].map((i) => {
      const select = el(
        "select",
        { "aria-label": `Tier ${i + 1} deck` },
        el("option", { value: "", text: `Tier ${i + 1}: —` }),
        ...deckOptions().map(([value, label]) =>
          el("option", { value: value, text: `Tier ${i + 1}: ${label}` }),
        ),
      );
      select.value = character.opponent?.decks?.[i] || "";
      select.onchange = () => {
        const deckNames = selects.map((select) => select.value);
        if (deckNames.every((name) => !name)) delete character.opponent;
        else
          character.opponent = {
            ...(character.opponent || {}),
            decks: deckNames,
          };
        changed();
      };
      return select;
    });
    box.append(
      el("div", { class: "row wrap" }, ...selects),
      el("small", {
        class: "hint",
        text: "Make decks of your own below, or pick a game deck.",
      }),
    );
    return box;
  },
};
// Fields of a new opponent (characters.json "add" with an "opponent" part): key, portrait, Type, Attribute, character
// pack and the three tier decks.
const opponentFields = [
  { key: "name", label: "Name", type: "text" },
  {
    key: "key",
    label: "Key (how mods name it)",
    type: "text",
    placeholder: "storm_mage",
    after: (character, old) => {
      if (old && old !== character.key) {
        followed(followKey(old, character.key, { skip: character }));
        changed();
      }
    },
  },
  {
    key: "sprite",
    label: "Portrait",
    type: "asset",
    kind: "image",
    own: true,
    ...underAssets,
    placeholder: "characters/storm-mage.png",
    suggest: (character, f, ext) =>
      character.key ? `assets/characters/${character.key}.${ext}` : null,
    need: "Give the opponent a key first.",
  },
  { key: "race", label: "Type", type: "select", options: RACES },
  { key: "attribute", label: "Attribute", type: "select", options: ATTRIBUTES },
  // The game needs a pack for every new character, opponents too (mod_hooks._add_character), and so does the check.
  {
    key: "pack",
    label: "Character pack",
    type: "select",
    options: packs,
    hint: "Every duelist has one, opponents too: a game pack or one of this mod.",
  },
  {
    key: "duel_background",
    type: "custom",
    render: (c, rerender) =>
      duelBackgroundPicker(c, "duel_background", { name: c.name, rerender }),
  },
  tierDecks,
];
// Local copies of the .ydk helpers (deck-rules.js has the shared ones; these also read this mod's card names).
// .ydk text -> {main, extra, side} card id lists.
function parseYdk(text) {
  const out = { main: [], extra: [], side: [] };
  let part = "main";
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "#main") part = "main";
    else if (line === "#extra") part = "extra";
    else if (line === "!side") part = "side";
    else if (/^\d+$/.test(line)) out[part].push(Number(line));
  }
  return out;
}
// A card list as the game's deck editor exports it ("MAIN DECK (40)", "3x Dark Magician [46986414]", ... "CHANGES"), or
// any list of "3x Name", "3 Name" or "Name [id]" lines. Lines without a count or an ID (titles, notes) are skipped.
function parseCardList(text) {
  const out = { main: [], extra: [], side: [] },
    missing = [];
  let part = "main";
  const byName = new Map(
    game.cards.map((row) => [String(row[1]).toLowerCase(), row[0]]),
  );
  for (const card of project.files["cards/cards.json"]?.add || [])
    if (card.name && card.id)
      byName.set(String(card.name).toLowerCase(), Number(card.id));
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^changes\b/i.test(line)) break;
    if (/^#?\s*main\b/i.test(line)) {
      part = "main";
      continue;
    }
    if (/^#?\s*extra\b/i.test(line)) {
      part = "extra";
      continue;
    }
    if (/^[!#]?\s*side\b/i.test(line)) {
      part = "side";
      continue;
    }
    if (/^\d{3,}$/.test(line)) {
      out[part].push(Number(line));
      continue;
    }
    const match = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s*\[(\d+)\])?$/i.exec(line);
    if (!match || (!match[1] && !match[3])) continue;
    const id = match[3]
      ? Number(match[3])
      : byName.get(match[2].trim().toLowerCase());
    if (!id) {
      missing.push(match[2].trim());
      continue;
    }
    out[part].push(
      ...Array(
        Math.max(1, Math.min(MAX_DECK_COPIES, Number(match[1]) || 1)),
      ).fill(id),
    );
  }
  return { deck: out, missing };
}
// {main, extra, side} -> .ydk text.
function writeYdk(deck) {
  return (
    [
      "#created by YGO Mod Maker",
      "#main",
      ...deck.main,
      "#extra",
      ...deck.extra,
      "!side",
      ...deck.side,
    ].join("\n") + "\n"
  );
}
// "Name (id)" for a card of the game or the mod.
const cardLabel = (id) => {
  const gameRow = game.cards.find((row) => row[0] === id),
    modCard = (project.files["cards/cards.json"]?.add || []).find(
      (card) => Number(card.id) === id,
    );
  return `${gameRow?.[1] || modCard?.name || "Card"} (${id})`;
};
// The editor for one deck file decks/<name>.ydk: main and extra card lists (1-3 copies each), rename and delete with
// Undo. A game deck (base given) goes through changedDeck instead. Renaming also updates opponents that use the deck.
function deckEditor(name, rerender, base = null) {
  const path = `decks/${name}.ydk`,
    deck = parseYdk(project.text[path]);
  // save writes the deck back to its .ydk; part(key) is the card list of "main" or "extra" with copy counts.
  const save = () => {
    project.text[path] = writeYdk(deck);
    changed();
  };
  const part = (key, title) => {
    const counts = new Map();
    for (const id of deck[key]) counts.set(id, (counts.get(id) || 0) + 1);
    const box = el(
      "div",
      { class: "deck-part" },
      el(
        "div",
        { class: "list-head" },
        el("strong", { text: title }),
        el("span", { class: "count", text: String(deck[key].length) }),
      ),
    );
    for (const [id, copyCount] of counts) {
      const card = el("input", {
          type: "text",
          list: "dl-cards",
          value: cardLabel(id),
          "aria-label": "Card",
        }),
        copies = el("input", {
          type: "number",
          min: 1,
          max: MAX_DECK_COPIES,
          value: copyCount,
          "aria-label": "Copies",
        });
      card.onchange = () => {
        const next = cardId(card.value);
        if (!next) {
          card.value = cardLabel(id);
          return;
        }
        deck[key] = deck[key].map((listed) => (listed === id ? next : listed));
        save();
        rerender();
      };
      copies.onchange = () => {
        const wanted = Math.max(
          1,
          Math.min(MAX_DECK_COPIES, Number(copies.value) || 1),
        );
        deck[key] = deck[key].filter((listed) => listed !== id);
        const at = deck[key].length;
        deck[key].push(...Array(wanted).fill(id));
        save();
        rerender();
      };
      box.append(
        peekable(
          el(
            "div",
            { class: "deck-row" },
            card,
            copies,
            el(
              "button",
              {
                type: "button",
                class: "danger",
                title: "Take it out",
                onclick: () => {
                  deck[key] = deck[key].filter((listed) => listed !== id);
                  save();
                  rerender();
                },
              },
              "✕",
            ),
          ),
          id,
        ),
      );
    }
    const pick = el("input", {
      type: "text",
      list: "dl-cards",
      placeholder: "Add a card: name or ID",
      "aria-label": "Add a card",
    });
    const add = () => {
      const id = cardId(pick.value);
      if (!id) return;
      deck[key].push(id);
      save();
      rerender();
    };
    pick.onkeydown = (e) => {
      if (e.key === "Enter") add();
    };
    pick.onchange = add;
    box.append(pick);
    return box;
  };
  if (base) return changedDeck(name, base, deck, part, path, rerender);
  const nameInput = el("input", {
    type: "text",
    value: name,
    "aria-label": "Deck name",
  });
  nameInput.onchange = () => {
    const next = nameInput.value.trim().replace(/[^\w .-]/g, "");
    if (
      !next ||
      next === name ||
      project.text[`decks/${next}.ydk`] != null ||
      gameDeckByFile().has(next)
    ) {
      nameInput.value = name;
      return;
    }
    renameDeck(name, next);
    changed();
    rerender();
  };
  const users = deckUsers(name);
  const mainCount = deck.main.length,
    ok = mainCount >= MIN_MAIN_DECK && mainCount <= MAX_MAIN_DECK;
  return el(
    "details",
    { class: "item", open: true },
    el(
      "summary",
      {},
      el("span", {
        class: "item-title",
        text: `${name} · main ${mainCount}${deck.extra.length ? " · extra " + deck.extra.length : ""}`,
      }),
      el("span", {
        class: ok ? "chip chip-on" : "chip chip-code",
        text: ok ? "40-60 cards" : "needs 40-60 main cards",
      }),
      el(
        "span",
        { class: "item-tools" },
        el(
          "button",
          {
            type: "button",
            class: "icon-button danger",
            title: "Delete the deck",
            onclick: (e) => {
              e.preventDefault();
              const old = project.text[path];
              delete project.text[path];
              changed();
              rerender();
              toast?.(
                users.length
                  ? `Deleted ${name}. Pick another deck for: ${users.join(", ")}.`
                  : `Deleted ${name}.`,
                {
                  level: users.length ? "warning" : "",
                  seconds: users.length ? 8 : 3.5,
                  action: {
                    label: "Undo",
                    run: () => {
                      project.text[path] = old;
                      changed();
                      rerender();
                    },
                  },
                },
              );
            },
          },
          "✕",
        ),
      ),
    ),
    el(
      "div",
      { class: "form" },
      el(
        "div",
        { class: "field" },
        el("label", { text: "Deck name" }),
        nameInput,
        el("small", {
          class: "hint",
          text: users.length
            ? "Used by: " + users.join(", ")
            : "Not used by an opponent yet.",
        }),
      ),
      el(
        "div",
        { class: "wide deck-parts" },
        part("main", "Main deck"),
        part("extra", "Extra deck"),
      ),
    ),
  );
}
// A changed game deck: the same editor, named after the opponent, with what changed from the game's list.
function changedDeck(name, base, deck, part, path, rerender) {
  // {card id: copies} of a list.
  const count = (list) => {
    const counts = new Map();
    for (const id of list) counts.set(id, (counts.get(id) || 0) + 1);
    return counts;
  };
  const diff = [];
  for (const key of ["main", "extra"]) {
    const gameCounts = count(base[key] || []),
      modCounts = count(deck[key]);
    for (const id of new Set([...gameCounts.keys(), ...modCounts.keys()])) {
      const change = (modCounts.get(id) || 0) - (gameCounts.get(id) || 0);
      if (change)
        diff.push(
          `${change > 0 ? "+" : "−"}${Math.abs(change)} ${cardLabel(id).replace(/ \(\d+\)$/, "")}`,
        );
    }
  }
  const mainCount = deck.main.length,
    ok = mainCount >= MIN_MAIN_DECK && mainCount <= MAX_MAIN_DECK;
  // Back to the game's deck (deletes the mod's file), with Undo.
  const reset = (e) => {
    e.preventDefault();
    const old = project.text[path];
    delete project.text[path];
    changed();
    rerender();
    toast?.(`${gameDeckLabel(base)} is the game's deck again.`, {
      action: {
        label: "Undo",
        run: () => {
          project.text[path] = old;
          changed();
          rerender();
        },
      },
    });
  };
  return el(
    "details",
    { class: "item", open: true },
    el(
      "summary",
      {},
      el("span", {
        class: "item-title",
        text: `${gameDeckLabel(base)} · main ${mainCount}${deck.extra.length ? " · extra " + deck.extra.length : ""}`,
      }),
      el("span", {
        class: ok ? "chip chip-on" : "chip chip-code",
        text: ok ? "40-60 cards" : "needs 40-60 main cards",
      }),
      el(
        "span",
        { class: "item-tools" },
        el(
          "button",
          {
            type: "button",
            class: "icon-button danger",
            title: "Back to the game's deck",
            onclick: reset,
          },
          icon("undo"),
        ),
      ),
    ),
    el(
      "div",
      { class: "form" },
      el(
        "div",
        { class: "field wide" },
        el("small", {
          class: "hint",
          text: `Replaces the game's deck ${base.file}.ydk wherever ${base.opponent} plays it. ${diff.length ? "Changed: " + diff.slice(0, DECK_CHANGES_SHOWN).join(", ") + (diff.length > DECK_CHANGES_SHOWN ? ` and ${diff.length - DECK_CHANGES_SHOWN} more` : "") : "No change from the game's list yet."}`,
        }),
      ),
      el(
        "div",
        { class: "wide deck-parts" },
        part("main", "Main deck"),
        part("extra", "Extra deck"),
      ),
    ),
  );
}
// "Changed game decks": starts a decks/<game deck file>.ydk copy of a game deck; that file replaces the game's deck of
// the same name wherever the opponent plays it.
const changedDecksField = {
  key: "_gameDecks",
  type: "custom",
  render: (obj, rerender) => {
    const byFile = gameDeckByFile(),
      changedFiles = changedGameDecks();
    const box = el(
      "fieldset",
      { class: "list" },
      el(
        "div",
        { class: "list-head" },
        icon("deck"),
        el("strong", { text: "Changed game decks" }),
        el("span", { class: "count", text: String(changedFiles.length || "") }),
      ),
    );
    for (const fileName of changedFiles)
      box.append(deckEditor(fileName, rerender, byFile.get(fileName)));
    const free = (game.gameDecks || []).filter(
      (deck) => !changedFiles.includes(deck.file),
    );
    const who = el(
      "select",
      { "aria-label": "Game deck" },
      el("option", { value: "", text: "Pick an opponent's deck…" }),
      ...[...new Set(free.map((deck) => deck.opponent))].map((opponent) =>
        el(
          "optgroup",
          { label: opponent },
          ...free
            .filter((deck) => deck.opponent === opponent)
            .map((deck) =>
              el("option", { value: deck.file, text: gameDeckLabel(deck) }),
            ),
        ),
      ),
    );
    // Copies the chosen game deck into decks/<file>.ydk, which then replaces the game's.
    const start = () => {
      const deck = byFile.get(who.value);
      if (!deck) return;
      project.text[`decks/${deck.file}.ydk`] = writeYdk({
        main: [...deck.main],
        extra: [...deck.extra],
        side: [],
      });
      changed();
      rerender();
      toast?.(
        `Editing ${gameDeckLabel(deck)}: the mod's list replaces the game's.`,
        { level: "ok" },
      );
    };
    box.append(
      el(
        "div",
        { class: "row" },
        who,
        el(
          "button",
          { type: "button", class: "add", onclick: start },
          icon("plus"),
          el("span", { text: "Change this deck" }),
        ),
      ),
      el("small", {
        class: "hint",
        text: "Starts from the game's list. The mod's list then replaces it in every run (Tiers 1-3, tier-only opponents and Tier 4).",
      }),
    );
    return box;
  },
};
// toast() of ui.js, set by app.js (the deck editors call it with `toast?.(...)`).
let toast = null;
export function setDeckToast(fn) {
  toast = fn;
}
// "Decks of this mod": decks/<name>.ydk files; add by upload (.ydk or a .txt card list, also dropped on the box) or
// by pasting a card list. A name that clashes with a game deck's file name gets "-2", "-3"... so it stays a new deck.
const decksField = {
  key: "_decks",
  type: "custom",
  render: (obj, rerender) => {
    const box = el(
      "fieldset",
      { class: "list" },
      el(
        "div",
        { class: "list-head" },
        el("strong", { text: "Decks of this mod" }),
        el("span", { class: "count", text: String(modDecks().length || "") }),
      ),
    );
    for (const deckName of modDecks())
      box.append(deckEditor(deckName, rerender));
    // .ydk uploads (user 2026-12-07): EDOPro / YGOPro deck files, several at once, or dropped on this box.
    const upload = async (files) => {
      const added = [];
      for (const upload of files) {
        if (/\.ydk$/i.test(upload.name)) {
          const name = addDeck(
            upload.name.replace(/\.ydk$/i, ""),
            parseYdk(await upload.text()),
            upload.name,
          );
          if (name) added.push(name);
          continue;
        }
        if (/\.txt$/i.test(upload.name)) {
          const { deck, missing } = parseCardList(await upload.text());
          const name = addDeck(
            upload.name.replace(/\.txt$/i, ""),
            deck,
            upload.name,
            missing,
          );
          if (name) added.push(name);
          continue;
        }
        toast?.(
          `${upload.name} is not a .ydk deck file or a card list (.txt).`,
          {
            level: "error",
          },
        );
      }
      done(added);
    };
    // Card ids the Maker knows (the game's and this mod's).
    const known = () =>
      new Set([
        ...game.cards.map((row) => row[0]),
        ...(project.files["cards/cards.json"]?.add || []).map((card) =>
          Number(card.id),
        ),
      ]);
    // Writes a parsed deck under a free name (never a game deck's file name) and warns about unknown card ids;
    // returns the name, or null for a deck with no known cards.
    const addDeck = (stemRaw, deck, source, missing = []) => {
      if (!deck.main.length && !deck.extra.length) {
        toast?.(`${source} holds no cards the Maker knows.`, {
          level: "error",
        });
        return null;
      }
      const stem =
        String(stemRaw)
          .replace(/[^\w .-]/g, "")
          .trim() || "deck";
      const games = gameDeckByFile();
      let name = stem,
        suffix = 2;
      while (project.text[`decks/${name}.ydk`] != null || games.has(name))
        name = `${stem}-${suffix++}`;
      project.text[`decks/${name}.ydk`] = writeYdk(deck);
      const have = known(),
        unknown = [...new Set([...deck.main, ...deck.extra])]
          .filter((id) => !have.has(id))
          .map(String)
          .concat(missing);
      if (unknown.length)
        toast?.(
          `${name}: ${unknown.length} card${unknown.length === 1 ? " was" : "s were"} not found (${unknown.slice(0, UNKNOWN_CARDS_SHOWN).join(", ")}${unknown.length > UNKNOWN_CARDS_SHOWN ? "…" : ""}): fix or remove ${unknown.length === 1 ? "it" : "them"}.`,
          { level: "warning", seconds: 9 },
        );
      return name;
    };
    // The toast after an upload or paste.
    const done = (added) => {
      if (added.length) {
        changed();
        rerender();
        toast?.(
          `Added ${added.length === 1 ? "the deck " + added[0] : added.length + " decks"}. Pick ${added.length === 1 ? "it" : "them"} in an opponent's Decks above.`,
          { level: "ok" },
        );
      }
    };
    // A pasted card list (user 2026-12-07): the list the game's deck editor exports, or any "3x Card name" list.
    const pasteName = el("input", {
        type: "text",
        placeholder: "Deck name",
        "aria-label": "Deck name",
      }),
      pasteText = el("textarea", {
        rows: 8,
        placeholder:
          "MAIN DECK (40)\n3x Dark Magician [46986414]\n2x Mystical Elf\n…\nEXTRA DECK (1)\n1x Dark Paladin",
        "aria-label": "Card list",
      });
    const paste = el(
      "div",
      { class: "deck-paste", hidden: true },
      pasteName,
      pasteText,
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            type: "button",
            class: "primary",
            onclick: () => {
              const { deck, missing } = parseCardList(pasteText.value);
              const name = addDeck(
                pasteName.value.trim() || "pasted-deck",
                deck,
                "The list",
                missing,
              );
              if (name) {
                pasteText.value = "";
                pasteName.value = "";
                paste.hidden = true;
                done([name]);
              }
            },
          },
          icon("plus"),
          el("span", { text: "Add the deck" }),
        ),
        el(
          "button",
          {
            type: "button",
            onclick: () => {
              paste.hidden = true;
            },
          },
          el("span", { text: "Cancel" }),
        ),
      ),
    );
    const pick = el("input", {
      type: "file",
      accept: ".ydk,.txt",
      multiple: true,
      hidden: true,
    });
    pick.onchange = () => {
      upload([...pick.files]);
      pick.value = "";
    };
    box.addEventListener("dragover", (e) => {
      if ([...e.dataTransfer.items].some((item) => item.kind === "file")) {
        e.preventDefault();
        box.classList.add("drop");
      }
    });
    box.addEventListener("dragleave", () => box.classList.remove("drop"));
    box.addEventListener("drop", (e) => {
      e.preventDefault();
      box.classList.remove("drop");
      upload([...e.dataTransfer.files]);
    });
    box.append(
      el(
        "div",
        { class: "row" },
        el(
          "button",
          { type: "button", class: "add", onclick: () => pick.click() },
          icon("upload"),
          el("span", { text: "Upload .ydk files…" }),
        ),
        el(
          "button",
          {
            type: "button",
            class: "add",
            onclick: () => {
              paste.hidden = false;
              pasteText.focus();
            },
          },
          icon("paste"),
          el("span", { text: "Paste a card list…" }),
        ),
        pick,
      ),
      paste,
      el("small", {
        class: "hint",
        text: 'Decks from EDOPro or YGOPro (.ydk), or the card list the game\'s deck editor exports ("3x Card name [ID]"). You can also drop .ydk and .txt files here.',
      }),
    );
    return box;
  },
};
// Lets each playable mod duelist also be an opponent, by giving it tier decks (characters.json add[].opponent).
const playableAsOpponents = {
  key: "_asOpp",
  type: "custom",
  render: (obj, rerender) => {
    const playable = (obj.add || []).filter(
      (character) => character.playable !== false,
    );
    const box = el(
      "fieldset",
      { class: "list" },
      el(
        "div",
        { class: "list-head" },
        el("strong", { text: "Your playable duelists as opponents too" }),
      ),
    );
    if (!playable.length)
      box.append(
        el("p", { class: "muted", text: "No playable duelists in this mod." }),
      );
    for (const character of playable)
      box.append(
        el(
          "div",
          { class: "item" },
          el("strong", { text: character.name || character.key || "Duelist" }),
          formOf([tierDecks], character, rerender),
        ),
      );
    return box;
  },
};

// ---- Mod code ---------------------------------------------------------------------------------------------------------
// Starting text for the fixed code files of a mod (code/main.js, code/python/hooks.py, ui/style.css, code/lua/global.lua).
export const TEMPLATES = {
  "code/main.js":
    "export default function start(api) {\n  api.on('ready', () => api.showText(`${api.mod.name} is on`, 3));\n  // A win animation of your own (Guide > Code > Win animations); a card picks it as its Win animation.\n  // api.winAnimation({ id: 'my-win', play: async (stage, ctx) => {\n  //   for (const c of ctx.cards) stage.append(ctx.image(c.picture));\n  //   await ctx.animate(stage, [{ opacity: 0 }, { opacity: 1 }], { duration: 600 }).finished;\n  //   ctx.showResult();\n  //   await ctx.wait(1500);\n  // } });\n}\n",
  "code/python/hooks.py": "def on_content_loaded(content):\n    pass\n",
  "ui/style.css":
    "/* Styles added to every screen */\n.title-version { color: #bcdff6; }\n",
  "code/lua/global.lua": "-- Runs in every duel.\n",
  "code/opponent-select.js":
    "// The \"choose your next opponent\" screen. This file gets only screen: its look and what picking does (Guide > Code).\nexport default function opponentSelect(screen) {\n  // A line on each opponent's card. A hidden opponent's name is given too: show it only when revealed is true.\n  screen.decorate({\n    id: 'pack-line',\n    card: (el, opponent) => {\n      const line = document.createElement('small');\n      line.textContent = opponent.revealed ? `${opponent.name} · ${opponent.reward.packName}` : 'Unknown opponent';\n      el.append(line);\n    },\n  });\n\n  // A panel above the opponents ('top') or below them ('bottom').\n  screen.addSection({\n    id: 'scout', title: 'Scout report', where: 'top',\n    render: (root, ctx) => {\n      const list = ctx.opponents();\n      root.textContent = `Duel ${ctx.run.duel}: ${list.filter(o => o.revealed).length} of ${list.length} opponents known.`;\n    },\n  });\n\n  // A button under the opponents: duel a random one.\n  screen.addButton({\n    id: 'random', label: 'Random opponent',\n    onClick: ctx => {\n      const list = ctx.opponents();\n      ctx.choose(list[Math.floor(Math.random() * list.length)].id);\n    },\n  });\n\n  // Runs when the player picks an opponent; return false to stay on the screen.\n  screen.onChoose({ id: 'good-luck', choose: (opponent, ctx) => { ctx.toast(`Good luck against ${opponent.name}!`); return true; } });\n\n  // Draw the whole screen yourself (take out the two slashes):\n  // screen.replace({ id: 'list', render: (root, ctx) => {\n  //   for (const o of ctx.opponents()) {\n  //     const b = document.createElement('button');\n  //     b.textContent = o.revealed ? o.name : '???';\n  //     b.onclick = () => ctx.choose(o.id);\n  //     root.append(b);\n  //   }\n  // } });\n}\n",
  "code/cpu.js":
    "// Your own CPU (experimental). It is asked about every decision of the CPU's side (Guide > Code > Your own CPU).\nexport default function myCpu(cpu) {\n  cpu.add({\n    id: 'my-cpu',\n    // Which duels it plays. This one plays them all; for one duelist: duel.cpu.name === 'Aria'.\n    plays: duel => true,\n    // Return a move's number, a list of card numbers for 'cards' and 'tribute', or nothing: then the game's CPU decides.\n    choose(question, memory, duel) {\n      if (question.kind === 'battle' && question.opponent.monsters.length === 0)\n        return question.moves.find(move => move.does === 'attack')?.index;\n    },\n  });\n}\n",
  "code/deck-builder.js":
    "// The deck builder screen (\"Build your deck\"). This file gets only db: buttons, sorts, tabs and sections there.\nexport default function deckBuilder(db) {\n  // A Sort option. a and b are cards (Guide > Code); below 0 puts a first.\n  db.addSort({ id: 'atk-low', label: 'ATK (lowest)', compare: (a, b) => a.atk - b.atk });\n\n  // A tab beside All, Monster, Spell, Trap and Extra Deck: the cards filter() keeps.\n  db.addTab({ id: 'level-4', label: 'Level 4 or lower', filter: card => card.kind === 'Monster' && !card.extra && card.level <= 4 });\n\n  // A button in the filter row.\n  db.addButton({\n    id: 'add-dragons', label: '+ Dragons', title: 'Put every Dragon in the deck',\n    onClick: async ctx => {\n      if (ctx.readOnly) return ctx.toast('This deck is read-only.');\n      for (const card of ctx.cards()) if (card.race === 'Dragon' && !card.inDeck) await ctx.add(card.index);\n    },\n  });\n\n  // A section above the filters ('top') or below the cards ('bottom'), drawn again after every change to the deck.\n  db.addSection({\n    id: 'curve', title: 'Level curve', where: 'top',\n    render: (root, ctx) => {\n      const count = {};\n      for (const card of ctx.deck()) if (card.kind === 'Monster' && !card.extra) count[card.level] = (count[card.level] || 0) + 1;\n      root.textContent = Object.keys(count).sort((a, b) => a - b).map(level => `Level ${level}: ${count[level]}`).join(' \u00b7 ') || 'No monsters yet.';\n    },\n  });\n}\n",
};
// A code field for one fixed path in the mod.
const fixedCode = (path, label, hint) => ({
  key: "_" + path,
  label,
  type: "code",
  path: () => path,
  template: () => TEMPLATES[path] || "",
  hint,
});

// ---- The pages, in groups -----------------------------------------------------------------------------------------------
// Every editor page, in the order the sidebar lists them: {id, title, icon, file (the mod file it edits), fields}. A page
// with `studio: true` is drawn by card-studio.js. Each field's key is the property written into `file`.
export const EDITORS = [
  {
    id: "mod",
    title: "Mod info",
    icon: "info",
    file: "mod.json",
    fields: [
      { key: "name", label: "Name", type: "text" },
      { key: "version", label: "Version", type: "text", placeholder: "1.0.0" },
      {
        key: "id",
        label: "Mod ID",
        type: "text",
        hint: "2-40 lowercase letters, digits, - or _. The same ID replaces an installed mod (an update).",
      },
      { key: "author", label: "Author", type: "text" },
      {
        key: "icon",
        label: "Icon",
        type: "asset",
        kind: "image",
        own: true,
        noText: true,
        square: MOD_ICON_SIZE,
        maxBytes: MAX_MOD_ICON_BYTES,
        suggest: (m, f, ext) => `icon.${ext}`,
        hint: "Shown on the left of the mod in the game's Mod Manager. Square, 256 × 256 is plenty, up to 1 MB.",
      },
      { key: "description", label: "Description", type: "textarea" },
      ...PLUS.optionFields,
      ...updateFields({ changed: () => changed() }),
      { type: "section", label: "Saves and other mods", icon: "save" },
      {
        key: "separateSave",
        label:
          "Suggest a separate save (players choose when they turn the mod on)",
        type: "bool",
        wide: true,
      },
      {
        key: "requires",
        label: "Required mods (IDs)",
        type: "strings",
        hint: "Mods this mod needs. Players who turn this mod on get them turned on too, and they load before it. A required mod's ID is on its Mod info page.",
      },
      {
        key: "loadAfter",
        label: "Loads after these mods (IDs)",
        type: "strings",
      },
      {
        type: "section",
        label: "Code for the whole mod (optional)",
        icon: "code",
      },
      fixedCode(
        "code/main.js",
        "JavaScript: runs when the game starts",
        "Can show texts, play sounds and react to events (Guide › Code).",
      ),
      fixedCode(
        "code/deck-builder.js",
        "JavaScript: the deck builder screen",
        'Adds buttons, Sort options, tabs and sections to "Build your deck" (Guide › Code).',
      ),
      fixedCode(
        "code/opponent-select.js",
        "JavaScript: the next-opponent screen",
        'Changes how "choose your next opponent" looks and what picking does: lines on the opponents, panels, buttons, a screen of your own (Guide › Code).',
      ),
      fixedCode(
        "code/cpu.js",
        "JavaScript: how the CPU plays (experimental)",
        "Your own code picks the CPU's moves, for every duelist or only some. CPU hints (cpu.json) are easier and enough for most mods (Guide › Code › Your own CPU).",
      ),
      fixedCode(
        "code/python/hooks.py",
        "Python: changes the run data",
        "Hooks into the campaign (cards, relics, rewards).",
      ),
      fixedCode(
        "code/lua/global.lua",
        "Lua: runs in every duel",
        "EDOPro Lua, loaded at the start of every duel.",
      ),
    ],
  },
  // cards/cards.json ("add" and "change"), drawn by card-studio.js rather than a plain form.
  {
    id: "cards",
    title: "Cards",
    icon: "card",
    file: "cards/cards.json",
    studio: true,
  },
  // packs.json: "add" (new packs; "draft_only" keeps one out of the shop) and "change" (game packs by id).
  {
    id: "packs",
    title: "Packs",
    icon: "pack",
    file: "packs.json",
    fields: [
      // Whole packs from .ydk files (Discord, Dec 12; edopro.js openYdkPacks).
      {
        key: "_ydk",
        label: "Make packs from .ydk files",
        type: "custom",
        render: (obj, rerender) =>
          el(
            "div",
            { class: "field wide" },
            el(
              "div",
              { class: "row wrap" },
              el(
                "button",
                {
                  type: "button",
                  class: "add",
                  onclick: async () => {
                    const { openYdkPacks } = await import("./edopro.js");
                    await openYdkPacks(rerender, changed);
                  },
                },
                icon("open"),
                el("span", { text: "Make packs from .ydk files…" }),
              ),
            ),
            el("small", {
              class: "hint",
              text: "Each .ydk becomes a pack, or fills one of your packs. Cards the game does not have come from EDOPro with their picture and script.",
            }),
          ),
      },
      {
        key: "add",
        label: "New packs",
        icon: "pack",
        type: "list",
        itemLabel: "Pack",
        addLabel: "Add a pack",
        thumb: (pack) =>
          pack.id ? thumbOf(`assets/packs/${pack.id}.jpg`) : null,
        itemIcon: "pack",
        fields: [
          { key: "name", label: "Name", type: "text" },
          {
            key: "id",
            label: "Pack ID",
            type: "text",
            placeholder: "MOD-SKY",
            after: (pack, old) => {
              if (old && old !== pack.id) {
                moveAsset(
                  `assets/packs/${old}.jpg`,
                  `assets/packs/${pack.id}.jpg`,
                );
                followed(followKey(old, pack.id, { skip: pack }));
                changed();
              }
            },
          },
          {
            key: "_pic",
            label: "Pack picture",
            type: "asset",
            kind: "image",
            own: true,
            fixed: (pack) => `assets/packs/${pack.id || "?"}.jpg`,
            suggest: (pack) => (pack.id ? `assets/packs/${pack.id}.jpg` : null),
            need: "Give the pack an ID first.",
            make: async (p) =>
              (await import("./pack-art.js")).makePackPicture(p),
            makeLabel: "Make one…",
            makeTitle:
              "Make a character pack picture like the game's: a duelist, a card's art and a colour",
          },
          {
            key: "shop_chance",
            label: "Chance to be in each shop (0 to 1)",
            type: "number",
            min: 0,
            max: 1,
            step: 0.05,
            placeholder: "Like the game's packs",
            hint: "1: every shop stocks it, in one of its random pack slots; 0.25: one shop in four; empty: it is just one of the ~90 packs a shop picks from at random. Not the same as card rarities (Super, Ultra, Secret…), which say how often a card comes out of the pack.",
          },
          {
            key: "_cards",
            label: "Cards",
            type: "custom",
            render: (pack) => packCards(pack, null),
          },
          {
            key: "_rarities",
            type: "custom",
            render: (pack, rerender) =>
              rareRarities(pack, null, pack.id, rerender),
          },
          // Which duelist has the pack, and which packs a run starts with, are set on the duelist pages only (KooriJoufu on
          // Discord, Dec 10: giving a game duelist a pack was spread over two screens).
          {
            key: "draft_only",
            label: "Character pack only (not in the shop)",
            type: "bool",
            rerender: true,
            hint: 'Only keeps the pack out of the shop. To give it to a duelist, or to make a run start with it, open the duelist on "Playable duelists" (Character pack, Loadouts).',
          },
          {
            key: "reward_pack",
            label: "Pack the shop gives instead",
            type: "select",
            options: packs,
            show: (pack) => pack.draft_only,
          },
          ...packShopFields,
        ],
        title: (pack) => `${pack.name || "New pack"} · ${pack.id || "no ID"}`,
      },
      {
        key: "change",
        label: "Changed game packs",
        icon: "rule",
        type: "map",
        keyLabel: "Pack",
        keyOptions: () =>
          game.packs.map((pack) => [pack.id, `${pack.name} (${pack.id})`]),
        addLabel: "Change a game pack",
        title: () => "",
        thumb: ({ key }) => packPicture(key),
        pickKey: (taken) =>
          pickPacks({
            title: "Change a game pack",
            confirm: "Change this pack",
            exclude: [
              ...taken,
              ...(project.files["packs.json"]?.add || []).map(
                (pack) => pack.id,
              ),
            ],
          }),
        fields: (packId) => [
          {
            key: "name",
            label: "Name",
            type: "text",
            placeholder:
              game.packs.find((pack) => pack.id === packId)?.name || "",
          },
          {
            key: "shop_chance",
            label: "Chance to be in each shop (0 to 1)",
            type: "number",
            min: 0,
            max: 1,
            step: 0.05,
            placeholder: "As in the game",
            hint: "1: every shop stocks it, in one of its random pack slots; 0.25: one shop in four; empty: it is just one of the ~90 packs a shop picks from at random. Not the same as card rarities (Super, Ultra, Secret…), which say how often a card comes out of the pack.",
          },
          {
            key: "_cards",
            label: "Cards",
            type: "custom",
            render: (pack) =>
              packCards(
                pack,
                game.packs.find((gamePack) => gamePack.id === packId),
              ),
          },
          {
            key: "_rarities",
            type: "custom",
            render: (pack, rerender) =>
              rareRarities(
                pack,
                game.packs.find((gamePack) => gamePack.id === packId),
                packId,
                rerender,
              ),
          },
          ...packShopFields,
        ],
      },
    ],
  },
  // Starter and Structure Decks (starter-decks.json; pages/starter-decks.js), 2026-12-09.
  // The shop (shop.json; pages/shop.js).
  SHOP_PAGE,
  {
    id: "starters",
    title: "Starter decks",
    icon: "deck",
    file: "starter-decks.json",
    fields: starterDeckFields({
      gameStarterDecks: () => game?.starterDecks || [],
      changed: () => changed(),
    }),
  },
  // characters.json: "add" (new duelists and opponents, told apart by "playable": false for opponents), "change" (game
  // duelists by id), "loadouts" (extra loadouts for game duelists, by duelist id) and "roster" {order, hide}.
  {
    id: "duelists",
    title: "Playable duelists",
    icon: "duelist",
    file: "characters.json",
    fields: [
      {
        key: "add",
        label: "New playable duelists",
        icon: "duelist",
        type: "list",
        itemLabel: "Duelist",
        addLabel: "Add a playable duelist",
        itemIcon: "duelist",
        filter: (character) => character.playable !== false,
        empty:
          'No playable duelists yet. Opponents are on "Opponents & decks".',
        thumb: (character) =>
          character.sprite ? thumbOf("assets/" + character.sprite) : null,
        fields: duelistFields,
        title: (character) =>
          `${character.name || "New duelist"} · ${character.key || "no key"}`,
      },
      {
        key: "change",
        label: "Changed game duelists",
        icon: "rule",
        type: "map",
        keyLabel: "Duelist",
        keyOptions: () =>
          game.characters.map((character) => [
            String(character.id),
            character.name,
          ]),
        addLabel: "Change a game duelist",
        title: () => "",
        fields: (key) => [
          {
            key: "name",
            label: "Name",
            type: "text",
            placeholder:
              game.characters.find((character) => String(character.id) === key)
                ?.name || "",
          },
          {
            key: "sprite",
            label: "Portrait",
            type: "asset",
            kind: "image",
            own: true,
            ...underAssets,
            suggest: (c, f, ext) => `assets/characters/duelist-${key}.${ext}`,
          },
          {
            key: "_pack",
            label: "Character pack",
            type: "custom",
            render: (change, rerender) => {
              const ownPack = game.characters.find(
                (character) => String(character.id) === key,
              )?.pack;
              const select = el(
                "select",
                { "aria-label": "Character pack" },
                el("option", {
                  value: "",
                  text: `Game's: ${packLabel(ownPack)}`,
                }),
                ...packs().map(([id, label]) =>
                  el("option", { value: id, text: label }),
                ),
              );
              select.value =
                change.pack && change.pack !== ownPack ? change.pack : "";
              select.onchange = () => {
                if (select.value) change.pack = select.value;
                else delete change.pack;
                changed();
                rerender();
              };
              return el(
                "div",
                { class: "field" },
                el("label", { text: "Character pack" }),
                select,
                el("small", {
                  class: "hint",
                  text: "Their shop offers it, and it takes the old pack's places in every loadout's starting packs.",
                }),
              );
            },
          },
          {
            key: "_loadouts",
            label: "Loadouts",
            type: "custom",
            render: (change, rerender) =>
              changedLoadouts(change, key, rerender),
          },
          // X0dia on Discord, Dec 10: "make it so that characters ... have only one loadout" (mod_hooks._hide_loadouts).
          {
            key: "hide_loadouts",
            label: "Loadouts taken away",
            type: "chips",
            options: () => loadoutOptions(key).filter(([index]) => index !== 0),
            addLabel: "Take away a loadout…",
            hint: "Players can no longer pick them. The main loadout always stays.",
          },
        ],
      },
      {
        key: "loadouts",
        label: "Loadouts 3 and 4 for game duelists",
        type: "custom",
        render: (obj, rerender) => {
          obj.loadouts ??= {};
          const box = el(
            "fieldset",
            { class: "list" },
            el(
              "div",
              { class: "list-head" },
              el("strong", { text: "Loadouts 3 and 4 for game duelists" }),
            ),
          );
          for (const key of Object.keys(obj.loadouts).filter(
            (name) => !name.startsWith("_"),
          ))
            box.append(
              formOf(
                [
                  {
                    key,
                    label: `${game.characters.find((character) => String(character.id) === key)?.name || "Duelist " + key}`,
                    type: "list",
                    itemLabel: "Loadout",
                    addLabel: "Add a loadout",
                    fields: LOADOUT(),
                    title: (loadout) => loadout.name || "Loadout",
                  },
                ],
                obj.loadouts,
                rerender,
              ),
            );
          const who = el(
            "select",
            { "aria-label": "Duelist" },
            ...characters().map(([value, label]) =>
              el("option", { value: value, text: label }),
            ),
          );
          box.append(
            el(
              "div",
              { class: "row" },
              who,
              el("button", {
                type: "button",
                class: "add",
                text: "+ Add loadouts for this duelist",
                onclick: () => {
                  obj.loadouts[who.value] ??= [
                    { name: "New loadout", unlock_level: 2 },
                  ];
                  changed();
                  rerender();
                },
              }),
            ),
          );
          return box;
        },
      },
      {
        key: "roster",
        label: "Roster",
        type: "custom",
        render: (obj, rerender) =>
          group("Character screen", () => [
            {
              key: "order",
              label: "Show first",
              type: "chips",
              options: duelistOptions,
              addLabel: "Add a duelist…",
            },
            {
              key: "one_loadout",
              label: "Every duelist has only its main loadout",
              type: "bool",
            },
            duelistsField({
              key: "hide",
              label: "Hidden from the roster",
              empty: "Nobody hidden",
              filter: (entry) => entry.ref !== "0" && entry.ref !== "1",
              changed: () => changed(),
              hint: "Takes the whole duelist off the character screen. Yami Yugi and Seto Kaiba always stay.",
            }),
          ])(obj, rerender, "roster"),
      },
    ],
  },
  {
    id: "opponents",
    title: "Opponents & decks",
    icon: "boss",
    file: "characters.json",
    fields: [
      {
        key: "add",
        label: "New opponents",
        icon: "boss",
        type: "list",
        itemLabel: "Opponent",
        addLabel: "Add an opponent",
        itemIcon: "boss",
        filter: (character) => character.playable === false,
        make: () => ({ playable: false }),
        empty: "No opponents yet.",
        thumb: (character) =>
          character.sprite ? thumbOf("assets/" + character.sprite) : null,
        fields: opponentFields,
        title: (character) =>
          `${character.name || "New opponent"} · ${character.key || "no key"}`,
      },
      decksField,
      changedDecksField,
      playableAsOpponents,
      duelBackgroundsField,
    ],
  },
  // relics.json: "add", "change" (game relics by key; "replace": true makes the mod's code and blocks replace the
  // relic's own effect) and "remove" (keys never offered).
  {
    id: "relics",
    title: "Relics",
    icon: "relic",
    file: "relics.json",
    fields: [
      {
        key: "add",
        label: "New relics",
        icon: "relic",
        type: "list",
        folders: true,
        itemLabel: "Relic",
        addLabel: "Add a relic",
        removed: (r) => dropOwnFiles("relics", r),
        itemIcon: "relic",
        thumb: (relic) =>
          relic.art ? thumbOf(`assets/relics/${relic.art}`) : null,
        fields: relicFields,
        title: (relic) =>
          `${relic.name || "New relic"} · ${relic.key || "no key"}`,
        rowClass: (relic) => "kind-" + kindOf(relic),
        badge: (relic) =>
          ({
            shadow: ["Shadow", "kind-shadow"],
            fused: ["Fused", "kind-fused"],
          })[kindOf(relic)] || null,
        copy: (relic) => {
          const duplicate = structuredClone(relic);
          duplicate.key = (relic.key || "relic") + "_copy";
          duplicate.name = (relic.name || "Relic") + " (copy)";
          delete duplicate.art;
          return duplicate;
        },
      },
      {
        key: "change",
        label: "Changed game relics",
        icon: "rule",
        type: "map",
        keyLabel: "Relic",
        keyOptions: () =>
          relicOptions(relicList().filter((relic) => !relic.mod)),
        addLabel: "Change a game relic",
        title: () => "",
        rowClass: (relicKey) =>
          "kind-" +
          relicKind(game.relics.find((relic) => relic.key === relicKey)),
        badge: (relicKey) => {
          const gameRelic = game.relics.find((relic) => relic.key === relicKey);
          return gameRelic?.shadow
            ? ["Shadow", "kind-shadow"]
            : gameRelic?.fused
              ? ["Fused", "kind-fused"]
              : null;
        },
        fields: (relicKey) => [
          {
            key: "name",
            label: "Name",
            type: "text",
            placeholder:
              game.relics.find((relic) => relic.key === relicKey)?.name || "",
          },
          {
            key: "price",
            label: "Price",
            type: "number",
            placeholder: String(
              game.relics.find((relic) => relic.key === relicKey)?.price ?? "",
            ),
          },
          { key: "amount", label: "Amount", type: "number" },
          {
            key: "description",
            label: "Text",
            type: "textarea",
            placeholder:
              game.relics.find((relic) => relic.key === relicKey)
                ?.description || "",
          },
          relicTranslations(
            () => relicKey,
            (relic) => {
              const official = game.relics.find((row) => row.key === relicKey);
              return [
                relic.name || official?.name,
                relic.description || official?.description,
              ];
            },
          ),
          // Dennis on Discord, Dec 11: "I cant also see an option in the mod maker for a relic picture" (game: mod_hooks.relic_ui).
          {
            ...relicArt,
            suggest: (r, f, ext) => `assets/relics/${relicKey}.${ext}`,
            need: undefined,
            placeholder: "The game's picture",
            hint: "Empty: the game's picture. Upload one (assets/relics/), or write a card's name to use that card's art.",
          },
          { type: "section", label: "Code", icon: "code" },
          {
            key: "_blocks",
            type: "custom",
            render: (relic, rerender) =>
              el(
                "div",
                { class: "field" },
                el("p", {
                  class:
                    "effect-preview" + (relic.blocks?.length ? "" : " empty"),
                  text: relic.blocks?.length
                    ? relicBlockText(relic.blocks)
                    : "No added blocks. Blocks run in duels while the player owns the relic, beside its own effect.",
                }),
                el(
                  "div",
                  { class: "row wrap" },
                  el("button", {
                    type: "button",
                    class: "primary",
                    text: relic.blocks?.length
                      ? "Edit the blocks…"
                      : "Add an effect from blocks…",
                    onclick: () =>
                      openBlocks("relic", relic, (blocks) => {
                        if (blocks.length) relic.blocks = blocks;
                        else delete relic.blocks;
                        changed();
                        rerender();
                      }),
                  }),
                  el(
                    "button",
                    {
                      type: "button",
                      title: "Opens the game in a duel set up for this test",
                      onclick: () => testDuelFor({ relic: relicKey }),
                    },
                    icon("play"),
                    el("span", { text: "Test in a duel…" }),
                  ),
                ),
              ),
          },
          {
            key: "_game",
            type: "custom",
            render: (relic, rerender) =>
              gameRelicCode(relicKey, relic, rerender),
          },
          {
            key: "_lua",
            label: "Lua script (code)",
            type: "code",
            path: () => `relics/${relicKey}.lua`,
            template: () =>
              `-- Runs in every duel while the player owns ${game.relics.find((relic) => relic.key === relicKey)?.name || relicKey} (the player is 0),\n-- beside the relic's own effect (or instead of it, with the box below).\n-- Relic.Show() shows the relic's picture over the field, Relic.Flash() flashes its icon: call one when it acts.\n`,
            hint: "Players are asked to trust the mod.",
          },
          relicPyField(
            () => `relics/${relicKey}.py`,
            () =>
              game.relics.find((relic) => relic.key === relicKey)?.name ||
              relicKey,
            game.relics.find((relic) => relic.key === relicKey),
            game.relics.find((relic) => relic.key === relicKey)?.outside
              ? "This relic works outside duels: write what it does there. With the box below on, the game's own effect stops and only this runs."
              : "Coins, Life Points and shop amounts outside duels. Players are asked to trust the mod.",
          ),
          {
            key: "replace",
            label: "The code and blocks replace the relic's own effect",
            type: "bool",
            wide: true,
            hint: "On: the game's effect stops, in duels and outside them, and only yours runs. Off: yours runs beside it.",
          },
          ...relicShopFields,
        ],
      },
      {
        key: "remove",
        label: "Never offered",
        type: "custom",
        render: (relicsFile) =>
          el(
            "div",
            { class: "field wide" },
            el("label", { text: "Never offered" }),
            relicChips(
              () => relicsFile.remove || [],
              (keys) => {
                if (keys.length) relicsFile.remove = keys;
                else delete relicsFile.remove;
                changed();
              },
              { label: "Never offer a relic…" },
            ),
          ),
      },
    ],
  },
  // curses.json: "add" and "change" (game curses by key), the same blocks or Lua as relics, for one duel.
  {
    id: "curses",
    title: "Curses",
    icon: "curse",
    file: "curses.json",
    fields: [
      {
        key: "_about",
        type: "custom",
        render: () =>
          el("p", {
            class: "hint wide",
            text: "Curses come with boss duels, like the game's own: new curses join the same pool. An effect lasts the duel it is on, so curses take duel blocks only (no shop or after-duel blocks).",
          }),
      },
      {
        key: "add",
        label: "New curses",
        icon: "curse",
        type: "list",
        itemLabel: "Curse",
        addLabel: "Add a curse",
        removed: (c) => dropOwnFiles("curses", c),
        itemIcon: "curse",
        rowClass: () => "kind-curse",
        fields: curseFields,
        title: (curse) =>
          `${curse.name || "New curse"} · ${curse.key || "no key"}`,
        copy: (curse) => {
          const duplicate = structuredClone(curse);
          duplicate.key = (curse.key || "curse") + "_copy";
          duplicate.name = (curse.name || "Curse") + " (copy)";
          return duplicate;
        },
      },
      {
        key: "change",
        label: "Changed game curses",
        icon: "rule",
        type: "map",
        keyLabel: "Curse",
        keyOptions: () => game.curses.map((curse) => [curse.key, curse.name]),
        addLabel: "Change a game curse",
        title: () => "",
        rowClass: () => "kind-curse",
        fields: (curseKey) => {
          const base = game.curses.find((curse) => curse.key === curseKey);
          return [
            {
              key: "name",
              label: "Name",
              type: "text",
              placeholder: base?.name || "",
            },
            {
              key: "description",
              label: "Text",
              type: "textarea",
              placeholder: base?.description || "",
            },
            ...curseIcon(`${base?.name || curseKey}'s own icon`),
            { type: "section", label: "Added effect", icon: "event" },
            curseBlocks(
              "No added blocks. They run in the duel beside the curse's own effect.",
            ),
            {
              key: "_lua",
              label: "Lua script (code)",
              type: "code",
              path: () => `curses/${curseKey}.lua`,
              template: () => CURSE_LUA(base?.name || curseKey),
              hint: "Runs beside the curse's own effect. Players are asked to trust the mod.",
            },
          ];
        },
      },
      {
        key: "remove",
        label: "Never given",
        type: "custom",
        render: (cursesFile) => {
          const chips = () =>
            el(
              "div",
              { class: "chips-edit" },
              ...(cursesFile.remove || []).map((curseKey) =>
                el(
                  "span",
                  { class: "chip kind-curse" },
                  el("span", {
                    text:
                      game.curses.find((curse) => curse.key === curseKey)
                        ?.name || curseKey,
                  }),
                  el(
                    "button",
                    {
                      type: "button",
                      class: "icon-button",
                      title: "Give it again",
                      onclick: () => {
                        cursesFile.remove = cursesFile.remove.filter(
                          (removed) => removed !== curseKey,
                        );
                        if (!cursesFile.remove.length) delete cursesFile.remove;
                        changed();
                        draw();
                      },
                    },
                    icon("close"),
                  ),
                ),
              ),
              cursesFile.remove?.length
                ? null
                : el("span", { class: "muted", text: "None" }),
            );
          const box = el("div", { class: "field wide" });
          const draw = () => {
            const pick = el(
              "select",
              { class: "add-select", "aria-label": "Never give a curse" },
              el("option", { value: "", text: "+ Never give a curse…" }),
              ...game.curses
                .filter(
                  (curse) => !(cursesFile.remove || []).includes(curse.key),
                )
                .map((curse) =>
                  el("option", { value: curse.key, text: curse.name }),
                ),
            );
            pick.onchange = () => {
              if (!pick.value) return;
              (cursesFile.remove ??= []).push(pick.value);
              changed();
              draw();
            };
            box.replaceChildren(
              el("label", { text: "Never given" }),
              chips(),
              pick,
            );
          };
          draw();
          return box;
        },
      },
    ],
  },
  // weights.json: the shop weighting (relic and card weights by Deck and duelist); editors in weights-editor.js. "rules"
  // multiply a relic, a card category or a single card by a duelist and loadout.
  {
    id: "weights",
    title: "New weights",
    icon: "odds",
    file: "weights.json",
    fields: [
      {
        key: "_cats",
        type: "custom",
        render: (o) => weightsSections.categoriesField(o),
      },
      {
        key: "_relics",
        type: "custom",
        render: (o) => weightsSections.relicsField(o),
      },
      {
        key: "_loadouts",
        type: "custom",
        render: (o) => weightsSections.loadoutsField(o),
      },
      {
        key: "_cards",
        type: "custom",
        render: (o) => weightsSections.cardWeightsField(o),
      },
      { type: "section", label: "The game's shop categories", icon: "pack" },
      {
        key: "_boost",
        label: "Category relic boost",
        type: "custom",
        render: shopBoost,
      },
      {
        key: "shop_categories",
        label: "Shop categories",
        icon: "pack",
        type: "map",
        keyLabel: "Category (a game one, or a new name)",
        keyList: "dl-shop",
        newKey: "Warrior",
        addLabel: "Change or add a shop category",
        title: (k) => (shopCat(k) ? shopCat(k).name : "New category"),
        fields: (k) => [
          {
            key: "name",
            label: "Name",
            type: "text",
            placeholder: shopCat(k)?.name || "My category",
          },
          {
            key: "_cards",
            label: "Cards",
            type: "custom",
            render: (o) => shopCards(o, k),
          },
          {
            key: "_relics",
            label: "Relics",
            type: "custom",
            render: (o) => shopRelics(o, k),
          },
        ],
      },
      {
        type: "section",
        label: "Rules for duelists, loadouts and cards",
        icon: "rule",
      },
      {
        key: "rules",
        label: "Rules",
        type: "list",
        itemLabel: "Rule",
        addLabel: "Add a rule",
        title: ruleTitle,
        fields: [
          {
            key: "relic",
            label: "Relic",
            type: "select",
            empty: "—",
            options: () => relicList().map((relic) => [relic.key, relic.name]),
          },
          {
            key: "card_category",
            label: "or shop cards of a category",
            type: "select",
            empty: "—",
            options: () => categoryOptions(project.files["weights.json"]),
          },
          {
            key: "single",
            label: "or one shop card",
            type: "text",
            list: "dl-cards",
            numeric: true,
          },
          {
            key: "character",
            label: "Only for duelist",
            type: "select",
            empty: "Anyone",
            options: duelistOptions,
            rerender: true,
          },
          {
            key: "loadout",
            label: "Only with loadout",
            type: "select",
            empty: "Any",
            numeric: true,
            options: (rule) => loadoutOptions(rule.character),
          },
          {
            key: "card",
            label: "Only when the card pool has",
            type: "text",
            list: "dl-cards",
            numeric: true,
          },
          { key: "per_copy", label: "More copies, more weight", type: "bool" },
          { key: "max", label: "Up to copies", type: "number" },
          {
            key: "multiplier",
            label: "Multiply by",
            type: "number",
            step: 0.1,
          },
        ],
      },
      {
        key: "categories",
        label: "Relic groups (older format)",
        type: "map",
        keyLabel: "Group",
        newKey: "group",
        show: (o) => !!o.categories,
        fields: [
          { key: "name", label: "Name", type: "text" },
          {
            key: "multiplier",
            label: "Always multiply by",
            type: "number",
            step: 0.1,
          },
          {
            key: "_relics",
            type: "custom",
            render: (relicGroup) =>
              el(
                "div",
                { class: "field wide" },
                el("label", { text: "Relics" }),
                relicChips(
                  () => relicGroup.relics || [],
                  (keys) => {
                    if (keys.length) relicGroup.relics = keys;
                    else delete relicGroup.relics;
                    changed();
                  },
                ),
              ),
          },
        ],
      },
      {
        key: "_tuning",
        type: "custom",
        render: (o) => weightsSections.tuningField(o),
      },
    ],
  },
  deckRulesEditor,
  // run.json: "rules" (when / if / do, see RULE) and "duels" (who can come in duel 1-9 or "boss", with deck choices).
  {
    id: "run",
    title: "Run rules",
    icon: "rule",
    file: "run.json",
    fields: [
      {
        key: "rules",
        label: "Rules",
        type: "list",
        itemLabel: "Rule",
        addLabel: "Add a rule",
        make: () => ({ when: "duel_start", if: {}, do: {} }),
        fields: RULE,
        title: (rule) =>
          WHEN.find((moment) => moment[0] === rule.when)?.[1] || "Rule",
        itemIcon: "rule",
      },
      {
        key: "duels",
        label: "Who comes in which duel",
        type: "map",
        keyLabel: "Duel",
        keyOptions: () => [
          ["all", "Every duel"],
          ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((duel) => [
            String(duel),
            `Duel ${duel}`,
          ]),
          ["boss", "Boss duel"],
        ],
        addLabel: "Pick a duel",
        fields: [
          {
            key: "opponents",
            label: "Only these opponents",
            type: "chips",
            options: opponents,
            addLabel: "Add an opponent…",
            empty: "Any",
          },
          {
            key: "add",
            label: "Add",
            type: "chips",
            options: opponents,
            addLabel: "Add an opponent…",
          },
          {
            key: "remove",
            label: "Remove",
            type: "chips",
            options: opponents,
            addLabel: "Take out an opponent…",
          },
          // The next-opponent screen (user, Dec 12): how many, always revealed, only the named ones, fixed rewards.
          {
            key: "count",
            label: "Opponents on the screen (1-8)",
            type: "number",
            min: 1,
            max: 8,
            hint: "The game shows 5. A boss duel keeps its one boss.",
          },
          {
            key: "reveal",
            label: "Always revealed",
            type: "bool",
            hint: "Every opponent is shown without paying to reveal them.",
          },
          fillField,
          {
            key: "rewards",
            label: "Fixed rewards",
            type: "map",
            keyLabel: "Opponent",
            keyOptions: opponents,
            addLabel: "Fix an opponent's rewards",
            fields: [
              {
                key: "category",
                label: "Shop boost (category)",
                type: "select",
                empty: "Random",
                options: shopCategoryOptions,
              },
              {
                key: "pack",
                label: "Guaranteed pack",
                type: "select",
                empty: "Random",
                options: packs,
              },
              {
                key: "relic",
                label: "Guaranteed relic",
                type: "select",
                empty: "Random",
                options: () => [["none", "No relic"], ...relics()],
              },
            ],
          },
          {
            key: "decks",
            label: "Decks in this duel",
            type: "map",
            keyLabel: "Opponent",
            keyOptions: opponents,
            addLabel: "Give an opponent another deck",
            value: {
              label: "Deck",
              type: "select",
              options: () => deckOptions(),
            },
          },
        ],
      },
    ],
  },
  // bosses.json: a map keyed by opponent; each holds the same "do" parts as a run rule, per trigger.
  {
    id: "bosses",
    title: "Boss rules",
    icon: "boss",
    file: "bosses.json",
    rootMap: {
      keyLabel: "Opponent",
      keyOptions: opponents,
      addLabel: "Change a boss",
      title: () => "",
      fields: [
        {
          key: "only_boss",
          label: "Only when they are the boss",
          type: "bool",
          wide: true,
        },
        ...["duel_start", "duel_won", "duel_lost", "boss_won"].map((when) => ({
          key: when,
          label: WHEN.find((moment) => moment[0] === when)[1],
          type: "custom",
          render: (obj, rerender) =>
            group(WHEN.find((moment) => moment[0] === when)[1], () =>
              doFields(when),
            )(obj, rerender, when),
        })),
        ...PLUS.bossFields,
      ],
    },
  },
  // challenges.json "levels": levels 0-6 of the game can be changed and new ones added after them. "blocks" are effects for
  // the player, "opponent_blocks" for every opponent (as if they owned a relic made of those blocks).
  {
    id: "levels",
    title: "Challenge Levels",
    icon: "level",
    file: "challenges.json",
    fields: [
      {
        key: "levels",
        label: "Levels",
        type: "map",
        keyLabel: "Level",
        keyOptions: levelOptions,
        addLabel: "Change or add a level",
        title: (level) => (Number(level) > LAST_GAME_LEVEL ? "New level" : ""),
        fields: [
          {
            key: "description",
            label: "Text (what the level adds)",
            type: "text",
            wide: true,
          },
          levelBlocks(
            "blocks",
            "Your effects from this level up",
            "Effects for you in every duel and run at this level or higher, made of relic blocks (shop blocks too).",
          ),
          levelBlocks(
            "opponent_blocks",
            "Opponent effects from this level up",
            "Effects for every opponent at this level or higher, as if they owned a relic made of these blocks (duel blocks only).",
          ),
          PLUS.levelCurses,
          {
            key: "rules",
            label: "Rules from this level up",
            type: "list",
            itemLabel: "Rule",
            addLabel: "Add a rule",
            make: () => ({ when: "duel_start", if: {}, do: {} }),
            fields: RULE,
            title: (rule) =>
              WHEN.find((moment) => moment[0] === rule.when)?.[1] || "Rule",
          },
        ],
      },
    ],
  },
  // Easy / Endless tuning and new modes (modes.json; pages/modes.js), 2026-12-09.
  modesEditor({ RULE, WHEN, levelBlocks, changed: () => changed() }),
  // Run timelines (timeline.json; pages/timeline.js), 2026-12-13: the run's duels, bosses, opponents, decks and stops.
  timelineEditor({
    group,
    doFields,
    WHEN,
    opponents,
    packs,
    relics,
    shopCategoryOptions,
    deckOptions,
    fillField,
    ACTION,
    actionTitle,
    actionIcon,
    changed: () => changed(),
  }),
  // achievements.json "add": metric is "mod:<counter>", "won_as:<duelist>" or a number the game keeps; target is the count
  // needed.
  {
    id: "achievements",
    title: "Achievements",
    icon: "trophy",
    file: "achievements.json",
    fields: [
      {
        key: "add",
        label: "New achievements",
        icon: "trophy",
        type: "list",
        itemLabel: "Achievement",
        addLabel: "Add an achievement",
        itemIcon: "trophy",
        thumb: (achievement) =>
          achievement.image ? thumbOf("assets/" + achievement.image) : null,
        fields: [
          { key: "name", label: "Name", type: "text" },
          {
            key: "id",
            label: "ID",
            type: "text",
            after: (achievement, old) => {
              if (achievement.id) {
                followed(
                  followKey(old || achievement.name, achievement.id, {
                    skip: achievement,
                  }),
                );
                changed();
              }
            },
          },
          {
            key: "description",
            label: "Description",
            type: "text",
            wide: true,
          },
          {
            key: "metric",
            label: "Counts",
            type: "text",
            list: "dl-metrics",
            hint: "mod:<your counter>, won_as:<duelist>, or a game number (wins, runs...).",
          },
          { key: "target", label: "Target", type: "number" },
          { key: "reward", label: "Reward text", type: "text" },
          {
            key: "image",
            label: "Picture",
            type: "asset",
            kind: "image",
            ...underAssets,
            placeholder: "achievements/storm.png",
            suggest: (achievement, upload, ext) =>
              `assets/achievements/${achievement.id ? slug(achievement.id) + "." + ext : upload.name}`,
          },
          achievementUnlocksField,
        ],
        title: (achievement) => achievement.name || "Achievement",
      },
    ],
  },
  PLUS.featsEditor,
  // events.json: "events" (when something happens, do actions) and "emotes" (text or picture, with a sound).
  {
    id: "events",
    title: "Events & emotes",
    icon: "event",
    file: "events.json",
    fields: [
      {
        key: "events",
        label: "Events",
        icon: "event",
        type: "list",
        itemLabel: "Event",
        addLabel: "Add an event",
        itemIcon: "event",
        fields: [
          {
            key: "on",
            label: "When",
            type: "select",
            rerender: true,
            options: () => Object.entries(EVENT_NAMES),
          },
          ...PLUS.eventFields,
          {
            key: "screen",
            label: "Only on this screen",
            type: "select",
            options: SCREENS,
          },
          {
            key: "once",
            label: "How often",
            type: "select",
            empty: "Every time",
            options: [
              ["run", "Once per run"],
              ["ever", "Once ever"],
            ],
          },
          ifFields,
          // The actions shown depend on the moment: duel effects for in-duel moments only (pages/events-plus.js actionFields).
          {
            key: "do",
            label: "Do",
            type: "custom",
            render: (event, rerender) =>
              formOf(
                [
                  {
                    key: "do",
                    label: "Do",
                    type: "list",
                    itemLabel: "Action",
                    addLabel: "Add an action",
                    fields: ACTION(PLUS.isDuelOn(event.on) ? "duel" : "event"),
                    title: actionTitle,
                    itemIcon: actionIcon,
                  },
                ],
                event,
                rerender,
              ),
          },
        ],
        title: (event) => EVENT_NAMES[event.on] || "Event",
      },
      {
        key: "emotes",
        label: "Emotes (duel emote picker)",
        icon: "emote",
        type: "list",
        itemLabel: "Emote",
        addLabel: "Add an emote",
        itemIcon: "emote",
        thumb: (emote) => (emote.image ? thumbOf(emote.image) : null),
        title: (emote) =>
          emote.text || (emote.image ? "Picture emote" : "Emote"),
        fields: [
          { key: "text", label: "Text", type: "text" },
          picture("image", "Or a picture", "assets/emotes/"),
          sound("sound", "Sound"),
        ],
      },
    ],
  },
  // menus.json: "menus" {id: {title, items, code}} windows the game can open, and "main" (cards on the main menu).
  {
    id: "menus",
    title: "Menus",
    icon: "menu",
    file: "menus.json",
    fields: [
      {
        key: "menus",
        label: "Menus",
        icon: "menu",
        type: "map",
        keyLabel: "Menu ID",
        newKey: "menu",
        title: (k, menu) => menu?.title || "",
        fields: (menuId) => [
          { key: "title", label: "Title", type: "text", wide: true },
          {
            key: "items",
            label: "Items",
            type: "list",
            itemLabel: "Item",
            addLabel: "Add an item",
            title: menuItemTitle,
            itemIcon: (item) =>
              item.image
                ? "image"
                : item.button
                  ? "play"
                  : item.title
                    ? "text"
                    : "menu",
            fields: [
              { key: "title", label: "Heading", type: "text" },
              { key: "button", label: "Button label", type: "text" },
              { key: "text", label: "Text", type: "textarea" },
              picture("image", "Picture", "assets/menu/"),
              checkbox(
                "close",
                "The button keeps the window open",
                (item) => item.close === false,
                (item, keepOpen) => {
                  if (keepOpen) item.close = false;
                  else delete item.close;
                },
              ),
              {
                key: "do",
                label: "Button actions",
                type: "list",
                itemLabel: "Action",
                addLabel: "Add an action",
                fields: ACTION("menu"),
                title: actionTitle,
                itemIcon: actionIcon,
              },
            ],
          },
          {
            key: "code",
            label: "Code for this menu (JavaScript)",
            type: "code",
            pathKey: "code",
            ext: ".js",
            newPath: () =>
              `menus/${String(menuId).replace(/[^\w-]/g, "-") || "menu"}.js`,
            template: MENU_JS,
            placeholder: "menus/my-menu.js",
            hint: "Runs each time the menu opens, after its items. It can add its own buttons, texts and pictures, so a menu can be made entirely in code (leave Items empty). Players are asked to trust the mod.",
          },
        ],
      },
      {
        key: "main",
        label: "Main menu cards",
        icon: "card",
        type: "list",
        itemLabel: "Card",
        addLabel: "Add a main menu card",
        thumb: (menuCard) =>
          menuCard.art ? thumbOf(`assets/menu/${menuCard.art}.jpg`) : null,
        title: (menuCard) => menuCard.label || "Card",
        fields: [
          { key: "label", label: "Title", type: "text" },
          { key: "subtitle", label: "Subtitle", type: "text" },
          {
            key: "menu",
            label: "Opens menu",
            type: "select",
            options: menuIds,
          },
          {
            key: "art",
            label: "Picture",
            type: "asset",
            kind: "image",
            own: true,
            toPath: (name) => `assets/menu/${name}.jpg`,
            toValue: (path) =>
              path.replace(/^assets\/menu\//, "").replace(/\.jpg$/, ""),
            suggest: (menuCard) =>
              `assets/menu/${slug(menuCard.label || menuCard.menu || "card")}.jpg`,
            placeholder: "storm-tips",
            hint: "Saved as assets/menu/<name>.jpg.",
          },
        ],
      },
    ],
  },
  // ui/layout.json: a list of screen edits (CSS selector + new text / class / hide / style); ui/style.css holds CSS.
  {
    id: "layout",
    title: "Screen edits & style",
    icon: "screen",
    file: "ui/layout.json",
    rootList: {
      itemLabel: "Edit",
      addLabel: "Add a screen edit",
      title: (edit) =>
        `${edit.screen || "Every screen"} · ${edit.selector || "?"}${edit.hide ? " · hidden" : ""}`,
      itemIcon: "screen",
      fields: [
        {
          key: "screen",
          label: "Screen",
          type: "select",
          empty: "Every screen",
          options: SCREENS,
        },
        {
          key: "selector",
          label: "Elements (CSS selector)",
          type: "text",
          placeholder: ".title-version",
        },
        { key: "text", label: "New text", type: "text" },
        { key: "class", label: "Add class", type: "text" },
        { key: "hide", label: "Hide them", type: "bool" },
        {
          key: "style",
          label: "Style",
          type: "json",
          placeholder: '{"color": "#bcdff6"}',
        },
      ],
    },
    extra: [
      {
        ...fixedCode(
          "ui/style.css",
          "Styles for every screen (ui/style.css)",
          "CSS, not code: it installs without a question. New styles and screen changes go here; pictures in url(...) can be files of the mod.",
        ),
        optional: false,
        open: true,
      },
    ],
  },
  // Card sleeves, music, opponent lines and Duel Looks (pages/cosmetics.js).
  ...cosmeticEditors({
    changed: () => changed(),
    opponents: () => opponents(),
    characters: () => characters(),
  }),
  // The card randomizer (randomizer.json; randomizer-editor.js), 2026-12-09.
  ...RANDOMIZER_PAGES,
];
// [event, label] of the moments an events.json event can fire at ("on").
const EVENT_NAMES = {
  title: "The game has started",
  screen: "A screen opens",
  run_start: "A run starts",
  duel_start: "A duel starts",
  duel_won: "A duel is won",
  duel_lost: "A duel is lost",
  boss_won: "A boss is beaten",
  shop: "The shop opens",
  run_won: "A run is won",
  run_lost: "A run is lost",
  ...PLUS.eventNames,
};
// Fields of one action (events.json do[], menu button actions): text, toast, bubble, sound, picture, menu, go...
function ACTION(where) {
  return [
    { key: "text", label: "Banner text", type: "text" },
    { key: "toast", label: "Small message", type: "text" },
    { key: "bubble", label: "Speech bubble", type: "text" },
    {
      key: "side",
      label: "Bubble side",
      type: "select",
      options: [
        ["own", "Your portrait"],
        ["opponent", "Opponent portrait"],
      ],
    },
    sound("sound", "Sound"),
    picture("image", "Picture", "assets/events/"),
    { key: "menu", label: "Open menu", type: "select", options: menuIds },
    {
      key: "go",
      label: "Go to screen",
      type: "select",
      options: [
        "title",
        "characters",
        "collection",
        "achievements",
        "settings",
        "gallery",
        "stats",
      ],
    },
    { key: "seconds", label: "Seconds", type: "number", min: 1, max: 15 },
    { key: "delay", label: "Wait first (ms)", type: "number", min: 0 },
    ...PLUS.actionFields(where),
  ];
}
// One-line summary of an action for the list.
function actionTitle(action) {
  return (
    PLUS.actionTitle(action) ||
    (action.text
      ? `Banner: ${action.text}`
      : action.toast
        ? `Message: ${action.toast}`
        : action.bubble
          ? `Bubble: ${action.bubble}`
          : action.menu
            ? `Open menu ${action.menu}`
            : action.go
              ? `Go to ${action.go}`
              : action.image
                ? `Picture ${action.image}`
                : action.sound
                  ? `Sound ${action.sound}`
                  : "Action")
  );
}
// Icon for an action row.
function actionIcon(action) {
  return action.bubble
    ? "emote"
    : action.image
      ? "image"
      : action.sound
        ? "sound"
        : action.menu
          ? "menu"
          : action.go
            ? "play"
            : "text";
}
// One-line summary of a menu item.
function menuItemTitle(item) {
  return item.title
    ? `Heading: ${item.title}`
    : item.button
      ? `Button: ${item.button}`
      : item.image
        ? `Picture ${item.image}`
        : item.text
          ? `Text: ${String(item.text).slice(0, MENU_TEXT_PREVIEW)}`
          : "Item";
}

// The sidebar: groups of pages. "home", "assets", "texts", "code" and "check" are drawn by app.js.
export const CATEGORIES = [
  {
    title: "Start",
    pages: [
      { id: "home", title: "Overview", icon: "home" },
      "mod",
      {
        id: "deps",
        title: "Dependencies",
        icon: "folder",
        intro:
          "Other mods yours builds on, so two mods work together. Add a mod's ZIP: its cards, relics, packs, duelists, curses, shop categories and menus join your lists, it goes in your Required mods, the game loads it before yours, and Test in game sends it along. Its files stay in its own tab here, read-only, apart from your work.",
      },
    ],
  },
  {
    title: "Cards & packs",
    pages: ["cards", "packs", "shop", "starters", "deckrules"],
  },
  {
    title: "Duelists",
    pages: [
      "duelists",
      "opponents",
      { id: "decks", title: "Deck builder", icon: "deck" },
    ],
  },
  { title: "Relics", pages: ["relics", "curses", "weights"] },
  {
    title: "Runs & rules",
    pages: [
      "run",
      "timeline",
      "modes",
      "bosses",
      "levels",
      "achievements",
      "feats",
    ],
  },
  {
    title: "Randomizer",
    pages: RANDOMIZER_PAGES.map((randomizerPage) => randomizerPage.id),
  },
  { title: "Screens & events", pages: ["events", "menus", "layout"] },
  { title: "Looks & sound", pages: COSMETIC_PAGES },
  {
    title: "Files",
    pages: [
      { id: "assets", title: "Pictures & sounds", icon: "image" },
      { id: "texts", title: "Translations", icon: "globe" },
      { id: "code", title: "All code files", icon: "code" },
    ],
  },
  {
    title: "Finish",
    pages: [{ id: "check", title: "Test & export", icon: "export" }],
  },
].map((category) => ({
  ...category,
  pages: category.pages.map((page) =>
    typeof page === "string"
      ? EDITORS.find((editor) => editor.id === page)
      : page,
  ),
}));
