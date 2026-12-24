// Small pickers shared by the pages (user, 2026-12-07: pick duelists, loadouts and relics from dropdowns of names, never
// by typing an ID or key; signature cards picked like a deck). Used by schemas.js, test-duel.js, weights-editor.js,
// deck-shop-editor.js, pages/modes.js and pages/shop.js. Values they store: relic keys (mod keys, or the game's), duelist
// refs (game id as text, or the mod duelist's key), loadout index.
import { project } from "./store.js";
import { el } from "./form.js";
import { icon } from "./icons.js";
import { cardPicker, allCards, addCopy } from "./card-picker.js";
import { game } from "./schemas.js";

// ---- Relics -------------------------------------------------------------------------------------------------------------
// Every relic a mod can name: the game's (game-data.json) plus this mod's relics.json "add" entries ({key, name, mod, shadow, fused, ...}), by name.
export function relicList() {
  const mine = (project.files["relics.json"]?.add || [])
    .filter((relic) => relic.key)
    .map((relic) => ({
      key: relic.key,
      name: relic.name || relic.key,
      mod: true,
      shadow: relic.key.startsWith("cursed_"),
      fused: Array.isArray(relic.fused_from),
    }));
  const out = [
    ...game.relics.map((relic) => ({
      key: relic.key,
      name: relic.name,
      fused: !!relic.fused,
      shadow: !!relic.shadow,
      outside: !!relic.outside,
    })),
    ...mine,
  ];
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
// A relic's name from its key (falls back to the key).
export const relicName = (key) =>
  relicList().find((relic) => relic.key === key)?.name || key;
// Normal, fused and shadow relics look different everywhere (user, 2026-12-07): a group per kind in dropdowns, a tinted
// chip and row. Shadow relics are known by their key ("cursed_"), like in the game.
// 'shadow' | 'fused' | 'normal'; a mod relic is shadow when its key starts with "cursed_" (the game's id prefix), fused when it has fused_from.
export const relicKind = (relic) =>
  relic?.shadow ? "shadow" : relic?.fused ? "fused" : "normal";
export const KIND_GROUP = {
  normal: "Relics",
  fused: "Fused relics",
  shadow: "Shadow relics",
};
// Kind of the relic with this key; unknown keys count as normal.
export const kindOfKey = (key) =>
  relicKind(relicList().find((relic) => relic.key === key));
// [[key, label, group]] for a dropdown with a group per kind (form.js makes optgroups of the third value).
export const relicOptions = (list = relicList()) =>
  list.map((relic) => [
    relic.key,
    relic.name + (relic.mod ? " (this mod)" : ""),
    KIND_GROUP[relicKind(relic)],
  ]);
// Builds <option>/<optgroup> elements from [value, label, group] triples, groups in the order Relics, Fused, Shadow
// (options with no group first).
export function groupedOptions(opts) {
  const groups = new Map();
  for (const option of opts) {
    const group = option[2] || "";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(option);
  }
  const order = [...groups.keys()].sort(
    (a, b) =>
      Object.values(KIND_GROUP).indexOf(a) -
      Object.values(KIND_GROUP).indexOf(b),
  );
  return order.flatMap((group) => {
    const options = groups
      .get(group)
      .map(([value, label]) =>
        el("option", { value: String(value), text: label }),
      );
    return group ? [el("optgroup", { label: group }, ...options)] : options;
  });
}
// A dropdown of relics by name; onPick(key) after a choice. `exclude`: keys not to list; `list`: relics to offer
// instead of all.
export function relicSelect(
  onPick,
  { exclude = [], label = "Add a relic…", list = relicList() } = {},
) {
  const skip = new Set(exclude);
  const select = el(
    "select",
    { class: "add-select", "aria-label": label },
    el("option", { value: "", text: "+ " + label }),
    ...groupedOptions(
      relicOptions(list.filter((relic) => !skip.has(relic.key))),
    ),
  );
  select.onchange = () => {
    if (select.value) onPick(select.value);
    select.value = "";
  };
  return select;
}
// Relic chips with a remove button each and a dropdown to add more. get() -> keys, set(keys).
export function relicChips(
  get,
  set,
  { empty = "None", label, filter = null } = {},
) {
  const box = el("div", { class: "relic-chips" });
  const draw = () => {
    const list = get() || [];
    box.replaceChildren(
      el(
        "div",
        { class: "chips-edit" },
        ...list.map((key) =>
          el(
            "span",
            { class: "chip kind-" + kindOfKey(key) },
            el("span", { text: relicName(key) }),
            el(
              "button",
              {
                type: "button",
                class: "icon-button",
                title: `Take ${relicName(key)} out`,
                onclick: () => {
                  set(list.filter((other) => other !== key));
                  draw();
                },
              },
              icon("close"),
            ),
          ),
        ),
        list.length ? null : el("span", { class: "muted", text: empty }),
      ),
      relicSelect(
        (key) => {
          set([...list, key]);
          draw();
        },
        {
          exclude: list,
          label,
          list: filter ? relicList().filter(filter) : relicList(),
        },
      ),
    );
  };
  draw();
  return box;
}

// ---- Duelists and loadouts --------------------------------------------------------------------------------------------
// Every playable duelist with its ref (game id as text, or this mod's key) and its loadout names. A duelist's extra
// loadouts are stored in the mod's characters.json: "loadouts" (by game id) for the game's duelists, "add" entries for
// new ones.
export function duelists() {
  const extra = project.files["characters.json"]?.loadouts || {};
  const out = game.characters.map((character) => ({
    ref: String(character.id),
    name: character.name,
    loadouts: [
      ...(character.loadouts || ["Standard"]),
      ...(extra[String(character.id)] || []).map(
        (loadout) => loadout.name || "Loadout",
      ),
    ],
  }));
  for (const character of project.files["characters.json"]?.add || [])
    if (character.key && character.playable !== false)
      out.push({
        ref: character.key,
        name: (character.name || character.key) + " (this mod)",
        loadouts: [
          character.loadout_name || "Standard",
          ...(character.loadouts || []).map(
            (loadout) => loadout.name || "Loadout",
          ),
        ],
      });
  return out;
}
// [ref, name] options of every duelist (the game's and this mod's).
export const duelistOptions = () =>
  duelists().map((duelist) => [duelist.ref, duelist.name]);
// [[index, loadout name]]; falls back to four generic names when the duelist is unknown. The loadout is stored as its index.
export const loadoutOptions = (ref) =>
  (
    duelists().find((duelist) => duelist.ref === String(ref))?.loadouts || [
      "Standard",
      "Second loadout",
      "Loadout 3",
      "Loadout 4",
    ]
  ).map((name, i) => [i, name]);

// ---- Cards by name ------------------------------------------------------------------------------------------------------
// Signature cards are stored by name (the game's format); the picker works with ids.
// `get`/`set` read and write an array of card names; unknown names stay listed with a warning.
export function namePicker(
  get,
  set,
  {
    label = "Signature cards",
    empty = "No signature cards: add some from All cards.",
  } = {},
) {
  const cards = allCards(),
    byName = new Map();
  for (const card of cards.values())
    if (!byName.has(card.name)) byName.set(card.name, card.id);
  // Up to 3 copies of a card, like the game's own lists (Kaiba's two Blue-Eyes; X0dia on Discord, Dec 11).
  const group = {
    label,
    short: "",
    copies: 3,
    ids: () =>
      (get() || []).map((name) => byName.get(name)).filter((id) => id != null),
    add: (id) => {
      const name = cards.get(id)?.name;
      if (name) set(addCopy(get(), name));
    },
    remove: (id) => {
      const name = cards.get(id)?.name,
        names = [...(get() || [])],
        i = names.indexOf(name);
      if (i >= 0) names.splice(i, 1);
      set(names);
    },
  };
  const unknown = (get() || []).filter((name) => !byName.has(name));
  return el(
    "div",
    {},
    cardPicker({ groups: [group], empty }),
    unknown.length
      ? el("p", {
          class: "warning",
          text: `Unknown card names: ${unknown.join(", ")}`,
        })
      : null,
  );
}
