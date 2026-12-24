// Deck rules, pack and relic shop fields, and unlocks tied to achievements (game: mod_deck_rules.py, mod_shop.py,
// mod_unlocks.py; user 2026-12-09). schemas.js puts these fields on the Deck rules, Packs, Relics, Duelists and
// Achievements pages.
// Files and fields written: deck-rules.json {min, max, extra, copies, banlist, changes: [{every, if, add, set}],
// banlists: {<name>: {forbidden, limited, semi_limited: [card ids]}}} (read by mod_deck_rules.py); on packs.json rows
// price, cards_per_pack, slots [{from, count, rarity}], characters, unlock (mod_shop.py); on relics.json rows rarity,
// never_for, levels, level_up {when, every}, unlock; and "unlock" ({achievement} or {metric, target, description,
// name}) on packs, relics, duelists, loadouts and sleeves (mod_unlocks.py). Those names are what the game reads.
import { project } from "./store.js";
import { el, form } from "./form.js";
import { cardPicker } from "./card-picker.js";
import { game } from "./schemas.js";
import { loadoutOptions } from "./pickers.js";
import { duelistsField } from "./duelist-grid.js";
import { RARITIES as RARITY_NAMES } from "./pack-pick.js";

// Marks the project changed (schemas.js hands in its function).
let changed = () => {};
export function setDeckShopChange(fn) {
  changed = fn;
}
// obj[key] as an object, created when missing.
const sub = (obj, key) =>
  obj[key] && typeof obj[key] === "object" ? obj[key] : (obj[key] = {});
// Deletes obj[key] when it is an empty object.
const prune = (obj, key) => {
  if (
    obj[key] &&
    typeof obj[key] === "object" &&
    !Array.isArray(obj[key]) &&
    !Object.keys(obj[key]).length
  )
    delete obj[key];
};
// [value, label] for every duelist: the game's by numeric id, this mod's by key.
const duelists = () => [
  ...game.characters.map((character) => [
    String(character.id),
    `${character.name} (${character.id})`,
  ]),
  ...(project.files["characters.json"]?.add || [])
    .filter((character) => character.key)
    .map((character) => [
      character.key,
      `${character.name || character.key} (this mod)`,
    ]),
];

// ---- Unlocks tied to achievements (mod_unlocks.py) -----------------------------------------------------------------------
// The achievements an unlock can wait for, as [value, label] for the "until an achievement" list: this mod's own,
// and a game duelist's unlock, stored as "character:<id>" (the first two duelists are open from the start, so they
// are skipped).
export function achievementOptions() {
  // Only achievements with an ID: a link to a name would break as soon as the ID is typed (UX pass, Dec 10).
  const mine = (project.files["achievements.json"]?.add || [])
    .filter((achievement) => achievement.id)
    .map((achievement) => [
      String(achievement.id),
      `${achievement.name || achievement.id} (this mod)`,
    ]);
  return [
    ...mine,
    ...game.characters
      .slice(2)
      .map((character) => [
        `character:${character.id}`,
        `Unlock ${character.name}`,
      ]),
  ];
}
// A form field for "unlock": open from the start, when an achievement is done, or with its own condition (which makes an
// achievement of its own in the game, listed with the others).
export function unlockField(label = "Locked until", key = "unlock") {
  return {
    key,
    label,
    type: "custom",
    render: (obj, rerender) => {
      const unlock = obj[key],
        mode = !unlock
          ? "open"
          : unlock.achievement
            ? "achievement"
            : "condition";
      const pick = el(
        "select",
        { "aria-label": label },
        el("option", { value: "open", text: "Open from the start" }),
        el("option", {
          value: "achievement",
          text: "Until an achievement is done",
        }),
        el("option", {
          value: "condition",
          text: "Until its own condition is met (makes a new achievement)",
        }),
      );
      pick.value = mode;
      pick.onchange = () => {
        if (pick.value === "open") delete obj[key];
        else if (pick.value === "achievement")
          obj[key] = { achievement: achievementOptions()[0]?.[0] || "" };
        else obj[key] = { metric: "mod:", target: 1, description: "" };
        changed();
        rerender();
      };
      const box = el(
        "div",
        { class: "field wide field-unlock" },
        el("label", { text: label }),
        pick,
      );
      if (mode === "achievement") {
        const which = el(
          "select",
          { "aria-label": "Achievement" },
          ...achievementOptions().map(([value, label]) =>
            el("option", { value, text: label }),
          ),
        );
        // An achievement that is not in the list (deleted, or renamed) stays picked as its own option.
        which.value = unlock.achievement;
        if (which.value !== unlock.achievement) {
          which.append(
            el("option", {
              value: unlock.achievement,
              text: unlock.achievement,
            }),
          );
          which.value = unlock.achievement;
        }
        which.onchange = () => {
          unlock.achievement = which.value;
          changed();
        };
        box.append(
          which,
          el("small", {
            class: "hint",
            text: "Not offered (and shown locked with the achievement's text) until that achievement is done. Add achievements on the Achievements page.",
          }),
        );
      } else if (mode === "condition") {
        box.append(
          form(
            [
              {
                key: "metric",
                label: "Counts",
                type: "text",
                list: "dl-metrics",
                hint: "mod:<your counter>, won_as:<duelist>, or a game number (wins, runs...).",
              },
              { key: "target", label: "Target", type: "number", min: 1 },
              {
                key: "description",
                label: "What the player must do (shown on the lock)",
                type: "text",
                wide: true,
              },
              {
                key: "name",
                label: "Achievement name (empty: the thing's name)",
                type: "text",
              },
            ],
            unlock,
            rerender,
          ),
          el("small", {
            class: "hint",
            text: "The game adds an achievement for this condition; its reward says what it unlocks.",
          }),
        );
      }
      return box;
    },
  };
}

// What each of this mod's achievements unlocks (shown on the Achievements page), from every "unlock" in the mod:
// names of everything in this mod that waits for achievement `id` (a bare id, or "<kind>:<id>" ending in it).
export function unlocksOf(id) {
  const out = [],
    files = project.files,
    match = (unlock) =>
      unlock?.achievement &&
      (unlock.achievement === id || unlock.achievement.endsWith(":" + id));
  for (const pack of files["packs.json"]?.add || [])
    if (match(pack.unlock)) out.push(`Pack ${pack.name || pack.id}`);
  for (const [packId, pack] of Object.entries(
    files["packs.json"]?.change || {},
  ))
    if (match(pack?.unlock)) out.push(`Pack ${packId}`);
  for (const relic of files["relics.json"]?.add || [])
    if (match(relic.unlock)) out.push(`Relic ${relic.name || relic.key}`);
  for (const [relicKey, relic] of Object.entries(
    files["relics.json"]?.change || {},
  ))
    if (match(relic?.unlock)) out.push(`Relic ${relicKey}`);
  const characters = files["characters.json"] || {};
  for (const character of characters.add || []) {
    if (match(character.unlock))
      out.push(`Duelist ${character.name || character.key}`);
    for (const loadout of character.loadouts || [])
      if (match(loadout.unlock)) out.push(`Loadout ${loadout.name}`);
  }
  for (const rows of Object.values(characters.loadouts || {}))
    for (const loadout of rows || [])
      if (match(loadout?.unlock)) out.push(`Loadout ${loadout.name}`);
  for (const sleeve of files["sleeves.json"]?.add || [])
    if (match(sleeve.unlock))
      out.push(`Sleeve ${sleeve.name || sleeve.id || sleeve.key}`);
  return out;
}
// Read-only line on an achievement showing what it unlocks (computed by unlocksOf, never saved).
export const achievementUnlocksField = {
  key: "_unlocks",
  type: "custom",
  render: (achievement) => {
    const list = unlocksOf(String(achievement.id || achievement.name || ""));
    return el(
      "div",
      { class: "field wide" },
      el("label", { text: "Unlocks" }),
      el("p", {
        class: list.length ? "" : "muted",
        text: list.length
          ? list.join(", ")
          : "Nothing yet. Pick this achievement in a pack's, relic's, duelist's, loadout's or sleeve's \"Locked until\".",
      }),
    );
  },
};

// ---- Deck rules (deck-rules.json) -----------------------------------------------------------------------------------------
// Names of this mod's banlists (keys starting with "_" are notes).
const banlistNames = () =>
  Object.keys(project.files["deck-rules.json"]?.banlists || {}).filter(
    (name) => !name.startsWith("_"),
  );
// Deck size fields shared by the start of a run (set), the "Set to" and "Add" parts of a change. Bounds follow the
// game's own limits (Main 1-60, Extra up to 15, copies 0 = no limit).
const SIZE_FIELDS = [
  {
    key: "min",
    label: "Main Deck minimum",
    type: "number",
    min: 1,
    max: 60,
    placeholder: "game: 20, 30, 40",
  },
  {
    key: "max",
    label: "Main Deck maximum",
    type: "number",
    min: 1,
    max: 60,
    placeholder: "60",
  },
  {
    key: "extra",
    label: "Extra Deck at most",
    type: "number",
    min: 0,
    max: 15,
    placeholder: "15",
  },
  {
    key: "copies",
    label: "Copies of a card (0: no limit)",
    type: "number",
    min: 0,
    placeholder: "3",
  },
];
// A field choosing one of this mod's banlists by name.
const banlistSelect = (key, label) => ({
  key,
  label,
  type: "select",
  empty: "None (no list)",
  options: () => banlistNames().map((name) => [name, name]),
});
// How often a deck-rule change applies; '' (not stored) means once, when its "Only when" conditions hold.
const EVERY = [
  ["", 'Once (when "Only when" holds)'],
  ["duel", "For every duel played"],
  ["boss", "For every boss beaten"],
  ["level", "For every Challenge Level"],
  ["loop", "For every Endless loop"],
];
// A "from / to" pair of boxes. Stored as one number when both match, or {min, max} (either may be missing).
const range = (key, label) => ({
  key,
  label,
  type: "custom",
  narrow: true,
  render: (obj) => {
    const value = obj[key],
      fromBox = el("input", {
        type: "number",
        placeholder: "from",
        value:
          value && typeof value === "object"
            ? (value.min ?? "")
            : (value ?? ""),
      }),
      toBox = el("input", {
        type: "number",
        placeholder: "to",
        value:
          value && typeof value === "object"
            ? (value.max ?? "")
            : (value ?? ""),
      });
    // Equal ends save one number, else {min, max} with the ends given; two empty boxes remove the key.
    const save = () => {
      const from = fromBox.value === "" ? undefined : Number(fromBox.value),
        to = toBox.value === "" ? undefined : Number(toBox.value);
      if (from === undefined && to === undefined) delete obj[key];
      else if (from === to) obj[key] = from;
      else
        obj[key] = {
          ...(from !== undefined ? { min: from } : {}),
          ...(to !== undefined ? { max: to } : {}),
        };
      changed();
    };
    fromBox.oninput = save;
    toBox.oninput = save;
    return el(
      "div",
      { class: "field field-range" },
      el("label", { text: label }),
      el("div", { class: "row" }, fromBox, toBox),
    );
  },
});
// A custom field editing the sub-object obj[key] as a titled box of fields; the key is dropped again when it ends empty.
const group = (key, title, fields) => ({
  key,
  type: "custom",
  render: (obj, rerender) => {
    const inner = sub(obj, key);
    const box = el(
      "fieldset",
      { class: "list group" },
      el("div", { class: "list-head" }, el("strong", { text: title })),
      form(fields, inner, rerender),
    );
    box.addEventListener("change", () => prune(obj, key));
    return box;
  },
});
// One change of the deck rules during a run: when it applies (every / if), what it adds to the numbers (add, e.g. +1
// or -1) and what it sets them to (set, with an optional banlist).
const STEP = [
  {
    key: "every",
    label: "How often",
    type: "select",
    options: EVERY.slice(1),
    empty: EVERY[0][1],
  },
  group("if", "Only when (empty: always)", [
    range("duel", "Duel number (1-9)"),
    range("bosses", "Bosses beaten"),
    range("challenge_level", "Challenge Level"),
    range("loop", "Endless loop"),
    {
      key: "character",
      label: "Duelist",
      type: "select",
      options: duelists,
      rerender: true,
    },
    {
      key: "loadout",
      label: "Loadout",
      type: "select",
      numeric: true,
      options: (conditions) => loadoutOptions(conditions.character),
    },
  ]),
  group(
    "add",
    'Add (each time, with "How often")',
    SIZE_FIELDS.map((field) => ({
      ...field,
      min: undefined,
      placeholder: "+1 or -1",
    })),
  ),
  group("set", "Set to", [...SIZE_FIELDS, banlistSelect("banlist", "Banlist")]),
];
// One-line summary of a change for the list.
const stepTitle = (step) => {
  const every =
      EVERY.find((choice) => choice[0] === (step.every || ""))?.[1] || "",
    parts = [
      ...Object.entries(step.add || {}).map(
        ([field, value]) => `${field} ${value >= 0 ? "+" : ""}${value}`,
      ),
      ...Object.entries(step.set || {}).map(
        ([field, value]) => `${field} = ${value === "" ? "none" : value}`,
      ),
    ];
  const duel = step.if?.duel;
  return `${step.every ? every : "Once"}${duel !== undefined ? ` · duel ${typeof duel === "object" ? `${duel.min ?? 1}-${duel.max ?? 9}` : duel}` : ""}${parts.length ? " · " + parts.join(", ") : ""}`;
};
// A banlist's cards, picked like a pack's (card-picker.js): Forbidden, Limited and Semi-Limited.
function banlistCards(list) {
  // A card is on at most one of the three lists: adding it to one takes it off the others.
  const zone = (key, label, short) => ({
    label,
    short,
    ids: () => (list[key] || []).map(Number).filter(Boolean),
    add: (id) => {
      for (const zoneKey of ["forbidden", "limited", "semi_limited"]) {
        if (list[zoneKey]) {
          list[zoneKey] = list[zoneKey].filter(
            (cardId) => Number(cardId) !== id,
          );
          if (!list[zoneKey].length) delete list[zoneKey];
        }
      }
      (list[key] ??= []).push(id);
    },
    remove: (id) => {
      list[key] = (list[key] || []).filter((cardId) => Number(cardId) !== id);
      if (!list[key].length) delete list[key];
    },
  });
  const box = el(
    "div",
    { class: "field wide" },
    el("label", { text: "Cards on the list" }),
    el("small", {
      class: "hint",
      text: "Forbidden: 0 in the Deck. Limited: 1. Semi-Limited: 2. Cards treated as another card (Harpie Lady 1...) count as that card.",
    }),
  );
  box.append(
    cardPicker({
      groups: [
        zone("forbidden", "Forbidden", "0"),
        zone("limited", "Limited", "1"),
        zone("semi_limited", "Semi-Limited", "2"),
      ],
      onChange: () => changed(),
    }),
  );
  return box;
}
// The Deck rules page definition (deck-rules.json); schemas.js lists it.
export const deckRulesEditor = {
  id: "deckrules",
  title: "Deck rules",
  icon: "card",
  file: "deck-rules.json",
  fields: [
    {
      key: "_about",
      type: "custom",
      render: () =>
        el("p", {
          class: "hint wide",
          text: "Deck size, copies and banlists for runs, and when they change. Empty fields keep the game's rules (minimum 20, then 30 and 40 after bosses; 60 cards at most; 15 in the Extra Deck; 3 copies). Relics still work on top: Collector's Burden +10, Deck Thinning -10, Singleton Pact 1 copy, Broken Limiter no copy limit (Forbidden cards stay forbidden). The deck editor shows the rules in force and marks listed cards.",
        }),
    },
    { type: "section", label: "From the start of a run", icon: "card" },
    ...SIZE_FIELDS,
    banlistSelect("banlist", "Banlist"),
    { type: "section", label: "Changes during the run", icon: "rule" },
    {
      key: "changes",
      label: "Changes (in order)",
      type: "list",
      itemLabel: "Change",
      addLabel: "Add a change",
      make: () => ({ every: "duel", add: { min: 1 } }),
      fields: STEP,
      title: stepTitle,
      itemIcon: "rule",
    },
    { type: "section", label: "Banlists", icon: "card" },
    {
      key: "banlists",
      label: "Banlists",
      type: "map",
      keyLabel: "List name",
      newKey: "my-list",
      addLabel: "Add a banlist",
      title: () => "",
      fields: [
        { key: "_cards", type: "custom", render: (list) => banlistCards(list) },
      ],
    },
  ],
};

// ---- Packs (packs.json) ----------------------------------------------------------------------------------------------------
// "Draws from" of a pack slot: 'common', 'rare', 'any' (any card of the pack) or a list of card ids (stored as an
// array, which is what the game treats as "these cards only").
const slotFrom = {
  key: "from",
  label: "Draws from",
  type: "custom",
  render: (slot, rerender) => {
    const select = el(
      "select",
      { "aria-label": "Draws from" },
      ...[
        ["common", "The common cards"],
        ["rare", "The rare cards"],
        ["any", "Any card of the pack"],
        ["list", "These cards only"],
      ].map(([value, label]) => el("option", { value, text: label })),
    );
    select.value = Array.isArray(slot.from) ? "list" : slot.from || "common";
    select.onchange = () => {
      slot.from = select.value === "list" ? [] : select.value;
      changed();
      rerender();
    };
    const box = el(
      "div",
      { class: "field" },
      el("label", { text: "Draws from" }),
      select,
    );
    if (Array.isArray(slot.from))
      box.append(
        cardPicker({
          groups: [
            {
              label: "In this slot",
              short: "+",
              ids: () => slot.from.map(Number),
              add: (id) => {
                if (!slot.from.includes(id)) slot.from.push(id);
              },
              remove: (id) => {
                slot.from = slot.from.filter((cardId) => Number(cardId) !== id);
              },
            },
          ],
          onChange: () => changed(),
        }),
      );
    return box;
  },
};
// Rarity weights of a slot, by rarity name (RARITY_NAMES from pack-pick.js); an empty box means any rarity.
const rarityOdds = {
  key: "rarity",
  label: "Rarity odds",
  type: "custom",
  render: (slot) => {
    const box = el(
      "div",
      { class: "field wide" },
      el("label", { text: "Rarity odds (weights; empty: any rarity)" }),
    );
    const row = el("div", { class: "row wrap" });
    for (const name of RARITY_NAMES) {
      const input = el("input", {
        type: "number",
        min: 0,
        step: "any",
        placeholder: name,
        title: name,
        "aria-label": name,
        value: slot.rarity?.[name] ?? "",
      });
      input.oninput = () => {
        const weights = slot.rarity || {};
        if (input.value === "") delete weights[name];
        else weights[name] = Number(input.value);
        if (Object.keys(weights).length) slot.rarity = weights;
        else delete slot.rarity;
        changed();
      };
      row.append(
        el("span", { class: "stack" }, el("small", { text: name }), input),
      );
    }
    box.append(
      row,
      el("small", {
        class: "hint",
        text: "The rarity is picked first, then a card of that rarity (the pack's Common/Rare lists or your rarities).",
      }),
    );
    return box;
  },
};
// Extra fields shown on a pack (price, size, slots, which duelists' shops sell it, unlock).
export const packShopFields = [
  { type: "section", label: "Shop and contents", icon: "pack" },
  {
    key: "price",
    label: "Price (coins)",
    type: "number",
    min: 0,
    placeholder: "35",
  },
  {
    key: "cards_per_pack",
    label: "Cards per pack",
    type: "number",
    min: 1,
    max: 30,
    placeholder: "9",
    show: (pack) => !pack.slots?.length,
    hint: "1 from the rare cards, up to 3 Level 1-4 monsters, the rest commons, like the game's packs.",
  },
  {
    key: "slots",
    label: "Slots (instead: what each part of the pack draws)",
    type: "list",
    itemLabel: "Slot",
    addLabel: "Add a slot",
    make: () => ({ from: "common", count: 1 }),
    fields: [
      slotFrom,
      { key: "count", label: "Cards", type: "number", min: 1, max: 30 },
      rarityOdds,
    ],
    title: (slot) =>
      `${slot.count || 1} × ${Array.isArray(slot.from) ? "chosen cards" : slot.from || "common"}${slot.rarity ? " · " + Object.keys(slot.rarity).join("/") : ""}`,
  },
  duelistsField({
    key: "characters",
    label: "Only in these duelists' shops",
    empty: "Every duelist",
    changed: () => changed(),
  }),
  unlockField("Locked until"),
];

// ---- Relics (relics.json) --------------------------------------------------------------------------------------------------
// Extra fields shown on a relic for the shop. rarity is how rarely the shop offers it (uncommon half as often, rare a
// quarter, very_rare a tenth, legendary a twentieth); levels > 1 makes it buyable repeatedly; level_up adds a way to
// gain levels without buying.
export const relicShopFields = [
  { type: "section", label: "Shop", icon: "odds" },
  {
    key: "rarity",
    label: "How often it is offered",
    type: "select",
    empty: "Normal",
    options: [
      ["uncommon", "Uncommon (half as often)"],
      ["rare", "Rare (a quarter)"],
      ["very_rare", "Very rare (a tenth)"],
      ["legendary", "Legendary (a twentieth)"],
    ],
  },
  duelistsField({
    key: "never_for",
    label: "Never offered to",
    empty: "Nobody",
    changed: () => changed(),
  }),
  unlockField("Locked until"),
  {
    key: "levels",
    label: "Levels (buy it again to level it up)",
    type: "number",
    min: 2,
    max: 10,
    placeholder: "1: no levels",
    hint: "Each level adds the relic's effect once more; the shop offers it until its top level.",
  },
  {
    key: "level_up",
    label: "Also levels up",
    type: "custom",
    show: (relic) => relic.levels > 1,
    render: (relic) => {
      const when = el(
        "select",
        { "aria-label": "Also levels up" },
        el("option", { value: "", text: "Only when bought again" }),
        ...[
          ["duel_won", "After winning duels"],
          ["boss_won", "After beating bosses"],
          ["duel_lost", "After losing duels"],
        ].map(([value, label]) => el("option", { value, text: label })),
      );
      const every = el("input", {
        type: "number",
        min: 1,
        value: relic.level_up?.every ?? 1,
        "aria-label": "How many",
      });
      when.value = relic.level_up?.when || "";
      // Writes level_up {when, every} (every at least 1), or removes it when no moment is picked.
      const save = () => {
        if (!when.value) delete relic.level_up;
        else
          relic.level_up = {
            when: when.value,
            every: Math.max(1, Number(every.value) || 1),
          };
        changed();
      };
      when.onchange = save;
      every.oninput = save;
      return el(
        "div",
        { class: "field" },
        el("label", { text: "Also levels up" }),
        el("div", { class: "row" }, when, el("span", { text: "every" }), every),
      );
    },
  },
];
