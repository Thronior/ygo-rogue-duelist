// The card randomizer pages (randomizer.json, the game's mod_randomizer.py; user 2026-12-09: "a whole randomizer section
// that allows players to modify every aspect of the existing randomizer"). Every setting, its label, help, bounds and the
// game's value come from game.randomizer (tools/export_mod_maker_data.py catalogue()), so the pages follow the game.
// An empty box keeps the game's value, shown greyed in it. The Maker cannot run the randomizer (it is the game's Python):
// "Test in game" restarts the game with the mod, where a Random Pack shows the cards.
// File written: the mod's randomizer.json, {"<section>": {"<setting key>": value}} with sections appearance, shapes,
// effects, blocks, names and dealer. The section and key names come from the game's catalogue and are read back by
// mod_randomizer.py, so they must stay as the game defines them; this file never invents one. A setting left empty is
// removed (and an emptied section too), so the game's value applies. Imported by schemas.js (RANDOMIZER_PAGES).
import { el } from "./form.js";
import { icon } from "./icons.js";
import { game } from "./schemas.js";

// Marks the project changed (schemas.js hands in its function).
let changed = () => {};
// Called once by schemas.js.
export function setRandomizerChange(fn) {
  changed = fn;
}
// The game's exported data (cards, blocks, randomizer catalogue...) as loaded by schemas.js; {} before it is ready.
const gameData = () => game || {};
// The randomizer catalogue: sections, knobs (every setting: section, key, kind, default, bounds, label, help), blocks
// ({key: [category, how many real cards use it, rolled?]}), slots, pieces and durations (display names).
const catalogue = () =>
  gameData().randomizer || {
    sections: [],
    knobs: [],
    blocks: {},
    slots: {},
    pieces: {},
    durations: {},
  };
// One setting of the catalogue by section and key (not used by the pages).
const knob = (section, key) =>
  catalogue().knobs.find(
    (setting) => setting.section === section && setting.key === key,
  );

// Drops obj[key] when it is an empty object (so the exported file carries no empty sections).
const prune = (obj, key) => {
  if (
    obj[key] &&
    typeof obj[key] === "object" &&
    !Array.isArray(obj[key]) &&
    !Object.keys(obj[key]).length
  )
    delete obj[key];
};
// Writes (or, with undefined, removes) settings[section][key] and marks the project changed.
function put(settings, section, key, value) {
  if (value === undefined) {
    if (settings[section]) {
      delete settings[section][key];
      prune(settings, section);
    }
  } else (settings[section] ??= {})[key] = value;
  changed();
}
// Reads settings[section][key].
const get = (settings, section, key) => settings[section]?.[key];
// A number box: empty = the game's value (placeholder).
function numberBox(value, placeholder, { min, max, step, label }, set) {
  const input = el("input", {
    type: "number",
    step: step ?? "any",
    min,
    max,
    placeholder:
      placeholder === undefined || placeholder === null
        ? ""
        : String(placeholder),
    value: value ?? "",
    "aria-label": label,
  });
  input.onchange = () =>
    set(input.value === "" ? undefined : Number(input.value));
  return input;
}
// Display names for the keys the catalogue uses (block kinds, card kinds, rarities, lost-toss penalties...).
const NICE = {
  conds: "Conditions",
  costs: "Costs",
  acts: "Actions",
  limits: "Restrictions",
  others: "Coin / dice / upkeep",
  monster: "Monsters",
  spell: "Spells",
  trap: "Traps",
  normal: "Normal",
  effect: "Effect",
  fusion: "Fusion",
  ritual: "Ritual",
  spirit: "Spirit",
  toon: "Toon",
  union: "Union",
  always_on: "Always-on",
  timing: "Has a timing",
  state: "Has a condition",
  aura_state: "Always-on with a condition",
  cost: "Has a cost",
  m_fusion: "Fusion Monsters",
  m_ritual: "Ritual Monsters",
  s_ritual: "Ritual Spells",
  none: "Nothing",
  damage: "Damage to you",
  skip_turn: "Skip your next turn",
  mill_opp_gy: "Send cards from your Deck",
  coin_tails: "Lost coin toss",
  call_tails: "Wrong call",
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  "very rare": "Very rare",
};
// Display name of a key: NICE, then the game's slot/duration names, then the key itself.
const nice = (key) =>
  NICE[key] || catalogue().slots?.[key] || catalogue().durations?.[key] || key;

// {key: number} with one box per known key; a box left empty falls back to the game's number (defaults).
function keyedBoxes(settings, setting, keys, defaults, options = {}) {
  const now = get(settings, setting.section, setting.key) || {};
  return el(
    "div",
    { class: "form" },
    ...keys.map((key) =>
      el(
        "div",
        { class: "field" },
        el("label", { text: nice(key) }),
        numberBox(
          now[key],
          defaults?.[key],
          { ...options, label: `${setting.label}: ${nice(key)}` },
          (value) => {
            const next = {
              ...(get(settings, setting.section, setting.key) || {}),
            };
            if (value === undefined) delete next[key];
            else next[key] = value;
            put(
              settings,
              setting.section,
              setting.key,
              Object.keys(next).length ? next : undefined,
            );
          },
        ),
      ),
    ),
  );
}
// {group: {key: number}} (Levels per frame, layout per card frame).
function nestedBoxes(settings, setting, groups, keys, defaults, options = {}) {
  return el(
    "div",
    {},
    ...groups.map((group) =>
      el(
        "div",
        { class: "tuning-group" },
        el("h4", { class: "section", text: nice(group) }),
        el(
          "div",
          { class: "form" },
          ...keys(group).map((key) =>
            el(
              "div",
              { class: "field" },
              el("label", {
                text: options.keyLabel ? options.keyLabel(key) : nice(key),
              }),
              numberBox(
                get(settings, setting.section, setting.key)?.[group]?.[key],
                defaults?.[group]?.[key],
                {
                  ...options,
                  label: `${setting.label}: ${nice(group)} ${key}`,
                },
                (value) => {
                  const all = {
                      ...(get(settings, setting.section, setting.key) || {}),
                    },
                    row = { ...(all[group] || {}) };
                  if (value === undefined) delete row[key];
                  else row[key] = value;
                  if (Object.keys(row).length) all[group] = row;
                  else delete all[group];
                  put(
                    settings,
                    setting.section,
                    setting.key,
                    Object.keys(all).length ? all : undefined,
                  );
                },
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
// A fixed-length list of numbers (one box per label); stays unset while equal to the game's list.
function listBoxes(settings, setting, labels, defaults, options, value, set) {
  return el(
    "div",
    { class: "form" },
    ...labels.map((label, i) =>
      el(
        "div",
        { class: "field" },
        el("label", { text: label }),
        numberBox(
          value?.[i],
          defaults?.[i],
          { ...options, label: `${setting.label}: ${label}` },
          (entry) => {
            const next = [...(value || defaults)];
            next[i] = entry === undefined ? defaults[i] : entry;
            set(
              next.every((item, j) => item === defaults[j]) ? undefined : next,
            );
          },
        ),
      ),
    ),
  );
}
// The three effect strengths, in the order the game stores them (index 0, 1, 2).
const STRENGTH = ["Ordinary effect", "Strong effect", "Very strong effect"];
// Monster Levels run from 1 to 12.
const MAX_LEVEL = 12;

// The input(s) for one catalogue setting, chosen by its kind. Several kinds share the keyed-number layout; their
// bounds are the game's (shares 0-1, decay up to 0.95, caps whole numbers up to 5).
function control(settings, setting) {
  const defaults = setting.default,
    set = (value) => put(settings, setting.section, setting.key, value);
  switch (setting.kind) {
    case "number":
    case "int":
      return numberBox(
        get(settings, setting.section, setting.key),
        defaults,
        {
          min: setting.min,
          max: setting.max,
          step: setting.kind === "int" ? 1 : "any",
          label: setting.label,
        },
        set,
      );
    case "bool": {
      const select = el(
        "select",
        { "aria-label": setting.label },
        el("option", {
          value: "",
          text: `The game's (${defaults ? "on" : "off"})`,
        }),
        el("option", { value: "true", text: "On" }),
        el("option", { value: "false", text: "Off" }),
      );
      const value = get(settings, setting.section, setting.key);
      select.value = value === undefined ? "" : String(value);
      select.onchange = () =>
        set(select.value === "" ? undefined : select.value === "true");
      return select;
    }
    case "weights":
    case "shares":
    case "decay":
    case "caps":
    case "tiers":
    case "factors":
    case "types":
    case "attributes":
    case "durations":
      return keyedBoxes(settings, setting, setting.keys, defaults, {
        min: 0,
        max:
          setting.kind === "shares"
            ? 1
            : setting.kind === "decay"
              ? 0.95
              : setting.kind === "caps"
                ? 5
                : undefined,
        step: setting.kind === "caps" ? 1 : "any",
      });
    case "levels":
      return nestedBoxes(
        settings,
        setting,
        Object.keys(defaults),
        () => Array.from({ length: MAX_LEVEL }, (_, i) => i + 1),
        defaults,
        {
          min: 0,
          keyLabel: (level) => `Level ${level}`,
        },
      );
    case "structure":
      return nestedBoxes(
        settings,
        setting,
        Object.keys(defaults),
        () => setting.keys,
        defaults,
        { min: 0, max: 1 },
      );
    case "triples":
      return nestedBoxes(
        settings,
        setting,
        setting.keys,
        () => [0, 1, 2],
        defaults,
        {
          min: 0,
          max: 0.95,
          keyLabel: (strength) => STRENGTH[strength],
        },
      );
    case "triple":
      return listBoxes(
        settings,
        setting,
        STRENGTH,
        defaults,
        { min: setting.min, max: setting.max },
        get(settings, setting.section, setting.key),
        set,
      );
    // Penalty weights for a lost coin toss and a wrong call, plus the list of damage amounts one of which is picked.
    case "coin": {
      const now = get(settings, setting.section, setting.key) || {};
      const tails = (key) =>
        el(
          "div",
          { class: "tuning-group" },
          el("h4", { class: "section", text: nice(key) }),
          el(
            "div",
            { class: "form" },
            ...Object.keys(defaults[key]).map((penalty) =>
              el(
                "div",
                { class: "field" },
                el("label", { text: nice(penalty) }),
                numberBox(
                  now[key]?.[penalty],
                  defaults[key][penalty],
                  { min: 0, label: `${nice(key)}: ${nice(penalty)}` },
                  (value) => {
                    const all = {
                        ...(get(settings, setting.section, setting.key) || {}),
                      },
                      row = { ...(all[key] || {}) };
                    if (value === undefined) delete row[penalty];
                    else row[penalty] = value;
                    if (Object.keys(row).length) all[key] = row;
                    else delete all[key];
                    set(Object.keys(all).length ? all : undefined);
                  },
                ),
              ),
            ),
          ),
        );
      const amounts = el("input", {
        type: "text",
        placeholder: defaults.amounts.join(", "),
        value: (now.amounts || []).join(", "),
        "aria-label": "Damage a lost toss deals",
      });
      amounts.onchange = () => {
        const all = { ...(get(settings, setting.section, setting.key) || {}) },
          list = amounts.value
            .split(",")
            .map((part) => Number(part.trim()))
            .filter((amount) => amount > 0);
        if (list.length) all.amounts = list;
        else delete all.amounts;
        set(Object.keys(all).length ? all : undefined);
      };
      return el(
        "div",
        {},
        tails("coin_tails"),
        tails("call_tails"),
        el(
          "div",
          { class: "field" },
          el("label", { text: "Damage a lost toss deals (one is picked)" }),
          amounts,
        ),
      );
    }
    // Card names or ids, stored as a list: "Name (id)" (from the datalist) and plain ids become numbers, other text stays.
    case "cards": {
      const input = el("input", {
        type: "text",
        list: "dl-cards",
        placeholder: "Card names or IDs, separated by commas",
        value: (get(settings, setting.section, setting.key) || []).join(", "),
        "aria-label": setting.label,
      });
      input.onchange = () => {
        const parts = input.value
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean)
          .map((part) => {
            const match = /\((\d+)\)\s*$/.exec(part);
            return match
              ? Number(match[1])
              : /^\d+$/.test(part)
                ? Number(part)
                : part;
          });
        set(parts.length ? parts : undefined);
      };
      return input;
    }
    case "blocks":
      return blocksField(settings, setting);
    case "texts":
      return textsField(settings, setting);
  }
  return el("span", {
    class: "muted",
    text: "(this setting needs a newer Mod Maker)",
  });
}

// A labelled field for one setting; wide for the multi-box kinds.
function knobField(settings, setting) {
  const wide = !["number", "int", "bool"].includes(setting.kind);
  const field = el(
    "div",
    { class: "field" + (wide ? " wide" : "") },
    el("label", { text: setting.label }),
    control(settings, setting),
    setting.help ? el("small", { class: "hint", text: setting.help }) : null,
  );
  return field;
}

// The blocks: on/off and how often, searchable (1,000+ blocks). Search, kind filter, "only changed" and page of the
// block list; kept across redraws.
const blockState = { q: "", cat: "", changed: false, page: 0 };
// Every randomizer block with its kind, how many real cards use it (dealt), whether rolled cards use it, and its label
// and text from the game's block list.
function blockRows() {
  const data = gameData(),
    text = new Map();
  for (const [cat, rows] of Object.entries(data.blocks || {}))
    for (const block of rows)
      text.set(block.key, {
        cat,
        label: block.label || "",
        text: block.text || "",
      });
  return Object.entries(catalogue().blocks).map(
    ([key, [cat, dealt, rolled]]) => ({
      key,
      cat,
      dealt,
      rolled,
      ...(text.get(key) || { label: "", text: "" }),
    }),
  );
}
// The block table: a tick (on/off) and a multiplier per block, 40 per page. The saved value is {block key: factor}: 0 =
// off, other numbers multiply how often it is used; 1 (the game's value) and missing are not stored.
function blocksField(settings, setting) {
  const box = el("div", { class: "randomizer-blocks" }),
    all = blockRows();
  // The saved factors, and a setter that drops 1 (the game's value) and removes the setting once none is left.
  const factors = () => get(settings, setting.section, setting.key) || {};
  const setFactor = (key, factor) => {
    const next = { ...factors() };
    if (factor === undefined || factor === 1) delete next[key];
    else next[key] = factor;
    put(
      settings,
      setting.section,
      setting.key,
      Object.keys(next).length ? next : undefined,
    );
  };
  const search = el("input", {
    type: "search",
    placeholder: "Find a block (name or text)…",
    value: blockState.q,
    "aria-label": "Find a block",
  });
  const kind = el(
    "select",
    { "aria-label": "Kind of block" },
    el("option", { value: "", text: "Every kind" }),
    ...Object.entries(catalogue().pieces).map(([value, label]) =>
      el("option", { value, text: label }),
    ),
  );
  kind.value = blockState.cat;
  const only = el("input", { type: "checkbox" });
  only.checked = blockState.changed;
  const list = el("div", { class: "list" });
  const draw = () => {
    const query = blockState.q.toLowerCase(),
      saved = factors();
    const rows = all
      .filter(
        (block) =>
          (!blockState.cat || block.cat === blockState.cat) &&
          (!blockState.changed || block.key in saved) &&
          (!query ||
            (block.key + " " + block.label + " " + block.text)
              .toLowerCase()
              .includes(query)),
      )
      .sort(
        (a, b) =>
          (b.key in saved) - (a.key in saved) ||
          b.dealt - a.dealt ||
          a.key.localeCompare(b.key),
      );
    // Rows shown per page.
    const perPage = 40,
      pages = Math.max(1, Math.ceil(rows.length / perPage));
    blockState.page = Math.min(blockState.page, pages - 1);
    list.replaceChildren(
      ...rows
        .slice(blockState.page * perPage, (blockState.page + 1) * perPage)
        .map((block) => {
          const factor = saved[block.key],
            on = el("input", {
              type: "checkbox",
              "aria-label": `${block.key} on`,
            });
          on.checked = factor !== 0;
          const mult = numberBox(
            factor === 0 ? undefined : factor,
            1,
            { min: 0, max: 100, label: `${block.key}: how often` },
            (value) => {
              setFactor(block.key, value);
              draw();
            },
          );
          mult.disabled = factor === 0;
          on.onchange = () => {
            setFactor(block.key, on.checked ? undefined : 0);
            draw();
          };
          const where = [
            block.dealt ? `${block.dealt} in real cards` : "",
            block.rolled ? "rolled" : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return el(
            "div",
            { class: "row block-row" + (block.key in saved ? " changed" : "") },
            on,
            el(
              "div",
              { class: "block-name" },
              el("strong", { text: block.label || block.key }),
              el("small", {
                class: "hint",
                text: `${block.label ? block.key + " · " : ""}${catalogue().pieces[block.cat] || block.cat}${where ? " · " + where : ""}`,
              }),
              block.text
                ? el("div", { class: "muted", text: block.text })
                : null,
            ),
            el(
              "label",
              { class: "block-mult" },
              el("span", { text: "× " }),
              mult,
            ),
          );
        }),
    );
    pager.replaceChildren(
      el(
        "button",
        {
          type: "button",
          disabled: blockState.page === 0,
          onclick: () => {
            blockState.page--;
            draw();
          },
        },
        icon("up"),
      ),
      el("span", {
        text: `${rows.length} blocks · page ${blockState.page + 1} of ${pages}`,
      }),
      el(
        "button",
        {
          type: "button",
          disabled: blockState.page >= pages - 1,
          onclick: () => {
            blockState.page++;
            draw();
          },
        },
        icon("down"),
      ),
    );
  };
  const pager = el("div", { class: "row" });
  search.oninput = () => {
    blockState.q = search.value;
    blockState.page = 0;
    draw();
  };
  kind.onchange = () => {
    blockState.cat = kind.value;
    blockState.page = 0;
    draw();
  };
  only.onchange = () => {
    blockState.changed = only.checked;
    blockState.page = 0;
    draw();
  };
  box.append(
    el(
      "div",
      { class: "row wrap" },
      search,
      kind,
      el(
        "label",
        { class: "field-inline" },
        only,
        el("span", { text: "Only changed ones" }),
      ),
    ),
    list,
    pager,
  );
  draw();
  return box;
}

// New wording for blocks: {block key: text}, replacing the text shown on the card for that block (the key's own
// default is shown as a placeholder).
function textsField(settings, setting) {
  const box = el("div", {}),
    rows = blockRows().filter((block) => block.text),
    byKey = new Map(rows.map((block) => [block.key, block]));
  const draw = () => {
    const now = get(settings, setting.section, setting.key) || {};
    const items = Object.entries(now).map(([key, text]) => {
      const input = el("textarea", {
        rows: 2,
        placeholder: byKey.get(key)?.text || "",
      });
      input.value = text;
      input.onchange = () => {
        const next = { ...(get(settings, setting.section, setting.key) || {}) };
        if (input.value.trim()) next[key] = input.value;
        else delete next[key];
        put(
          settings,
          setting.section,
          setting.key,
          Object.keys(next).length ? next : undefined,
        );
        draw();
      };
      return el(
        "div",
        { class: "field wide" },
        el("label", { text: `${byKey.get(key)?.label || key} (${key})` }),
        input,
        el("small", {
          class: "hint",
          text: `The game: ${byKey.get(key)?.text || "?"}`,
        }),
      );
    });
    const pick = el("input", {
      type: "text",
      list: "dl-random-blocks",
      placeholder: "+ Reword a block (its key)…",
      "aria-label": "Reword a block",
    });
    pick.onchange = () => {
      const key = pick.value.trim();
      if (!byKey.has(key)) return;
      const next = { ...(get(settings, setting.section, setting.key) || {}) };
      next[key] ??= byKey.get(key).text;
      put(settings, setting.section, setting.key, next);
      draw();
    };
    box.replaceChildren(
      ...items,
      pick,
      el(
        "datalist",
        { id: "dl-random-blocks" },
        ...rows.map((block) =>
          el("option", { value: block.key, label: block.text.slice(0, 80) }),
        ),
      ),
    );
  };
  draw();
  return box;
}

// One page per randomizer section. "groups" splits a long section into titled parts by setting key.
const PAGES = [
  {
    section: "appearance",
    id: "random-often",
    title: "How often",
    icon: "odds",
    intro:
      'Randomized cards come in Random Packs (in shops, from Absolute Random, in Tag and Draft rooms) and fill Copycat\'s Randomizer runs. The Maker cannot make random cards itself: use "Test in game" (Test & export) and open a Random Pack to see what your settings make.',
  },
  {
    section: "shapes",
    id: "random-shapes",
    title: "Card shapes",
    icon: "card",
    intro:
      "What kinds of cards come out. Weights only count against each other: doubling one makes it twice as likely as before against the rest.",
  },
  {
    section: "effects",
    id: "random-effects",
    title: "Effects",
    icon: "event",
    intro:
      "How many pieces effects get and how strong they are. Most settings shape rolled cards: with the real-card dealer on (Real-card dealer page), most cards copy real cards' layouts instead.",
    groups: [
      [
        "How many pieces",
        ["count_decay", "max_pieces", "effect_chance", "structure"],
      ],
      [
        "How strong",
        [
          "power_decay",
          "power_mult",
          "crazy",
          "stat_jitter",
          "tilt",
          "tilt_per_condition",
          "unique_tier",
          "tiers",
          "families",
          "genre_cap",
          "win_min_conditions",
          "equip_only",
        ],
      ],
      ["Durations, coins and dice", ["durations", "coin"]],
    ],
  },
  {
    section: "blocks",
    id: "random-blocks",
    title: "Effect blocks",
    icon: "blocks",
    intro:
      "Every block the randomizer builds effects from. Dice are the blocks dice_mult and dice_branch.",
  },
  {
    section: "names",
    id: "random-names",
    title: "Names & art",
    icon: "image",
    intro:
      "Each randomized card takes its name from one card and its picture from another.",
  },
  {
    section: "dealer",
    id: "random-dealer",
    title: "Real-card dealer",
    icon: "pack",
    intro:
      "The game deals most randomized cards from the real cards: their layouts, Levels, ATK/DEF and effect pieces, shuffled. These settings mix in rolled cards and twists.",
  },
];
// Builds the schema page (see schemas.js) for a section; its settings come from the catalogue, not from this file.
function page(definition) {
  return {
    id: definition.id,
    title: definition.title,
    icon: definition.icon,
    file: "randomizer.json",
    fields: [
      {
        key: "_" + definition.section,
        type: "custom",
        render: (settings) => {
          const knobs = catalogue().knobs.filter(
            (setting) => setting.section === definition.section,
          );
          if (!knobs.length)
            return el("p", {
              class: "muted wide",
              text: "This Maker's game data has no randomizer settings yet (re-export it from the game).",
            });
          const head = el("p", { class: "hint wide", text: definition.intro });
          if (!definition.groups)
            return el(
              "div",
              { class: "form wide" },
              head,
              ...knobs.map((setting) => knobField(settings, setting)),
            );
          return el(
            "div",
            { class: "wide" },
            head,
            ...definition.groups.map(([title, keys]) =>
              el(
                "div",
                { class: "tuning-group" },
                el("h4", { class: "section", text: title }),
                el(
                  "div",
                  { class: "form" },
                  ...keys
                    .map((key) => knobs.find((setting) => setting.key === key))
                    .filter(Boolean)
                    .map((setting) => knobField(settings, setting)),
                ),
              ),
            ),
          );
        },
      },
    ],
  };
}
export const RANDOMIZER_PAGES = PAGES.map(page);
