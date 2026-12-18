// Forms for mod files: a field list describes one JSON object, and the form edits that object in place.
// Field: {key, label, type, hint, options, fields, show, placeholder, min, max, step, after, narrow}
//   text, textarea, number, bool, select (options: [[value,label]] or a function), ids (comma-separated numbers),
//   strings (comma-separated text), json (any JSON), list (array of objects: fields), map (object of objects keyed by
//   the user: fields, keyLabel), block (an effect block {k, ...parameters}: options = block list), custom (render fn),
//   section (a heading), code (a code file of the mod, see codeField), asset (a picture or sound, see assetField).
// Empty values are removed, so exported mods hold only what the maker set.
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

export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const el = (tag, props = {}, ...children) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false)
      e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null) e.append(c);
  return e;
};
export { el };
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

let changed = () => {};
export function onChange(fn) {
  changed = fn;
}
export const markChanged = () => changed();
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
const optionEls = (opts) => {
  const out = [],
    groups = new Map();
  for (const o of opts) {
    const e = el("option", { value: String(o[0]), text: o[1] });
    if (!o[2]) {
      out.push(e);
      continue;
    }
    let g = groups.get(o[2]);
    if (!g) {
      g = el("optgroup", { label: o[2] });
      groups.set(o[2], g);
      out.push(g);
    }
    g.append(e);
  }
  return out;
};
const optionsOf = (spec, obj) =>
  (typeof spec.options === "function" ? spec.options(obj) : spec.options) || [];

// Which list items are open, kept across re-renders (a re-render must not fold what the maker is editing).
const openState = new WeakMap();
let revealed = null;
export function reveal(item) {
  openState.set(item, true);
  revealed = item;
}
const queries = new Map();
// A stable object per (object, field), so a code box's open state is not its owner's.
const subs = new WeakMap();
const sub = (obj, key) => {
  let m = subs.get(obj);
  if (!m) subs.set(obj, (m = {}));
  return (m[key] ??= {});
};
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

// Renders the fields of `obj` into a new element. rerender() rebuilds the whole form (after a structural change).
export function form(fields, obj, rerender) {
  const box = el("div", { class: "form" });
  for (const spec of fields) {
    if (spec.show && !spec.show(obj)) continue;
    const f = field(spec, obj, rerender);
    if ((WIDE.has(spec.type) && !spec.narrow) || spec.wide)
      f.classList.add("wide");
    box.append(f);
  }
  return box;
}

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
    case "textarea": // spec.base: the text the box starts with when nothing is saved (a changed game card shows its own text, ready to
    // edit; user, Dec 13). Text left the same as the base is not saved, so only a real change changes the card.
    {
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
          optionsOf(spec, obj).map((o) => (Array.isArray(o) ? o : [o, o])),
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
          opts = optionsOf(spec, obj).map((o) =>
            Array.isArray(o) ? o : [o, o],
          ),
          name = (v) => opts.find((o) => String(o[0]) === String(v))?.[1];
        // spec.create {label, run(obj) -> a new value or null}: a last menu choice that makes a new value (New archetype…).
        const pick = el(
          "select",
          { "aria-label": spec.addLabel || "Add…" },
          el("option", { value: "", text: spec.addLabel || "Add…" }),
          ...optionEls(
            opts.filter((o) => !list.some((v) => String(v) === String(o[0]))),
          ),
          spec.create
            ? el("option", { value: "\u0000new", text: spec.create.label })
            : null,
        );
        pick.onchange = async () => {
          if (!pick.value) return;
          let v;
          if (pick.value === "\u0000new") {
            pick.value = "";
            v = await spec.create.run(obj);
            if (v == null || list.some((x) => String(x) === String(v))) {
              draw();
              return;
            }
          } else {
            const o = opts.find((o) => String(o[0]) === pick.value);
            v = o ? o[0] : pick.value;
          }
          clean(obj, spec.key, [...list, v]);
          changed();
          draw();
        };
        box.replaceChildren(
          el(
            "div",
            { class: "chips-edit" },
            ...list.map((v) =>
              el(
                "span",
                {
                  class: "chip" + (name(v) ? "" : " chip-unknown"),
                  title: name(v) ? "" : "Not known any more",
                },
                el("span", { text: name(v) || String(v) }),
                el(
                  "button",
                  {
                    type: "button",
                    class: "icon-button",
                    title: `Take ${name(v) || v} out`,
                    onclick: () => {
                      const next = list.filter((x) => x !== v);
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
      input.onchange = () => {
        const parts = input.value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        clean(
          obj,
          spec.key,
          spec.type === "ids"
            ? parts.map((p) => {
                const m = /\((\d+)\)\s*$/.exec(p);
                return m ? Number(m[1]) : isNaN(Number(p)) ? p : Number(p);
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
        } catch (e) {
          bad.textContent = "Not valid JSON yet: " + e.message;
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
  if (count > 5) {
    const q = el("input", {
      type: "search",
      class: "list-search",
      placeholder: "Find…",
      "aria-label": "Find in " + (spec.label || spec.key),
    });
    q.value = queries.get(spec.label) || "";
    const filter = () => {
      const t = q.value.trim().toLowerCase();
      queries.set(spec.label, q.value);
      for (const r of rows()) r.hidden = !!t && !r.dataset.find.includes(t);
      const w = rows()[0]?.closest(".list");
      if (w) syncFolders(w);
    };
    q.oninput = filter;
    queueMicrotask(filter);
    head.append(q);
  }
  if (count > 1)
    head.append(
      iconButton("down", "Unfold all", () => {
        for (const r of rows()) r.open = true;
      }),
      iconButton("up", "Fold all", () => {
        for (const r of rows()) r.open = false;
      }),
    );
  return head;
}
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
    .map((x, i) => i)
    .filter((i) => !spec.filter || spec.filter(items[i]));
  wrap.append(listHead(spec, shown.length, () => rows));
  if (hint) wrap.append(hint);
  shown.forEach((i, v) => {
    const item = items[i],
      title = spec.title
        ? spec.title(item, v)
        : `${spec.itemLabel || "Item"} ${v + 1}`;
    const move = (to, e) => {
      e.preventDefault();
      [items[to], items[i]] = [items[i], items[to]];
      changed();
      rerender();
    };
    const badge = spec.badge?.(item);
    // A one-line summary of what the item does (help.js SUMMARIES: events and rules), kept up to date as it is edited.
    const sum =
      spec.summary ||
      (spec.itemLabel === "Event" || spec.itemLabel === "Rule"
        ? SUMMARIES[spec.itemLabel === "Event" ? "events" : "rules"]
        : null);
    const sumEl = sum
      ? el("span", { class: "item-sum", text: sum(item) })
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
        sumEl,
        badge
          ? el("span", { class: "chip " + (badge[1] || ""), text: badge[0] })
          : null,
        el(
          "span",
          { class: "item-tools" },
          iconButton("up", "Move up", (e) => move(shown[v - 1], e)),
          iconButton("down", "Move down", (e) => move(shown[v + 1], e)),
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
    row.querySelectorAll(".item-tools button")[0].disabled = v === 0;
    row.querySelectorAll(".item-tools button")[1].disabled =
      v === shown.length - 1;
    row.dataset.find = title.toLowerCase();
    if (sumEl) {
      const update = () => {
        sumEl.textContent = sum(item);
      };
      row.addEventListener("input", update);
      row.addEventListener("change", update);
    }
    openRow(row, item, spec.open !== false && shown.length < 4);
    row.append(form(spec.fields, item, rerender));
    rows.push(row);
    if (!spec.folders) wrap.append(row);
  });
  // Folders (folders.js, spec.folders): the rows grouped under collapsible folder heads.
  if (spec.folders)
    wrap.append(
      ...groupRows(
        shown.map((i, v) => [items[i], rows[v]]),
        {
          scope: spec.key + ":" + (spec.label || ""),
          addLabel: spec.addLabel,
          onRename: (old, name) => {
            for (const x of items) if (folderOf(x) === old) x.folder = name;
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

function map(spec, obj, rerender, hint) {
  const entries = obj[spec.key] || {},
    keys = Object.keys(entries).filter((k) => !k.startsWith("_")),
    wrap = el("fieldset", { class: "list" }),
    rows = [];
  wrap.append(listHead(spec, keys.length, () => rows));
  if (hint) wrap.append(hint);
  for (const key of keys) {
    const value = entries[key];
    // spec.keyOptions: the key is picked from a dropdown of names (a game duelist, relic, pack...) rather than typed.
    const opts = spec.keyOptions ? spec.keyOptions() : null;
    const keyInput = opts
      ? el(
          "select",
          { class: "map-key", "aria-label": spec.keyLabel || "Key" },
          ...optionEls(
            (opts.some(([v]) => String(v) === key) ? [] : [[key, key]])
              .concat(opts)
              .filter(([v]) => String(v) === key || !(String(v) in entries)),
          ),
        )
      : el("input", {
          type: "text",
          value: key,
          class: "map-key",
          "aria-label": spec.keyLabel || "Key",
        });
    keyInput.value = key;
    if (spec.keyList && !opts) keyInput.setAttribute("list", spec.keyList);
    keyInput.onclick = (e) => e.preventDefault();
    keyInput.onkeydown = (e) => {
      if (e.key === " " || e.key === "Enter") e.stopPropagation();
    };
    keyInput.onchange = () => {
      let next = keyInput.value.trim();
      const m = /\((\d+)\)\s*$/.exec(next);
      if (m && spec.keyNumeric) next = m[1];
      if (!next || next === key || next in entries) {
        keyInput.value = key;
        return;
      }
      const out = {};
      for (const [k, v] of Object.entries(entries))
        out[k === key ? next : k] = v;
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
    openRow(row, value, keys.length < 4);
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
            const k = await spec.pickKey(Object.keys(entries));
            if (!k || k in entries) return;
            const item = spec.make ? spec.make(k) : spec.fields ? {} : "";
            entries[k] = item;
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
      ...optionEls(spec.keyOptions().filter(([v]) => !(String(v) in entries))),
    );
    pick.onchange = () => {
      const k = pick.value;
      if (!k) return;
      const item = spec.make ? spec.make(k) : spec.fields ? {} : "";
      entries[k] = item;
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
          let k = spec.newKey || "new",
            n = 1;
          while (`${k}${n > 1 ? n : ""}` in entries) n++;
          const item = spec.make ? spec.make() : spec.fields ? {} : "";
          entries[`${k}${n > 1 ? n : ""}`] = item;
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

// One effect block: the block select, its text, and its parameters as JSON.
function block(spec, obj, rerender) {
  const wrap = el("div", { class: "field block-field" }),
    blocks = optionsOf(spec, obj),
    current = blocks.find((b) => b.key === obj.k);
  const select = el("select", { "aria-label": "Block" });
  select.append(el("option", { value: "", text: "— choose a block —" }));
  for (const b of blocks)
    select.append(
      el("option", {
        value: b.key,
        text: (b.label ? b.label + " · " : "") + b.key,
      }),
    );
  select.value = obj.k || "";
  select.onchange = () => {
    for (const k of Object.keys(obj)) delete obj[k];
    if (select.value) {
      obj.k = select.value;
      const b = blocks.find((x) => x.key === select.value);
      Object.assign(obj, b?.example || {});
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
      const p = area.value.trim() ? JSON.parse(area.value) : {};
      for (const key of Object.keys(obj)) if (key !== "k") delete obj[key];
      Object.assign(obj, p);
      bad.textContent = "";
      changed();
    } catch (e) {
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
export const LANG = {
  lua: "Lua",
  js: "JavaScript",
  mjs: "JavaScript",
  py: "Python",
  css: "CSS",
  txt: "Text",
  md: "Text",
};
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
  const grow = () => {
    area.rows =
      rows || Math.min(32, Math.max(8, area.value.split("\n").length + 1));
  };
  grow();
  const lines = el("small", { class: "muted" });
  const count = () => {
    const n = area.value ? area.value.split("\n").length : 0;
    lines.textContent = n
      ? `${n} line${n === 1 ? "" : "s"}`
      : "Empty: nothing is exported";
  };
  count();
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
    const f = pick.files[0];
    pick.value = "";
    if (!f) return;
    area.value = await f.text();
    set(area.value);
    toast(`Loaded ${f.name}.`, { level: "ok" });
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
    const p = el("input", {
      type: "text",
      value: path || "",
      placeholder: spec.placeholder || "rules/my-rule.lua",
      "aria-label": "File",
    });
    const ext = spec.ext || ".lua",
      lang = LANG[ext.slice(1)] || ext.slice(1);
    p.onchange = () => {
      const v = p.value.trim().replace(/^\/+/, "");
      if (v && !v.toLowerCase().endsWith(ext)) {
        toast(`A ${lang} file ends in ${ext}`, { level: "error" });
        p.value = path || "";
        return;
      }
      if (path && v && project.text[path] && !project.text[v]) {
        project.text[v] = project.text[path];
        delete project.text[path];
      }
      clean(obj, spec.pathKey, v || undefined);
      rerender();
    };
    box.append(el("div", { class: "field" }, el("label", { text: "File" }), p));
    if (!path) {
      box.append(
        el(
          "button",
          {
            type: "button",
            class: "add",
            onclick: () => {
              const v = spec.newPath(obj);
              obj[spec.pathKey] = v;
              project.text[v] ??= spec.template?.(obj) || "";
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
  const upload = async (f) => {
    if (!f) return;
    if (
      (kind === "image" && !/^image\//.test(f.type)) ||
      (kind === "audio" && !/^audio\//.test(f.type) && !isAudio(f.name))
    ) {
      toast(
        kind === "image"
          ? "Pick a picture (PNG, JPG, WebP or GIF)."
          : "Pick a sound (MP3, WAV, OGG or M4A).",
        { level: "error" },
      );
      return;
    }
    if (spec.square) {
      try {
        const sq = await squareImage(
          f,
          spec.square === true ? 512 : spec.square,
        );
        if (sq.cropped)
          toast("Cropped to a square (the middle of the picture).");
        f = sq.file;
      } catch {
        toast("That picture could not be read.", { level: "error" });
        return;
      }
    }
    if (spec.maxBytes && f.size > spec.maxBytes) {
      toast(`Too large: up to ${Math.round(spec.maxBytes / 1024)} KB.`, {
        level: "error",
      });
      return;
    }
    const next = spec.suggest
      ? spec.suggest(obj, f, extOf(f))
      : `${spec.folder || "assets/"}${f.name}`;
    if (!next) {
      toast(spec.need || "Fill in the fields above first.", { level: "error" });
      return;
    }
    if (spec.own && path && path !== next) removeAsset(path);
    await addAsset(next, f);
    if (!spec.fixed)
      obj[spec.key] = spec.toValue ? spec.toValue(next, obj) : next;
    spec.uploaded?.(obj, next);
    changed();
    rerender();
  };
  pick.onchange = () => {
    const f = pick.files[0];
    pick.value = "";
    upload(f);
  };
  // A file already in the mod (Pictures & sounds): a field that owns its file gets a copy at its own path; any other
  // field just points at the file.
  const useFile = async (chosen) => {
    if (!chosen) return;
    if (spec.own || spec.fixed || spec.square) {
      const a = project.assets[chosen];
      await upload(
        new File([a.bytes], chosen.split("/").pop(), { type: a.type }),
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
    Object.keys(project.assets).some((p) =>
      kind === "image" ? isImage(p) : isAudio(p),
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
            const a = removeAsset(path),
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
                  project.assets[path] = a;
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
    .filter((p) => (kind === "image" ? isImage(p) : isAudio(p)))
    .sort();
  let chosen = null;
  const done = [];
  const grid = el(
    "div",
    { class: "pick-grid" },
    ...paths.map((p) =>
      el(
        "button",
        {
          type: "button",
          class: "pick-item",
          title: p,
          onclick: () => {
            chosen = p;
            done[0]?.click();
          },
        },
        kind === "image"
          ? el("img", { src: assetURL(p), alt: "" })
          : el("span", { class: "pick-sound" }, icon("sound")),
        el("small", { text: p.split("/").pop() }),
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
