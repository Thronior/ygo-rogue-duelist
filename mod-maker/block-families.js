// Merged effect blocks (user, Dec 30: "all the effects are still creatable but with fewer total blocks"). The game knows
// about 2,000 effect blocks and many differ only in a target, an amount or a zone. The editor lists one block per family
// (data/block-families.json: "Destroy", "Draw cards"...), with menus on top that choose which of them it is. A choice puts
// that block in its place, so a mod saves the same blocks as before: old mods open unchanged and the game needs nothing.
// Used by blocks-editor.js.

import { isModBlock } from "./mod-block-text.js";

const GROUP_MENU = "FAMILY_GROUP";
const CHOICE_MENU = "FAMILY_CHOICE";
const MENU_INPUT = "FAMILY";
// A choice longer than this is cut at a word end, with "…".
const MAX_CHOICE_TEXT = 90;
// A menu's box cuts a choice longer than this (Blockly's own limit).
const MAX_BOX_TEXT = 50;
// What an empty box of an older block asks for.
const EMPTY_HINTS = {
  P_filter: "which cards",
  P_payoff: "gain LP, draw or deal damage",
  P_setcode: "any",
  CARDS: "card name",
};
// A search shows this many blocks of one family; the family's menu has the others.
const FOUND_PER_FAMILY = 3;
const SECTIONS = {
  use: "What the effect does",
  always:
    'Always on, or a rule of the card (set the Effect to "always on" or "a rule")',
  when: "When it happens",
  if: "What must be true",
};
// How a setting reads in a choice, where the block has its own field for it.
const SETTING_WORDS = {
  n: "N",
  d: "N",
  l: "N",
  nth: "Nth",
  filter: "chosen cards",
  names: "named cards",
  names_or: "a named card",
  name: "a named card",
  a_noun: "a chosen card",
  noun: "chosen card",
  nouns: "chosen cards",
  s: "s",
  duration: "",
  duration_text: "",
  position: "",
  verb: "destroy, banish or return",
  stat: "ATK/DEF",
  stats: "ATK/DEF",
  effect: "it gains or loses ATK/DEF",
  change_verb: "gain or lose",
  attr_change_verb: "gain or lose",
  attr: "(Attribute)",
  race: "(Type)",
  races_or: "(Type)",
  monster: "chosen",
  mon_race: "Type",
  mon_attr: "Attribute",
  card: "chosen card",
  side: "a player's",
  whose: "a player's",
  summon_side: "a player",
  methods: "Normal, Flip or Special",
  summoned_ref: "the Summoned monster",
  payoff: "gain LP, draw or deal damage",
  payoff_text: "gain LP, draw or deal damage",
  kind: "Spell, Trap or monster",
  card_type_name: "Spell or Trap",
  type_activated: "A card or effect is activated",
  dup_name: "Spell, Trap or monster",
  deck_owner: "a player's",
  deck_dest: "to the Deck",
  how: "Normal, Flip or Special",
  what: "card",
  board: "a named card",
  zone: "chosen zone",
  from: "a chosen place",
  field: "field",
  moved_to: "moved",
  moved_from: "from one place to another",
  mult: "based on",
  count: "card you count",
  indes: "battle or card effects",
  dest: "",
  move: "move",
  extreme: "highest or lowest",
  names_two: "named cards",
};

export const settingInWords = (setting) =>
  SETTING_WORDS[setting] ?? setting.replace(/_/g, " ");

// "category key" -> {family, group}; and the blocks each open editor offers (workspace -> category -> keys).
let places = new Map(),
  families = {},
  rowOf = () => null;
const offered = new WeakMap();
// Open editors that show small blocks (block-style.js): no menus.
const withoutMenus = new WeakSet();

const placeId = (category, key) => `${category} ${key}`;
// data: block-families.json; findRow(category, key): the block's row in game-data.json.
export function setFamilies(data, findRow) {
  families = data?.families || {};
  rowOf = findRow;
  places = new Map();
  for (const [category, list] of Object.entries(families))
    for (const family of list)
      for (const [group, keys] of Object.entries(family.menus))
        for (const key of keys)
          places.set(placeId(category, key), { family, group });
}
export const familyOf = (category, key) =>
  places.get(placeId(category, key))?.family || null;
// "ygo_relic_do__draw" -> ["relic_do", "draw"].
const partsOf = (type) => /^ygo_(.+?)__(.+)$/.exec(type)?.slice(1) || [];

// A block's text with its settings in words.
const inWords = (text) =>
  text
    .replace(/\{(\w+)\}/g, (all, setting) => settingInWords(setting))
    .replace(/\b(1|a|each|that) chosen cards\b/g, "$1 chosen card")
    .replace(/\bchosen cards? (monsters?)\b/g, "chosen $1")
    .replace(/^target chosen cards;(?=.*\bits?\b)/, "target a chosen card;")
    .replace(/^(?:it|they) (?=cannot|must|can)/, "the target ")
    .replace(/\s+/g, " ")
    .trim();
// What a choice is called: its own name, or the block's text.
export function choiceText(category, key) {
  const family = familyOf(category, key),
    row = rowOf(category, key);
  if (family.names?.[key]) return family.names[key];
  let text = inWords(
    isModBlock(key)
      ? row.label
      : [row.tclause, row.text || row.label].filter(Boolean).join("; "),
  );
  if (text.length > MAX_CHOICE_TEXT)
    text = text.slice(0, MAX_CHOICE_TEXT).replace(/\s+\S*$/, "") + "…";
  if (row.forced) text += " (must be used)";
  if (family.like?.[key]) text += ` (as on ${family.like[key]})`;
  return text;
}
// Everything a search can find a merged block by.
export function familyWords(category, key) {
  const place = places.get(placeId(category, key));
  return place ? `${place.family.label} ${place.group}` : "";
}

// The blocks an open editor offers, by category: its menus list only these. (A Spell Card has no monster's blocks.)
export function offerBlocks(workspace, category, keys) {
  if (!offered.has(workspace)) offered.set(workspace, {});
  offered.get(workspace)[category] = new Set(keys);
}
// The editor a block is in; a block of the toolbox's list is in a workspace of its own.
const homeOf = (block) => block.workspace.targetWorkspace || block.workspace;
export function useMenus(workspace, on) {
  if (on) withoutMenus.delete(workspace);
  else withoutMenus.add(workspace);
}
function isOffered(block, category, key) {
  const keys = offered.get(homeOf(block))?.[category];
  return !keys || keys.has(key);
}

// The list of a category: one entry per family, under section titles. rows: the blocks that fit (and match the search);
// entryOf(row): a block's toolbox entry. searching: rows come best match first, and stay in that order.
// small: the search of small blocks shows all of them.
export function familyEntries(
  category,
  rows,
  entryOf,
  { searching = false, small = false } = {},
) {
  if (searching)
    return (small ? rows : foundEntries(category, rows)).map(entryOf);
  const byKey = new Map(rows.map((row) => [row.key, row])),
    out = [];
  let section = "";
  for (const family of families[category] || []) {
    const keys = Object.values(family.menus)
      .flat()
      .filter((key) => byKey.has(key));
    if (!keys.length) continue;
    if (family.section && family.section !== section)
      out.push({ kind: "label", text: SECTIONS[family.section] });
    section = family.section;
    // Without its usual first block (a relic cannot use it), the family shows one with settings to change.
    const start = keys.includes(family.start)
      ? family.start
      : keys.find((key) => byKey.get(key).text?.includes("{")) || keys[0];
    out.push(entryOf(byKey.get(start)));
  }
  const single = rows.filter((row) => !familyOf(category, row.key));
  return [...out, ...single.map(entryOf)];
}

// The blocks of a category as small ones: [{id, label, groups: [{name, rows}]}], a part per family. Left to the menus
// and the search: families of ready-made effects, each copying one real card.
export function smallParts(category, rows) {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const parts = (families[category] || [])
    .filter((family) => !family.ready)
    .map(({ id, label, menus }) => ({
      id,
      label,
      groups: Object.entries(menus)
        .map(([name, keys]) => ({
          name,
          rows: keys.flatMap((key) => byKey.get(key) || []),
        }))
        .filter((group) => group.rows.length),
    }))
    .filter((part) => part.groups.length);
  const single = rows.filter((row) => !familyOf(category, row.key));
  if (parts.length && single.length)
    parts.unshift({
      id: "alone",
      label: "Basics",
      groups: [{ name: "", rows: single }],
    });
  return parts;
}

// The best few blocks of each family.
function foundEntries(category, rows) {
  const shown = new Map();
  return rows.filter((row) => {
    const family = familyOf(category, row.key);
    if (!family) return true;
    shown.set(family, (shown.get(family) || 0) + 1);
    return shown.get(family) <= FOUND_PER_FAMILY;
  });
}

// Adds the menus to every block of a family, once the block types are registered. entryFor(category, key): the block's
// toolbox entry, with its usual settings.
export function addFamilyMenus(blockly, entryFor) {
  for (const [type, definition] of Object.entries(blockly.Blocks)) {
    const [category, key] = partsOf(type),
      place = category && places.get(placeId(category, key));
    if (!place) continue;
    const init = definition.init;
    definition.init = function () {
      init.call(this);
      addEmptyHints(this);
      if (withoutMenus.has(homeOf(this))) {
        addTarget(this, rowOf(category, key));
        return;
      }
      addMenus(blockly, this, { category, key, ...place }, entryFor);
    };
  }
}
// An older block says only what happens to its target ("destroy it"): without the menu, a line above names the target.
function addTarget(block, { key, tclause }) {
  if (!tclause || isModBlock(key)) return;
  const line = block.inputList.length;
  block.appendDummyInput().appendField(inWords(tclause) + ";");
  block.moveNumberedInputBefore(line, 0);
}
// The menu names the block already: its own first line loses the name, and goes when nothing else is on it.
function dropRepeatedName(block, name) {
  const [line] = block.inputList,
    [label] = line.fieldRow,
    text = label?.getText() || "";
  if (!text.startsWith(name)) return;
  const rest = text.slice(name.length).replace(/^[\s·]+/, "");
  if (rest || line.fieldRow.length > 1) label.setValue(rest);
  else line.setVisible(false);
}
// The same for an older block whose text has nothing to set.
function dropRepeatedText(block, name) {
  const fixed = [];
  for (const input of block.inputList) {
    if (input.fieldRow.some((field) => field.name)) break;
    fixed.push(input);
  }
  const text = fixed
    .flatMap((input) => input.fieldRow.map((field) => field.getText()))
    .join(" ");
  if (text && name.includes(text))
    for (const input of fixed) input.setVisible(false);
}
function addEmptyHints(block) {
  for (const [name, hint] of Object.entries(EMPTY_HINTS)) {
    const field = block.getField(name);
    if (!field) continue;
    const usual = field.getText_.bind(field);
    field.getText_ = () => usual() ?? (field.getValue() || hint);
  }
}
function addMenus(blockly, block, { category, key, family, group }, entryFor) {
  const keysOf = (name) =>
    family.menus[name].filter(
      (each) => each === key || isOffered(block, category, each),
    );
  const groups = () =>
    Object.keys(family.menus)
      .filter((name) => keysOf(name).length)
      .map((name) => [name || family.label, name]);
  const choices = () =>
    keysOf(group).map((each) => [choiceText(category, each), each]);
  // The menu itself never changes: the block of the picked choice takes this block's place.
  const pick = (keyOf) => (value) => {
    const picked = keyOf(value);
    if (picked === key) return value;
    if (!block.isInFlyout)
      setTimeout(() => replaceBlock(blockly, block, picked, entryFor));
    return null;
  };
  const chosen = choiceText(category, key);
  if (chosen.length <= MAX_BOX_TEXT) {
    if (isModBlock(key)) dropRepeatedName(block, chosen);
    else dropRepeatedText(block, chosen);
  }
  const row = block
    .appendEndRowInput(MENU_INPUT)
    .appendField(`${family.label}:`);
  const menu = (options, value, name, keyOf) => {
    const field = new blockly.FieldDropdown(options);
    row.appendField(field, name);
    field.setValue(value);
    // The block's type says what the menu shows: nothing to save, so a saved block opens in either style.
    field.isSerializable = () => false;
    field.setValidator(pick(keyOf));
  };
  if (Object.keys(family.menus).length > 1)
    menu(groups, group, GROUP_MENU, (name) =>
      name === group ? key : keysOf(name)[0],
    );
  menu(choices, key, CHOICE_MENU, (each) => each);
  block.moveNumberedInputBefore(block.inputList.length - 1, 0);
}

// Settings the player changed on the old block that the new one has too; the rest start as in the toolbox.
function keptFields(block, before, after) {
  const kept = {};
  for (const input of block.inputList)
    for (const { name } of input.fieldRow) {
      if (!name || [GROUP_MENU, CHOICE_MENU, "MORE"].includes(name)) continue;
      const value = block.getFieldValue(name);
      if (!after.getField(name) || value === before.getFieldValue(name))
        continue;
      const field = after.getField(name),
        options = field.getOptions?.(false).map((option) => option[1]);
      if (!options || options.includes(value)) kept[name] = value;
    }
  return kept;
}
// Puts another block of the family where this one is, in one undo step.
export function replaceBlock(blockly, block, key, entryFor) {
  if (block.isDisposed()) return null;
  const workspace = block.workspace,
    [category, oldKey] = partsOf(block.type),
    scratch = new blockly.Workspace();
  const make = (each, home) => {
    const { type, fields, inputs } = entryFor(category, each);
    return blockly.serialization.blocks.append({ type, fields, inputs }, home, {
      recordUndo: home === workspace,
    });
  };
  const kept = keptFields(block, make(oldKey, scratch), make(key, scratch));
  scratch.dispose();
  blockly.Events.setGroup(true);
  try {
    const above = block.previousConnection?.targetConnection,
      below = block.getNextBlock(),
      place = block.getRelativeToSurfaceXY(),
      made = make(key, workspace);
    for (const [name, value] of Object.entries(kept))
      made.setFieldValue(value, name);
    if (below) {
      below.unplug();
      made.nextConnection?.connect(below.previousConnection);
    }
    block.dispose(false);
    if (above) above.connect(made.previousConnection);
    else made.moveBy(place.x, place.y);
    return made;
  } finally {
    blockly.Events.setGroup(false);
  }
}
