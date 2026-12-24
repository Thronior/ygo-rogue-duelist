// The "New weights" page (user, 2026-12-07): everything that weighs the shop by the player's Deck and character, editable
// freely for relics and cards. The game side is mod_weights.py (weights.json); game-data.json "weights" holds the game's
// own values, shown as the starting point.
//   card_categories  card features (Types, Attributes, Levels, effects, archetypes, archetype relic lists, new ones)
//   relic_themes     which categories each relic follows, and how the Deck's count turns into a chance
//   loadout_relics, named_cards, relic_rarity, relic_groups, card_weights, tuning, rules (character / loadout / card)
// The editors here (weightsSections, listed on the weights pages in schemas.js) write only the differences from the
// game's values into the mod's weights.json, under the top-level keys above plus "relics" ({key: {weight, deck}});
// empty parts are pruned so a setting left alone keeps the game's value. Those key names are what mod_weights.py reads,
// so they must not change. The game's own values come from game.weights (exported from the game's data).
import { project } from "./store.js";
import { el } from "./form.js";
import { icon } from "./icons.js";
import { cardPicker, allCards } from "./card-picker.js";
import { game, diffGroup } from "./schemas.js";
import {
  relicList,
  relicName,
  relicSelect,
  relicChips,
  duelists,
} from "./pickers.js";

// Marks the project changed (schemas.js hands in its function).
let changed = () => {};
// Called once by schemas.js.
export function setWeightsChange(fn) {
  changed = fn;
}
// The game's own weighting data (categories, relic themes, ...), or an empty set before the data has loaded.
const gameWeights = () =>
  game.weights || {
    categories: {},
    relicThemes: {},
    loadoutRelics: {},
    namedCards: {},
    rarity: {},
    groups: {},
    tuning: [],
  };
// Deep equality by JSON text (enough for plain data).
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Deletes parent[key] when it is an empty object.
const prune = (parent, key) => {
  if (
    parent[key] &&
    typeof parent[key] === "object" &&
    !Object.keys(parent[key]).length
  )
    delete parent[key];
};

// How the Deck's cards count for a category: [stored kind, label]. broad/common = share of the Deck, narrow = card
// count (2 cards half, 5 full), set = archetype list.
export const KINDS = [
  ["broad", "Share of the Deck (Types, Attributes)"],
  ["common", "Share of the Deck, weaker (Levels, walls)"],
  ["narrow", "Card count (2 cards half, 5 full)"],
  ["set", "Archetype list (majority of monsters)"],
];
// Label of a kind.
const kindName = (kind) =>
  KINDS.find((entry) => entry[0] === kind)?.[1] || kind;
// [group key, tab label] of the category tabs; "new" holds the categories this mod adds.
const GROUPS = [
  ["type", "Types"],
  ["attribute", "Attributes"],
  ["feature", "Levels and effects"],
  ["archetype", "Archetypes"],
  ["relic", "Archetype relic lists"],
  ["new", "New in this mod"],
];

// ---- Categories ---------------------------------------------------------------------------------------------------------
// The game's categories plus this mod's new ones (card_categories entries the game does not have), keyed by tag.
function categories(weights) {
  const out = { ...gameWeights().categories };
  for (const [tag, spec] of Object.entries(weights.card_categories || {}))
    if (!out[tag])
      out[tag] = {
        name: spec.name || tag,
        group: "new",
        kind: spec.kind || "narrow",
        ceiling: null,
        boostCards: true,
        cards: [],
      };
  return out;
}
// [tag, label] pairs for a category picker, sorted by label.
export const categoryOptions = (weights) =>
  Object.entries(categories(weights || {}))
    .map(([tag, category]) => [
      tag,
      `${weights?.card_categories?.[tag]?.name || category.name} · ${GROUPS.find((group) => group[0] === category.group)?.[1] || ""}`,
    ])
    .sort((a, b) => a[1].localeCompare(b[1]));
// Display name of a category (the mod's rename first).
const catName = (weights, tag) =>
  weights.card_categories?.[tag]?.name || categories(weights)[tag]?.name || tag;

// ---- Relic themes -------------------------------------------------------------------------------------------------------
// The game's themes of a relic: [{categories: [tags], kind}].
const gameThemes = (key) => gameWeights().relicThemes[key] || [];
// The relic's themes in force: the mod's list (relic_themes.<key>) or the game's.
const themes = (weights, key) => weights.relic_themes?.[key] ?? gameThemes(key);
// Stores a relic's theme list, or removes the entry when it equals the game's.
function setThemes(weights, key, list) {
  if (same(list, gameThemes(key))) {
    if (weights.relic_themes) {
      delete weights.relic_themes[key];
      prune(weights, "relic_themes");
    }
  } else (weights.relic_themes ??= {})[key] = list;
  changed();
}
// The relics that follow category `tag`, with the kind each uses.
const followers = (weights, tag) =>
  relicList().flatMap((relic) => {
    const theme = themes(weights, relic.key).find((candidate) =>
      candidate.categories.includes(tag),
    );
    return theme ? [{ key: relic.key, kind: theme.kind }] : [];
  });
// A theme list without category `tag` (themes left with no category are dropped).
const without = (list, tag) =>
  list
    .map((theme) => ({
      ...theme,
      categories: theme.categories.filter((category) => category !== tag),
    }))
    .filter((theme) => theme.categories.length);

// "Relics that follow it" for one category.
function followersField(weights, tag, defaultKind, redraw) {
  const list = followers(weights, tag);
  // A select of how the Deck counts (KINDS).
  const kindSelect = (value, onchange) => {
    const pick = el(
      "select",
      { "aria-label": "How the Deck counts" },
      ...KINDS.map(([value, label]) =>
        el("option", { value: value, text: label }),
      ),
    );
    pick.value = value;
    pick.onchange = () => onchange(pick.value);
    return pick;
  };
  const rows = list.map(({ key, kind }) =>
    el(
      "div",
      { class: "theme-row" },
      el("span", { class: "chip" }, el("span", { text: relicName(key) })),
      kindSelect(kind, (newKind) => {
        setThemes(weights, key, [
          ...without(themes(weights, key), tag),
          { categories: [tag], kind: newKind },
        ]);
        redraw();
      }),
      el(
        "button",
        {
          type: "button",
          class: "icon-button",
          title: `${relicName(key)} stops following it`,
          onclick: () => {
            setThemes(weights, key, without(themes(weights, key), tag));
            redraw();
          },
        },
        icon("close"),
      ),
    ),
  );
  return el(
    "div",
    { class: "field wide" },
    el("label", { text: "Relics that follow it" }),
    el("small", {
      class: "hint",
      text: "A relic that follows a category is offered more often the more of its cards the Deck holds (and less when the Deck has none).",
    }),
    ...rows,
    list.length
      ? null
      : el("p", { class: "muted", text: "No relic follows it." }),
    relicSelect(
      (key) => {
        setThemes(weights, key, [
          ...themes(weights, key),
          { categories: [tag], kind: defaultKind },
        ]);
        redraw();
      },
      {
        exclude: list.map((follower) => follower.key),
        label: "A relic follows it…",
      },
    ),
  );
}

// The opened body of a category: name, how the Deck counts, card list and relics that follow it. Edits go into
// card_categories.<tag> as {name, kind, ceiling, add, remove, cards, filter}; for a game category "add"/"remove"
// are changes to its members, for a new one "cards" is the whole list.
function categoryBody(weights, tag, redraw) {
  const base = categories(weights)[tag],
    isNew = base.group === "new",
    ensure = () => ((weights.card_categories ??= {})[tag] ??= {}),
    spec = weights.card_categories?.[tag] || {};
  // tidy drops an emptied category entry; set writes one field (an empty value removes it).
  const tidy = () => {
    if (
      weights.card_categories?.[tag] &&
      !Object.keys(weights.card_categories[tag]).length
    ) {
      delete weights.card_categories[tag];
      prune(weights, "card_categories");
    }
    changed();
  };
  const set = (field, value) => {
    if (value === undefined || value === "" || value === null)
      delete ensure()[field];
    else ensure()[field] = value;
    tidy();
  };
  const name = el("input", {
    type: "text",
    placeholder: base.name,
    value: spec.name || "",
  });
  name.onchange = () => {
    set("name", name.value.trim() || undefined);
    redraw(false);
  };
  const parts = [
    el("div", { class: "field" }, el("label", { text: "Name" }), name),
  ];
  if (base.group !== "relic") {
    const kind = el(
      "select",
      {},
      el("option", { value: "", text: `Game's: ${kindName(base.kind)}` }),
      ...KINDS.slice(0, 3).map(([value, label]) =>
        el("option", { value: value, text: label }),
      ),
    );
    kind.value = spec.kind || "";
    kind.onchange = () => set("kind", kind.value || undefined);
    const ceiling = el("input", {
      type: "number",
      min: "1",
      step: "0.5",
      placeholder:
        base.ceiling != null ? String(base.ceiling) : "from how common it is",
      value: spec.ceiling ?? "",
    });
    ceiling.onchange = () =>
      set("ceiling", ceiling.value === "" ? undefined : Number(ceiling.value));
    const boost = el("input", { type: "checkbox" });
    boost.checked = spec.boost_cards ?? base.boostCards;
    boost.onchange = () =>
      set(
        "boost_cards",
        boost.checked === base.boostCards ? undefined : boost.checked,
      );
    parts.push(
      el(
        "div",
        { class: "field" },
        el("label", { text: "For shop cards, the Deck counts" }),
        kind,
      ),
      el(
        "div",
        { class: "field" },
        el("label", { text: "Most a shop card of it gains (×)" }),
        ceiling,
      ),
      el(
        "div",
        { class: "field field-inline" },
        boost,
        el("label", {
          text: "Shop cards of it gain weight from a Deck full of it",
        }),
      ),
    );
  }
  // Cards: a diff on the game's members, or an exact list for a new category.
  const group = isNew
    ? {
        label: "In this category",
        short: "",
        ids: () => weights.card_categories?.[tag]?.cards || [],
        add: (id) => {
          ensure().cards = [...(weights.card_categories[tag].cards || []), id];
          tidy();
        },
        remove: (id) => {
          const cards = (weights.card_categories[tag].cards || []).filter(
            (card) => card !== id,
          );
          if (cards.length) weights.card_categories[tag].cards = cards;
          else delete weights.card_categories[tag].cards;
          tidy();
        },
      }
    : diffGroup(
        "In this category",
        "",
        base.cards,
        () => ({
          plus: weights.card_categories?.[tag]?.add,
          minus: weights.card_categories?.[tag]?.remove,
        }),
        (diff) => {
          const entry = ensure();
          if (diff.plus.length) entry.add = diff.plus;
          else delete entry.add;
          if (diff.minus.length) entry.remove = diff.minus;
          else delete entry.remove;
          tidy();
        },
      );
  const cardsField = el(
    "div",
    { class: "field wide" },
    el("label", { text: "Cards" }),
    el("small", {
      class: "hint",
      text: isNew
        ? "A new category holds the cards you pick (or every card the filter below finds)."
        : "The game's cards are already in: tap one to take it out, add others from All cards.",
    }),
    cardPicker({ groups: [group], onChange: () => {}, empty: "No cards yet." }),
  );
  parts.push(cardsField);
  if (isNew || spec.filter) parts.push(filterField(weights, tag, ensure, tidy));
  parts.push(
    followersField(
      weights,
      tag,
      base.kind === "set" ? "set" : spec.kind || base.kind || "narrow",
      () => redraw(true),
    ),
  );
  const reset = el(
    "button",
    {
      type: "button",
      onclick: () => {
        if (weights.card_categories) {
          delete weights.card_categories[tag];
          prune(weights, "card_categories");
        }
        for (const relic of relicList())
          if (
            weights.relic_themes?.[relic.key] &&
            themes(weights, relic.key).some((theme) =>
              theme.categories.includes(tag),
            ) &&
            !gameThemes(relic.key).some((theme) =>
              theme.categories.includes(tag),
            )
          )
            setThemes(
              weights,
              relic.key,
              without(themes(weights, relic.key), tag),
            );
        changed();
        redraw(true);
      },
    },
    icon(isNew ? "trash" : "undo"),
    el("span", { text: isNew ? "Delete this category" : "Back to the game's" }),
  );
  parts.push(el("div", { class: "row wide" }, reset));
  return el("div", { class: "form" }, ...parts);
}

// Card kinds the filter of a new category can match (the "kinds" list).
const FILTER_KINDS = [
  "monster",
  "spell",
  "trap",
  "normal",
  "effect",
  "fusion",
  "ritual",
  "spirit",
  "union",
  "flip",
  "toon",
  "equip",
  "field",
  "continuous",
  "quickplay",
  "counter",
];
// Filter box of a category: every card matching any of the lists and all of the number ranges / words is a member.
function filterField(weights, tag, ensure, tidy) {
  // filter: the filter object (made on first use); done: drops an empty filter. list, num and words make a multi-select,
  // a number box and a comma-separated words box for one filter key.
  const filter = () => (ensure().filter ??= {});
  const done = () => {
    const entry = weights.card_categories?.[tag];
    if (entry?.filter && !Object.keys(entry.filter).length) delete entry.filter;
    tidy();
  };
  const list = (key, label, options) => {
    const pick = el(
      "select",
      { multiple: true, size: 4, "aria-label": label },
      ...options.map((value) => el("option", { value: value, text: value })),
    );
    for (const option of pick.options)
      option.selected = (
        weights.card_categories?.[tag]?.filter?.[key] || []
      ).includes(option.value);
    pick.onchange = () => {
      const values = [...pick.selectedOptions].map((option) => option.value);
      if (values.length) filter()[key] = values;
      else delete filter()[key];
      done();
    };
    return el("div", { class: "field" }, el("label", { text: label }), pick);
  };
  const num = (key, label) => {
    const input = el("input", {
      type: "number",
      value: weights.card_categories?.[tag]?.filter?.[key] ?? "",
    });
    input.onchange = () => {
      if (input.value === "") delete filter()[key];
      else filter()[key] = Number(input.value);
      done();
    };
    return el("div", { class: "field" }, el("label", { text: label }), input);
  };
  const words = (key, label) => {
    const input = el("input", {
      type: "text",
      placeholder: "Separated by commas",
      value: (weights.card_categories?.[tag]?.filter?.[key] || []).join(", "),
    });
    input.onchange = () => {
      const values = input.value
        .split(",")
        .map((word) => word.trim())
        .filter(Boolean);
      if (values.length) filter()[key] = values;
      else delete filter()[key];
      done();
    };
    return el("div", { class: "field" }, el("label", { text: label }), input);
  };
  const races = [
      ...new Set(game.cards.map((gameCard) => gameCard[3]).filter(Boolean)),
    ].sort(),
    attrs = [
      ...new Set(game.cards.map((gameCard) => gameCard[4]).filter(Boolean)),
    ].sort();
  return el(
    "fieldset",
    { class: "list group wide" },
    el(
      "div",
      { class: "list-head" },
      el("strong", {
        text: "Filter (optional): every card it finds is in the category",
      }),
    ),
    el(
      "div",
      { class: "form" },
      list("kinds", "Card kinds (any)", FILTER_KINDS),
      list("races", "Types (any)", races),
      list("attributes", "Attributes (any)", attrs),
      num("level_min", "Level at least"),
      num("level_max", "Level at most"),
      num("atk_min", "ATK at least"),
      num("atk_max", "ATK at most"),
      num("def_min", "DEF at least"),
      num("def_max", "DEF at most"),
      words("name_has", "Name contains (any)"),
      words("text_has", "Text contains (any)"),
    ),
  );
}

// The "Card categories" list: tabs by group, search, and a body built on first open.
function categoriesField(weights) {
  const state = { group: "type", q: "" },
    box = el("fieldset", { class: "list weight-cats" });
  const open = new Set();
  function draw(keepScroll = true) {
    const cats = categories(weights),
      query = state.q.trim().toLowerCase();
    const tabs = el(
      "div",
      { class: "cp-tabs wc-tabs", role: "tablist" },
      ...GROUPS.map(([group, label]) => {
        const count = Object.values(cats).filter(
          (category) => category.group === group,
        ).length;
        return el(
          "button",
          {
            type: "button",
            class: state.group === group ? "on" : "",
            onclick: () => {
              state.group = group;
              draw();
            },
          },
          el("span", { text: `${label} (${count})` }),
        );
      }),
    );
    const search = el("input", {
      type: "search",
      class: "list-search",
      placeholder: "Find a category…",
      value: state.q,
    });
    search.oninput = () => {
      state.q = search.value;
      const at = search.selectionStart;
      draw();
      const input = box.querySelector(".list-search");
      input.focus();
      input.setSelectionRange(at, at);
    };
    const rows = Object.entries(cats)
      .filter(
        ([tag, category]) =>
          (query ? true : category.group === state.group) &&
          (!query ||
            (catName(weights, tag) + " " + tag).toLowerCase().includes(query)),
      )
      .sort((a, b) =>
        catName(weights, a[0]).localeCompare(catName(weights, b[0])),
      )
      .map(([tag, category]) => {
        const edited = !!weights.card_categories?.[tag],
          count = followers(weights, tag).length;
        const row = el(
          "details",
          { class: "item" },
          el(
            "summary",
            {},
            icon("odds", "thumb-icon"),
            el("span", { class: "item-title", text: catName(weights, tag) }),
            el("span", {
              class: "muted",
              text: ` ${category.cards.length + (weights.card_categories?.[tag]?.add?.length || 0) - (weights.card_categories?.[tag]?.remove?.length || 0)} cards · ${count} relic${count === 1 ? "" : "s"}${edited ? " · changed" : ""}`,
            }),
          ),
        );
        row.open = open.has(tag);
        let built = false;
        const build = () => {
          if (built) return;
          built = true;
          row.append(
            categoryBody(weights, tag, (full) => {
              if (full) draw();
            }),
          );
        };
        if (row.open) build();
        row.addEventListener("toggle", () => {
          if (row.open) {
            open.add(tag);
            build();
          } else open.delete(tag);
        });
        return row;
      });
    const add = el(
      "div",
      { class: "row" },
      el("input", {
        type: "text",
        placeholder: "New category name",
        "aria-label": "New category name",
      }),
      el(
        "button",
        {
          type: "button",
          class: "add",
          onclick: (e) => {
            const input = e.currentTarget.previousSibling,
              name = input.value.trim();
            if (!name) return;
            let tag =
                name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "_")
                  .replace(/^_|_$/g, "") || "category",
              suffix = 1;
            const all = categories(weights);
            while (all[`${tag}${suffix > 1 ? suffix : ""}`]) suffix++;
            tag = `${tag}${suffix > 1 ? suffix : ""}`;
            (weights.card_categories ??= {})[tag] = { name, kind: "narrow" };
            open.add(tag);
            state.group = "new";
            state.q = "";
            changed();
            draw();
          },
        },
        icon("plus"),
        el("span", { text: "Add a category" }),
      ),
    );
    box.replaceChildren(
      el(
        "div",
        { class: "list-head" },
        icon("odds"),
        el("strong", { text: "Card categories" }),
        search,
      ),
      el("small", {
        class: "hint",
        text: "The shop weighs relics and cards by the categories the Deck's cards share: a Deck full of Dragons sees more Dragon cards and more relics that follow Dragons. Each category lists its cards and the relics that follow it.",
      }),
      tabs,
      ...rows,
      rows.length ? null : el("p", { class: "muted", text: "None here." }),
      add,
    );
  }
  draw();
  return box;
}

// ---- Per relic -----------------------------------------------------------------------------------------------------------
// The relic groups the game weights separately (relic_groups.<group>.add/remove edit their members); labels say how.
const GROUP_NAMES = {
  shop_relics: "Shop relic (always ×2, no Deck weighting)",
  heal_between: "Heals between duels (more likely at low LP)",
  heal_in_duel: "Heals in duels (more likely at low LP)",
  last_stand: "Saves you at 0 LP (more likely at low LP)",
  family: "Family relic (weight grows with its Deck cards)",
};
// Whether a relic is in a group after the mod's additions and removals.
const inGroup = (weights, group, key) => {
  const change = weights.relic_groups?.[group];
  return (gameWeights().groups[group] || []).includes(key)
    ? !(change?.remove || []).includes(key)
    : (change?.add || []).includes(key);
};
// Puts a relic in or out of a group, storing only the difference from the game's list.
function setGroup(weights, group, key, on) {
  const change = ((weights.relic_groups ??= {})[group] ??= {}),
    base = (gameWeights().groups[group] || []).includes(key);
  change.add = (change.add || []).filter((other) => other !== key);
  change.remove = (change.remove || []).filter((other) => other !== key);
  if (on && !base) change.add.push(key);
  if (!on && base) change.remove.push(key);
  if (!change.add.length) delete change.add;
  if (!change.remove.length) delete change.remove;
  prune(weights.relic_groups, group);
  prune(weights, "relic_groups");
  changed();
}
// Keys of the relics that show in the "Per relic" list: anything the mod changes, plus ones just picked.
const editedRelics = (weights) => [
  ...new Set([
    ...Object.keys(weights.relics || {}),
    ...Object.keys(weights.relic_rarity || {}),
    ...Object.keys(weights.named_cards || {}),
    ...Object.keys(weights.relic_themes || {}),
    ...Object.values(weights.relic_groups || {}).flatMap((change) => [
      ...(change.add || []),
      ...(change.remove || []),
    ]),
    ...picked(weights),
  ]),
];
// Relics picked to change but not changed yet (kept out of weights.json).
const pickedRelics = new WeakMap();
const picked = (weights) => {
  let keys = pickedRelics.get(weights);
  if (!keys) pickedRelics.set(weights, (keys = new Set()));
  return keys;
};

// The opened body of one relic: weight, rarity, categories followed, needed cards and groups.
function relicBody(weights, key, redraw) {
  const parts = [],
    stored = weights.relics?.[key] || {};
  // Writes one field of relics.<key> (undefined removes it) and prunes emptied parts.
  const setField = (field, value) => {
    const entry = ((weights.relics ??= {})[key] ??= {});
    if (value === undefined) delete entry[field];
    else entry[field] = value;
    prune(weights.relics, key);
    prune(weights, "relics");
    changed();
  };
  const weight = el("input", {
    type: "number",
    min: "0",
    step: "0.1",
    placeholder: "1",
    value: stored.weight ?? "",
  });
  weight.onchange = () =>
    setField("weight", weight.value === "" ? undefined : Number(weight.value));
  const deck = el("input", { type: "checkbox" });
  deck.checked = stored.deck === false;
  deck.onchange = () => setField("deck", deck.checked ? false : undefined);
  const rarity = el("input", {
    type: "number",
    min: "0",
    step: "0.05",
    placeholder: String(gameWeights().rarity[key] ?? 1),
    value: weights.relic_rarity?.[key] ?? "",
  });
  rarity.onchange = () => {
    if (rarity.value === "") delete weights.relic_rarity?.[key];
    else (weights.relic_rarity ??= {})[key] = Number(rarity.value);
    prune(weights, "relic_rarity");
    changed();
  };
  parts.push(
    el(
      "div",
      { class: "field" },
      el("label", { text: "Multiply its weight by (0 = never)" }),
      weight,
    ),
    el(
      "div",
      { class: "field" },
      el("label", {
        text: "Rarity (the game's: " + (gameWeights().rarity[key] ?? 1) + ")",
      }),
      rarity,
    ),
    el(
      "div",
      { class: "field field-inline" },
      deck,
      el("label", { text: "Ignore the game's Deck and shop boosts for it" }),
    ),
  );
  // Themes: the categories it follows.
  const list = themes(weights, key);
  // Selects for a category to follow and for how the Deck counts for it.
  const catSelect = (value, onchange) => {
    const pick = el(
      "select",
      {},
      el("option", { value: "", text: "+ Follow a category…" }),
      ...categoryOptions(weights).map(([value, label]) =>
        el("option", { value: value, text: label }),
      ),
    );
    pick.value = value || "";
    pick.onchange = () => onchange(pick.value);
    return pick;
  };
  const kindSel = (value, onchange) => {
    const pick = el(
      "select",
      {},
      ...KINDS.map(([value, label]) =>
        el("option", { value: value, text: label }),
      ),
    );
    pick.value = value;
    pick.onchange = () => onchange(pick.value);
    return pick;
  };
  parts.push(
    el(
      "div",
      { class: "field wide" },
      el("label", { text: "Categories it follows" }),
      el("small", {
        class: "hint",
        text: "The Deck's cards in these categories make it come up more often; a relic following several takes the best one.",
      }),
      ...list.map((theme, i) =>
        el(
          "div",
          { class: "theme-row" },
          ...theme.categories.map((category) =>
            el(
              "span",
              { class: "chip" },
              el("span", { text: catName(weights, category) }),
            ),
          ),
          kindSel(theme.kind, (kind) => {
            const edited = structuredClone(list);
            edited[i].kind = kind;
            setThemes(weights, key, edited);
            redraw();
          }),
          el(
            "button",
            {
              type: "button",
              class: "icon-button",
              title: "Stop following",
              onclick: () => {
                setThemes(
                  weights,
                  key,
                  list.filter((_, j) => j !== i),
                );
                redraw();
              },
            },
            icon("close"),
          ),
        ),
      ),
      list.length
        ? null
        : el("p", {
            class: "muted",
            text: "It follows no category: the Deck does not change how often it comes.",
          }),
      el(
        "div",
        { class: "row" },
        catSelect("", (tag) => {
          if (!tag) return;
          const kind =
            categories(weights)[tag]?.group === "relic"
              ? "set"
              : categories(weights)[tag]?.kind || "narrow";
          setThemes(weights, key, [...list, { categories: [tag], kind }]);
          redraw();
        }),
        weights.relic_themes?.[key]
          ? el(
              "button",
              {
                type: "button",
                onclick: () => {
                  setThemes(weights, key, gameThemes(key));
                  redraw();
                },
              },
              icon("undo"),
              el("span", { text: "Back to the game's" }),
            )
          : null,
      ),
    ),
  );
  // Named cards.
  const named =
    weights.named_cards && key in weights.named_cards
      ? weights.named_cards[key]
      : gameWeights().namedCards[key] || null;
  // Stores the named cards only when they differ from the game's.
  const setNamed = (value) => {
    const base = gameWeights().namedCards[key] || null;
    if (same(value, base)) {
      delete weights.named_cards?.[key];
      prune(weights, "named_cards");
    } else (weights.named_cards ??= {})[key] = value;
    changed();
  };
  const need = el("input", {
    type: "number",
    min: "1",
    value: named?.need ?? 1,
  });
  need.onchange = () => {
    if (named?.cards?.length)
      setNamed({
        cards: named.cards,
        need: Math.max(1, Number(need.value) || 1),
      });
  };
  parts.push(
    el(
      "div",
      { class: "field wide" },
      el("label", {
        text:
          "Cards it needs (×" +
          0.3 +
          " while the card pool has fewer than the number below)",
      }),
      el(
        "div",
        { class: "row" },
        el("span", { class: "muted", text: "Different ones needed:" }),
        need,
      ),
      cardPicker({
        groups: [
          {
            label: "Needed cards",
            short: "",
            ids: () => named?.cards || [],
            add: (id) => {
              setNamed({
                cards: [...(named?.cards || []), id],
                need: named?.need || 1,
              });
              redraw();
            },
            remove: (id) => {
              const cards = (named?.cards || []).filter(
                (card) => Number(card) !== id,
              );
              setNamed(
                cards.length
                  ? { cards, need: Math.min(named.need || 1, cards.length) }
                  : null,
              );
              redraw();
            },
          },
        ],
        empty: "None: it never waits for cards.",
      }),
    ),
  );
  parts.push(
    el(
      "div",
      { class: "field wide" },
      el("label", { text: "Groups" }),
      ...Object.entries(GROUP_NAMES).map(([group, label]) => {
        const tick = el("input", { type: "checkbox" });
        tick.checked = inGroup(weights, group, key);
        tick.onchange = () => setGroup(weights, group, key, tick.checked);
        return el(
          "div",
          { class: "field-inline" },
          tick,
          el("label", { text: label }),
        );
      }),
    ),
  );
  return el("div", { class: "form" }, ...parts);
}
// The "Per relic" list; a relic appears here once changed or picked, and "Back to the game's" removes every change.
function relicsField(weights) {
  const box = el("fieldset", { class: "list" }),
    open = new Set();
  function draw() {
    const keys = editedRelics(weights).sort((a, b) =>
      relicName(a).localeCompare(relicName(b)),
    );
    box.replaceChildren(
      el(
        "div",
        { class: "list-head" },
        icon("relic"),
        el("strong", { text: "Per relic" }),
        el("span", {
          class: "count",
          text: keys.length ? String(keys.length) : "",
        }),
      ),
      el("small", {
        class: "hint",
        text: "Pick a relic to change its weight, rarity, the categories it follows, the cards it needs and its groups.",
      }),
      ...keys.map((key) => {
        const row = el(
          "details",
          { class: "item" },
          el(
            "summary",
            {},
            icon("relic", "thumb-icon"),
            el("span", { class: "item-title", text: relicName(key) }),
            el(
              "span",
              { class: "item-tools" },
              el(
                "button",
                {
                  type: "button",
                  class: "icon-button danger",
                  title: "Back to the game's",
                  onclick: (e) => {
                    e.preventDefault();
                    for (const part of [
                      "relics",
                      "relic_rarity",
                      "named_cards",
                      "relic_themes",
                    ]) {
                      if (weights[part]) delete weights[part][key];
                      prune(weights, part);
                    }
                    for (const group of Object.keys(GROUP_NAMES))
                      if (
                        inGroup(weights, group, key) !==
                        (gameWeights().groups[group] || []).includes(key)
                      )
                        setGroup(
                          weights,
                          group,
                          key,
                          (gameWeights().groups[group] || []).includes(key),
                        );
                    picked(weights).delete(key);
                    changed();
                    draw();
                  },
                },
                icon("trash"),
              ),
            ),
          ),
        );
        row.open = open.has(key);
        let built = false;
        const build = () => {
          if (!built) {
            built = true;
            row.append(
              relicBody(weights, key, () => {
                open.add(key);
                draw();
              }),
            );
          }
        };
        if (row.open) build();
        row.addEventListener("toggle", () => {
          if (row.open) {
            open.add(key);
            build();
          } else open.delete(key);
        });
        return row;
      }),
      relicSelect(
        (key) => {
          picked(weights).add(key);
          open.add(key);
          draw();
        },
        { exclude: keys, label: "Change a relic…" },
      ),
    );
  }
  draw();
  return box;
}

// ---- Loadout relics ------------------------------------------------------------------------------------------------------
function loadoutsField(weights) {
  const box = el("fieldset", { class: "list" });
  const label = (key) => {
    const [ref, index] = key.split(":"),
      duelist = duelists().find((candidate) => candidate.ref === ref);
    return `${duelist?.name || ref} · ${duelist?.loadouts[Number(index) || 0] || "Loadout " + ((Number(index) || 0) + 1)}`;
  };
  function draw() {
    const keys = [
      ...new Set([
        ...Object.keys(gameWeights().loadoutRelics),
        ...Object.keys(weights.loadout_relics || {}),
      ]),
    ]
      .filter((key) =>
        duelists().some((duelist) => duelist.ref === key.split(":")[0]),
      )
      .sort((a, b) => label(a).localeCompare(label(b)));
    const who = el(
      "select",
      { "aria-label": "Duelist" },
      ...duelists().map((duelist) =>
        el("option", { value: duelist.ref, text: duelist.name }),
      ),
    );
    const which = el("select", { "aria-label": "Loadout" });
    const fill = () =>
      which.replaceChildren(
        ...(
          duelists().find((duelist) => duelist.ref === who.value)?.loadouts ||
          []
        ).map((name, i) => el("option", { value: String(i), text: name })),
      );
    who.onchange = fill;
    fill();
    box.replaceChildren(
      el(
        "div",
        { class: "list-head" },
        icon("duelist"),
        el("strong", { text: "Loadout relics" }),
      ),
      el("small", {
        class: "hint",
        text: "Each loadout's relics gain twice as much from the Deck (at least ×2), so the relics that suit it come up more often.",
      }),
      ...keys
        .filter((key) => weights.loadout_relics?.[key])
        .map((key) => row(key)),
      el(
        "details",
        { class: "item" },
        el(
          "summary",
          {},
          el("span", { class: "item-title", text: "The game's lists" }),
          el("span", { class: "muted", text: ` ${keys.length} loadouts` }),
        ),
        ...keys
          .filter((key) => !weights.loadout_relics?.[key])
          .map((key) => row(key)),
      ),
      el(
        "div",
        { class: "row" },
        who,
        which,
        el(
          "button",
          {
            type: "button",
            class: "add",
            onclick: () => {
              const key = `${who.value}:${which.value}`;
              (weights.loadout_relics ??= {})[key] ??= [
                ...(gameWeights().loadoutRelics[key] || []),
              ];
              changed();
              draw();
            },
          },
          icon("plus"),
          el("span", { text: "Change this loadout" }),
        ),
      ),
    );
  }
  const row = (key) =>
    el(
      "div",
      { class: "loadout-relics" },
      el("strong", { text: label(key) }),
      relicChips(
        () =>
          weights.loadout_relics?.[key] ||
          gameWeights().loadoutRelics[key] ||
          [],
        (list) => {
          if (
            same(
              [...list].sort(),
              [...(gameWeights().loadoutRelics[key] || [])].sort(),
            )
          ) {
            delete weights.loadout_relics?.[key];
            prune(weights, "loadout_relics");
          } else (weights.loadout_relics ??= {})[key] = list;
          changed();
        },
        { empty: "No relics" },
      ),
    );
  draw();
  return box;
}

// ---- Card weights --------------------------------------------------------------------------------------------------------
// A card the picker adds starts at ×2; the game's ULTRA_WEIGHT tuning value is 0.65 when the data does not list it.
const ADDED_CARD_WEIGHT = 2;
const DEFAULT_ULTRA_WEIGHT = 0.65;
// Per-card shop and pack weights (card_weights.<id> = multiplier; the picker adds a card at ×2).
function cardWeightsField(weights) {
  const box = el("fieldset", { class: "list" }),
    cards = allCards(),
    ultra = new Set(gameWeights().ultraCards || []);
  const draw = () => {
    const ids = Object.keys(weights.card_weights || {}).map(Number);
    box.replaceChildren(
      el(
        "div",
        { class: "list-head" },
        icon("card"),
        el("strong", { text: "Single cards" }),
      ),
      el("small", {
        class: "hint",
        text:
          "How often a card turns up in the shop and in packs (1 = as now). Ultra Rare and limited cards already count ×" +
          (gameWeights().tuning?.find((entry) => entry.name === "ULTRA_WEIGHT")
            ?.value ?? DEFAULT_ULTRA_WEIGHT) +
          ".",
      }),
      ...ids.map((id) => {
        const input = el("input", {
          type: "number",
          min: "0",
          step: "0.1",
          value: weights.card_weights[id],
        });
        input.onchange = () => {
          if (input.value === "") {
            delete weights.card_weights[id];
            prune(weights, "card_weights");
          } else weights.card_weights[id] = Number(input.value);
          changed();
        };
        return el(
          "div",
          { class: "theme-row" },
          el(
            "span",
            { class: "chip" },
            el("span", {
              text: `${cards.get(id)?.name || id}${ultra.has(id) ? " (Ultra)" : ""}`,
            }),
          ),
          input,
          el(
            "button",
            {
              type: "button",
              class: "icon-button",
              title: "Back to normal",
              onclick: () => {
                delete weights.card_weights[id];
                prune(weights, "card_weights");
                changed();
                draw();
              },
            },
            icon("close"),
          ),
        );
      }),
      cardPicker({
        groups: [
          {
            label: "Cards with their own weight",
            short: "",
            ids: () => Object.keys(weights.card_weights || {}).map(Number),
            add: (id) => {
              (weights.card_weights ??= {})[id] = ADDED_CARD_WEIGHT;
              changed();
              draw();
            },
            remove: (id) => {
              delete weights.card_weights?.[id];
              prune(weights, "card_weights");
              changed();
              draw();
            },
          },
        ],
        empty: "None yet: add cards from All cards.",
      }),
    );
  };
  draw();
  return box;
}

// ---- Numbers -----------------------------------------------------------------------------------------------------------
// Tuning numbers grouped by the game module that owns them (labels shown to authors); values go in tuning.<NAME>.
const MODULES = {
  relic_affinity: "Deck weighting and relic themes",
  archetype_relics: "Relic offers",
  shop_rewards: "Shop categories",
  card_rarity: "Card rarity",
};
// Every tuning number of the game's shop weighting, with the game's value as the placeholder.
function tuningField(weights) {
  const rows = gameWeights().tuning || [];
  return el(
    "fieldset",
    { class: "list" },
    el(
      "div",
      { class: "list-head" },
      icon("odds"),
      el("strong", { text: "Numbers" }),
    ),
    el("small", {
      class: "hint",
      text: "Every number of the shop weighting. Empty: the game's value.",
    }),
    ...Object.entries(MODULES).map(([module, title]) =>
      el(
        "div",
        { class: "tuning-group" },
        el("h4", { class: "section", text: title }),
        el(
          "div",
          { class: "form" },
          ...rows
            .filter((row) => row.module === module)
            .map((row) => {
              const input = el("input", {
                type: "number",
                step: row.integer ? "1" : "any",
                placeholder: String(row.value),
                value: weights.tuning?.[row.name] ?? "",
              });
              input.onchange = () => {
                if (input.value === "") {
                  delete weights.tuning?.[row.name];
                  prune(weights, "tuning");
                } else (weights.tuning ??= {})[row.name] = Number(input.value);
                changed();
              };
              return el(
                "div",
                { class: "field" },
                el("label", { text: row.help || row.name }),
                input,
                el("small", {
                  class: "hint",
                  text: `${row.name} · game: ${row.value}`,
                }),
              );
            }),
        ),
      ),
    ),
  );
}

export const weightsSections = {
  categoriesField,
  relicsField,
  loadoutsField,
  cardWeightsField,
  tuningField,
};
