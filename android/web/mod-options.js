// Mod options (user 2026-12-09, Mod Maker batch 2 item 6): switches a mod offers its players, set in the game's Mod
// Manager. mod.json "options": [{"id", "label", "type": "bool" | "choice" | "number", "default", "choices", "min", "max"}].
// The player's values are stored on the installed mod's record (mod-store.js, record.options); rules and events read
// them with the condition {"option": {"id": "hard", "is": true}} (mod-conditions.js, mod_events.py). No imports: the
// manifest check, the loader, the merge and the Mod Manager all use it.
// Imported by mod-format.js, mod-loader.js, mod-manager.js, mod-events.js, mod-events-merge.js, mod-conditions.js
// and the Mod Maker.
const OPTION_ID = /^[a-z0-9_]{1,30}$/;
export const OPTION_TYPES = ['bool', 'choice', 'number'];

// The options as the game keeps them, from whatever mod.json says (bad entries are left out).
export function cleanOptions(list) {
  if (!Array.isArray(list)) return [];
  const out = [],
    seen = new Set();
  for (const o of list.slice(0, 20)) {
    if (
      !o ||
      typeof o !== 'object' ||
      !OPTION_ID.test(String(o.id || '')) ||
      seen.has(o.id) ||
      !OPTION_TYPES.includes(o.type)
    )
      continue;
    const opt = { id: o.id, label: String(o.label || o.id).slice(0, 80), type: o.type };
    if (o.hint) opt.hint = String(o.hint).slice(0, 200);
    if (o.type === 'bool') opt.default = o.default === true;
    if (o.type === 'choice') {
      opt.choices = (Array.isArray(o.choices) ? o.choices : [])
        .slice(0, 20)
        .map(c =>
          c && typeof c === 'object'
            ? { value: String(c.value ?? ''), label: String(c.label ?? c.value ?? '').slice(0, 60) }
            : { value: String(c), label: String(c).slice(0, 60) }
        )
        .filter(c => c.value);
      if (!opt.choices.length) continue;
      opt.default = opt.choices.some(c => c.value === String(o.default)) ? String(o.default) : opt.choices[0].value;
    }
    if (o.type === 'number') {
      for (const k of ['min', 'max', 'step'])
        if (Number.isFinite(Number(o[k])) && o[k] !== '' && o[k] != null) opt[k] = Number(o[k]);
      opt.default = fitNumber(opt, Number.isFinite(Number(o.default)) ? Number(o.default) : (opt.min ?? 0));
    }
    seen.add(o.id);
    out.push(opt);
  }
  return out;
}
// Clamps v to the option's min/max (missing bounds do not limit).
const fitNumber = (o, v) => Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, v));

// Whether a value fits an option (a stored value that no longer fits falls back to the default).
export function validOption(o, v) {
  if (o.type === 'bool') return typeof v === 'boolean';
  if (o.type === 'choice') return typeof v === 'string' && o.choices.some(c => c.value === v);
  return typeof v === 'number' && Number.isFinite(v) && v === fitNumber(o, v);
}

// {option id: value} of an installed mod: the player's values, or the defaults.
export function optionValues(mod) {
  const spec = cleanOptions(mod?.manifest?.options),
    saved = mod?.options || {};
  return Object.fromEntries(spec.map(o => [o.id, validOption(o, saved[o.id]) ? saved[o.id] : o.default]));
}

// The Mod Manager's options window (mod-manager.js): one field per option, then Save.
export function optionsMarkup(mod, esc) {
  const spec = cleanOptions(mod?.manifest?.options),
    values = optionValues(mod);
  // One option's input: checkbox, select or number field, marked data-mod-option="<id>".
  const field = o => {
    const v = values[o.id],
      name = `data-mod-option="${esc(o.id)}"`;
    const input =
      o.type === 'bool'
        ? `<input type="checkbox" ${name}${v ? ' checked' : ''}>`
        : o.type === 'choice'
          ? `<select ${name}>${o.choices.map(c => `<option value="${esc(c.value)}"${c.value === v ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select>`
          : `<input type="number" ${name} value="${esc(v)}"${o.min !== undefined ? ` min="${o.min}"` : ''}${o.max !== undefined ? ` max="${o.max}"` : ''}${o.step !== undefined ? ` step="${o.step}"` : ''}>`;
    return `<label class="mod-option"><span>${esc(o.label)}</span>${input}${o.hint ? `<small class="muted">${esc(o.hint)}</small>` : ''}</label>`;
  };
  return `<div class="mod-options">${spec.map(field).join('')}</div><p class="muted">Changes apply after the game restarts. Online rooms pair only players with the same mod options.</p>`;
}
// Reads the values the player set in the options window; invalid input falls back (numbers are clamped, others use the default).
export function readOptionInputs(root, mod) {
  const out = {};
  for (const o of cleanOptions(mod?.manifest?.options)) {
    const el = root.querySelector(`[data-mod-option="${o.id}"]`);
    if (!el) continue;
    const v = o.type === 'bool' ? el.checked : o.type === 'choice' ? el.value : Number(el.value);
    out[o.id] = validOption(o, v)
      ? v
      : o.type === 'number' && Number.isFinite(v)
        ? Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, v))
        : o.default;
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
  for (const v of list.slice(0, 50)) {
    if (!v || typeof v !== 'object' || !VAR_ID.test(String(v.id || '')) || seen.has(v.id)) continue;
    const clean = {
      id: v.id,
      label: String(v.label || v.id).slice(0, 80),
      keep: v.keep === true,
      start: Number.isFinite(Number(v.start)) ? Number(v.start) : 0
    };
    for (const k of ['min', 'max'])
      if (v[k] !== '' && v[k] != null && Number.isFinite(Number(v[k]))) clean[k] = Number(v[k]);
    seen.add(v.id);
    out.push(clean);
  }
  return out;
}
// A variable's value: the run's or the device's (profile) value, else its start. vars: the mod's cleaned list.
export function variableValue(vars, run, profile, mod, name) {
  const spec = (vars || []).find(v => v.id === name),
    key = `${mod}:${name}`,
    store = spec?.keep ? profile?.mod_vars : run?.mod_vars;
  const value = Number(store?.[key]);
  return Number.isFinite(value) ? value : (spec?.start ?? 0);
}
