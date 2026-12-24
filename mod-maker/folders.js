// Folders for long lists (Easterling on Discord, Dec 10: "a way to organize cards under a profile or a folder system, just
// to sort it out and doesnt get clogged when u have like 20+ cards"; the user: "fair will do"). An item's folder is its
// "folder" text (new cards in cards/cards.json, new relics in relics.json); the game ignores it. The Cards page
// (card-studio.js) and lists with folders:true (form.js) group their rows under collapsible folder heads.
// Imported by card-studio.js, form.js and schemas.js.
import { el, markChanged } from "./form.js";
import { icon } from "./icons.js";
import { pointerDrag } from "./drag.js";

// Folders the maker closed, as '<scope>:<name>' keys. localStorage 'mm-folders-shut' is the Maker's saved view state
// (keep the name); only the last 200 are kept.
const shut = new Set(
  JSON.parse(localStorage.getItem("mm-folders-shut") || "[]"),
);
// Saves the closed folders (the newest 200).
const remember = () =>
  localStorage.setItem(
    "mm-folders-shut",
    JSON.stringify([...shut].slice(-200)),
  );
// An item's folder name, '' when it has none.
export const folderOf = (item) =>
  typeof item?.folder === "string" ? item.folder.trim() : "";
// The folder names of these items, sorted (no "" in the list).
export const folderNames = (items) =>
  [...new Set(items.map(folderOf).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );

// Rows grouped by folder: the rows with no folder first, then one folder head per name. rows: [[item, element]].
// scope keeps open/shut per list; onRename(old, name) renames a folder; onAdd(name) adds an item into it.
// extra: folder names with no item yet (the Cards page's "New folder" button, user Dec 13), shown empty; onDelete(name)
// removes such an empty folder. onMove(item, name): rows can be dragged onto a folder head to go in it (see dropOnto for
// a target that takes them out of their folder).
export function groupRows(
  rows,
  {
    scope,
    onRename,
    onAdd,
    addLabel = "Add here",
    extra = [],
    onDelete,
    onMove,
  },
) {
  const names = [
    ...new Set([
      ...folderNames(rows.map((row) => row[0])),
      ...extra.map((n) => String(n || "").trim()).filter(Boolean),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  // Pointer dragging (drag.js): the wheel and the list's edges scroll while a row is held (user, Dec 15).
  if (onMove)
    for (const [item, row] of rows)
      pointerDrag(row, {
        targetAt: (x, y) => {
          const t = document
            .elementFromPoint(x, y)
            ?.closest("[data-drop-folder]");
          const d = t && drops.get(t);
          return d && d.scope === scope && d.name !== folderOf(item) ? t : null;
        },
        onDrop: (t) => {
          const d = drops.get(t);
          if (d) d.onMove(item, d.name);
        },
      });
  if (!names.length) return rows.map((row) => row[1]);
  const loose = rows.filter((row) => !folderOf(row[0])).map((row) => row[1]);
  return [
    ...loose,
    ...names.map((name) => {
      const inside = rows
          .filter((row) => folderOf(row[0]) === name)
          .map((row) => row[1]),
        key = `${scope}:${name}`;
      const box = el("details", { class: "folder" });
      box.open = !shut.has(key);
      box.ontoggle = () => {
        if (box.open) shut.delete(key);
        else shut.add(key);
        remember();
      };
      const rename = el("button", {
        type: "button",
        class: "icon-button",
        title: "Rename this folder",
        text: "✎",
        onclick: (event) => {
          event.preventDefault();
          event.stopPropagation();
          const input = el("input", {
            type: "text",
            value: name,
            "aria-label": "Folder name",
          });
          const done = () => {
            const newName = input.value.trim();
            if (newName && newName !== name) onRename(name, newName);
            else title.replaceChildren(text);
          };
          input.onkeydown = (keyEvent) => {
            if (keyEvent.key === "Enter") {
              keyEvent.preventDefault();
              done();
            }
            if (keyEvent.key === "Escape") title.replaceChildren(text);
          };
          input.onblur = done;
          input.onclick = (clickEvent) => clickEvent.preventDefault();
          title.replaceChildren(input);
          input.focus();
          input.select();
        },
      });
      const text = el("span", { text: name }),
        title = el("span", { class: "folder-name" }, text);
      const remove =
        !inside.length && onDelete
          ? el(
              "button",
              {
                type: "button",
                class: "icon-button danger",
                title: "Delete this empty folder",
                "aria-label": "Delete this empty folder",
                onclick: (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onDelete(name);
                },
              },
              icon("trash"),
            )
          : null;
      const head = el(
        "summary",
        {},
        icon("folder"),
        title,
        el("span", { class: "count", text: String(inside.length) }),
        rename,
        remove,
      );
      if (onMove) dropOnto(head, scope, name, onMove);
      box.append(
        head,
        el(
          "div",
          { class: "folder-rows" },
          ...inside,
          onAdd
            ? el(
                "button",
                {
                  type: "button",
                  class: "add folder-add",
                  onclick: () => onAdd(name),
                },
                icon("plus"),
                el("span", { text: addLabel }),
              )
            : null,
        ),
      );
      return box;
    }),
  ];
}
// Drop targets: element -> {scope, name, onMove}.
const drops = new WeakMap();
// Lets rows of this scope be dropped on target, which puts them in folder `name` ('' takes them out of their folder).
export function dropOnto(target, scope, name, onMove) {
  target.dataset.dropFolder = name || "-";
  drops.set(target, { scope, name, onMove });
  return target;
}
// Hides folder heads whose rows a search hid all of (an empty folder stays when nothing is searched).
export function syncFolders(root, searching = true) {
  for (const folder of root.querySelectorAll("details.folder")) {
    const rows = [...folder.querySelectorAll(".folder-rows>[data-find]")];
    folder.hidden = rows.length ? !rows.some((row) => !row.hidden) : searching;
  }
}

// The "Folder" field: type a name (a new one makes the folder) or pick one of the list's folders.
export function folderField(
  siblings,
  {
    label = "Folder",
    hint = "Groups it in the list. Type a new name to make a folder.",
  } = {},
) {
  return {
    key: "folder",
    type: "custom",
    render: (obj, rerender) => {
      const id = "dl-folders-" + Math.random().toString(36).slice(2, 8);
      const input = el("input", {
        type: "text",
        placeholder: "No folder",
        list: id,
        value: obj.folder || "",
        "aria-label": label,
      });
      const save = () => {
        const name = input.value.trim();
        if (name) obj.folder = name.slice(0, 60);
        else delete obj.folder;
        markChanged();
        rerender();
      };
      input.onchange = save;
      return el(
        "div",
        { class: "field" },
        el("label", { text: label }),
        input,
        el(
          "datalist",
          { id },
          ...folderNames(siblings()).map((name) =>
            el("option", { value: name }),
          ),
        ),
        hint ? el("small", { class: "hint", text: hint }) : null,
      );
    },
  };
}
