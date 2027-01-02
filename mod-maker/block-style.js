// The block editor's two styles, chosen in its bar (user, Jan 1 2027): blocks with menus, one per family, or small
// blocks, each for one thing, in a list per family. A mod saves the same in both, so a player can change at any time.
// Used by blocks-editor.js.

import { el } from "./form.js";
import { smallParts } from "./block-families.js";

const STYLE_KEY = "mm-block-style";
const MENUS = "menus";
const SMALL = "small";
const STYLES = [
  [MENUS, "Blocks with menus", "Few blocks: menus on each choose what it does"],
  [
    SMALL,
    "Small blocks",
    "One block for each thing an effect can do: chain them under each other",
  ],
];

export const wantsSmallBlocks = () => localStorage.getItem(STYLE_KEY) === SMALL;

// The two buttons; onChange(small) runs when the other style is picked.
export function styleToggle(onChange) {
  const buttons = STYLES.map(([style, text, title]) =>
    el("button", {
      type: "button",
      text,
      title,
      onclick: () => {
        if (wantsSmallBlocks() === (style === SMALL)) return;
        localStorage.setItem(STYLE_KEY, style);
        mark();
        onChange(style === SMALL);
      },
    }),
  );
  const mark = () =>
    buttons.forEach((button, i) => {
      const on = (STYLES[i][0] === SMALL) === wantsSmallBlocks();
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", String(on));
    });
  mark();
  return el("div", { class: "segmented" }, ...buttons);
}

const listName = (listId, partId) => `SMALL_${listId}_${partId}`;
// A list of the toolbox as small blocks: a category that opens into one per family. list: a plain toolbox category;
// section: {id, category, blocks} of blocks-editor.js. A list without families stays as it is.
export function smallCategory(list, { id, category, blocks }) {
  const parts = smallParts(category, blocks);
  if (!parts.length) return list;
  const { name, colour } = list;
  return {
    kind: "category",
    name,
    colour,
    contents: parts.map((part) => ({
      kind: "category",
      name: part.label,
      colour,
      custom: listName(id, part.id),
    })),
  };
}
// Fills those categories. entryOf(row): a block's toolbox entry.
export function registerSmallLists(
  workspace,
  { id, category, blocks },
  entryOf,
) {
  for (const part of smallParts(category, blocks))
    workspace.registerToolboxCategoryCallback(listName(id, part.id), () =>
      part.groups.flatMap(({ name, rows }) => [
        ...(name ? [{ kind: "label", text: name }] : []),
        ...rows.map(entryOf),
      ]),
    );
}
