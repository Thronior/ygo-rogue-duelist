// Forms for mod files: a field list describes one JSON object, and the form edits that object in place.
// Field: {key, label, type, hint, options, fields, show, placeholder, min, max, step, after, narrow}
//   text, textarea, number, bool, select (options: [[value,label]] or a function), ids (comma-separated numbers),
//   strings (comma-separated text), json (any JSON), list (array of objects: fields), map (object of objects keyed by
//   the user: fields, keyLabel), block (an effect block {k, ...parameters}: options = block list), custom (render fn),
//   section (a heading), code (a code file of the mod, see codeField), asset (a picture or sound, see assetField).
// Empty values are removed, so exported mods hold only what the maker set. Field keys are the key names of the mod
// file being edited (mod.json, relics.json...), so renaming one changes what the game reads; keys starting with '_' are
// not file fields (custom fields that draw themselves or notes). Used by almost every other Mod Maker file.
import { project } from "./store.js";
import { icon } from "./icons.js";
import { groupRows, folderOf, syncFolders } from "./folders.js";
import { toast, ask } from "./ui.js";
import {
  assetURL,
  addAsset,
  removeAsset,
  extOf,
  isImage,
  isAudio,
  squareImage,
} from "./assets.js";
import { SUMMARIES } from "./help.js";

// Escapes text for use inside an HTML string.
export const esc = (text) =>
  String(text ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
// Tiny DOM helper used by every Mod Maker file (re-exported below): props 'class', 'text' (textContent), 'onclick' etc. (event listeners) or attributes; false/null/undefined attributes are left off; children may be nested arrays and nulls.
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== null && value !== false)
      node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) if (child != null) node.append(child);
  return node;
};
export { el };
// A small icon-only button with a title (also its aria-label).
const iconButton = (name, title, onclick, cls = "") =>
  el(
    "button",
    {
      type: "button",
      class: "icon-button " + cls,
      title,
      "aria-label": title,
      onclick,
    },
    icon(name),
  );

// Callback run after every edit; app.js sets it with onChange() to mark the project dirty and save it.
let changed = () => {};
export function onChange(fn) {
  changed = fn;
}
// Marks the project edited, for custom fields that change their object themselves.
export const markChanged = () => changed();
// Writes value into obj[key], or deletes the key when it is empty ('', null, [], undefined), so the exported mod files hold only what the maker set.
const clean = (obj, key, value) => {
  if (
    value === "" ||
    value === undefined ||
    value === null ||
    (Array.isArray(value) && !value.length)
  )
    delete obj[key];
  else obj[key] = value;
  changed();
};
// [[value,label,group]]: a third value puts the option in an <optgroup> of that name (relics by kind).
const optionEls = (options) => {
  const out = [],
    groups = new Map();
  for (const option of options) {
    const node = el("option", { value: String(option[0]), text: option[1] });
    if (!option[2]) {
      out.push(node);
      continue;
    }
    let group = groups.get(option[2]);
    if (!group) {
      group = el("optgroup", { label: option[2] });
      groups.set(option[2], group);
      out.push(group);
    }
    group.append(node);
  }
  return out;
};
// Select/chips options: a fixed array, or a function of the object being edited.
const optionsOf = (spec, obj) =>
  (typeof spec.options === "function" ? spec.options(obj) : spec.options) || [];

// Which list items are open, kept across re-renders (a re-render must not fold what the maker is editing).
const openState = new WeakMap();
let revealed = null;
// Opens a list item and scrolls to it on the next render (used after adding or jumping to an item).
export function reveal(item) {
  openState.set(item, true);
  revealed = item;
}
// Search box text of each list, so a re-render keeps the filter.
const queries = new Map();
// A stable object per (object, field), so a code box's open state is not its owner's.
const subs = new WeakMap();
const sub = (obj, key) => {
  let byKey = subs.get(obj);
  if (!byKey) subs.set(obj, (byKey = {}));
  return (byKey[key] ??= {});
};
// Field types drawn across the whole form width.
const WIDE = new Set([
  "textarea",
  "json",
  "list",
  "map",
  "block",
  "custom",
  "code",
  "asset",
  "section",
]);
// A list or map with more than 5 entries gets a search box; one with fewer than 4 starts unfolded.
const SEARCH_ABOVE = 5;
const UNFOLDED_BELOW = 4;
// A code box grows with its code from 8 to 32 rows.
const MIN_CODE_ROWS = 8;
const MAX_CODE_ROWS = 32;
// The side of a picture cropped to a square when the field asks for `square: true`.
const SQUARE_PICTURE_SIZE = 512;

// Renders the fields of `obj` into a new element. rerender() rebuilds the whole form (after a structural change).
export function form(fields, obj, rerender) {
  const box = el("div", { class: "form" });
  for (const spec of fields) {
    if (spec.show && !spec.show(obj)) continue;
    const row = field(spec, obj, rerender);
    if ((WIDE.has(spec.type) && !spec.narrow) || spec.wide)
      row.classList.add("wide");
    box.append(row);
  }
  return box;
}

// Draws one field. Placeholder and hint may be functions of obj. spec.after(obj, oldValue) runs after a change commits (e.g. renaming an id so its files move too).
function field(spec, obj, rerender) {
  if (typeof spec.placeholder === "function" || typeof spec.hint === "function")
    spec = {
      ...spec,
      placeholder:
        typeof spec.placeholder === "function"
          ? spec.placeholder(obj)
          : spec.placeholder,
      hint: typeof spec.hint === "function" ? spec.hint(obj) : spec.hint,
    };
  const id = "f" + Math.random().toString(36).slice(2, 9),
    label = el("label", { for: id, text: spec.label || spec.key });
  const wrap = el("div", { class: "field field-" + spec.type });
  const hint = spec.hint
    ? el("small", { class: "hint", text: spec.hint })
    : null;
  const value = obj[spec.key];
  let input,
    before = value;
  // Runs the field's after(obj, previousValue) hook once its value changed.
  const after = () => {
    if (spec.after) {
      spec.after(obj, before);
      before = obj[spec.key];
    }
  };
  switch (spec.type) {
    case "section":
      return el(
        "h4",
        { class: "section" },
        spec.icon ? icon(spec.icon) : null,
        el("span", { text: spec.label }),
      );
    case "textarea": {
      // edit; user, Dec 13). Text left the same as the base is not saved, so only a real change changes the card. // spec.base: the text the box starts with when nothing is saved (a changed game card shows its own text, ready to
      const base =
        spec.base == null ? null : String(spec.base).replace(/\r\n?/g, "\n");
      input = el("textarea", {
        id,
        rows: spec.rows || 3,
        placeholder: spec.placeholder || "",
      });
      input.value = value ?? base ?? "";
      input.oninput = () =>
        clean(
          obj,
          spec.key,
          base != null && input.value === base ? undefined : input.value,
        );
      break;
    }
    case "number":
      input = el("input", {
        id,
        type: "number",
        min: spec.min,
        max: spec.max,
        step: spec.step || "any",
        placeholder: spec.placeholder || "",
      });
      input.value = value ?? "";
      input.oninput = () =>
        clean(
          obj,
          spec.key,
          input.value === "" ? undefined : Number(input.value),
        );
      input.onchange = after;
      break;
    case "bool":
      input = el("input", { id, type: "checkbox" });
      input.checked = !!value;
      input.onchange = () => {
        clean(obj, spec.key, input.checked || undefined);
        if (spec.rerender) rerender();
      };
      wrap.classList.add("field-inline");
      wrap.append(input, label);
      if (hint) wrap.append(hint);
      return wrap;
    case "select": {
      input = el("select", { id });
      input.append(el("option", { value: "", text: spec.empty || "—" }));
      input.append(
        ...optionEls(
          optionsOf(spec, obj).map((option) =>
            Array.isArray(option) ? option : [option, option],
          ),
        ),
      );
      input.value = value === undefined ? "" : String(value);
      if (value !== undefined && input.value !== String(value)) {
        input.append(
          el("option", { value: String(value), text: String(value) }),
        );
        input.value = String(value);
      }
      input.onchange = () => {
        const raw = input.value,
          num = spec.numeric && raw !== "" ? Number(raw) : raw;
        clean(obj, spec.key, raw === "" ? undefined : num);
        if (spec.after) spec.after(obj);
        if (spec.rerender) rerender();
      };
      break;
    }
    // A list picked from known values (relics, duelists, opponents...) instead of typed with commas (UX pass, Dec 10):
    // each value is a chip with ×, and a menu adds one. A value no longer known stays, marked, so nothing is lost.
    case "chips": {
      const box = el("div", { class: "relic-chips" });
      const draw = () => {
        const list = obj[spec.key] || [],
          options = optionsOf(spec, obj).map((option) =>
            Array.isArray(option) ? option : [option, option],
          ),
          name = (chip) =>
            options.find((option) => String(option[0]) === String(chip))?.[1];
        // spec.create {label, run(obj) -> a new value or null}: a last menu choice that makes a new value (New archetype…).
        const pick = el(
          "select",
          { "aria-label": spec.addLabel || "Add…" },
          el("option", { value: "", text: spec.addLabel || "Add…" }),
          ...optionEls(
            options.filter(
              (option) =>
                !list.some((chip) => String(chip) === String(option[0])),
            ),
          ),
          spec.create
            ? el("option", { value: "\u0000new", text: spec.create.label })
            : null,
        );
        pick.onchange = async () => {
          if (!pick.value) return;
          let added;
          if (pick.value === "\u0000new") {
            pick.value = "";
            added = await spec.create.run(obj);
            if (
              added == null ||
              list.some((other) => String(other) === String(added))
            ) {
              draw();
              return;
            }
          } else {
            const known = options.find(
              (option) => String(option[0]) === pick.value,
            );
            added = known ? known[0] : pick.value;
          }
          clean(obj, spec.key, [...list, added]);
          changed();
          draw();
        };
        box.replaceChildren(
          el(
            "div",
            { class: "chips-edit" },
            ...list.map((chip) =>
              el(
                "span",
                {
                  class: "chip" + (name(chip) ? "" : " chip-unknown"),
                  title: name(chip) ? "" : "Not known any more",
                },
                el("span", { text: name(chip) || String(chip) }),
                el(
                  "button",
                  {
                    type: "button",
                    class: "icon-button",
                    title: `Take ${name(chip) || chip} out`,
                    onclick: () => {
                      const next = list.filter((other) => other !== chip);
                      clean(obj, spec.key, next.length ? next : undefined);
                      changed();
                      draw();
                    },
                  },
                  icon("close"),
                ),
              ),
            ),
            list.length
              ? null
              : el("span", { class: "muted", text: spec.empty || "None" }),
          ),
          pick,
        );
        // spec.more {label, run()}: a button under the chips; they are drawn again after it (the list of archetypes).
        if (spec.more)
          box.append(
            el("button", {
              type: "button",
              class: "chips-more",
              text: spec.more.label,
              onclick: async () => {
                await spec.more.run();
                draw();
              },
            }),
          );
        // spec.note(obj): a line under the chips that follows them (the archetypes a card's name gives it).
        const note = spec.note?.(obj);
        if (note)
          box.append(el("small", { class: "hint chips-note", text: note }));
      };
      // box.redraw(): another field changed what the note says (a card's name, schemas.js).
      box.redraw = draw;
      draw();
      wrap.classList.add("wide");
      wrap.append(label, box);
      if (hint) wrap.append(hint);
      return wrap;
    }
    case "ids":
    case "strings":
      input = el("input", {
        id,
        type: "text",
        placeholder:
          spec.placeholder ||
          (spec.type === "ids"
            ? "IDs separated by commas"
            : "Separated by commas"),
      });
      input.value = (value || []).join(", ");
      if (spec.list) input.setAttribute("list", spec.list);
      // For ids, a datalist choice "Name (12345)" keeps the ID in parentheses; other non-numbers stay as text.
      input.onchange = () => {
        const parts = input.value
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
        clean(
          obj,
          spec.key,
          spec.type === "ids"
            ? parts.map((part) => {
                const match = /\((\d+)\)\s*$/.exec(part);
                return match
                  ? Number(match[1])
                  : isNaN(Number(part))
                    ? part
                    : Number(part);
              })
            : parts,
        );
      };
      break;
    case "json": {
      input = el("textarea", {
        id,
        rows: spec.rows || 3,
        class: "code",
        spellcheck: "false",
        placeholder: spec.placeholder || "{ }",
      });
      input.value = value === undefined ? "" : JSON.stringify(value, null, 1);
      const bad = el("small", { class: "error" });
      input.oninput = () => {
        if (!input.value.trim()) {
          bad.textContent = "";
          clean(obj, spec.key, undefined);
          return;
        }
        try {
          clean(obj, spec.key, JSON.parse(input.value));
          bad.textContent = "";
        } catch (error) {
          bad.textContent = "Not valid JSON yet: " + error.message;
        }
      };
      wrap.append(label, input, bad);
      if (hint) wrap.append(hint);
      return wrap;
    }
    case "list":
      return list(spec, obj, rerender, hint);
    case "map":
      return map(spec, obj, rerender, hint);
    case "block":
      return block(spec, obj, rerender);
    case "code":
      return codeField(spec, obj, rerender);
    case "asset":
      return assetField(spec, obj, rerender);
    case "custom":
      return spec.render(obj, rerender);
    default:
      input = el("input", {
        id,
        type: "text",
        placeholder: spec.placeholder || "",
      });
      input.value = value ?? "";
      if (spec.list) input.setAttribute("list", spec.list);
      input.oninput = () =>
        clean(
          obj,
          spec.key,
          spec.numeric && input.value !== "" && !isNaN(Number(input.value))
            ? Number(input.value)
            : input.value,
        );
      input.onchange = after;
  }
  wrap.append(label, input);
  if (hint) wrap.append(hint);
  return wrap;
}

// The top of a list or map: its title, a search box when it is long, fold/unfold all.
function listHead(spec, count, rows) {
  const head = el(
    "div",
    { class: "list-head" },
    spec.icon ? icon(spec.icon) : null,
    el("strong", { text: spec.label || spec.key }),
    el("span", { class: "count", text: count ? String(count) : "" }),
  );
  if (count > SEARCH_ABOVE) {
    const search = el("input", {
      type: "search",
      class: "list-search",
      placeholder: "Find…",
      "aria-label": "Find in " + (spec.label || spec.key),
    });
    search.value = queries.get(spec.label) || "";
    // Hides the rows whose search text lacks the query; the query is kept per list label for the next render.
    const filter = () => {
      const query = search.value.trim().toLowerCase();
      queries.set(spec.label, search.value);
      for (const row of rows())
        row.hidden = !!query && !row.dataset.find.includes(query);
      const listBox = rows()[0]?.closest(".list");
      if (listBox) syncFolders(listBox);
    };
    search.oninput = filter;
    queueMicrotask(filter);
    head.append(search);
  }
  if (count > 1)
    head.append(
      iconButton("down", "Unfold all", () => {
        for (const row of rows()) row.open = true;
      }),
      iconButton("up", "Fold all", () => {
        for (const row of rows()) row.open = false;
      }),
    );
  return head;
}
// The picture (spec.thumb) or icon shown on a list item's collapsed row.
const summaryThumb = (spec, item) => {
  const url = spec.thumb?.(item);
  return url
    ? el("img", { class: "thumb", src: url, alt: "" })
    : spec.itemIcon
      ? icon(
          typeof spec.itemIcon === "function"
            ? spec.itemIcon(item)
            : spec.itemIcon,
          "thumb-icon",
        )
      : null;
};
// Restores a row's open/closed state and, for a revealed item, opens, scrolls to and flashes it.
function openRow(row, item, fallback) {
  // Map rows whose value is plain text (a track id, a translation) cannot be WeakMap keys: their fold state is not kept.
  const keyed =
    item !== null && (typeof item === "object" || typeof item === "function");
  row.open = keyed && openState.has(item) ? openState.get(item) : fallback;
  if (keyed)
    row.addEventListener("toggle", () => openState.set(item, row.open));
  if (revealed === item) {
    revealed = null;
    row.open = true;
    requestAnimationFrame(() => {
      row.scrollIntoView({ block: "start", behavior: "smooth" });
      row.classList.add("flash");
      row
        .querySelector("input,select,textarea")
        ?.focus({ preventScroll: true });
    });
  }
}

// spec.filter shows only some items of the array (new playable duelists and new opponents share characters.json "add");
// moving, duplicating and removing work on the whole array.
function list(spec, obj, rerender, hint) {
  const items = obj[spec.key] || [],
    wrap = el("fieldset", { class: "list" }),
    rows = [];
  const shown = items
    .map((_, i) => i)
    .filter((i) => !spec.filter || spec.filter(items[i]));
  wrap.append(listHead(spec, shown.length, () => rows));
  if (hint) wrap.append(hint);
  shown.forEach((i, position) => {
    const item = items[i],
      title = spec.title
        ? spec.title(item, position)
        : `${spec.itemLabel || "Item"} ${position + 1}`;
    // Swaps the item with the one at `to` (the up and down buttons).
    const move = (to, e) => {
      e.preventDefault();
      [items[to], items[i]] = [items[i], items[to]];
      changed();
      rerender();
    };
    const badge = spec.badge?.(item);
    // A one-line summary of what the item does (help.js SUMMARIES: events and rules), kept up to date as it is edited.
    const summarize =
      spec.summary ||
      (spec.itemLabel === "Event" || spec.itemLabel === "Rule"
        ? SUMMARIES[spec.itemLabel === "Event" ? "events" : "rules"]
        : null);
    const summaryText = summarize
      ? el("span", { class: "item-sum", text: summarize(item) })
      : null;
    const row = el(
      "details",
      {
        class:
          "item" + (spec.rowClass ? " " + (spec.rowClass(item) || "") : ""),
      },
      el(
        "summary",
        {},
        summaryThumb(spec, item),
        el("span", { class: "item-title", text: title }),
        summaryText,
        badge
          ? el("span", { class: "chip " + (badge[1] || ""), text: badge[0] })
          : null,
        el(
          "span",
          { class: "item-tools" },
          iconButton("up", "Move up", (e) => move(shown[position - 1], e)),
          iconButton("down", "Move down", (e) => move(shown[position + 1], e)),
          spec.copy === false
            ? null
            : iconButton("copy", "Duplicate", (e) => {
                e.preventDefault();
                const twin = spec.copy
                  ? spec.copy(item)
                  : structuredClone(item);
                items.splice(i + 1, 0, twin);
                reveal(twin);
                changed();
                rerender();
              }),
          // spec.removed(item): also drops what belongs to it (a relic's Lua and picture) and returns an undo for that.
          iconButton(
            "trash",
            "Remove",
            (e) => {
              e.preventDefault();
              items.splice(i, 1);
              clean(obj, spec.key, items);
              const back = spec.removed?.(item);
              changed();
              rerender();
              toast(`Removed ${title}.`, {
                action: {
                  label: "Undo",
                  icon: "undo",
                  run: () => {
                    back?.();
                    const now = obj[spec.key] || [];
                    now.splice(Math.min(i, now.length), 0, item);
                    obj[spec.key] = now;
                    reveal(item);
                    changed();
                    rerender();
                  },
                },
              });
            },
            "danger",
          ),
        ),
      ),
    );
    row.querySelectorAll(".item-tools button")[0].disabled = position === 0;
    row.querySelectorAll(".item-tools button")[1].disabled =
      position === shown.length - 1;
    row.dataset.find = title.toLowerCase();
    if (summaryText) {
      const update = () => {
        summaryText.textContent = summarize(item);
      };
      row.addEventListener("input", update);
      row.addEventListener("change", update);
    }
    openRow(row, item, spec.open !== false && shown.length < UNFOLDED_BELOW);
    row.append(form(spec.fields, item, rerender));
    rows.push(row);
    if (!spec.folders) wrap.append(row);
  });
  // Folders (folders.js, spec.folders): the rows grouped under collapsible folder heads.
  if (spec.folders)
    wrap.append(
      ...groupRows(
        shown.map((i, position) => [items[i], rows[position]]),
        {
          scope: spec.key + ":" + (spec.label || ""),
          addLabel: spec.addLabel,
          onRename: (old, name) => {
            for (const _ of items) if (folderOf(_) === old) _.folder = name;
            changed();
            rerender();
          },
          onAdd: (name) => {
            obj[spec.key] = items;
            const item = typeof spec.make === "function" ? spec.make() : {};
            item.folder = name;
            items.push(item);
            reveal(item);
            changed();
            rerender();
          },
        },
      ),
    );
  if (!shown.length && spec.empty)
    wrap.append(el("p", { class: "muted", text: spec.empty }));
  wrap.append(
    el(
      "button",
      {
        type: "button",
        class: "add",
        onclick: () => {
          obj[spec.key] = items;
          const item = typeof spec.make === "function" ? spec.make() : {};
          items.push(item);
          reveal(item);
          changed();
          rerender();
        },
      },
      icon("plus"),
      el("span", { text: spec.addLabel || "Add" }),
    ),
  );
  return wrap;
}

// A JSON object keyed by names the maker picks or types (spec.keyLabel / keyOptions). Keys starting with '_' are skipped: they are notes kept in the file, not entries.
function map(spec, obj, rerender, hint) {
  const entries = obj[spec.key] || {},
    keys = Object.keys(entries).filter((name) => !name.startsWith("_")),
    wrap = el("fieldset", { class: "list" }),
    rows = [];
  wrap.append(listHead(spec, keys.length, () => rows));
  if (hint) wrap.append(hint);
  for (const key of keys) {
    const value = entries[key];
    // spec.keyOptions: the key is picked from a dropdown of names (a game duelist, relic, pack...) rather than typed.
    const options = spec.keyOptions ? spec.keyOptions() : null;
    const keyInput = options
      ? el(
          "select",
          { class: "map-key", "aria-label": spec.keyLabel || "Key" },
          ...optionEls(
            (options.some(([optionKey]) => String(optionKey) === key)
              ? []
              : [[key, key]]
            )
              .concat(options)
              .filter(
                ([optionKey]) =>
                  String(optionKey) === key || !(String(optionKey) in entries),
              ),
          ),
        )
      : el("input", {
          type: "text",
          value: key,
          class: "map-key",
          "aria-label": spec.keyLabel || "Key",
        });
    keyInput.value = key;
    if (spec.keyList && !options) keyInput.setAttribute("list", spec.keyList);
    keyInput.onclick = (e) => e.preventDefault();
    keyInput.onkeydown = (e) => {
      if (e.key === " " || e.key === "Enter") e.stopPropagation();
    };
    keyInput.onchange = () => {
      let next = keyInput.value.trim();
      const match = /\((\d+)\)\s*$/.exec(next);
      if (match && spec.keyNumeric) next = match[1];
      if (!next || next === key || next in entries) {
        keyInput.value = key;
        return;
      }
      const out = {};
      for (const [oldKey, entry] of Object.entries(entries))
        out[oldKey === key ? next : oldKey] = entry;
      obj[spec.key] = out;
      spec.renamed?.(key, next);
      changed();
      rerender();
    };
    const title = spec.title ? spec.title(key, value) : "";
    const badge = spec.badge?.(key, value);
    const row = el(
      "details",
      {
        class:
          "item" +
          (spec.rowClass ? " " + (spec.rowClass(key, value) || "") : ""),
      },
      el(
        "summary",
        {},
        summaryThumb(spec, { key, value }),
        el("span", { class: "map-label", text: spec.keyLabel || "Key" }),
        keyInput,
        el("span", { class: "item-title muted", text: title }),
        badge
          ? el("span", { class: "chip " + (badge[1] || ""), text: badge[0] })
          : null,
        el(
          "span",
          { class: "item-tools" },
          iconButton(
            "trash",
            "Remove",
            (e) => {
              e.preventDefault();
              delete entries[key];
              clean(
                obj,
                spec.key,
                Object.keys(entries).length ? entries : undefined,
              );
              rerender();
              toast(`Removed ${spec.keyLabel || "entry"} ${key}.`, {
                action: {
                  label: "Undo",
                  icon: "undo",
                  run: () => {
                    (obj[spec.key] ??= {})[key] = value;
                    changed();
                    rerender();
                  },
                },
              });
            },
            "danger",
          ),
        ),
      ),
    );
    row.dataset.find = (key + " " + title).toLowerCase();
    openRow(row, value, keys.length < UNFOLDED_BELOW);
    const fields =
      typeof spec.fields === "function" ? spec.fields(key) : spec.fields;
    row.append(
      fields
        ? form(fields, value, rerender)
        : form([{ ...spec.value, key }], entries, rerender),
    );
    wrap.append(row);
    rows.push(row);
  }
  // pickKey(taken keys) => Promise<key|null>: adding opens a picker window instead of the dropdown (game packs by their
  // pictures, pack-pick.js).
  if (spec.pickKey) {
    wrap.append(
      el(
        "button",
        {
          type: "button",
          class: "add",
          onclick: async () => {
            const newKey = await spec.pickKey(Object.keys(entries));
            if (!newKey || newKey in entries) return;
            const item = spec.make ? spec.make(newKey) : spec.fields ? {} : "";
            entries[newKey] = item;
            if (typeof item === "object") reveal(item);
            obj[spec.key] = entries;
            changed();
            rerender();
          },
        },
        icon("plus"),
        el("span", { text: (spec.addLabel || "Add") + "…" }),
      ),
    );
    return wrap;
  }
  if (spec.keyOptions) {
    // Adding picks the key from the same dropdown (only keys not changed yet).
    const pick = el(
      "select",
      { class: "add-select", "aria-label": spec.addLabel || "Add" },
      el("option", { value: "", text: "+ " + (spec.addLabel || "Add") + "…" }),
      ...optionEls(
        spec
          .keyOptions()
          .filter(([optionKey]) => !(String(optionKey) in entries)),
      ),
    );
    pick.onchange = () => {
      const newKey = pick.value;
      if (!newKey) return;
      const item = spec.make ? spec.make(newKey) : spec.fields ? {} : "";
      entries[newKey] = item;
      if (typeof item === "object") reveal(item);
      obj[spec.key] = entries;
      changed();
      rerender();
    };
    wrap.append(pick);
    return wrap;
  }
  wrap.append(
    el(
      "button",
      {
        type: "button",
        class: "add",
        onclick: () => {
          let stem = spec.newKey || "new",
            suffix = 1;
          while (`${stem}${suffix > 1 ? suffix : ""}` in entries) suffix++;
          const item = spec.make ? spec.make() : spec.fields ? {} : "";
          entries[`${stem}${suffix > 1 ? suffix : ""}`] = item;
          if (typeof item === "object") reveal(item);
          obj[spec.key] = entries;
          changed();
          rerender();
        },
      },
      icon("plus"),
      el("span", { text: spec.addLabel || "Add" }),
    ),
  );
  return wrap;
}

// One effect block {k, ...params}: choose the block (its example values are copied in), and edit its other settings as JSON.
function block(spec, obj, rerender) {
  const wrap = el("div", { class: "field block-field" }),
    blocks = optionsOf(spec, obj),
    current = blocks.find((candidate) => candidate.key === obj.k);
  const select = el("select", { "aria-label": "Block" });
  select.append(el("option", { value: "", text: "— choose a block —" }));
  for (const option of blocks)
    select.append(
      el("option", {
        value: option.key,
        text: (option.label ? option.label + " · " : "") + option.key,
      }),
    );
  select.value = obj.k || "";
  select.onchange = () => {
    for (const key of Object.keys(obj)) delete obj[key];
    if (select.value) {
      obj.k = select.value;
      const chosen = blocks.find((candidate) => candidate.key === select.value);
      Object.assign(obj, chosen?.example || {});
    }
    changed();
    rerender();
  };
  const { k, ...params } = obj,
    area = el("textarea", {
      rows: 2,
      class: "code",
      spellcheck: "false",
      placeholder: 'Parameters, e.g. {"n": 2}',
    });
  area.value = Object.keys(params).length ? JSON.stringify(params) : "";
  const bad = el("small", { class: "error" });
  area.oninput = () => {
    try {
      const parsed = area.value.trim() ? JSON.parse(area.value) : {};
      for (const key of Object.keys(obj)) if (key !== "k") delete obj[key];
      Object.assign(obj, parsed);
      bad.textContent = "";
      changed();
    } catch (error) {
      bad.textContent = "Not valid JSON yet";
    }
  };
  wrap.append(
    select,
    el("small", {
      class: "block-text",
      text: current ? fill(current.text, obj) : "",
    }),
    area,
    bad,
  );
  return wrap;
}
// A block's text with its parameters put in ("draw {n} card{s}" -> "draw 2 cards").
export function fill(text, params) {
  return String(text || "").replace(/\{(\w+)\}/g, (all, key) =>
    key === "s"
      ? Number(params.n) === 1
        ? ""
        : "s"
      : params[key] !== undefined
        ? String(params[key])
        : all,
  );
}

// ---- Code ------------------------------------------------------------------------------------------------------------
// Code file extension -> language name shown on code boxes.
export const LANG = {
  lua: "Lua",
  js: "JavaScript",
  mjs: "JavaScript",
  py: "Python",
  css: "CSS",
  txt: "Text",
  md: "Text",
};
// True for code files of a mod (they make players confirm trust when installing).
export const isCode = (path) => /\.(js|mjs|py|lua)$/i.test(path || "");
// A text box for one code file of the mod (project.text[path]): paste, open a file, copy, the example, delete.
export function codeEditor(
  path,
  { template = "", onDelete = null, rows = null } = {},
) {
  const lang = (path.split(".").pop() || "").toLowerCase();
  const area = el("textarea", {
    class: "code code-area",
    spellcheck: "false",
    wrap: "off",
    autocapitalize: "off",
    "aria-label": path,
    placeholder: template
      ? "Paste or write the code here, or insert the example."
      : "Paste or write the code here.",
  });
  area.value = project.text[path] || "";
  // The box grows with the code: 8 to 32 rows unless the field sets `rows`.
  const grow = () => {
    area.rows =
      rows ||
      Math.min(
        MAX_CODE_ROWS,
        Math.max(MIN_CODE_ROWS, area.value.split("\n").length + 1),
      );
  };
  grow();
  const lines = el("small", { class: "muted" });
  const count = () => {
    const lineCount = area.value ? area.value.split("\n").length : 0;
    lines.textContent = lineCount
      ? `${lineCount} line${lineCount === 1 ? "" : "s"}`
      : "Empty: nothing is exported";
  };
  count();
  // Keeps the text in project.text[path]; an empty box deletes the file.
  const set = (text) => {
    if (text) project.text[path] = text;
    else delete project.text[path];
    changed();
    grow();
    count();
  };
  area.oninput = () => set(area.value);
  // Tab writes two spaces; Escape then Tab leaves the box (keyboard users).
  let leaving = false;
  area.onkeydown = (e) => {
    if (e.key === "Escape") {
      leaving = true;
      return;
    }
    if (e.key === "Tab" && !leaving && !e.shiftKey) {
      e.preventDefault();
      area.setRangeText("  ", area.selectionStart, area.selectionEnd, "end");
      set(area.value);
    }
    leaving = false;
  };
  // Writes text at the cursor (the example template).
  const insert = (text) => {
    area.focus();
    area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
    set(area.value);
  };
  const pick = el("input", {
    type: "file",
    hidden: true,
    accept: "." + lang + ",text/plain",
  });
  pick.onchange = async () => {
    const file = pick.files[0];
    pick.value = "";
    if (!file) return;
    area.value = await file.text();
    set(area.value);
    toast(`Loaded ${file.name}.`, { level: "ok" });
  };
  const bar = el(
    "div",
    { class: "code-bar" },
    el(
      "span",
      { class: "chip " + (isCode(path) ? "chip-code" : "") },
      icon("code"),
      el("span", { text: LANG[lang] || lang }),
    ),
    el("code", { class: "path", text: path }),
    el("span", { class: "grow" }),
    el(
      "button",
      {
        type: "button",
        title: "Paste from the clipboard where the cursor is",
        onclick: async () => {
          try {
            insert(await navigator.clipboard.readText());
          } catch {
            area.focus();
            toast("Click in the box and press Ctrl+V (⌘V on a Mac) to paste.");
          }
        },
      },
      icon("paste"),
      el("span", { text: "Paste" }),
    ),
    el(
      "button",
      {
        type: "button",
        title: "Load the code from a file on this device",
        onclick: () => pick.click(),
      },
      icon("open"),
      el("span", { text: "Open a file…" }),
    ),
    el(
      "button",
      {
        type: "button",
        title: "Copy all of it",
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(area.value);
            toast("Copied.", { level: "ok" });
          } catch {
            area.select();
            toast("Press Ctrl+C to copy.");
          }
        },
      },
      icon("copy"),
      el("span", { text: "Copy" }),
    ),
    template
      ? el(
          "button",
          {
            type: "button",
            title: "Put an example to start from where the cursor is",
            onclick: () => insert(template),
          },
          icon("new"),
          el("span", { text: "Example" }),
        )
      : null,
    el(
      "button",
      {
        type: "button",
        class: "danger",
        title: "Empty this file",
        onclick: () => {
          const old = area.value;
          if (!old && !onDelete) return;
          area.value = "";
          set("");
          onDelete?.();
          toast(`Emptied ${path}.`, {
            action: {
              label: "Undo",
              icon: "undo",
              run: () => {
                area.value = old;
                set(old);
                onDelete?.(true);
              },
            },
          });
        },
      },
      icon("trash"),
      el("span", { text: "Clear" }),
    ),
    pick,
  );
  return el(
    "div",
    { class: "code-editor" },
    bar,
    area,
    el(
      "div",
      { class: "code-foot" },
      lines,
      isCode(path)
        ? el("small", {
            class: "warn-text",
            text: "Code: players are asked to trust the mod before it installs.",
          })
        : el("small", {
            class: "muted",
            text: "Not code: installs without a question.",
          }),
    ),
  );
}
// {type:'code', label, path: obj => path or null, template: obj => text, need: text shown when there is no path yet,
//  pathKey: a key of obj holding the path (with newPath(obj) for the "write one" button), ext: '.lua' (default), '.py', '.js'}
function codeField(spec, obj, rerender) {
  const path = spec.pathKey ? obj[spec.pathKey] : spec.path(obj),
    has = !!(path && project.text[path]);
  const box = el(
    "details",
    { class: "code-field" },
    el(
      "summary",
      {},
      icon("code"),
      el("span", { text: spec.label }),
      has
        ? el("span", { class: "chip chip-on", text: "written" })
        : el("span", {
            class: "muted",
            text: spec.optional === false ? "" : "optional",
          }),
    ),
  );
  const state = sub(obj, spec.key || spec.label);
  openRow(box, state, has || !!spec.open);
  if (spec.hint) box.append(el("small", { class: "hint", text: spec.hint }));
  if (spec.pathKey) {
    const fileInput = el("input", {
      type: "text",
      value: path || "",
      placeholder: spec.placeholder || "rules/my-rule.lua",
      "aria-label": "File",
    });
    const ext = spec.ext || ".lua",
      lang = LANG[ext.slice(1)] || ext.slice(1);
    fileInput.onchange = () => {
      const newPath = fileInput.value.trim().replace(/^\/+/, "");
      if (newPath && !newPath.toLowerCase().endsWith(ext)) {
        toast(`A ${lang} file ends in ${ext}`, { level: "error" });
        fileInput.value = path || "";
        return;
      }
      if (path && newPath && project.text[path] && !project.text[newPath]) {
        project.text[newPath] = project.text[path];
        delete project.text[path];
      }
      clean(obj, spec.pathKey, newPath || undefined);
      rerender();
    };
    box.append(
      el("div", { class: "field" }, el("label", { text: "File" }), fileInput),
    );
    if (!path) {
      box.append(
        el(
          "button",
          {
            type: "button",
            class: "add",
            onclick: () => {
              const newPath = spec.newPath(obj);
              obj[spec.pathKey] = newPath;
              project.text[newPath] ??= spec.template?.(obj) || "";
              openState.set(state, true);
              changed();
              rerender();
            },
          },
          icon("plus"),
          el("span", { text: `Write a ${lang} file` }),
        ),
      );
      return box;
    }
  }
  if (!path) {
    box.append(
      el("p", {
        class: "hint",
        text: spec.need || "Fill in the fields above first.",
      }),
    );
    return box;
  }
  box.append(codeEditor(path, { template: spec.template?.(obj) || "" }));
  return box;
}

// ---- Pictures and sounds ----------------------------------------------------------------------------------------------
// {type:'asset', key, label, kind: 'image' | 'audio', toPath: value => path in the mod, toValue: path => value,
//  suggest: (obj, file) => path for an upload, own: true when the file belongs to this field (replaced and removed with
//  it), fixed: obj => path (no value: a picture found by convention, like cards/art/<id>.jpg), maxBytes, accept}
function assetField(spec, obj, rerender) {
  const kind = spec.kind || "image",
    value = spec.fixed ? null : obj[spec.key],
    path = spec.fixed
      ? spec.fixed(obj)
      : value
        ? spec.toPath
          ? spec.toPath(value, obj)
          : value
        : null;
  const url = path ? assetURL(path) : null;
  const preview =
    kind === "image"
      ? el(
          "div",
          {
            class:
              "asset-preview" +
              (url ? "" : " empty") +
              (spec.square ? " square" : ""),
          },
          url ? el("img", { src: url, alt: "" }) : icon("image"),
        )
      : el(
          "div",
          { class: "asset-preview audio" + (url ? "" : " empty") },
          url
            ? el("audio", { src: url, controls: true, preload: "none" })
            : icon("sound"),
        );
  const pick = el("input", {
    type: "file",
    hidden: true,
    accept:
      spec.accept ||
      (kind === "image"
        ? "image/png,image/jpeg,image/webp,image/gif"
        : "audio/*,.mp3,.wav,.ogg,.m4a"),
  });
  const upload = async (file) => {
    if (!file) return;
    if (
      (kind === "image" && !/^image\//.test(file.type)) ||
      (kind === "audio" && !/^audio\//.test(file.type) && !isAudio(file.name))
    ) {
      toast(
        kind === "image"
          ? "Pick a picture (PNG, JPG, WebP or GIF)."
          : "Pick a sound (MP3, WAV, OGG or M4A).",
        {
          level: "error",
        },
      );
      return;
    }
    if (spec.square) {
      try {
        const squared = await squareImage(
          file,
          spec.square === true ? SQUARE_PICTURE_SIZE : spec.square,
        );
        if (squared.cropped)
          toast("Cropped to a square (the middle of the picture).");
        file = squared.file;
      } catch {
        toast("That picture could not be read.", { level: "error" });
        return;
      }
    }
    if (spec.maxBytes && file.size > spec.maxBytes) {
      toast(`Too large: up to ${Math.round(spec.maxBytes / 1024)} KB.`, {
        level: "error",
      });
      return;
    }
    const next = spec.suggest
      ? spec.suggest(obj, file, extOf(file))
      : `${spec.folder || "assets/"}${file.name}`;
    if (!next) {
      toast(spec.need || "Fill in the fields above first.", { level: "error" });
      return;
    }
    if (spec.own && path && path !== next) removeAsset(path);
    await addAsset(next, file);
    if (!spec.fixed)
      obj[spec.key] = spec.toValue ? spec.toValue(next, obj) : next;
    spec.uploaded?.(obj, next);
    changed();
    rerender();
  };
  pick.onchange = () => {
    const file = pick.files[0];
    pick.value = "";
    upload(file);
  };
  // A file already in the mod (Pictures & sounds): a field that owns its file gets a copy at its own path; any other
  // field just points at the file.
  const useFile = async (chosen) => {
    if (!chosen) return;
    if (spec.own || spec.fixed || spec.square) {
      const asset = project.assets[chosen];
      await upload(
        new File([asset.bytes], chosen.split("/").pop(), { type: asset.type }),
      );
      return;
    }
    obj[spec.key] = spec.toValue ? spec.toValue(chosen, obj) : chosen;
    spec.uploaded?.(obj, chosen);
    changed();
    rerender();
  };
  const tools = el(
    "div",
    { class: "asset-tools" },
    el(
      "button",
      { type: "button", onclick: () => pick.click() },
      icon("upload"),
      el("span", {
        text: url
          ? kind === "image"
            ? "Change the picture…"
            : "Change the sound…"
          : kind === "image"
            ? "Upload a picture…"
            : "Upload a sound…",
      }),
    ),
    Object.keys(project.assets).some((assetPath) =>
      kind === "image" ? isImage(assetPath) : isAudio(assetPath),
    )
      ? el(
          "button",
          {
            type: "button",
            title: "Use a file already in the mod",
            onclick: async () => useFile(await pickAsset(kind)),
          },
          icon("folder"),
          el("span", { text: "From the mod’s files…" }),
        )
      : null,
    // spec.make(obj): a window that makes the file (a pack's picture, pack-art.js); resolves to a File or null.
    spec.make
      ? el(
          "button",
          {
            type: "button",
            title: spec.makeTitle || "",
            onclick: async () => {
              if (spec.suggest && !spec.suggest(obj)) {
                toast(spec.need || "Fill in the fields above first.", {
                  level: "error",
                });
                return;
              }
              const f = await spec.make(obj);
              if (f) await upload(f);
            },
          },
          icon("image"),
          el("span", { text: spec.makeLabel || "Make one…" }),
        )
      : null,
    pick,
  );
  if (!spec.fixed && !spec.noText) {
    const text = el("input", {
      type: "text",
      value: value ?? "",
      placeholder: spec.placeholder || "",
      "aria-label": spec.label + " (path)",
    });
    if (spec.list) text.setAttribute("list", spec.list);
    text.onchange = () => {
      clean(obj, spec.key, text.value.trim() || undefined);
      rerender();
    };
    tools.prepend(text);
  }
  if (url && spec.own)
    tools.append(
      el(
        "button",
        {
          type: "button",
          class: "danger",
          onclick: () => {
            const asset = removeAsset(path),
              old = obj[spec.key];
            if (!spec.fixed) delete obj[spec.key];
            spec.removed?.(obj);
            changed();
            rerender();
            toast("Removed the file.", {
              action: {
                label: "Undo",
                icon: "undo",
                run: () => {
                  project.assets[path] = asset;
                  if (old !== undefined) obj[spec.key] = old;
                  changed();
                  rerender();
                },
              },
            });
          },
        },
        icon("trash"),
        el("span", { text: "Remove" }),
      ),
    );
  const where = path
    ? el(
        "small",
        { class: "hint" },
        url
          ? "In the mod: "
          : spec.fixed
            ? ""
            : "Not in this mod (a game file, or not uploaded yet): ",
        el("code", { text: path }),
      )
    : null;
  const wrap = el(
    "div",
    { class: "field field-asset" },
    el("label", { text: spec.label }),
    el(
      "div",
      { class: "asset-field " + kind },
      preview,
      el(
        "div",
        { class: "asset-side" },
        tools,
        where,
        spec.hint ? el("small", { class: "hint", text: spec.hint }) : null,
      ),
    ),
  );
  // Drop a file on the field.
  wrap.ondragover = (e) => {
    if ([...e.dataTransfer.types].includes("Files")) {
      e.preventDefault();
      wrap.classList.add("drop");
    }
  };
  wrap.ondragleave = () => wrap.classList.remove("drop");
  wrap.ondrop = (e) => {
    e.preventDefault();
    wrap.classList.remove("drop");
    upload(e.dataTransfer.files[0]);
  };
  return wrap;
}
export { isImage, isAudio };

// A window listing the mod's pictures (or sounds) to pick one: resolves to its path, or null.
export function pickAsset(kind) {
  const paths = Object.keys(project.assets)
    .filter((path) => (kind === "image" ? isImage(path) : isAudio(path)))
    .sort();
  let chosen = null;
  const done = [];
  const grid = el(
    "div",
    { class: "pick-grid" },
    ...paths.map((path) =>
      el(
        "button",
        {
          type: "button",
          class: "pick-item",
          title: path,
          onclick: () => {
            chosen = path;
            done[0]?.click();
          },
        },
        kind === "image"
          ? el("img", { src: assetURL(path), alt: "" })
          : el("span", { class: "pick-sound" }, icon("sound")),
        el("small", { text: path.split("/").pop() }),
      ),
    ),
  );
  const box = el("div", {}, grid);
  const result = ask({
    title:
      kind === "image"
        ? "Pick a picture of the mod"
        : "Pick a sound of the mod",
    icon: kind === "image" ? "image" : "sound",
    text: [box],
    buttons: [{ label: "Cancel", value: null }],
  });
  // The grid's buttons close the window through its Cancel button, after remembering the choice.
  requestAnimationFrame(() => {
    done[0] = [...document.querySelectorAll(".modal-buttons button")].pop();
  });
  return result.then(() => chosen);
}
