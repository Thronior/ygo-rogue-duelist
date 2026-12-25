// Mod options (user 2026-12-09, Mod Maker batch 2 item 6): switches a mod offers its players, set in the game's Mod
// Manager. mod.json "options": [{"id", "label", "type": "bool" | "choice" | "number", "default", "choices", "min", "max"}].
// The player's values are stored on the installed mod's record (mod-store.js, record.options); rules and events read
// them with the condition {"option": {"id": "hard", "is": true}} (mod-conditions.js, mod_events.py). No imports: the
// manifest check, the loader, the merge and the Mod Manager all use it.
// Imported by mod-format.js, mod-loader.js, mod-manager.js, mod-events.js, mod-events-merge.js, mod-conditions.js
// and the Mod Maker.
const OPTION_ID = /^[a-z0-9_]{1,30}$/;
export const OPTION_TYPES = ["bool", "choice", "number"];
const MAX_OPTIONS = 20; // options kept from one mod.json
const MAX_CHOICES = 20; // choices kept for one choice option
const LABEL_LIMIT = 80; // characters of an option's or variable's label
const HINT_LIMIT = 200; // characters of an option's hint
const CHOICE_LABEL_LIMIT = 60; // characters of a choice's label
const MAX_VARIABLES = 50; // variables kept from one mod.json

// The options as the game keeps them, from whatever mod.json says (bad entries are left out).
export function cleanOptions(list) {
  if (!Array.isArray(list)) return [];
  const out = [],
    seen = new Set();
  for (const entry of list.slice(0, MAX_OPTIONS)) {
    if (
      !entry ||
      typeof entry !== "object" ||
      !OPTION_ID.test(String(entry.id || "")) ||
      seen.has(entry.id) ||
      !OPTION_TYPES.includes(entry.type)
    )
      continue;
    const option = {
      id: entry.id,
      label: String(entry.label || entry.id).slice(0, LABEL_LIMIT),
      type: entry.type,
    };
    if (entry.hint) option.hint = String(entry.hint).slice(0, HINT_LIMIT);
    if (entry.type === "bool") option.default = entry.default === true;
    if (entry.type === "choice") {
      option.choices = (Array.isArray(entry.choices) ? entry.choices : [])
        .slice(0, MAX_CHOICES)
        .map((choice) =>
          choice && typeof choice === "object"
            ? {
                value: String(choice.value ?? ""),
                label: String(choice.label ?? choice.value ?? "").slice(
                  0,
                  CHOICE_LABEL_LIMIT,
                ),
              }
            : {
                value: String(choice),
                label: String(choice).slice(0, CHOICE_LABEL_LIMIT),
              },
        )
        .filter((choice) => choice.value);
      if (!option.choices.length) continue;
      option.default = option.choices.some(
        (choice) => choice.value === String(entry.default),
      )
        ? String(entry.default)
        : option.choices[0].value;
    }
    if (entry.type === "number") {
      for (const bound of ["min", "max", "step"])
        if (
          Number.isFinite(Number(entry[bound])) &&
          entry[bound] !== "" &&
          entry[bound] != null
        )
          option[bound] = Number(entry[bound]);
      option.default = fitNumber(
        option,
        Number.isFinite(Number(entry.default))
          ? Number(entry.default)
          : (option.min ?? 0),
      );
    }
    seen.add(entry.id);
    out.push(option);
  }
  return out;
}
// Clamps value to the option's min/max (missing bounds do not limit).
const fitNumber = (option, value) =>
  Math.min(option.max ?? Infinity, Math.max(option.min ?? -Infinity, value));

// Whether a value fits an option (a stored value that no longer fits falls back to the default).
export function validOption(option, value) {
  if (option.type === "bool") return typeof value === "boolean";
  if (option.type === "choice")
    return (
      typeof value === "string" &&
      option.choices.some((choice) => choice.value === value)
    );
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value === fitNumber(option, value)
  );
}

// {option id: value} of an installed mod: the player's values, or the defaults.
export function optionValues(mod) {
  const spec = cleanOptions(mod?.manifest?.options),
    saved = mod?.options || {};
  return Object.fromEntries(
    spec.map((option) => [
      option.id,
      validOption(option, saved[option.id]) ? saved[option.id] : option.default,
    ]),
  );
}

// The Mod Manager's options window (mod-manager.js): one field per option, then Save.
export function optionsMarkup(mod, esc) {
  const spec = cleanOptions(mod?.manifest?.options),
    values = optionValues(mod);
  // One option's input: checkbox, select or number field, marked data-mod-option="<id>".
  const field = (option) => {
    const value = values[option.id],
      name = `data-mod-option="${esc(option.id)}"`;
    const input =
      option.type === "bool"
        ? `<input type="checkbox" ${name}${value ? " checked" : ""}>`
        : option.type === "choice"
          ? `<select ${name}>${option.choices.map((choice) => `<option value="${esc(choice.value)}"${choice.value === value ? " selected" : ""}>${esc(choice.label)}</option>`).join("")}</select>`
          : `<input type="number" ${name} value="${esc(value)}"${option.min !== undefined ? ` min="${option.min}"` : ""}${option.max !== undefined ? ` max="${option.max}"` : ""}${option.step !== undefined ? ` step="${option.step}"` : ""}>`;
    return `<label class="mod-option"><span>${esc(option.label)}</span>${input}${option.hint ? `<small class="muted">${esc(option.hint)}</small>` : ""}</label>`;
  };
  return `<div class="mod-options">${spec.map(field).join("")}</div><p class="muted">Changes apply after the game restarts. Online rooms pair only players with the same mod options.</p>`;
}
// Reads the values the player set in the options window; invalid input falls back (numbers are clamped, others use the default).
export function readOptionInputs(root, mod) {
  const out = {};
  for (const option of cleanOptions(mod?.manifest?.options)) {
    const input = root.querySelector(`[data-mod-option="${option.id}"]`);
    if (!input) continue;
    const value =
      option.type === "bool"
        ? input.checked
        : option.type === "choice"
          ? input.value
          : Number(input.value);
    out[option.id] = validOption(option, value)
      ? value
      : option.type === "number" && Number.isFinite(value)
        ? Math.min(
            option.max ?? Infinity,
            Math.max(option.min ?? -Infinity, value),
          )
        : option.default;
  }
  return out;
}

// Variables (电狗 on Discord, Dec 11: "Any chance for us to get \"variables\" for the modmaker?"): numbers a mod keeps,
// declared in mod.json "variables": [{"id", "label", "keep": true (kept across runs on this device; else this run only),
// "start", "min", "max"}]. Actions change them ({"var": {"name": "stars", "add": 1}}), conditions read them
// ({"var": {"name": "stars", "min": 3}}) and texts show them ("{var:stars}"); mod_events.py keeps the values.
export const VAR_ID = /^[a-z][a-z0-9_]{0,39}$/;
// The mod.json "variables" list, checked: at most 50, valid unique ids, label, keep, start and optional min/max.
export function cleanVariables(list) {
  if (!Array.isArray(list)) return [];
  const out = [],
    seen = new Set();
  for (const variable of list.slice(0, MAX_VARIABLES)) {
    if (
      !variable ||
      typeof variable !== "object" ||
      !VAR_ID.test(String(variable.id || "")) ||
      seen.has(variable.id)
    )
      continue;
    const clean = {
      id: variable.id,
      label: String(variable.label || variable.id).slice(0, LABEL_LIMIT),
      keep: variable.keep === true,
      start: Number.isFinite(Number(variable.start))
        ? Number(variable.start)
        : 0,
    };
    for (const bound of ["min", "max"])
      if (
        variable[bound] !== "" &&
        variable[bound] != null &&
        Number.isFinite(Number(variable[bound]))
      )
        clean[bound] = Number(variable[bound]);
    seen.add(variable.id);
    out.push(clean);
  }
  return out;
}
// A variable's value: the run's or the device's (profile) value, else its start. vars: the mod's cleaned list.
export function variableValue(vars, run, profile, mod, name) {
  const spec = (vars || []).find((variable) => variable.id === name),
    key = `${mod}:${name}`,
    store = spec?.keep ? profile?.mod_vars : run?.mod_vars;
  const value = Number(store?.[key]);
  return Number.isFinite(value) ? value : (spec?.start ?? 0);
}

// Dec 24 (tKwNw's All-in-One and UMC read these by importing bundled game files, which 0.2.67 renamed per build): what
// a code mod's api.options and api.mods are (mod-loader.js startCodeMods, docs/modding/MODDING.md "Code"). Plain
// frozen copies of this start's values: options apply after a restart, so they never change while the game runs.
export function codeModFacts(mods, mod) {
  const list = mods.map((loaded, order) =>
    Object.freeze({
      id: loaded.id,
      name: loaded.manifest?.name || loaded.id,
      version: loaded.manifest?.version || "",
      order,
    }),
  );
  return {
    options: Object.freeze(optionValues(mod)),
    mods: Object.freeze(list),
  };
}
