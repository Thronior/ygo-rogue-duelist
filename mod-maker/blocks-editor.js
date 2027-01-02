// Block editors (Blockly, vendor/blockly, Apache 2.0): drag-and-drop views of the same JSON the forms edit.
import { sectionSearch } from "./block-search.js";
import { toast } from "./ui.js";
//   Card effects: the randomizer's effect blocks (game-data.json "blocks"), saved as card.effects.
//   Relic effects: the relic blocks (game-data.json "relicBlocks", mod_relic_blocks.py in the game), saved as relic.blocks.
// Nothing here makes code: the game turns these blocks into its own Lua.
// Imported by app.js, which opens the editor from the card, relic and curse forms.
import { el } from "./form.js";
import { partsFlyout } from "./block-flyout.js";
import {
  registerSmallLists,
  smallCategory,
  styleToggle,
  wantsSmallBlocks,
} from "./block-style.js";
import {
  addFamilyMenus,
  familyEntries,
  settingInWords,
  offerBlocks,
  setFamilies,
  useMenus,
} from "./block-families.js";
import {
  isEmptyEffect,
  looseBlocks,
  startingState,
  wrapLooseBlocks,
} from "./loose-blocks.js";
import {
  setTokenGame,
  tokenSpec,
  tokenList,
  tokenOf,
  applyToken,
  tokenKeys,
  findToken,
} from "./tokens.js";
import { project, alwaysOnAfterMoment } from "./store.js";
import {
  addedToCard,
  allChanges,
  archetypeName,
  cardArchetypes,
  ownArchetypes,
  readArchetype,
} from "./archetypes.js";
import {
  canSplit,
  isModBlock,
  pieceWords,
  setModBlocks,
  specOf,
  splitEffect,
} from "./mod-block-text.js";
import {
  BRANCH_TYPE,
  LINK_TYPE,
  cardSettingText,
  filterFields,
  gainedFields,
  gainedRelicFields,
  holderDefs,
  holderInputs,
  holders,
  addSettingRows,
  modBlockDef,
  readCardSetting,
  readFilterField,
  readHolders,
  registerFilterField,
  setBlockTexts,
  toolboxInputs,
} from "./mod-block-fields.js";
import {
  joinRelicWords,
  phaseWords,
  relicPartWords,
  sideWords,
  timesWords,
  coinWords,
} from "./relic-block-text.js";
// Blocks whose text names cards ({name}, {names}, {names_or}: "you control face-up {names}") get a "cards" box: names or
// IDs, comma separated, saved as the codes and names the game reads (randomizer.py _fmt, randomizer.lua p.codes; one-card
// blocks also p.code / p.name). Player feedback, Dec 10 (Sleepy 567, Spyroking): control_named could not take a name.
// "{board}" (Must be Special Summoned by "{board}") names one card too, saved as p.board (its code) and p.board_name, which
// randomizer.lua and randomizer.py read (Leeeeecher on Discord, Dec 11: the box took text, so the card read "" and could
// never be Summoned).
const NAME_KEYS = ["name", "names", "names_or", "board"];
// True for a block whose text has a {name}/{names}/{names_or} slot: it gets the "cards" box.
const namesCards = (block) =>
  NAME_KEYS.some((key) => String(block.text || "").includes(`{${key}}`));
// True for a block whose text has the {board} slot (one card, see above).
const boardCard = (block) => String(block.text || "").includes("{board}");
// True when the slot names exactly one card: {name} or {board}, and no {names}/{names_or}.
const oneCard = (block) =>
  (String(block.text || "").includes("{name}") || boardCard(block)) &&
  !/\{names(_or)?\}/.test(String(block.text || ""));
// Lower-cased card name -> [id, name], and id -> name, for the game's cards and this mod's own.
function cardLookup() {
  const byName = new Map(),
    byId = new Map();
  const key = (n) => String(n).trim().toLowerCase();
  for (const card of game.cards || []) {
    byName.set(key(card[1]), [card[0], card[1]]);
    byId.set(card[0], card[1]);
  }
  // Discord Dec 19 #48: a game card this mod renames ("Changed game cards") is named as the mod names it; its old name
  // still finds it.
  for (const [id, c] of Object.entries(
    project.files["cards/cards.json"]?.change || {},
  ))
    if (
      c &&
      typeof c.name === "string" &&
      c.name.trim() &&
      byId.has(Number(id))
    ) {
      byName.set(key(c.name), [Number(id), c.name.trim()]);
      byId.set(Number(id), c.name.trim());
    }
  for (const card of project.files["cards/cards.json"]?.add || [])
    if (card.id && card.name) {
      byName.set(key(card.name), [Number(card.id), String(card.name).trim()]);
      byId.set(Number(card.id), String(card.name).trim());
    }
  return { byName, byId };
}
// Discord Dec 19 #48 (魔王, Dec 18): an ID typed in the box came back as the card's name, and names with a comma
// ("Makiu, the Magical Mist", "30,000-Year White Turtle", "Begone, Knave!") were then cut at the comma: "no card is named
// "Makiu"". Pieces are joined back while they make a card's name (the longest first), and a name that would not read
// back as the same card (a comma, or a mod card sharing a game card's name) stays its ID in the box (cardsBoxText).
export function readCards(text, key) {
  const { byName, byId } = cardLookup(),
    codes = [],
    names = [];
  const parts = String(text || "").split(/([,;\n]+)/),
    find = (name) =>
      /^\d+$/.test(name) && byId.has(Number(name))
        ? [Number(name), byId.get(Number(name))]
        : byName.get(name.toLowerCase());
  const clean = (s) => s.trim().replace(/^"|"$/g, "").trim();
  for (let i = 0; i < parts.length; i += 2) {
    let hit = null,
      end = i;
    for (let j = Math.min(parts.length - 1, i + 12); j > i && !hit; j -= 2) {
      const t = clean(parts.slice(i, j + 1).join(""));
      if (t && !/^\d+$/.test(t)) {
        hit = byName.get(t.toLowerCase()) || null;
        if (hit) end = j;
      }
    }
    const name = clean(parts[i]);
    if (!hit) {
      if (!name) continue;
      hit = find(name);
    }
    if (!hit)
      throw Error(
        `${key}: no card is named "${name}" (use the card's exact name or its ID).`,
      );
    codes.push(hit[0]);
    names.push(hit[1]);
    i = end;
  }
  return { codes, names };
}
// The cards box's text for saved codes and names: each card by name, or by ID when its name would not read back as it.
export function cardsBoxText(codes, names) {
  const { byName } = cardLookup();
  return names
    .map((n, i) => {
      const code = Number(codes?.[i]);
      return Number.isFinite(code) &&
        code > 0 &&
        (/[,;\n]/.test(n) ||
          byName.get(String(n).trim().toLowerCase())?.[0] !== code)
        ? String(code)
        : n;
    })
    .join(", ");
}
// Blockly is loaded as a global by vendor/blockly (not imported); null before it has loaded.
const blockly = () => globalThis.Blockly;
// The five groups of card effect blocks, as keys of game-data.json blocks and of an effect ({conds, costs, acts, limits, others}): [key, toolbox label, Blockly colour hue].
const CATS = [
  ["conds", "Conditions", 200],
  ["costs", "Costs", 20],
  ["acts", "Actions", 120],
  ["limits", "Limits", 290],
  ["others", "Others", 60],
];
// Which card slot (s_/t_/m_ ids in the game's randomizer) a card of this type and sub-type belongs in.
const SLOTS_BY_TYPE = (card) =>
  card.type === "Spell Card"
    ? {
        Normal: "s_normal",
        "Quick-Play": "s_quick",
        Continuous: "s_cont",
        Equip: "s_equip",
        Field: "s_field",
        Ritual: "s_ritual",
      }[card.race] || "s_normal"
    : card.type === "Trap Card"
      ? { Normal: "t_normal", Continuous: "t_cont", Counter: "t_counter" }[
          card.race
        ] || "t_normal"
      : /Fusion/.test(card.type)
        ? "m_fusion"
        : /Ritual/.test(card.type)
          ? "m_ritual"
          : "m_main";
// Parameter names that are numbers: typed as text fields but saved as numbers.
const NUMBER =
  /^(n|atk|def|atk_eq|atk_min|atk_max|def_eq|def_min|def_max|level|lvl|level_min|level_max|amount|count|cap|turns|value|lp)$/;
// Module state: block types registered once; `game` = game-data.json; `paramInfo` = what values each parameter takes (collectParams).
// A setting whose values the catalogue lists (24 at most) becomes a dropdown; more stays a text box.
const MAX_DROPDOWN_VALUES = 24;
// A block's effect text goes on a new line after 72 characters, and is cut at 216 (at a word end, with "…").
const BLOCK_LINE_LENGTH = 72;
const LINE_LEEWAY = 12;
const MAX_BLOCK_TEXT = 3 * BLOCK_LINE_LENGTH;
// A few letters more stay on the line: no line of one short word.
const inLines = (text) =>
  text.length <= BLOCK_LINE_LENGTH + LINE_LEEWAY
    ? text
    : text
        .replace(new RegExp(`(.{1,${BLOCK_LINE_LENGTH}})(?: |$)`, "g"), "$1\n")
        .trim();
// Spacing of the loaded effects on the workspace: 20 px from the corner, each card effect 260 px below the last (a
// relic effect 220 px).
const WORKSPACE_MARGIN = 20;
const CARD_EFFECT_SPACING = 260;
// A category shows at most 80 matching card blocks; "Found" shows 40 of each category.
const MAX_CATEGORY_BLOCKS = 80;
const MAX_FOUND_BLOCKS = 40;
// The toolbox is filtered this long after the last keystroke.
const SEARCH_DELAY_MS = 120;
let defined = false,
  game = null,
  paramInfo = null;

// ---- Card effect blocks: one Blockly type per randomizer block ----------------------------------------------------
// Each parameter seen in the catalogue's examples becomes a field: numbers, true/false, a choice when the catalogue only
// ever uses a few values, text otherwise. Settings that are lists (which Summons a trigger counts, card names...) go in
// an "extra settings" box as JSON, shown only on blocks that take such settings (Deds on Discord, 2026-12-07: "what
// goes in the more part?"). Anything else a loaded block holds is kept in the block's hidden data, so nothing is lost.
function collectParams() {
  const seen = {};
  const add = (key, value) => {
    const info = (seen[key] ??= { values: new Set(), types: new Set() });
    info.types.add(Array.isArray(value) ? "list" : typeof value);
    if (typeof value === "string") info.values.add(value);
    if (Array.isArray(value) && value.every((item) => typeof item === "string"))
      value.forEach((item) => info.values.add(item));
  };
  // A block's "params" lists the values each setting may take; its "example" is one filled-in use.
  for (const [cat] of CATS)
    for (const block of game.blocks[cat]) {
      for (const [key, value] of Object.entries(block.example || {}))
        add(key, value);
      for (const [key, values] of Object.entries(block.params || {}))
        for (const value of Array.isArray(values) ? values : [values])
          add(key, value);
    }
  // The game's real cards as blocks hold every value the blocks really take ("field", "deck", "banish"...).
  for (const recreation of Object.values(game.recreations || {}))
    for (const effect of recreation.effects || [])
      for (const [cat] of CATS)
        for (const block of effect[cat] || [])
          for (const [key, value] of Object.entries(block))
            if (key !== "k") add(key, value);
  return seen;
}
// Blockly type name of a block: ygo_<category>__<block key>. The key part is what the effect JSON stores as `k` (readChain splits on '__').
const blockType = (cat, key) => `ygo_${cat}__${key}`;
// The list or object settings a block takes, with one example value each (for the "extra settings" tooltip).
function extrasOf(block) {
  const out = {};
  for (const [key, value] of Object.entries(block.example || {}))
    if (value && typeof value === "object") out[key] = value;
  for (const [key, value] of Object.entries(block.params || {}))
    if (
      !(key in out) &&
      paramInfo[key] &&
      (paramInfo[key].types.has("list") || paramInfo[key].types.has("object"))
    )
      out[key] = Array.isArray(value) ? value[0] : value;
  return out;
}
// Parameters that become their own fields on the block (everything but lists, objects and card names).
function paramsOf(block) {
  const keys = new Set([
    ...Object.keys(block.params || {}),
    ...Object.keys(block.example || {}),
  ]);
  for (const match of String(block.text || "").matchAll(/\{(\w+)\}/g))
    if (!["s", "verb", "summon_side"].includes(match[1]) && paramInfo[match[1]])
      keys.add(match[1]);
  // Lists and objects (names, codes, methods...) go in the "extra settings" box as JSON.
  return [...keys].filter(
    (key) =>
      paramInfo[key] &&
      !paramInfo[key].types.has("list") &&
      !paramInfo[key].types.has("object") &&
      !(namesCards(block) && NAME_KEYS.includes(key)) &&
      !(boardCard(block) && key === "board_name"),
  );
}
// Fields start empty: an empty field (or an unticked box, or "—") means the parameter is not set, so loading and saving
// never adds a value the effect did not have. Numbers are typed as text for the same reason.
// Zones in words (Discord Dec 19 #56/57: choose from the Deck too); a block that lists its own zones offers only those.
const ZONE_WORDS = {
  mzone: "Monster Zones",
  st: "Spell & Trap Zones",
  field: "field",
  hand: "hand",
  gy: "GY",
  banished: "banished",
  deck: "Deck",
  deck_gy: "Deck or GY",
  deck_hand: "hand or Deck",
  hand_gy: "hand or GY",
  deck_hand_gy: "hand, Deck or GY",
  hand_field: "hand or field",
  field_gy: "Monster Zones or GY",
  gy_banished: "GY or banished",
  extra: "Extra Deck",
  hand_field_gy: "hand, field or GY",
};
// Where the cards go, in words.
const DESTINATION_WORDS = {
  destroy: "destroy",
  banish: "banish",
  banish_down: "banish face-down",
  hand: "to the hand",
  gy: "to the GY",
  grave: "to the GY",
  deck: "into the Deck (shuffle)",
  decktop: "top of the Deck",
  deckbottom: "bottom of the Deck",
  give: "to the other player's control",
  facedown: "face-down",
  defense: "Defense Position",
  attack: "Attack Position",
  toggle: "change position",
};
// An older block's settings and their values, named as on the newer blocks (mod-blocks.json).
const NUMBER_SETTINGS = ["n", "l", "d"];
const SETTING_WORDS = {
  side: "whose",
  zone: "where",
  setcode: "archetype",
  attr: "Attribute",
  race: "Type",
  frame: "kind of monster",
  filter: "words in the card text",
  duration: "how long",
  nth: "which one (1, 2, 3...)",
  mode: "how",
  who: "who",
  faceup: "face-up only",
  facedown: "face-down only",
  mandatory: "must be used",
  exclude_self: "not this card",
  up_to: "or fewer",
  atk_max: "highest ATK allowed",
  atk_min: "lowest ATK allowed",
  level_max: "highest Level allowed",
  sign: "gain or lose",
  normal: "Normal Monsters only",
  dice: "winning die results",
  pos: "battle position",
};
const VALUE_WORDS = {
  you: "yours",
  opp: "your opponent's",
  both: "both players'",
  plus: "gain",
  minus: "lose",
  sub: "lose",
  st: "Spell/Trap",
  spell: "Spell",
  trap: "Trap",
  normal: "Normal",
  effect: "Effect",
  fusion: "Fusion",
  ritual: "Ritual",
};
function fieldFor(key, b) {
  const info = paramInfo[key],
    name = "P_" + key;
  if (key === "zone") {
    const own = b?.params?.zone,
      vals =
        Array.isArray(own) && own.length > 1
          ? own
          : [...(info?.values || [])].filter(Boolean).sort();
    if (vals.length)
      return {
        type: "field_dropdown",
        name,
        options: [["—", ""], ...vals.map((v) => [ZONE_WORDS[v] || v, v])],
      };
  }
  // An archetype (user, Dec 11): typed as its name, the game's or the mod's own; saved as its set code.
  if (key === "setcode")
    return { type: "field_input", name, text: "", spellcheck: false };
  if (key === "to" && info?.values.size) {
    const own = b?.params?.to;
    const values = Array.isArray(own) ? own : [...info.values].sort();
    return {
      type: "field_dropdown",
      name,
      options: [
        ["—", ""],
        ...values
          .filter(Boolean)
          .map((value) => [DESTINATION_WORDS[value] || value, value]),
      ],
    };
  }
  // How long an ATK/DEF change lasts, in words; empty is the game's default, the End Phase.
  if (key === "duration" && game.statDurations)
    return {
      type: "field_dropdown",
      name,
      options: Object.entries(game.modBlocks.durations.labels).map(
        ([value, label]) => [label, value === "end_phase" ? "" : value],
      ),
    };
  if (info?.types.has("boolean"))
    return { type: "field_checkbox", name, checked: false };
  if (
    !NUMBER.test(key) &&
    !info?.types.has("number") &&
    info &&
    info.values.size &&
    info.values.size <= MAX_DROPDOWN_VALUES &&
    key !== "filter"
  )
    return {
      type: "field_dropdown",
      name,
      options: [
        ["—", ""],
        ...[...info.values]
          .filter(Boolean)
          .sort()
          .map((value) => [VALUE_WORDS[value] || value, value]),
      ],
    };
  return { type: "field_input", name, text: "" };
}
// What an older block's number is, from its text: "pay {n} LP" -> "LP", "Level {l} or lower" -> "Level".
function numberLabel(param, text) {
  const before = new RegExp(`(Level|ATK|DEF) \\{${param}\\}`).exec(text),
    after = new RegExp(
      `\\{${param}\\} (or (?:more|less) )?(LP|damage|ATK|DEF|turns?)\\b`,
    ).exec(text);
  if (before || after) return before?.[1] || after[2];
  return new RegExp(`\\{${param}\\} [\\w{(]`).test(text) &&
    !new RegExp(`by \\{${param}\\}`).test(text)
    ? "how many"
    : "number";
}
const settingLabel = (param, row) =>
  NUMBER_SETTINGS.includes(param)
    ? numberLabel(param, `${row.tclause || ""} ${row.text || ""}`)
    : SETTING_WORDS[param] || param.replace(/_/g, " ");
// Coin tosses and die rolls (user 2026-12-08: "blocks for dice rolls and coin tosses that then trigger a new effect
// block"): the game's wrap pieces (mod_hooks.WRAPS) as blocks that hold more actions. The effect's own actions are what
// Heads or a right call does; the coin's "Tails" slot holds what Tails or a wrong call does (tails_acts); a die holds
// ranges of results, each with its own actions (bands).
// Blockly definitions of the four blocks that hold other actions: coin, call, dice_mult, dice_branch (WRAP_KEYS).
const WRAP_DEFS = () => [
  {
    type: blockType("others", "coin"),
    message0: "Toss %1 coin(s) · Heads needed %2",
    args0: [
      { type: "field_input", name: "P_coins", text: "" },
      { type: "field_input", name: "P_heads", text: "" },
    ],
    message1: "Heads runs the actions. Tails (or too few Heads) does %1",
    args1: [{ type: "input_statement", name: "TAILS", check: "ygo_acts" }],
    previousStatement: "ygo_others",
    nextStatement: "ygo_others",
    colour: 60,
    tooltip:
      "Toss a coin. The effect's actions run on Heads; the actions in this block run on Tails (leave it empty for nothing). Coins: 1 to 5 (empty = 1). Heads needed: how many must land on Heads (empty = all of them).",
  },
  {
    type: blockType("others", "call"),
    message0: "Toss a coin and call it",
    message1: "a right call runs the actions. A wrong call does %1",
    args1: [{ type: "input_statement", name: "TAILS", check: "ygo_acts" }],
    previousStatement: "ygo_others",
    nextStatement: "ygo_others",
    colour: 60,
    tooltip:
      "Like Time Wizard: you call Heads or Tails. The effect's actions run on a right call; the actions in this block run on a wrong one.",
  },
  {
    type: blockType("others", "dice_mult"),
    message0:
      "Roll a six-sided die and multiply the actions' amounts by the result",
    previousStatement: "ygo_others",
    nextStatement: "ygo_others",
    colour: 60,
    tooltip:
      "Every action with an amount (damage, LP, ATK...) uses that amount times the die result.",
  },
  {
    type: blockType("others", "dice_branch"),
    message0: "Roll a six-sided die",
    message1: "results %1",
    args1: [{ type: "input_statement", name: "BANDS", check: "ygo_band" }],
    previousStatement: "ygo_others",
    nextStatement: "ygo_others",
    colour: 60,
    tooltip:
      'Put "On a roll of" blocks inside: each range of results runs its own actions (the effect\'s own actions are then not needed). A result no range covers does nothing. Without ranges, 1-3 runs the first action and 4-6 the second.',
  },
  {
    type: "ygo_band",
    message0: "On a roll of %1 to %2",
    args0: [
      {
        type: "field_dropdown",
        name: "LO",
        options: [1, 2, 3, 4, 5, 6].map((result) => [
          String(result),
          String(result),
        ]),
      },
      {
        type: "field_dropdown",
        name: "HI",
        options: [1, 2, 3, 4, 5, 6].map((result) => [
          String(result),
          String(result),
        ]),
      },
    ],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTS", check: "ygo_acts" }],
    message2: "costs %1",
    args2: [{ type: "input_statement", name: "COSTS", check: "ygo_costs" }],
    message3: "limits %1",
    args3: [{ type: "input_statement", name: "LIMITS", check: "ygo_limits" }],
    previousStatement: "ygo_band",
    nextStatement: "ygo_band",
    colour: 60,
    tooltip:
      'The actions that run when the die lands in this range. Ranges must not share a result.\n\nCosts (optional) are paid when this result comes up ("Pay 500 LP, and if you do, ..."): if they cannot be paid, nothing happens. Only some costs work here: paying LP, discarding, sending from the hand, banishing, milling and Tributing.\n\nLimits (optional): once per turn or once per Duel (counted per card name; a result already used does nothing), and the locks "no Battle Phase", "no Special Summons" and "this card cannot attack", which last for the rest of the turn.',
  },
];
// Keys of those wrapper blocks; they are defined by WRAP_DEFS and skipped by defineCardBlocks.
const WRAP_KEYS = ["coin", "call", "dice_mult", "dice_branch"];
// A die from the toolbox starts with two ranges, 1-3 and 4-6.
const band = (lo, hi, next) => ({
  type: "ygo_band",
  fields: { LO: String(lo), HI: String(hi) },
  ...(next ? { next: { block: next } } : {}),
});
// The toolbox entry of a block: starts with the catalogue's example values.
function toolboxBlock(cat, block) {
  const out = {
    kind: "block",
    type: blockType(cat, block.key),
    fields: exampleFields(block),
  };
  if (cat === "others" && block.key === "dice_branch")
    out.inputs = { BANDS: { block: band(1, 3, band(4, 6)) } };
  const held = toolboxInputs(block.key);
  if (held) out.inputs = held;
  return out;
}
// Registers one Blockly block type per card effect block in game-data.json.
function defineCardBlocks() {
  const defs = [];
  for (const [cat, label, colour] of CATS)
    for (const block of game.blocks[cat]) {
      if (cat === "others" && WRAP_KEYS.includes(block.key)) continue;
      if (isModBlock(block.key)) {
        defs.push(modBlockDef(cat, block, blockType(cat, block.key), colour));
        continue;
      }
      // The block reads as its effect text (shortened), with each setting where the text names it; the rest follow it.
      const params = paramsOf(block),
        args = [],
        placed = new Set();
      let text = (
        String(block.text || "").trim() ||
        block.label ||
        block.key.replace(/_/g, " ")
      ).replace("{duration_text}", " {duration}");
      if (text.length > MAX_BLOCK_TEXT)
        text = text.slice(0, MAX_BLOCK_TEXT).replace(/\s+\S*$/, "") + "…";
      let message = text
        .replace(/%/g, "%%")
        .replace(/\{(\w+)\}/g, (all, key) => {
          if (params.includes(key) && !placed.has(key)) {
            placed.add(key);
            args.push(fieldFor(key, block));
            return `%${args.length}`;
          }
          if (NAME_KEYS.includes(key) && !placed.has("CARDS")) {
            placed.add("CARDS");
            args.push({ type: "field_input", name: "CARDS", text: "" });
            return `%${args.length}`;
          }
          return settingInWords(key);
        });
      message = inLines(message);
      // A text cut short above can lose the placeholder: the box still comes.
      if (namesCards(block) && !placed.has("CARDS")) {
        args.push({ type: "field_input", name: "CARDS", text: "" });
        message += ` · cards %${args.length}`;
      }
      const settings = params
        .filter((param) => !placed.has(param))
        .map((param) => ({
          label: settingLabel(param, block),
          field: fieldFor(param, block),
        }));
      settings.push(...gainedFields(block, params));
      const extras = extrasOf(block);
      let tooltip = `${block.label ? block.label + " (" + block.key + ")" : block.key}: ${block.text || ""}`;
      if (params.includes("setcode"))
        tooltip += `\n\nArchetype (optional): only cards of that archetype, by its name: one of the game's ("Red-Eyes") or this mod's own ("New archetype…" on a card). The card text then names it unless you write your own.`;
      if (namesCards(block)) {
        delete extras.names;
        delete extras.codes;
        tooltip += `\n\nCards: ${oneCard(block) ? "the card's name or ID" : "card names or IDs, separated by commas"} (the game's cards or this mod's).`;
      }
      if (Object.keys(extras).length) {
        settings.push({
          label: "extra settings",
          field: { type: "field_input", name: "MORE", text: "" },
        });
        tooltip += `

Extra settings (optional) are JSON, for example ${JSON.stringify(extras)}. Leave the box empty for the usual behaviour.`;
      }
      const def = {
        type: blockType(cat, block.key),
        message0: message,
        args0: args,
        previousStatement: "ygo_" + cat,
        nextStatement: "ygo_" + cat,
        colour,
        tooltip: tooltip,
      };
      defs.push(addSettingRows(def, settings));
    }
  defs.push(...WRAP_DEFS(), ...holderDefs());
  defs.push({
    type: "ygo_effect",
    message0: "Effect %1",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["activated (or a trigger)", "activated"],
          ["always on", "continuous"],
          ["a rule of the card", "rule"],
        ],
      },
    ],
    message1: "conditions %1",
    args1: [{ type: "input_statement", name: "conds", check: "ygo_conds" }],
    message2: "costs %1",
    args2: [{ type: "input_statement", name: "costs", check: "ygo_costs" }],
    message3: "actions %1",
    args3: [{ type: "input_statement", name: "acts", check: "ygo_acts" }],
    message4: "limits %1",
    args4: [{ type: "input_statement", name: "limits", check: "ygo_limits" }],
    message5: "others %1",
    args5: [{ type: "input_statement", name: "others", check: "ygo_others" }],
    colour: 230,
    tooltip: "One effect of the card. Effects are read top to bottom.",
  });
  blockly().defineBlocksWithJsonArray(defs);
}

// ---- Relic blocks ----------------------------------------------------------------------------------------------------
const RELIC_PARTS = [
  ["when", "When", 260],
  ["if", "If", 200],
  ["do", "Do", 120],
];
// mod_relic_blocks.FROM and FROM_FIELD: where a summon procedure summons from, where a cost takes cards from.
const FROM = [
  ["hand", "your hand"],
  ["deck", "your Deck"],
  ["hand_deck", "your hand or Deck"],
  ["gy", "your GY"],
  ["hand_gy", "your hand or GY"],
];
const FROM_FIELD = [
  ["hand_field", "your hand and/or field"],
  ["hand", "your hand"],
  ["field", "your field"],
];
const PROCEDURES = ["summon_procedure", "summon_procedure_ignoring"];
// An archetype reads as the card text writes it: "Harpie" monsters (mod_relic_blocks._monster_name).
// A monster kind (mod_relic_blocks.MONSTER_KINDS: "kind:low" is "Level 4 or lower") writes its name; card kinds as on cards.
const monsterWord = (monster) =>
  String(monster).startsWith("set:")
    ? `"${monster.slice(4)}"`
    : String(monster).startsWith("kind:")
      ? (game.relicBlocks.kinds || []).find((k) => k[1] === monster)?.[0] ||
        monster.slice(5)
      : monster;
const CARD_KINDS = ["kind:normal", "kind:effect", "kind:fusion", "kind:ritual"];
// The archetypes a relic's monster menu offers: the mod's own, those its cards are in (by name too), those its relics
// already name, then the game's list. mod_relic_blocks.py knows every EDOPro archetype and the mods' own.
function relicArchetypes() {
  const names = [...ownArchetypes().map((archetype) => archetype[1])];
  for (const card of project.files["cards/cards.json"]?.add || [])
    for (const archetype of cardArchetypes(card))
      if (!archetype.dropped) names.push(archetype.name);
  for (const [id, change] of allChanges())
    names.push(...addedToCard(id, change).joined.map(({ name }) => name));
  for (const match of JSON.stringify(
    project.files["relics.json"] || {},
  ).matchAll(/"set:([^"]+)"/g))
    names.push(match[1]);
  return [...new Set([...names, ...(game.relicBlocks.archetypes || [])])];
}
function relicMonsters() {
  return [
    ["any", "any"],
    ...(game.relicBlocks.kinds || []),
    ...game.relicBlocks.races.map((race) => [race, race]),
    ...game.relicBlocks.attributes.map((attribute) => [attribute, attribute]),
    ...relicArchetypes().map((name) => [`"${name}" archetype`, `set:${name}`]),
  ];
}
// Blockly field definition for one relic block setting `k` described by `spec` (game-data.json relicBlocks).
function relicField(key, spec) {
  const name = "P_" + key;
  if (spec.kind === "number")
    return {
      type: "field_number",
      name,
      value: spec.min ?? 0,
      min: spec.min,
      max: spec.max,
    };
  // A card name (summon procedures and their costs; DwayneHardt, Dec 10: Blue-Eyes Radiance from blocks). The Check page and
  // the game report a name no card has.
  if (spec.kind === "card")
    return {
      type: "field_input",
      name,
      text: "Blue-Eyes White Dragon",
      spellcheck: false,
    };
  // Where a named card goes (mod_relic_blocks.NAMED_TO): only what makes sense from that place.
  if (spec.kind === "to" || spec.kind === "choice")
    return { type: "field_dropdown", name, options: spec.options };
  // The relic "token" block's Token card: a plain Token, the mod's own Token cards (they keep their effects), the game's.
  if (spec.kind === "token")
    return {
      type: "field_dropdown",
      name,
      options: () =>
        [["a plain Token (Beast/EARTH/Level 1, 0/0)", "0"]].concat(
          tokenList().map((t) => [
            `"${t.name}"${t.mod ? " (this mod)" : ""} · ${[t.race, t.attr].filter(Boolean).join("/")} ${t.atk}/${t.defense}`,
            String(t.id),
          ]),
        ),
    };
  const options = {
    from: FROM.map(([value, label]) => [label, value]),
    from_field: FROM_FIELD.map(([value, label]) => [label, value]),
    whose: [
      ["your", "you"],
      ["your opponent's", "opponent"],
      ["each", "each"],
    ],
    side: [
      ["your", "you"],
      ["your opponent's", "opponent"],
      ["either player's", "either"],
    ],
    // Archetypes (player question, Dec 10: "all Harpie monsters gain XX"): "set:<name>", checked by set code in the game.
    // A menu made each time it opens: the mod's own archetypes and those its cards are in come first (user, Dec 11).
    monster: relicMonsters,
  }[spec.kind];
  return { type: "field_dropdown", name, options };
}
// Card blocks in relics (user, Dec 12: "reuse a lot of the card blocks"): the card actions and conditions that work in a
// relic (game-data relicBlocks.cardActs / cardConds, mod_relic_blocks.card_blocks) snap into a relic's "do" and "if"
// and are saved as "c:<key>". Relic and card blocks share these connection checks.
const RELIC_LINK = {
  when: ["relic_when", "ygo_conds"],
  if: ["relic_if", "ygo_conds", "ygo_costs"],
  do: ["relic_do", "ygo_acts"],
};
// Costs snap into "if" as well (they are paid when the player uses the effect), and a card's timing into "when".
const RELIC_CARD_KEYS = {
  when: ["conds", "cardWhens"],
  if: ["conds", "cardConds"],
  cost: ["costs", "cardCosts"],
  do: ["acts", "cardActs"],
};
const cardRelicBlocks = (part) => {
  const [category, list] = RELIC_CARD_KEYS[part],
    keys = new Set(game.relicBlocks[list] || []);
  return game.blocks[category].filter((block) => keys.has(block.key));
};
// The card block list a relic's "c:<key>" block of a part is from.
const relicCardCategory = (part, key) =>
  part === "if" && (game.relicBlocks.cardCosts || []).includes(key)
    ? "costs"
    : RELIC_CARD_KEYS[part][0];
// Summon rules (user, Dec 12: "these blocks are in when not in do, make sure that the blocks make sense with where they
// are"): a summon procedure is a rule a relic gives a card, not a moment, so it has its own category and says so. To
// Special Summon a card as an action, a "do" block does it ("Special Summon 1 ... from your Deck").
const isRule = (b) =>
  (
    game.relicBlocks.procedures || [
      "summon_procedure",
      "summon_procedure_ignoring",
    ]
  ).includes(b.key);
// The relic "token" block (user, Dec 12: "allow for modifying the individual stats and effects and attributes etc. of
// tokens ... connect it to a token card ... different ways to select how they get their stats"): one row each for the
// Token, its Type/Attribute/Level, its ATK and its DEF (mod_relic_blocks TOKEN_PARAMS). The number after ATK/DEF counts
// only with "a number".
function tokenBlock(colour) {
  const p = game.relicBlocks.do.find((b) => b.key === "token").params,
    f = (k) => relicField(k, p[k]);
  return {
    type: "ygo_relic_do__token",
    colour,
    previousStatement: RELIC_LINK.do,
    nextStatement: RELIC_LINK.do,
    message0: "Special Summon %1 %2 in %3",
    args0: [f("n"), f("token"), f("position")],
    message1: "Type %1 Attribute %2 Level %3 (0: its own)",
    args1: [f("race"), f("attr"), f("level")],
    message2: "ATK %1 %2 %3",
    args2: [f("atk_mult"), f("atk_from"), f("atk")],
    message3: "DEF %1 %2 %3",
    args3: [f("def_mult"), f("def_from"), f("def")],
    tooltip:
      'Makes Tokens. Pick one of your mod\'s Token cards to give them its picture, name and effects, or a plain Token. "Its own" keeps the card\'s Type, Attribute, Level, ATK or DEF. ATK and DEF can be a number, or equal to (or half, double, triple) the highest ATK on a field or in your GY, a monster you choose, or the monster of the moment ("that monster": only with a "Summoned" or attack moment).',
  };
}
// Registers one Blockly block type per relic block (when / if / do parts, mod_relic_blocks.py in the game).
function defineRelicBlocks() {
  const defs = [];
  for (const [part, , colour] of RELIC_PARTS)
    for (const block of game.relicBlocks[part]) {
      if (part === "do" && block.key === "token") {
        defs.push(tokenBlock(colour));
        continue;
      }
      const args = [];
      let message = block.text
        .replace(/%/g, "%%")
        .replace(/\{(\w+)\}/g, (all, key) => {
          if (key === "s" || (key === "dest" && !block.params.dest)) return "";
          if (key === "move" && block.params.to) {
            args.push(relicField("to", block.params.to));
            return `%${args.length}`;
          }
          const spec = block.params[key];
          if (!spec) return "";
          args.push(relicField(key, spec));
          return `%${args.length}`;
        });
      if (isRule(block)) message = "Summon rule: " + message;
      const settings = gainedRelicFields(
        part,
        block,
        game.relicBlocks.settings,
      );
      const tip = isRule(block)
        ? `${block.text.replace(/\{(\w+)\}/g, "…")}\n\nA rule the relic gives the card: while you own the relic, you may Special Summon it this way, like Blue-Eyes Radiance. Costs ("send … to the GY", "pay … LP") go in "if"; "it" blocks in "do" act on the summoned monster.`
        : block.text.replace(/\{(\w+)\}/g, "…");
      const def = {
        type: `ygo_relic_${part}__${block.key}`,
        message0: message,
        args0: args,
        previousStatement: RELIC_LINK[part],
        nextStatement: part === "when" ? null : RELIC_LINK[part],
        colour,
        tooltip: tip,
      };
      defs.push(addSettingRows(def, settings));
    }
  // A summon rule is its own block, not a moment in "when" (user, Dec 12: "why are the summon rules put in when"). It is
  // saved as before, {"when": {"k": "summon_procedure" or "summon_procedure_ignoring", "card", "from"}, "if": costs and
  // conditions, "do": what happens after the summon}, so mods made earlier open the same.
  defs.push({
    type: "ygo_relic_rule",
    message0: "Summon rule: you can Special Summon 1 %1 from %2 %3",
    args0: [
      relicField("card", { kind: "card" }),
      relicField("from", { kind: "from" }),
      {
        type: "field_dropdown",
        name: "RULE",
        options: [
          ["by this rule", "summon_procedure"],
          ["ignoring its Summoning conditions", "summon_procedure_ignoring"],
        ],
      },
    ],
    message1: "cost / if %1",
    args1: [{ type: "input_statement", name: "if", check: RELIC_LINK.if }],
    message2: "then %1",
    args2: [{ type: "input_statement", name: "do", check: RELIC_LINK.do }],
    colour: 260,
    tooltip:
      'A rule the relic gives a card: while you own the relic, you may Special Summon it this way, like Blue-Eyes Radiance. Costs ("send … to the GY", "pay … LP") and "once per turn" go in "cost / if"; "it" blocks in "then" act on the summoned monster.',
  });
  // Discord Dec 19 #50 (Lunabell, Dec 15: "there's nothing to click on, on that block"): like a card's Effect block, a relic's
  // says at the top whether it is always on. "Always on" is the effect with no "when" block (it applies while you own the
  // relic); "when ..." waits for its moment. Saved as before: an always-on effect simply has no "when".
  defs.push({
    type: "ygo_relic_effect",
    message0: "Effect %1",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["when … (a moment)", "moment"],
          ["always on", "always"],
        ],
      },
    ],
    message1: "when %1",
    args1: [{ type: "input_statement", name: "when", check: RELIC_LINK.when }],
    message2: "if %1",
    args2: [{ type: "input_statement", name: "if", check: RELIC_LINK.if }],
    message3: "do %1",
    args3: [{ type: "input_statement", name: "do", check: RELIC_LINK.do }],
    colour: 230,
    tooltip:
      'One effect. "Always on": no "when" block, the effect is active during duels while you own it (an extra Normal Summon, piercing, ATK boosts...). "When …": it happens at the moment its "when" block names.',
  });
  blockly().defineBlocksWithJsonArray(defs);
  // Blocks that make a token get a token picker (tokens.js): the mod's Token cards, then the game's.
  const options = () =>
    [["— its own token", ""]].concat(
      tokenList().map((token) => [
        `${token.name}${token.mod ? " (this mod)" : ""} · ${[token.race, token.attr].filter(Boolean).join("/")} ${token.atk}/${token.defense}`,
        String(token.id),
      ]),
    );
  for (const key of Object.keys(game.tokenBlocks || {})) {
    const def =
      blockly().Blocks[blockType("acts", key)] ||
      blockly().Blocks[blockType("others", key)];
    if (!def) continue;
    const init = def.init;
    def.init = function () {
      init.call(this);
      this.appendDummyInput("TOKEN_ROW")
        .appendField("token")
        .appendField(new (blockly().FieldDropdown)(options), "TOKEN");
    };
  }
}

// The row of a card block ("acts", "draw") or a relic block ("relic_do", "draw") in game-data.json.
const rowsOf = (category) =>
  category.startsWith("relic_")
    ? game.relicBlocks[category.slice("relic_".length)]
    : game.blocks[category];
const findRow = (category, key) =>
  rowsOf(category).find((block) => block.key === key);
// The toolbox entry of a card block or a relic block.
export const blockEntry = (category, block) =>
  category.startsWith("relic_")
    ? { kind: "block", type: blockType(category, block.key) }
    : toolboxBlock(category, block);

// Called once by app.js with game-data.json and block-families.json; also hands the first to tokens.js.
export function setupBlocks(data, families = null) {
  game = data;
  setFamilies(families, findRow);
  setTokenGame(data);
  setModBlocks(data.modBlocks);
  setBlockTexts((key) => {
    const row = Object.values(game.blocks)
      .flat()
      .find((block) => block.key === key);
    return `${row?.tclause || ""} ${row?.text || ""}`;
  });
}
// Registers all block types on first use (needs game data and Blockly).
function ensureDefined() {
  if (defined) return;
  registerFilterField({
    box: { read: readCards, text: cardsBoxText },
    races: game.relicBlocks.races,
    attributes: game.relicBlocks.attributes,
  });
  paramInfo = collectParams();
  defineCardBlocks();
  defineRelicBlocks();
  addFamilyMenus(blockly(), (category, key) =>
    blockEntry(category, findRow(category, key)),
  );
  defined = true;
}

// A new block from the toolbox starts with the catalogue's example values (blocks loaded from a mod keep exactly theirs).
function exampleFields(block) {
  const fields = {};
  for (const param of paramsOf(block)) {
    const allowed = (block.params || {})[param],
      value =
        (block.example || {})[param] ??
        (Array.isArray(allowed) ? allowed[0] : allowed);
    if (
      value === undefined ||
      value === false ||
      value === "" ||
      typeof value === "object"
    )
      continue;
    fields["P_" + param] = typeof value === "boolean" ? "TRUE" : String(value);
  }
  return fields;
}

// ---- JSON <-> workspace ----------------------------------------------------------------------------------------------
// Field text -> value: numbers and true/false become real numbers/booleans, everything else stays text.
const parse = (text) => {
  if (text === "" || text == null) return undefined;
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (text === "true" || text === "false") return text === "true";
  return text;
};
// An action's "link": it happens only if the one before it did something. On the workspace it is a block of its own.
const LINKED = "if_done";
// Builds a chain of Blockly blocks (connected top to bottom) from a list of effect JSON blocks.
function chain(items, typeOf, fieldsOf, inputsOf = () => null) {
  let head = null,
    tail = null;
  for (const item of items) {
    const type = typeOf(item);
    if (!type || !blockly().Blocks[type]) continue;
    const { _data, ...fields } = fieldsOf(item, type),
      block = { type, fields };
    if (_data) block.data = _data;
    if (item.link === LINKED) {
      const link = { type: LINK_TYPE };
      if (tail) tail.next = { block: link };
      else head = link;
      tail = link;
    }
    const inputs = inputsOf(item, type);
    if (inputs && Object.keys(inputs).length) block.inputs = inputs;
    if (tail) tail.next = { block };
    else head = block;
    tail = block;
  }
  return head ? { block: head } : undefined;
}
// The actions a coin or die block holds, as nested chains (Tails; each range of the die).
const actChain = (list) => cardChain("acts", list || []);
// Card blocks of one list as a chain, with the blocks they hold.
const cardChain = (category, list) =>
  chain(
    list,
    (block) => blockType(category, block.k),
    cardFields,
    (item) => ({
      ...(category === "others" ? wrapInputs(item) : {}),
      ...holderInputs(item, cardChain, (rows, typeOf, inputsOf) =>
        chain(rows, typeOf, () => ({}), inputsOf),
      ),
    }),
  );
// The statement inputs of one die range (ygo_band): its actions, costs and limits.
const bandInputs = (band) => {
  const out = {},
    acts = actChain(band.acts),
    costs = cardChain("costs", band.costs || []),
    limits = cardChain("limits", band.limits || []);
  if (acts) out.ACTS = acts;
  if (costs) out.COSTS = costs;
  if (limits) out.LIMITS = limits;
  return out;
};
// The nested statement inputs of a loaded block: TAILS (a coin or call block's Tails actions) and BANDS (a die block's
// ranges, one ygo_band each).
function wrapInputs(item) {
  const out = {};
  if (["coin", "call"].includes(item.k) && item.tails_acts?.length) {
    const nested = actChain(item.tails_acts);
    if (nested) out.TAILS = nested;
  }
  if (item.k === "dice_branch" && item.bands?.length) {
    const nested = chain(
      item.bands,
      () => "ygo_band",
      (band) => ({ LO: String(band.lo), HI: String(band.hi) }),
      bandInputs,
    );
    if (nested) out.BANDS = nested;
  }
  return out;
}
// A block keeps to an archetype and says nothing of it: its text names it ("Shadow Knight" monsters), which the player
// can still change in the block's filter setting.
function archetypeFilter(item) {
  const spec = Object.values(game.blocks)
      .flat()
      .find((block) => block.key === item.k),
    text = String(spec?.text || "");
  if (!text.includes("{filter}")) return;
  const kind = item.kind,
    monster =
      kind === "monster" ||
      (!kind && /monster|summon|ATK|DEF|attack|Level|Tribut/i.test(text));
  const noun =
    kind === "spell"
      ? "Spell"
      : kind === "trap"
        ? "Trap"
        : kind === "st"
          ? "Spell/Trap"
          : monster
            ? "monster"
            : "card";
  const many =
    /\ball (other )?\{filter\}|\{filter\} (are|must)|any number of \{filter\}|up to \{n\} \{filter\}|\bother \{filter\}/.test(
      text,
    ) ||
    (/\{n\} \{filter\}/.test(text) && Number(item.n) > 1);
  item.filter = `"${archetypeName(item.setcode) || item.setcode}" ${noun}${many ? "s" : ""}`;
}
const holderKeys = (key) => holders(key).map(([name]) => name);
// Settings that hold nested block lists (coin Tails actions, die ranges) and are read from inputs, not fields.
const NESTED = ["tails_acts", "bands"];
// Field values for a loaded effect block: the picked token, and the "cards" text rebuilt from names/codes. `known` lists the keys already shown as fields; the rest go to the "extra settings" box (MORE) or, on blocks without one, to the block's hidden data (_data).
function cardFields(item, type) {
  const fields = {},
    known = new Set(),
    token = tokenOf(item),
    picked = new Set(token ? tokenKeys(item.k) : []);
  if (token) {
    fields.TOKEN = String(token.id);
    picked.forEach((key) => known.add(key));
  }
  if (blockArgs(type).includes("CARDS")) {
    const board =
      item.board_name ||
      (item.board != null && item.board !== "" ? String(item.board) : "");
    const names =
        item.names || (item.name ? [item.name] : board ? [board] : []),
      codes = item.names ? item.codes : item.name ? [item.code] : [item.board];
    if (names.length) fields.CARDS = cardsBoxText(codes, names);
    ["names", "codes", "name", "code", "board", "board_name"].forEach((key) =>
      known.add(key),
    );
  }
  if (item.link === LINKED) known.add("link");
  holderKeys(item.k).forEach((key) => known.add(key));
  for (const input of blockly().Blocks[type] && blockArgs(type))
    if (input.startsWith("P_")) {
      const key = input.slice(2),
        value = cardSettingText(item, key, known) ?? item[key],
        options = dropdowns.get(type)?.get(input);
      if (picked.has(key)) continue;
      // A value a dropdown does not offer stays in "extra settings" (or the hidden data), so nothing is lost on save.
      if (
        value === undefined ||
        value === false ||
        value === "" ||
        typeof value === "object" ||
        (options && !options.includes(String(value)))
      )
        continue;
      known.add(key);
      fields[input] =
        key === "setcode"
          ? archetypeName(value) || String(value)
          : typeof value === "boolean"
            ? value
              ? "TRUE"
              : "FALSE"
            : options
              ? String(value)
              : value;
    }
  Object.assign(fields, filterFields(item, blockArgs(type), known));
  // A coin's Tails and a die's ranges are blocks inside the coin or die block, not settings.
  const nested =
    WRAP_KEYS.includes(item.k) && type === blockType("others", item.k);
  const more = Object.fromEntries(
      Object.entries(item).filter(
        ([key]) =>
          key !== "k" && !known.has(key) && !(nested && NESTED.includes(key)),
      ),
    ),
    json = Object.keys(more).length ? JSON.stringify(more) : "";
  // Blocks without an "extra settings" box keep such values in the block's hidden data.
  if (blockArgs(type).includes("MORE")) fields.MORE = json;
  else if (json) fields._data = json;
  return fields;
}
// Per block type: its field names and each dropdown's allowed values, found by making one throw-away block.
const argCache = new Map(),
  dropdowns = new Map();
function blockArgs(type) {
  if (!argCache.has(type)) {
    const workspace = new (blockly().Workspace)(),
      block = workspace.newBlock(type),
      names = [],
      choices = new Map();
    for (const input of block.inputList)
      for (const field of input.fieldRow) {
        if (!field.name) continue;
        names.push(field.name);
        if (field instanceof blockly().FieldDropdown)
          choices.set(field.name, [
            ...field.getOptions(false).map((option) => String(option[1])),
            ...(field.legacy || []), // not on a new block's menu (mod-block-fields.js)
          ]);
      }
    workspace.dispose();
    argCache.set(type, names);
    dropdowns.set(type, choices);
  }
  return argCache.get(type);
}
// relic: a relic's chain, where card blocks are saved as "c:<key>".
function readChain(block, prefix, relic = false) {
  const out = [];
  let linked = false;
  for (let current = block; current; current = current.getNextBlock()) {
    if (current.type === LINK_TYPE) {
      if (!current.getNextBlock())
        throw Error('"and if you do" needs an action below it.');
      linked = true;
      continue;
    }
    if (!relic && prefix && current.type.startsWith("ygo_relic_"))
      throw Error(
        "Only card blocks can go inside another block: relic blocks cannot.",
      );
    const key = current.type.split("__")[1],
      item = { k: key };
    const card = relic && /^ygo_(acts|conds|costs)__/.exec(current.type);
    if (card) prefix = card[1];
    if (current.data)
      try {
        Object.assign(item, JSON.parse(current.data));
      } catch {}
    for (const input of current.inputList)
      for (const field of input.fieldRow) {
        if (!field.name) continue;
        if (readFilterField(field, item) || readCardSetting(field, key, item))
          continue;
        if (field.name === "CARDS") {
          delete item.names;
          delete item.codes;
          delete item.name;
          delete item.code;
          delete item.board;
          delete item.board_name;
          const text = String(field.getValue() || "").trim();
          if (!text) continue;
          const { codes, names } = readCards(text, key);
          item.codes = codes;
          item.names = names;
          const spec =
            game.blocks[prefix]?.find((candidate) => candidate.key === key) ||
            Object.values(game.blocks)
              .flat()
              .find((candidate) => candidate.key === key);
          if (spec && boardCard(spec)) {
            item.board = codes[0];
            item.board_name = names[0];
            delete item.codes;
            delete item.names;
          } else if (spec && oneCard(spec)) {
            item.code = codes[0];
            item.name = names[0];
            delete item.codes;
            delete item.names;
          }
          continue;
        }
        if (field.name === "MORE") {
          const text = String(field.getValue() || "").trim();
          if (text)
            try {
              Object.assign(item, JSON.parse(text));
            } catch {
              throw Error(
                `The "extra settings" box of ${key} is not valid JSON.`,
              );
            }
          continue;
        }
        if (field.name === "P_setcode") {
          delete item.setcode;
          const value = readArchetype(field.getValue());
          if (value !== undefined) item.setcode = value;
          continue;
        }
        if (field.name.startsWith("P_")) {
          const raw = field.getValue();
          // A checkbox's value is the text TRUE / FALSE; an unticked box leaves the parameter out.
          if (field instanceof blockly().FieldCheckbox) {
            if (raw === "TRUE") item[field.name.slice(2)] = true;
            continue;
          }
          const value = typeof raw === "string" ? parse(raw) : raw;
          if (value !== undefined) item[field.name.slice(2)] = value;
        }
      }
    const token = current.getField("TOKEN")?.getValue();
    if (token) applyToken(item, token);
    // The relic "token" block keeps its Token card's name for the relic text.
    if (current.type === "ygo_relic_do__token") {
      item.token = Number(item.token) || 0;
      if (item.token) item.token_name = findToken(item.token)?.name;
      else delete item.token_name;
    }
    if (item.setcode != null && !String(item.filter ?? "").trim())
      archetypeFilter(item);
    readHolders(current, key, item, (first, category) =>
      readChain(first, category),
    );
    if (current.getInput("TAILS")) {
      const tails = readChain(current.getInputTargetBlock("TAILS"), "acts");
      if (tails.length) item.tails_acts = tails;
      else delete item.tails_acts;
    }
    if (current.getInput("BANDS")) {
      const bands = [];
      for (
        let bandBlock = current.getInputTargetBlock("BANDS");
        bandBlock;
        bandBlock = bandBlock.getNextBlock()
      ) {
        const band = {
          lo: Number(bandBlock.getFieldValue("LO")),
          hi: Number(bandBlock.getFieldValue("HI")),
          acts: readChain(bandBlock.getInputTargetBlock("ACTS"), "acts"),
        };
        const costs = readChain(
            bandBlock.getInputTargetBlock("COSTS"),
            "costs",
          ),
          limits = readChain(bandBlock.getInputTargetBlock("LIMITS"), "limits");
        if (costs.length) band.costs = costs;
        if (limits.length) band.limits = limits;
        bands.push(band);
      }
      // A die result's own costs and limits (mod_hooks.band_extras_problem): only what works while the effect resolves.
      const dieRules = game.dieResults || { costs: [], once: {}, locks: {} },
        okLimits = [
          ...Object.keys(dieRules.once),
          ...Object.keys(dieRules.locks),
        ];
      for (const band of bands) {
        const where = `The die's ${band.lo}${band.lo === band.hi ? "" : "-" + band.hi}`,
          label = (cat, key) =>
            game.blocks[cat].find((spec) => spec.key === key)?.text || key;
        const cost = (band.costs || []).find(
          (block) => !dieRules.costs.includes(block.k),
        );
        if (cost)
          throw Error(
            `${where} cannot pay "${label("costs", cost.k)}" when it comes up. It can pay LP, discard, send from the hand, banish, mill or Tribute.`,
          );
        const limit = (band.limits || []).find(
          (block) => !okLimits.includes(block.k),
        );
        if (limit)
          throw Error(
            `${where} cannot use the limit "${label("limits", limit.k)}". It can use once per turn, once per Duel, no Battle Phase, no Special Summons or "this card cannot attack".`,
          );
        if (
          (band.limits || []).filter((block) => block.k in dieRules.once)
            .length > 1
        )
          throw Error(`${where} has both once per turn and once per Duel.`);
      }
      for (const band of bands)
        if (band.lo > band.hi)
          throw Error(
            `A die range reads ${band.lo} to ${band.hi}: put the lower result first.`,
          );
      const seen = bands.flatMap((band) =>
        Array.from({ length: band.hi - band.lo + 1 }, (_, i) => band.lo + i),
      );
      if (new Set(seen).size !== seen.length)
        throw Error("Two ranges of the die share a result.");
      if (bands.length) item.bands = bands;
      else delete item.bands;
    }
    if (card) item.k = "c:" + key;
    if (linked) item.link = LINKED;
    linked = false;
    out.push(item);
  }
  return out;
}

// A workspace state for a card's effects or a relic's block effects.
function buildState(kind, owner) {
  const state = { blocks: { languageVersion: 0, blocks: [] } };
  if (kind === "card")
    (owner.effects || []).forEach((effect, i) => {
      const inputs = {};
      for (const [cat] of CATS) {
        const nested = cardChain(cat, effect[cat] || []);
        if (nested) inputs[cat] = nested;
      }
      state.blocks.blocks.push({
        type: "ygo_effect",
        x: WORKSPACE_MARGIN,
        y: WORKSPACE_MARGIN + i * CARD_EFFECT_SPACING,
        fields: { KIND: effect.kind || "activated" },
        inputs,
      });
    });
  else {
    let y = 20;
    (owner.blocks || []).forEach((effect, i) => {
      const inputs = {};
      // A relic block's settings become its Blockly fields P_<setting>; `k` is the block type itself.
      const relicFields = (block, type) => {
        const known = new Set(["k", "token_name", "link"]);
        const filters = filterFields(block, blockArgs(type), known);
        return Object.fromEntries([
          ...Object.entries(filters),
          ...Object.entries(block)
            .filter(([key]) => !known.has(key))
            .map(([key, value]) => [
              "P_" + key,
              key === "token" ? String(value || 0) : value,
            ]),
        ]);
      };
      const isCard = (x) => String(x.k || "").startsWith("c:"),
        typeOf = (part) => (x) =>
          isCard(x)
            ? blockType(relicCardCategory(part, x.k.slice(2)), x.k.slice(2))
            : `ygo_relic_${part}__${x.k}`;
      const fieldsOf = (x, type) =>
        isCard(x)
          ? cardFields({ ...x, k: x.k.slice(2) }, type)
          : relicFields(x, type);
      const slotsOf = (x) =>
        isCard(x)
          ? holderInputs(
              { ...x, k: x.k.slice(2) },
              cardChain,
              (rows, typeOf2, inputsOf) =>
                chain(rows, typeOf2, () => ({}), inputsOf),
            )
          : null;
      const rule = PROCEDURES.includes(effect.when?.k);
      const when = rule
          ? null
          : chain(effect.when ? [effect.when] : [], typeOf("when"), fieldsOf),
        conditions = chain(effect.if || [], typeOf("if"), fieldsOf, slotsOf),
        actions = chain(effect.do || [], typeOf("do"), fieldsOf, slotsOf);
      if (when) inputs.when = when;
      if (conditions) inputs.if = conditions;
      if (actions) inputs.do = actions;
      if (rule) {
        state.blocks.blocks.push({
          type: "ygo_relic_rule",
          x: 20,
          y,
          fields: {
            P_card: effect.when.card || "Blue-Eyes White Dragon",
            P_from: effect.when.from || "hand",
            RULE: effect.when.k,
          },
          inputs,
        });
        y +=
          50 +
          26 *
            (Math.max(1, (effect.if || []).length) +
              Math.max(1, (effect.do || []).length));
        return;
      }
      state.blocks.blocks.push({
        type: "ygo_relic_effect",
        x: WORKSPACE_MARGIN,
        y,
        fields: {
          KIND:
            !effect.when || effect.when.k === "always" ? "always" : "moment",
        },
        inputs,
      });
      // The next effect goes below this one (each block row is about 26 px): long effects no longer overlap the next.
      y +=
        70 +
        26 *
          (Math.max(1, effect.when ? 1 : 0) +
            Math.max(1, (effect.if || []).length) +
            Math.max(1, (effect.do || []).length));
    });
  }
  return state;
}
// A relic effect's moment: a relic "when" block, or one of the card timings a relic can follow.
function readWhen(first) {
  const when = readChain(first, undefined, true);
  if (when.length > 1)
    throw Error(
      'An effect has one "when" block: give the other one an effect of its own.',
    );
  const key = String(when[0]?.k || "");
  if (
    key.startsWith("c:") &&
    !(game.relicBlocks.cardWhens || []).includes(key.slice(2))
  )
    throw Error(
      `"${blockLabel("conds", key.slice(2))}" is not a moment a relic can follow: put it in "if".`,
    );
  return when[0];
}
const blockLabel = (category, key) => {
  const row = game.blocks[category].find((block) => block.key === key);
  return row?.label || row?.text || key;
};
// Effects read back from a workspace, top to bottom.
export function readWorkspace(kind, workspace) {
  const tops = workspace.getTopBlocks(true);
  if (kind === "card")
    return tops
      .filter((top) => top.type === "ygo_effect")
      .map((top) => {
        const effect = { kind: top.getFieldValue("KIND") };
        for (const [cat] of CATS)
          effect[cat] = readChain(top.getInputTargetBlock(cat), cat);
        return effect;
      });
  return tops
    .filter(
      (top) => top.type === "ygo_relic_effect" || top.type === "ygo_relic_rule",
    )
    .map((top) => {
      const when =
        top.type === "ygo_relic_rule"
          ? {
              k: top.getFieldValue("RULE"),
              card: top.getFieldValue("P_card"),
              from: top.getFieldValue("P_from"),
            }
          : readWhen(top.getInputTargetBlock("when"));
      // Discord Dec 19 #50: "always on" and a moment do not go together.
      if (
        top.type === "ygo_relic_effect" &&
        top.getFieldValue("KIND") === "always" &&
        when &&
        when.k !== "always"
      )
        throw Error(
          'An effect set to "always on" has no "when" block: take the "when" block away, or set the effect to "when …".',
        );
      return {
        when,
        if: readChain(top.getInputTargetBlock("if"), undefined, true),
        do: readChain(top.getInputTargetBlock("do"), undefined, true),
      };
    });
}
// For tests: load a value into a workspace without a window, and read it back.
export function roundTrip(kind, owner, state = null) {
  ensureDefined();
  const workspace = new (blockly().Workspace)();
  try {
    blockly().serialization.workspaces.load(
      state || buildState(kind, owner),
      workspace,
    );
    return readWorkspace(kind, workspace);
  } finally {
    workspace.dispose();
  }
}

// The blocks that hold or join others, in a category of their own.
const COMBINE_KEYS = [
  "choose_effect",
  "do_if",
  "do_later",
  "do_after_paying",
  "opponent_can_stop",
  "reveal_top_card",
];
const COMBINE_CATEGORY = {
  kind: "category",
  name: "Choose and combine",
  colour: "160",
  custom: "YGO_COMBINE",
};
const combineBlocks = () => [
  {
    kind: "label",
    text: "Effects to choose from, and actions that hold others.",
  },
  ...game.blocks.acts
    .filter((block) => COMBINE_KEYS.includes(block.key))
    .map((block) => toolboxBlock("acts", block)),
  { kind: "block", type: BRANCH_TYPE },
  { kind: "block", type: LINK_TYPE },
];
// What the relic editor says above each list of card blocks.
const RELIC_CARD_LISTS = {
  when: ["Card timings", 'Card timings: they go in "when".'],
  if: ["Card conditions", 'Card conditions: they go in "if".'],
  cost: [
    "Card costs",
    'Card costs: they go in "if", with "if you choose to". You pay them to use the effect.',
  ],
  do: [
    "Card actions",
    'Card actions: they go in "do", as on a Spell Card. "You" is the relic\'s owner.',
  ],
};
// The effects with their big blocks as smaller ones ("Split into smaller blocks"); null when there is nothing to split.
export function splitBlocks(kind, effects) {
  const { splits } = game.modBlocks;
  if (kind === "card") {
    if (!effects.some((effect) => canSplit(effect))) return null;
    return effects.map((effect) => splitEffect(game.modBlocks, effect));
  }
  // a relic takes the splits made only of actions
  const smaller = (block) => {
    const split = splits[String(block.k).replace(/^c:/, "")];
    if (!split || Object.keys(split).join() !== "acts") return [block];
    return split.acts.map((act, i) => ({
      ...act,
      k: "c:" + act.k,
      ...(i === 0 && block.link ? { link: block.link } : {}),
    }));
  };
  const made = effects.map((effect) => ({
    ...effect,
    do: (effect.do || []).flatMap(smaller),
  }));
  return JSON.stringify(made) === JSON.stringify(effects) ? null : made;
}

// Shown while a block is outside every Effect block (Brogrammist on Discord, Dec 30: nothing said the Effect block was
// needed before saving).
const LOOSE_WARNING =
  "Some blocks are not inside an Effect block, so they would not be saved. Put them in one, or delete them.";
// Shown while there is no effect yet.
const START_HINT =
  "Everything goes inside an Effect block: drag blocks from the left into its slots.";
// Puts the effects one under the other by their real height: an effect with an "or" block is several times taller than
// the space buildState leaves.
function stackEffects(workspace) {
  let top = WORKSPACE_MARGIN;
  for (const block of workspace.getTopBlocks(true)) {
    block.moveBy(0, top - block.getRelativeToSurfaceXY().y);
    top += block.getHeightWidth().height + WORKSPACE_MARGIN;
  }
}

// ---- The editor window -----------------------------------------------------------------------------------------------
// kind: 'card' (value = card), 'relic' (value = relic) or 'curse' (value = curse: relic blocks that last one duel, so no
// shop or after-duel blocks, mod_hooks._curse_lua). onSave(newValue) gets effects / blocks.
export function openBlockEditor(kind, owner, onSave) {
  if (!blockly()) {
    toast("The block editor could not load (vendor/blockly).", {
      level: "error",
    });
    return;
  }
  ensureDefined();
  // The relic blocks of one part (when/if/do); a curse's editor leaves out those a curse cannot take (curseOnly below).
  const relicBlocksOf = (part) =>
    game.relicBlocks[part].filter(
      (block) => kind !== "curse" || !curseOnly(part, block.key),
    );
  const search = el("input", {
    type: "search",
    placeholder:
      kind === "card"
        ? "Search blocks (e.g. draw, destroy, flip)"
        : "Search blocks",
  });
  const preview = el("p", { class: "block-preview" }),
    area = el("div", { class: "blockly-area" });
  const split = el("button", {
    type: "button",
    text: "Split into smaller blocks",
    title:
      "Some blocks do several things (a die roll, a choice of effects). This puts the smaller blocks that do the same in their place, so you can change each part.",
  });
  const wrap = el("button", {
    type: "button",
    text: "Put them in an Effect block",
    hidden: true,
  });
  const save = el("button", { type: "button", class: "primary", text: "Save" }),
    cancel = el("button", { type: "button", text: "Cancel" });
  const overlay = el(
    "div",
    { class: "block-editor" },
    el(
      "div",
      { class: "block-editor-bar" },
      el("strong", {
        text:
          kind === "card"
            ? `Effects of ${owner.name || "the card"}`
            : `Effect of ${owner.name || (kind === "curse" ? "the curse" : "the relic")}`,
      }),
      search,
      split,
      cancel,
      save,
    ),
    area,
    // The button is on the left: messages appear over the right corner.
    el("div", { class: "block-editor-foot" }, wrap, preview),
  );
  document.body.append(overlay);
  const slot = kind === "card" ? SLOTS_BY_TYPE(owner) : null;
  const found = {
    kind: "category",
    name: "Found",
    colour: "#bcdff6",
    custom: "YGO_FOUND",
    toolboxitemid: "ygo-found",
  };
  // The blocks each category offers in this editor: a card's, those that fit it; a relic's, those that work in one.
  const fitting = (cat) =>
    game.blocks[cat].filter(
      (block) => !block.fits?.length || block.fits.includes(slot),
    );
  // Every list of the editor: its blocks, and the search over all of them.
  const sections =
    kind === "card"
      ? CATS.map(([category, label]) => ({
          id: category,
          category,
          label,
          blocks: fitting(category),
        }))
      : [
          ...RELIC_PARTS.map(([part, label]) => ({
            id: "relic_" + part,
            category: "relic_" + part,
            label,
            blocks: relicBlocksOf(part).filter((block) => !isRule(block)),
          })),
          ...Object.entries(RELIC_CARD_LISTS).map(([part, [label]]) => ({
            id: "card_" + part,
            category: RELIC_CARD_KEYS[part][0],
            label,
            blocks: cardRelicBlocks(part),
          })),
        ];
  // A list of the toolbox: its blocks with menus, or a list per family of small ones.
  const listOf = (id, name, colour, custom) => {
    const list = { kind: "category", name, colour: String(colour), custom };
    return wantsSmallBlocks()
      ? smallCategory(
          list,
          sections.find((section) => section.id === id),
        )
      : list;
  };
  const toolbox = () => ({
    kind: "categoryToolbox",
    contents:
      kind === "card"
        ? [
            found,
            {
              kind: "category",
              name: "Effect",
              colour: "230",
              contents: [{ kind: "block", type: "ygo_effect" }],
            },
            ...CATS.map(([cat, label, colour]) =>
              listOf(cat, label, colour, "YGO_" + cat),
            ),
            COMBINE_CATEGORY,
          ]
        : [
            found,
            {
              kind: "category",
              name: "Effect",
              colour: "230",
              contents: [{ kind: "block", type: "ygo_relic_effect" }],
            },
            ...RELIC_PARTS.map(([part, label, colour]) =>
              listOf("relic_" + part, label, colour, "RELIC_" + part),
            ),
            {
              kind: "category",
              name: "Summon rules",
              colour: "260",
              custom: "RELIC_rules",
            },
            listOf("card_if", "Card conditions", 200, "RELIC_cardif"),
            listOf("card_do", "Card actions", 120, "RELIC_carddo"),
            listOf("card_cost", "Card costs", 20, "RELIC_cardcost"),
            listOf("card_when", "Card timings", 200, "RELIC_cardwhen"),
            COMBINE_CATEGORY,
          ],
  });
  const workspace = blockly().inject(area, {
    toolbox: toolbox(),
    plugins: { flyoutsVerticalToolbox: partsFlyout(blockly()) },
    sounds: false,
    media: "vendor/blockly/media/",
    trashcan: true,
    zoom: { controls: true, wheel: true, startScale: 0.85 },
    move: { scrollbars: true, drag: true, wheel: false },
    grid: { spacing: 24, length: 2, colour: "#24414e", snap: false },
  });
  if (kind === "card")
    for (const [cat] of CATS)
      offerBlocks(
        workspace,
        cat,
        fitting(cat).map((block) => block.key),
      );
  else {
    for (const [part] of RELIC_PARTS)
      offerBlocks(
        workspace,
        "relic_" + part,
        relicBlocksOf(part).map((block) => block.key),
      );
    for (const [cat, parts] of [
      ["conds", ["when", "if"]],
      ["costs", ["cost"]],
      ["acts", ["do"]],
    ])
      offerBlocks(
        workspace,
        cat,
        parts.flatMap(cardRelicBlocks).map((block) => block.key),
      );
  }
  const searched = sectionSearch(sections);
  // The toolbox entries of a list: one per family, or the best matches of the search.
  const entriesOf = (id, most) => {
    const query = search.value.trim(),
      { category, blocks } = query
        ? searched(query).find((section) => section.id === id)
        : sections.find((section) => section.id === id);
    return familyEntries(
      category,
      blocks,
      (block) => blockEntry(category, block),
      { searching: Boolean(query), small: wantsSmallBlocks() },
    ).slice(0, most);
  };
  for (const section of sections)
    registerSmallLists(workspace, section, (block) =>
      blockEntry(section.category, block),
    );
  // Category contents follow the search box; card blocks show only those that fit the card (at most 80 at a time).
  for (const [cat] of CATS)
    workspace.registerToolboxCategoryCallback("YGO_" + cat, () => {
      const blocks = entriesOf(cat, MAX_CATEGORY_BLOCKS);
      if (
        cat === "others" &&
        blocks.some((block) => block.type === blockType(cat, "dice_branch"))
      )
        blocks.push({
          kind: "block",
          type: "ygo_band",
          fields: { LO: "1", HI: "6" },
        });
      return blocks.length
        ? blocks
        : [{ kind: "label", text: "No block matches the search." }];
    });
  for (const [part] of RELIC_PARTS)
    workspace.registerToolboxCategoryCallback("RELIC_" + part, () =>
      entriesOf("relic_" + part),
    );
  workspace.registerToolboxCategoryCallback("RELIC_rules", () => [
    {
      kind: "label",
      text: 'A rule the relic gives a card: it can be Special Summoned this way. Costs go in "cost / if".',
    },
    { kind: "block", type: "ygo_relic_rule" },
  ]);
  // The card blocks that work in a relic, at most 80 at a time (search to find the others).
  workspace.registerToolboxCategoryCallback("YGO_COMBINE", combineBlocks);
  for (const part of Object.keys(RELIC_CARD_LISTS))
    workspace.registerToolboxCategoryCallback("RELIC_card" + part, () => {
      const list = entriesOf("card_" + part, MAX_CATEGORY_BLOCKS);
      return list.length
        ? [
            {
              kind: "label",
              text: RELIC_CARD_LISTS[part][1],
            },
            ...list,
          ]
        : [{ kind: "label", text: "No block matches the search." }];
    });
  // "Found": the blocks of every category that match the search, with a label per category (user 2026-12-07: the
  // search bar did nothing until a category was open).
  workspace.registerToolboxCategoryCallback("YGO_FOUND", () => {
    const query = search.value.trim();
    if (!query)
      return [
        { kind: "label", text: "Type in the search box to find blocks." },
      ];
    const out = [];
    if (kind !== "card" && /summon|rule/i.test(query))
      out.push(
        { kind: "label", text: "Summon rules" },
        { kind: "block", type: "ygo_relic_rule" },
      );
    const found = searched(query);
    if (found.partial)
      out.push({
        kind: "label",
        text: "No block has all of these words. The closest ones:",
      });
    // The list with the best match comes first.
    for (const { id, label } of [...found].sort((a, b) => b.best - a.best)) {
      const list = entriesOf(id, MAX_FOUND_BLOCKS);
      if (list.length) out.push({ kind: "label", text: label }, ...list);
    }
    return out.length
      ? out
      : [{ kind: "label", text: "No block matches the search." }];
  });
  // The toolbox is filtered 120 ms after the last keystroke, by selecting the "Found" category again.
  let typing = 0;
  search.oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      const shownToolbox = workspace.getToolbox(),
        query = search.value.trim(),
        selected = shownToolbox.getSelectedItem(),
        foundItem = shownToolbox.getToolboxItemById("ygo-found");
      if (query && foundItem) {
        shownToolbox.clearSelection();
        shownToolbox.setSelectedItem(foundItem);
      } else if (selected) {
        shownToolbox.clearSelection();
        if (selected !== foundItem) shownToolbox.setSelectedItem(selected);
      }
      search.focus();
    }, SEARCH_DELAY_MS);
  };
  search.onkeydown = (e) => {
    if (e.key === "Escape" && search.value) {
      e.stopPropagation();
      search.value = "";
      search.oninput();
    }
  };
  const show = (owned) => {
    blockly().serialization.workspaces.load(
      startingState(buildState(kind, owned), kind),
      workspace,
      {
        recordUndo: true,
      },
    );
    stackEffects(workspace);
  };
  useMenus(workspace, !wantsSmallBlocks());
  show(owner);
  workspace.clearUndo();
  // The Effect block the editor starts with counts only once something is in it.
  const read = () =>
    readWorkspace(kind, workspace).filter((effect) => !isEmptyEffect(effect));
  // The line under the workspace: the relic's text, or for a card how many effects will be saved; a block error shows
  // instead.
  const update = () => {
    try {
      const effects = read();
      preview.textContent =
        kind !== "card"
          ? relicText(effects)
          : `${effects.length} effect${effects.length === 1 ? "" : "s"}`;
      split.disabled = !splitBlocks(kind, effects);
      const loose = looseBlocks(workspace).length;
      if (!effects.length) preview.textContent = START_HINT;
      if (loose) preview.textContent = LOOSE_WARNING;
      preview.classList.toggle("error", loose > 0);
      wrap.hidden = !loose;
    } catch (error) {
      split.disabled = true;
      preview.textContent = error.message;
      preview.classList.add("error");
      wrap.hidden = !looseBlocks(workspace).length;
    }
  };
  wrap.onclick = () => wrapLooseBlocks(blockly(), workspace, kind);
  workspace.addChangeListener((event) => {
    if (!event.isUiEvent) update();
  });
  update();
  // The split replaces the workspace in one step, so Ctrl+Z brings the old blocks back.
  split.onclick = () => {
    const smaller = splitBlocks(kind, read());
    if (!smaller) return;
    show(kind === "card" ? { effects: smaller } : { blocks: smaller });
  };
  // The same blocks drawn in the other style; they keep their ids, so undo still works.
  const restyle = (small) => {
    const { workspaces } = blockly().serialization,
      state = workspaces.save(workspace);
    useMenus(workspace, !small);
    workspaces.load(state, workspace, { recordUndo: false });
    workspace.updateToolbox(toolbox());
    if (search.value.trim()) search.oninput();
  };
  search.after(styleToggle(restyle));
  const close = () => {
    workspace.dispose();
    overlay.remove();
  };
  cancel.onclick = close;
  save.onclick = () => {
    if (looseBlocks(workspace).length) {
      toast(LOOSE_WARNING, { level: "error", seconds: 8 });
      return;
    }
    let effects;
    try {
      effects = read();
    } catch (error) {
      toast(error.message, { level: "error" });
      return;
    }
    if (kind !== "card" && effects.some((effect) => !effect.do?.length)) {
      toast(`Every ${kind} effect needs at least one "do" block.`, {
        level: "error",
      });
      return;
    }
    const bad =
      kind === "card"
        ? null
        : effects.flatMap((effect) =>
            !effect.when || effect.when.k === "always"
              ? (effect.do || []).filter(
                  (block) => !game.relicBlocks.always.includes(block.k),
                )
              : [],
          )[0];
    if (bad) {
      const name = String(bad.k).startsWith("c:")
        ? game.blocks.acts.find((b) => b.key === bad.k.slice(2))?.text
        : relicBlocksOf("do").find((b) => b.key === bad.k)?.text;
      toast(
        `An effect with no "when" block is always active, and "${String(name || bad.k).replace(/\{(\w+)\}/g, "…")}" cannot be always active: give that effect a "when" block.`,
        { level: "error", seconds: 8 },
      );
      return;
    }
    // The other way round (Discord Dec 15, Lunabell's "Ancient Gears" relic): an always-on block (an extra Normal Summon,
    // piercing...) after a "when" moment saved fine here, then the game refused the relic (mod_relic_blocks.check).
    const stuck =
      kind === "card"
        ? null
        : alwaysOnAfterMoment(effects, game.relicBlocks.continuousOnly)[0];
    if (stuck) {
      toast(
        `"${String(relicBlocksOf("do").find((b) => b.key === stuck.k)?.text || stuck.k).replace(/\{(\w+)\}/g, "…")}" is always active, so it cannot follow a "when" block: take the "when" block away and set the effect to "always on" (it then applies while you own the ${kind}), or write this effect in Lua.`,
        { level: "error", seconds: 10 },
      );
      return;
    }
    if (
      kind === "curse" &&
      effects.some(
        (effect) =>
          curseOnly("when", effect.when?.k) ||
          (effect.do || []).some((block) => curseOnly("do", block.k)),
      )
    ) {
      toast(
        "A curse lasts one duel: take out the shop and after-duel blocks.",
        { level: "error" },
      );
      return;
    }
    onSave(effects);
    close();
  };
}

// Blocks a curse cannot take: shop and after-duel moments, run coins and LP, and shop amounts.
const curseOnly = (part, key) =>
  part === "when"
    ? game.relicBlocks.campaignWhens.includes(key)
    : part === "do" &&
      (game.relicBlocks.campaignActions.includes(key) ||
        game.relicBlocks.passive.includes(key));
// The relic's text, as the game writes it (mod_relic_blocks.text).
// The words of a card block in a relic, as an approximation of the card text the game writes (mod_relic_blocks._card_text):
// its settings in place of {n}, {name}..., and "target ...; " first for a targeting action.
const TO_WORDS = {
  hand: ["add", " to your hand"],
  summon: ["Special Summon", ""],
  gy: ["send", " to the GY"],
  banish: ["banish", ""],
  deck: ["shuffle", " into the Deck"],
};
function cardBlockText(b, part) {
  const key = b.k.slice(2),
    category = relicCardCategory(part, key);
  if (category === "costs" || key === "move_select" || specOf({ ...b, k: key }))
    return pieceWords(category, { ...b, k: key });
  const meta = game.blocks[category].find((x) => x.key === key);
  if (!meta) return b.k.slice(2);
  const vals = { ...(meta.example || {}), ...b };
  const put = (t) =>
    String(t || "")
      .replace(/\{s\}/g, Number(vals.n) === 1 ? "" : "s")
      .replace(/\{(\w+)\}/g, (all, k) => {
        const v = vals[k] ?? vals[k.replace(/s$/, "")];
        return v == null || typeof v === "object"
          ? Array.isArray(v)
            ? v.join(", ")
            : "…"
          : String(v);
      })
      .replace(/\s+/g, " ")
      .trim();
  return meta.tclause
    ? `${put(meta.tclause)}; ${put(meta.text)}`
    : put(meta.text);
}
// A cost among a relic effect's "if" blocks: the relic's own, or a card's.
const isCost = (block) =>
  block.k.startsWith("cost_") ||
  (block.k.startsWith("c:") &&
    (game.relicBlocks.cardCosts || []).includes(block.k.slice(2)));
// The "token" block's text (mod_relic_blocks._token_text).
function relicTokenText(b) {
  const t = {
    n: 1,
    token: 0,
    position: "defense",
    race: "own",
    attr: "own",
    level: 0,
    atk_from: "own",
    atk_mult: "equal",
    atk: 0,
    def_from: "own",
    def_mult: "equal",
    def: 0,
    ...b,
  };
  const plain = !Number(t.token),
    name = plain
      ? ""
      : t.token_name || findToken(t.token)?.name || `Token ${t.token}`;
  const label = (key, v) =>
    (game.relicBlocks.do
      .find((x) => x.key === "token")
      .params[key].options.find((o) => o[1] === v) || [v])[0];
  const props = [
      t.race !== "own" ? t.race : plain ? "Beast" : "",
      t.attr !== "own" ? t.attr : plain ? "EARTH" : "",
      t.level ? `Level ${t.level}` : plain ? "Level 1" : "",
    ].filter(Boolean),
    dynamic = [];
  for (const stat of ["atk", "def"]) {
    const W = stat.toUpperCase(),
      from = t[stat + "_from"],
      mult = label(stat + "_mult", t[stat + "_mult"]);
    if (from === "number")
      props.push(`${W} ${Number(t[stat]).toLocaleString("en-US")}`);
    else if (from === "own") {
      if (plain) props.push(`${W} 0`);
    } else if (from === "atk") dynamic.push(`DEF ${mult} its ATK`);
    else dynamic.push(`${W} ${mult} ${label(stat + "_from", from)}`);
  }
  const n = Number(t.n) || 1;
  return `Special Summon ${plain ? `${n} Token${n === 1 ? "" : "s"}` : `${n} "${name}"`}${props.length ? ` (${props.join("/")})` : ""} in ${t.position === "attack" ? "Attack" : "Defense"} Position${dynamic.length ? " with " + dynamic.join(" and ") : ""}`;
}
export function relicText(effects) {
  const whoseWord = { you: "your", opponent: "your opponent's", each: "each" },
    textsOf = (part) =>
      Object.fromEntries(
        game.relicBlocks[part].map((block) => [block.key, block.text]),
      );
  const named = (text, b) => {
    if (!b.k?.startsWith("named_from_")) return text;
    const to =
      b.to ||
      game.relicBlocks.do.find((x) => x.key === b.k)?.params.to
        ?.options?.[0]?.[1] ||
      "hand";
    const [verb, dest] = TO_WORDS[to];
    return text
      .replace("{move}", verb)
      .replace(
        "{dest}",
        b.k === "named_from_extra" && to === "summon"
          ? ", ignoring its Summoning conditions"
          : dest,
      );
  };
  // One block in words: with the settings the older blocks gained, then its usual text.
  const fill = (text, block, always) =>
    relicPartWords(
      phaseWords(sideWords(text, block), block),
      block,
      game.relicBlocks,
      (words, plain) => fillPlain(words, plain, always),
    );
  // Fills one block's text template ({card}, {from}, {whose}, {n}...) with the block's settings.
  const fillPlain = (text, block, always) =>
    block.k === "token"
      ? relicTokenText(block)
      : named(text, block)
          .replace("{card}", `"${block.card || ""}"`)
          .replace(
            "{from_field}",
            (FROM_FIELD.find(
              (entry) => entry[0] === (block.from_field || "hand_field"),
            ) || FROM_FIELD[0])[1],
          )
          .replace(
            "{from}",
            (FROM.find((entry) => entry[0] === (block.from || "hand")) ||
              FROM[0])[1],
          )
          .replace("{whose}", whoseWord[block.whose || "you"])
          .replace(
            "{side} draws",
            (block.side || "you") === "you"
              ? "you draw"
              : "your opponent draws",
          )
          .replace(
            "{side}",
            (block.side || "you") === "you" ? "your" : "your opponent's",
          )
          .replace(
            "{monster} monsters",
            !block.monster || block.monster === "any"
              ? "monsters"
              : `${monsterWord(block.monster)} monsters`,
          )
          .replace(
            " {monster} monster",
            !block.monster || block.monster === "any"
              ? " monster"
              : ` ${monsterWord(block.monster)} monster`,
          )
          .replace(
            always === false ? "Normal Summon each turn" : /$^/,
            "Normal Summon this turn",
          )
          .replace("{duration}", "")
          .replace("{n}", Number(block.n ?? 0).toLocaleString("en-US"))
          .replace("{s}", block.n === 1 ? "" : "s")
          .replace(block.n === 1 ? /\b1 (additional )?coins/ : /$^/, "1 $1coin")
          // Menus of words ({mult}, {count}, {dest}, {foe}: mod_relic_blocks.PARAM_CHOICES), the first one by default.
          .replace(
            /\{(mult|count|dest|foe|moved_to|moved_from)\}/g,
            (all, key) => {
              const o =
                [...game.relicBlocks.do, ...game.relicBlocks.when].find(
                  (x) => x.key === block.k,
                )?.params?.[key]?.options || [];
              return (o.find((x) => x[1] === block[key]) || o[0] || [key])[0];
            },
          )
          .replace(
            CARD_KINDS.includes(block.monster)
              ? new RegExp(`(an? )?${monsterWord(block.monster)} monster`, "g")
              : /$^/,
            (all, a) =>
              (a
                ? /^[AEIOU]/.test(monsterWord(block.monster))
                  ? "an "
                  : "a "
                : "") + `${monsterWord(block.monster)} Monster`,
          );
  const whenTexts = textsOf("when"),
    ifTexts = textsOf("if"),
    doTexts = textsOf("do");
  return (effects || [])
    .map((effect) => {
      // "Once per turn: You can send 3 ... to the GY; Special Summon 1 ..." (mod_relic_blocks._procedure_text).
      if (PROCEDURES.includes(effect.when?.k)) {
        const ifs = effect.if || [],
          limit = ifs.some((block) => block.k === "once_per_turn")
            ? "Once per turn"
            : ifs.some((block) => block.k === "once_per_duel")
              ? "Once per duel"
              : "";
        // Blocks named cost_* in `if` are the procedure's costs, written apart from its conditions.
        const conds = ifs
            .filter(
              (block) =>
                !isCost(block) &&
                ![
                  "once_per_turn",
                  "once_per_duel",
                  "chance",
                  "you_choose",
                ].includes(block.k),
            )
            .map((block) =>
              block.k.startsWith("c:")
                ? cardBlockText(block, "if")
                : fill(ifTexts[block.k] || block.k, block),
            ),
          costs = ifs
            .filter(isCost)
            .map((block) => fill(ifTexts[block.k] || block.k, block));
        const summon = fill(whenTexts[effect.when.k], effect.when).replace(
            /^You can /,
            "",
          ),
          head = [
            limit,
            conds.length ? (limit ? "if " : "If ") + conds.join(" and ") : "",
          ]
            .filter(Boolean)
            .join(", ");
        let sentence =
          (head ? head + ": " : "") +
          "You can " +
          (costs.length ? costs.join(" and ") + "; " + summon : summon) +
          ".";
        for (const block of effect.do || []) {
          const action = block.k.startsWith("c:")
            ? cardBlockText(block, "do")
            : fill(doTexts[block.k] || block.k, block);
          sentence +=
            " " +
            (block.k.startsWith("it_")
              ? action.charAt(0).toUpperCase() + action.slice(1)
              : "Then, " + action) +
            ".";
        }
        return sentence;
      }
      const card = (b, part, dict) =>
        b.k.startsWith("c:")
          ? cardBlockText(b, part)
          : fill(dict[b.k] || b.k, b, always);
      const rolls = game.relicBlocks.rolls || [];
      const always = !effect.when || effect.when.k === "always",
        limits = (effect.if || []).filter((block) =>
          ["once_per_turn", "once_per_duel", "chance"].includes(block.k),
        ),
        conds = (effect.if || [])
          .filter(
            (block) =>
              !limits.includes(block) &&
              !isCost(block) &&
              block.k !== "you_choose" &&
              !rolls.includes(block.k),
          )
          .map((block) => card(block, "if", ifTexts));
      // An extra Normal Summon after a "when" block lasts that turn (mod_relic_blocks.MOMENT_TOO).
      const acts = (effect.do || []).map((block) => card(block, "do", doTexts));
      let body = joinRelicWords(effect.do || [], acts);
      // A coin toss or a die roll comes before the actions ("toss a coin, and if it is heads, draw 1 card").
      for (const b of effect.if || []) {
        if (b.k === "coin_heads") body = coinWords(b) + body;
        else if (b.k === "dice_at_least")
          body =
            `roll a six-sided die, and if the result is ${b.n} or higher, ` +
            body;
      }
      const costs = (effect.if || [])
        .filter(isCost)
        .map((block) => card(block, "if", ifTexts));
      if (costs.length) body = costs.join(" and ") + "; " + body;
      if ((effect.if || []).some((b) => b.k === "you_choose"))
        body = "you can " + body;
      // Lasting effects are separate statements ("Shop prices are 10% lower. Shops offer 1 additional relic").
      let sentence = always
        ? conds.length
          ? "While " + conds.join(" and ") + ", " + acts.join(", and ")
          : acts
              .map((action) => action.charAt(0).toUpperCase() + action.slice(1))
              .join(". ")
        : `${card(effect.when, "when", whenTexts)}: ${conds.length ? "if " + conds.join(" and ") + ", " : ""}${body}`;
      if (limits.length)
        sentence += ` (${limits.map((block) => timesWords(block, fill(ifTexts[block.k], block))).join(", ")})`;
      return sentence + ".";
    })
    .join(" ");
}
