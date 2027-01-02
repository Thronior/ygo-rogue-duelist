// The block editor's side of the newer effect blocks (game-data.json "modBlocks"): the "which cards" field with its
// window, the fields of a block's settings, the slots that hold other blocks, and the "effect to choose" and "and if you
// do" blocks. blocks-editor.js builds and reads the workspace with these; mod-block-text.js knows the blocks themselves.
import { el, form } from "./form.js";
import { ask } from "./ui.js";
import { archetypeName, readArchetype } from "./archetypes.js";
import {
  editorSpec,
  isModBlock,
  modBlocks,
  noun,
  selectorNames,
  whereWords,
} from "./mod-block-text.js";

const FILTER_FIELD = "field_which_cards";
const LEGACY_MENU_FIELD = "field_legacy_menu";
const HELD = ["acts", "conds", "costs"];
const BRANCH_LISTS = [...HELD, "limits"];
const BRANCH_LABELS = {
  conds: "only if",
  costs: "costs",
  acts: "do",
  limits: "limits",
};
const HOLDER_COLOUR = 160;
const LINK_COLOUR = 120;
// The limits one effect of an "or" block can have (mod-blocks.lua branch_limit).
const BRANCH_LIMITS = ["opt", "hopt", "once_duel"];
export const LINK_TYPE = "ygo_link";
export const BRANCH_TYPE = "ygo_branch";
const blockly = () => globalThis.Blockly;
const parseObject = (text) => {
  try {
    return JSON.parse(text || "{}") || {};
  } catch {
    return {};
  }
};

// ---- the "which cards" field: a filter (Type, Level, ATK...) kept as JSON, shown in words, set in a window
let raceNames = [],
  attributeNames = [],
  cardBox = { read: () => ({ codes: [], names: [] }), text: () => "" };

// What to type in a box of the window that names cards or an archetype.
const NAME_HINTS = {
  cards: "Card names or IDs, separated by commas.",
  card: "One card, by its name or ID.",
  archetype: "By its name, the game's or this mod's.",
};
// One row of the window for a filter setting.
function filterRow(key, setting) {
  const row = { key, label: setting.label };
  if (setting.type === "number")
    return { ...row, type: "number", min: setting.min, max: setting.max };
  if (setting.type === "flag") return { ...row, type: "bool" };
  const hint = NAME_HINTS[setting.type];
  if (hint) return { ...row, type: "text", hint };
  const options =
    { race: raceNames, attr: attributeNames }[setting.type] ||
    setting.options
      .filter(([value]) => value !== "")
      .map(([value, label]) => [value, label]);
  return { ...row, type: "select", options };
}
// The window's settings under their headings; a setting of mod-blocks.json that no heading names comes last.
const FILTER_SECTIONS = [
  ["What it is", ["kind", "frame", "stype", "non_effect", "not_token"]],
  ["Name", ["names", "setcode", "mentions"]],
  ["Type and Attribute", ["race", "attr"]],
  ["Level", ["level_eq", "level_min", "level_max"]],
  [
    "ATK and DEF",
    ["atk_eq", "atk_min", "atk_max", "def_eq", "def_min", "def_max"],
  ],
  [
    "On the field",
    ["pos", "faceup", "facedown", "tribute_summoned", "special"],
  ],
];
function filterRows(skip) {
  const settings = modBlocks().selector;
  const named = new Set(FILTER_SECTIONS.flatMap(([, keys]) => keys));
  const rest = Object.keys(settings).filter((key) => !named.has(key));
  return [...FILTER_SECTIONS, ["More", rest]].flatMap(([label, keys]) => {
    const rows = keys
      .filter((key) => settings[key] && !skip.includes(key))
      .map((key) => filterRow(key, settings[key]));
    return rows.length ? [{ type: "section", label }, ...rows] : [];
  });
}
// One card typed by its name or ID, as {code, name}.
function readOneCard(text, label) {
  const { codes, names } = cardBox.read(text, label);
  if (codes.length !== 1)
    throw Error(`"${label}" takes one card, not ${codes.length}.`);
  return { code: codes[0], name: names[0] };
}
// The filter as the window edits it (an archetype and cards by name), and back.
const toForm = (filter) => {
  const { names, codes, setcode, setname, mentions, mentions_name, ...rest } =
    filter;
  if (names?.length) rest.names = cardBox.text(codes, names);
  if (setcode) rest.setcode = setname || archetypeName(setcode) || setcode;
  if (mentions)
    rest.mentions = cardBox.text(
      [mentions],
      [mentions_name || String(mentions)],
    );
  return rest;
};
function fromForm(typed) {
  const { names, setcode, mentions, ...filter } = typed;
  if (String(names || "").trim())
    Object.assign(filter, cardBox.read(names, "cards"));
  if (setcode) {
    filter.setcode = readArchetype(setcode);
    filter.setname = archetypeName(filter.setcode);
  }
  if (String(mentions || "").trim()) {
    const card = readOneCard(mentions, modBlocks().selector.mentions.label);
    filter.mentions = card.code;
    filter.mentions_name = card.name;
  }
  return filter;
}
// Asks for a filter; null when the window is closed without saving. A wrong name opens it again with the reason.
async function askFilter(filter, skip) {
  const typed = toForm(filter),
    rows = filterRows(skip);
  for (let problem = ""; ;) {
    const answer = await ask({
      title: "Which cards",
      text: [
        "Leave a box empty when it does not matter.",
        problem ? el("p", { class: "hint warn", text: problem }) : null,
        form(rows, typed),
      ],
      buttons: [
        { label: "Clear", value: "clear" },
        { label: "Save", value: "save", kind: "primary" },
      ],
    });
    if (!answer) return null;
    if (answer === "clear") return {};
    try {
      return fromForm(typed);
    } catch (error) {
      problem = error.message;
    }
  }
}

// Registers the field with Blockly. box: how card names are read and written ({read, text}); races, attributes: names.
export function registerFilterField({ box, races, attributes }) {
  cardBox = box;
  raceNames = races;
  attributeNames = attributes;
  const { Field } = blockly();
  class CardFilterField extends Field {
    SERIALIZABLE = true;
    CURSOR = "pointer";
    constructor(value, monster, skip, empty) {
      super(Field.SKIP_SETUP);
      this.monster = monster;
      this.skip = skip;
      this.empty = empty;
      this.setValue(value || "");
    }
    static fromJson(options) {
      return new this("", options.monster, options.skip || [], options.empty);
    }
    getText_() {
      const filter = parseObject(this.getValue());
      if (!Object.keys(filter).length)
        return this.empty || (this.monster ? "any monster" : "any card");
      return noun({ ...(this.monster ? { kind: "monster" } : {}), ...filter });
    }
    async showEditor_() {
      const picked = await askFilter(parseObject(this.getValue()), this.skip);
      if (!picked) return;
      this.setValue(Object.keys(picked).length ? JSON.stringify(picked) : "");
      updateFilterText(this.getSourceBlock());
    }
  }
  blockly().fieldRegistry.register(FILTER_FIELD, CardFilterField);
  registerLegacyMenu();
}
// An older block says which cards in its own "filter" box: a new pick in the window writes the box again.
function updateFilterText(block) {
  const box = block?.getField("P_filter");
  if (!box) return;
  const item = filterOf(block);
  for (const field of block.getFields()) {
    const raw = field.getValue();
    if (field.name?.startsWith("P_") && raw !== "" && raw !== "FALSE")
      item[field.name.slice("P_".length)] = raw === "TRUE" ? true : raw;
  }
  box.setValue(filterText(block.type.split("__")[1], item));
}
const filterOf = (block) => parseObject(block.getFieldValue("SEL"));

// The words of an older block's "filter" setting: with a count and a place where its text does not say them itself.
let textOf = () => "";
export function setBlockTexts(find) {
  textOf = find;
}
function filterText(key, item) {
  const text = textOf(key),
    amount = Number(item.n) || 1,
    many = /\ball (other )?\{filter\}/.test(text) || amount > 1,
    words = noun(item, many);
  const place =
    item.zone && !/\{(zone|side)\}/.test(text) ? " " + whereWords(item) : "";
  const counted = /\btarget \{filter\}/.test(text) ? `${amount} ` : "";
  return counted + words + place;
}

// ---- fields of settings
const EMPTY_OPTION = ["—", ""];
const named = (names) => [EMPTY_OPTION, ...names.map((name) => [name, name])];
const filterField = (name, monster, skip = [], empty = undefined) => ({
  type: FILTER_FIELD,
  name,
  monster,
  skip,
  empty,
});
// A menu with choices only older mods have ("legacy" in mod-blocks.json): a block that has one keeps and shows it, and
// no other block offers it.
function registerLegacyMenu() {
  const { FieldDropdown, fieldRegistry } = blockly();
  class LegacyMenuField extends FieldDropdown {
    constructor(options, legacy) {
      super(function () {
        const own = this.getValue?.();
        return options.filter(
          ([, value]) => value === own || !legacy.includes(value),
        );
      });
      this.legacy = legacy;
    }
    static fromJson({ options, legacy }) {
      return new LegacyMenuField(options, legacy);
    }
    getOptions() {
      return super.getOptions(false);
    }
    doClassValidation_(value) {
      return this.legacy?.includes(value)
        ? value
        : super.doClassValidation_(value);
    }
  }
  fieldRegistry.register(LEGACY_MENU_FIELD, LegacyMenuField);
}
// The Blockly field of one setting. optional: a setting an older block gained, which can stay empty.
function settingField(name, setting, optional) {
  const field = { name: "P_" + name };
  if (setting.type === "filter")
    return filterField("F_" + name, Boolean(setting.monster));
  if (setting.type === "number")
    return optional
      ? { ...field, type: "field_input", text: "" }
      : {
          ...field,
          type: "field_number",
          value: setting.default ?? setting.min,
          min: setting.min,
          max: setting.max,
        };
  if (setting.type === "flag")
    return { ...field, type: "field_checkbox", checked: false };
  if (setting.type === "race")
    return { ...field, type: "field_dropdown", options: named(raceNames) };
  if (setting.type === "attr")
    return { ...field, type: "field_dropdown", options: named(attributeNames) };
  if (setting.type === "card")
    return { ...field, type: "field_input", text: "", spellcheck: false };
  const options = setting.options.map(([value, label]) => [
    label || "—",
    String(value),
  ]);
  const hasEmpty = options.some(([, value]) => value === "");
  if (optional && !hasEmpty) options.unshift(EMPTY_OPTION);
  // a menu starts on its first option: a new block's default goes there
  if (!optional)
    options.sort(
      ([, a], [, b]) =>
        (b === String(setting.default)) - (a === String(setting.default)),
    );
  return setting.legacy
    ? { ...field, type: LEGACY_MENU_FIELD, options, legacy: setting.legacy }
    : { ...field, type: "field_dropdown", options };
}
const isHolder = (setting) =>
  HELD.includes(setting.type) || setting.type === "branches";

// The settings of a block stand in rows by what they are about: which cards, whose and where, what happens, how long.
const PLACE_SETTINGS = ["side", "zone", "from", "to", "who", "whose", "dest"];
const CARD_SETTINGS = [
  "filter",
  "setcode",
  "kind",
  "frame",
  "race",
  "attr",
  "up_to",
];
const COUNT_LABELS = ["how many", "number"];
const TIME_SETTINGS = ["duration", "until"];
const ROWS = ["cards", "place", "change", "time"];
// This many settings still fit beside the block's name.
const SETTINGS_BESIDE_NAME = 2;
function rowOfSetting({ label, field }, aboutCards) {
  if (field.type === FILTER_FIELD || field.name === "CARDS") return "cards";
  const name = field.name.slice("P_".length);
  if (
    CARD_SETTINGS.includes(name) ||
    (aboutCards && COUNT_LABELS.includes(label))
  )
    return "cards";
  if (PLACE_SETTINGS.includes(name)) return "place";
  return TIME_SETTINGS.includes(name) ? "time" : "change";
}
const placeOrder = ({ name }) =>
  PLACE_SETTINGS.indexOf(name.slice("P_".length));
// Adds [{label, field}] to a block definition that has its first line (message0, args0), and returns the definition.
export function addSettingRows(def, settings) {
  const beside = settings.length <= SETTINGS_BESIDE_NAME;
  const aboutCards = settings.some(({ field }) => field.type === FILTER_FIELD);
  if (beside) {
    for (const { label, field } of settings) {
      def.args0.push(field);
      def.message0 += ` · ${label} %${def.args0.length}`;
    }
    return def;
  }
  let line = 0;
  for (const row of ROWS) {
    const fields = settings.filter(
      (setting) => rowOfSetting(setting, aboutCards) === row,
    );
    if (!fields.length) continue;
    if (row === "place")
      fields.sort((a, b) => placeOrder(a.field) - placeOrder(b.field));
    line += 1;
    def["message" + line] = fields
      .map(({ label }, i) => `${label} %${i + 1}`)
      .join(" · ");
    def["args" + line] = fields.map(({ field }) => field);
  }
  return def;
}

// A new block of game-data.json "blocks" as a Blockly definition: its label, its settings, then its slots.
export function modBlockDef(category, row, type, colour) {
  const spec = editorSpec(row.key),
    settings = [];
  const add = (label, field) => settings.push({ label, field });
  if (spec.sel) add("cards", filterField("SEL", spec.sel === "monster"));
  for (const [name, setting] of Object.entries(spec.params))
    if (!isHolder(setting))
      add(setting.label, settingField(name, setting, false));
  const def = {
    type,
    message0: row.label.replace(/%/g, "%%"),
    args0: [],
    previousStatement: "ygo_" + category,
    nextStatement: "ygo_" + category,
    colour,
    tooltip: `${row.label}. The text under the workspace shows how the card reads.`,
  };
  addSettingRows(def, settings);
  let line = ROWS.filter((_, i) => def["message" + (i + 1)]).length;
  for (const [name, setting] of Object.entries(spec.params).filter(
    ([, setting]) => isHolder(setting),
  )) {
    line += 1;
    def["message" + line] = `${setting.label} %1`;
    def["args" + line] = [
      {
        type: "input_statement",
        name: "H_" + name,
        check:
          setting.type === "branches" ? BRANCH_TYPE : "ygo_" + setting.type,
      },
    ];
  }
  return def;
}
// What an older card block gained, as [{label, field}]: its new settings, and the "which cards" window beside its filter.
export function gainedFields(row, shown) {
  if (isModBlock(row.key)) return [];
  const spec = editorSpec(row.key),
    out = [];
  const filters = spec?.sel || "setcode" in (row.params || {});
  if (filters) {
    const skip = [...shown, "names", "codes", ...(spec ? [] : ["setcode"])];
    out.push({
      label: spec ? "which cards" : "more about the cards",
      field: filterField(
        "SEL",
        spec?.sel === "monster",
        spec ? shown : skip,
        "…",
      ),
    });
  }
  for (const [name, setting] of Object.entries(spec?.params || {}))
    if (!shown.includes(name))
      out.push({
        label: setting.label,
        field: settingField(name, setting, true),
      });
  return out;
}
// What a relic block gained (relicBlocks.settings), and a filter beside its one-choice monster menu.
export function gainedRelicFields(part, block, settings) {
  const gained = settings?.[part]?.[block.key] || {},
    shown = Object.keys(block.params || {});
  const out = Object.entries(gained)
    .filter(([name]) => !shown.includes(name))
    .map(([name, setting]) => ({
      label: setting.label,
      field: settingField(name, setting, true),
    }));
  if (block.params?.monster?.kind === "monster")
    out.push({
      label: "or",
      field: filterField("F_monster", true, [], "more choices…"),
    });
  return out;
}

// ---- the blocks that only belong inside others
export const holderDefs = () => [
  {
    type: BRANCH_TYPE,
    message0: "An effect to choose",
    ...Object.fromEntries(
      BRANCH_LISTS.flatMap((category, i) => [
        ["message" + (i + 1), `${BRANCH_LABELS[category]} %1`],
        [
          "args" + (i + 1),
          [
            {
              type: "input_statement",
              name: category,
              check: "ygo_" + category,
            },
          ],
        ],
      ]),
    ),
    previousStatement: BRANCH_TYPE,
    nextStatement: BRANCH_TYPE,
    colour: HOLDER_COLOUR,
    tooltip:
      'One of the effects of "Choose 1 of these effects". Its conditions and costs count for this effect only, and "once per turn" too. It needs at least one action.',
  },
  {
    type: LINK_TYPE,
    message0: "and if you do:",
    previousStatement: ["relic_do", "ygo_acts"],
    nextStatement: ["relic_do", "ygo_acts"],
    colour: LINK_COLOUR,
    tooltip:
      'Put it between two actions: the next one happens only if the one above did something ("..., and if you do, ..."). Without it, the actions are joined by "then".',
  },
];

// ---- effect JSON <-> fields and slots
// Whether a block's "which cards" window can keep a setting: an older block's archetype and cards have boxes of their own.
const filterTakes = (key, name) =>
  editorSpec(key) !== null || !["names", "codes", "setcode"].includes(name);
const isEmpty = (value) => value === undefined || value === "";
// Fields of a saved block for its "which cards" window(s); the keys they hold are added to `known`.
export function filterFields(item, names, known) {
  const fields = {};
  for (const name of names)
    if (name === "SEL") {
      const keys = [...selectorNames(), "codes"].filter(
        (key) =>
          !known.has(key) && !isEmpty(item[key]) && filterTakes(item.k, key),
      );
      if (!keys.length) continue;
      keys.forEach((key) => known.add(key));
      fields.SEL = JSON.stringify(
        Object.fromEntries(keys.map((key) => [key, item[key]])),
      );
    } else if (name.startsWith("F_")) {
      const key = name.slice("F_".length);
      if (typeof item[key] !== "object") continue;
      known.add(key);
      fields[name] = JSON.stringify(item[key]);
    }
  return fields;
}
// Puts a "which cards" window's value into the block being read. True when the field is one.
export function readFilterField(field, item) {
  if (field.name === "SEL") Object.assign(item, parseObject(field.getValue()));
  else if (field.name.startsWith("F_")) {
    if (field.getValue())
      item[field.name.slice("F_".length)] = parseObject(field.getValue());
  } else return false;
  return true;
}
// A setting that names one card ("becomes [card]"): typed as its name or ID, saved as its ID and name.
const cardSetting = (key, name) => {
  const setting = editorSpec(key)?.params[name];
  return setting?.type === "card" ? setting : null;
};
export function readCardSetting(field, key, item) {
  const name = field.name.slice("P_".length),
    setting = cardSetting(key, name);
  if (!setting) return false;
  const text = String(field.getValue() || "").trim();
  delete item[name];
  delete item[setting.name];
  if (!text) return true;
  const card = readOneCard(text, setting.label);
  item[name] = card.code;
  item[setting.name] = card.name;
  return true;
}
export function cardSettingText(item, name, known) {
  const setting = cardSetting(item.k, name);
  if (!setting || !item[name]) return undefined;
  known.add(setting.name);
  return cardBox.text([item[name]], [item[setting.name] || String(item[name])]);
}

// The settings of a block that are slots, as [name, setting].
export const holders = (key) =>
  isModBlock(key)
    ? Object.entries(editorSpec(key).params).filter(([, setting]) =>
        isHolder(setting),
      )
    : [];
// The slots of a saved block, filled. chainOf(category, pieces) makes a chain of Blockly blocks.
export function holderInputs(item, chainOf, chainOfTypes) {
  const inputs = {};
  for (const [name, setting] of holders(item.k)) {
    const pieces = item[name] || [];
    const made =
      setting.type === "branches"
        ? chainOfTypes(
            pieces,
            () => BRANCH_TYPE,
            (branch) => branchInputs(branch, chainOf),
          )
        : chainOf(setting.type, pieces);
    if (made) inputs["H_" + name] = made;
  }
  return inputs;
}
const branchInputs = (branch, chainOf) =>
  Object.fromEntries(
    BRANCH_LISTS.map((category) => [
      category,
      chainOf(category, branch[category] || []),
    ]).filter(([, made]) => made),
  );
// The pieces a block on the workspace holds, put into the block being read. read(block, category) reads a chain.
export function readHolders(block, key, item, read) {
  for (const [name, setting] of holders(key)) {
    const first = block.getInputTargetBlock("H_" + name);
    item[name] =
      setting.type === "branches"
        ? readBranches(first, read)
        : read(first, setting.type);
    if (!item[name].length && setting.optional) delete item[name];
    else if (!item[name].length)
      throw Error(
        `"${modBlocks().labels[key]}" needs a block in "${setting.label}".`,
      );
  }
}
function readBranches(first, read) {
  const branches = [];
  for (let block = first; block; block = block.getNextBlock()) {
    const branch = {};
    for (const category of BRANCH_LISTS) {
      const pieces = read(block.getInputTargetBlock(category), category);
      if (pieces.length) branch[category] = pieces;
    }
    if (!branch.acts)
      throw Error("Each effect to choose needs at least one action.");
    if ((branch.limits || []).some((limit) => !BRANCH_LIMITS.includes(limit.k)))
      throw Error(
        'An effect to choose can only be limited to "once per turn" or "once per Duel".',
      );
    branches.push(branch);
  }
  if (branches.length < modBlocks().branches[0])
    throw Error(
      `"Choose 1 of these effects" needs at least ${modBlocks().branches[0]} effects.`,
    );
  if (branches.length > modBlocks().branches[1])
    throw Error(
      `"Choose 1 of these effects" takes at most ${modBlocks().branches[1]} effects.`,
    );
  return branches;
}
// A block from the toolbox starts with its default settings; the "or" block starts with two effects to fill in.
export function toolboxInputs(key) {
  const branches = holders(key).find(
    ([, setting]) => setting.type === "branches",
  );
  if (!branches) return undefined;
  const branch = (next) => ({
    block: { type: BRANCH_TYPE, ...(next ? { next } : {}) },
  });
  return { ["H_" + branches[0]]: branch(branch()) };
}
