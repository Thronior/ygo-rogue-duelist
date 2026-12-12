// Mod options (user 2026-12-09, Mod Maker batch 2 item 6): switches a mod offers its players, set in the game's Mod
// Manager. mod.json "options": [{"id", "label", "type": "bool" | "choice" | "number", "default", "choices", "min", "max"}].
// The player's values are stored on the installed mod's record (mod-store.js, record.options); rules and events read
// them with the condition {"option": {"id": "hard", "is": true}} (mod-conditions.js, mod_events.py). No imports: the
// manifest check, the loader, the merge and the Mod Manager all use it. This file is the Mod Maker's own copy
// (lib/mod-format.js imports it); the game uses android/web/mod-options.js (mod-loader.js, mod-format.js,
// mod-events-merge.js, mod-manager.js), so a change to the rules must be made in both.
// An option id: 1-30 lowercase letters, digits or "_".
const OPTION_ID = /^[a-z0-9_]{1,30}$/;
// At most this many options per mod, and this many choices per "choice" option; the rest are left out.
const MAX_OPTIONS = 20;
const MAX_CHOICES = 20;
export const OPTION_TYPES = ['bool', 'choice', 'number'];

// The options as the game keeps them, from whatever mod.json says (bad entries are left out).
export function cleanOptions(list) {
  if (!Array.isArray(list)) return [];
  const out = [],
    seen = new Set();
  for (const raw of list.slice(0, MAX_OPTIONS)) {
    if (
      !raw ||
      typeof raw !== 'object' ||
      !OPTION_ID.test(String(raw.id || '')) ||
      seen.has(raw.id) ||
      !OPTION_TYPES.includes(raw.type)
    )
      continue;
    const option = { id: raw.id, label: String(raw.label || raw.id).slice(0, 80), type: raw.type };
    if (raw.hint) option.hint = String(raw.hint).slice(0, 200);
    if (raw.type === 'bool') option.default = raw.default === true;
    if (raw.type === 'choice') {
      option.choices = (Array.isArray(raw.choices) ? raw.choices : [])
        .slice(0, MAX_CHOICES)
        .map(choice =>
          choice && typeof choice === 'object'
            ? { value: String(choice.value ?? ''), label: String(choice.label ?? choice.value ?? '').slice(0, 60) }
            : { value: String(choice), label: String(choice).slice(0, 60) }
        )
        .filter(choice => choice.value);
      if (!option.choices.length) continue;
      option.default = option.choices.some(choice => choice.value === String(raw.default))
        ? String(raw.default)
        : option.choices[0].value;
    }
    if (raw.type === 'number') {
      for (const key of ['min', 'max', 'step'])
        if (Number.isFinite(Number(raw[key])) && raw[key] !== '' && raw[key] != null) option[key] = Number(raw[key]);
      option.default = fitNumber(
        option,
        Number.isFinite(Number(raw.default)) ? Number(raw.default) : (option.min ?? 0)
      );
    }
    seen.add(raw.id);
    out.push(option);
  }
  return out;
}
// Clamps value into the option's min..max (either may be missing).
const fitNumber = (option, value) => Math.min(option.max ?? Infinity, Math.max(option.min ?? -Infinity, value));

// Whether a value fits an option (a stored value that no longer fits falls back to the default).
export function validOption(option, value) {
  if (option.type === 'bool') return typeof value === 'boolean';
  if (option.type === 'choice')
    return typeof value === 'string' && option.choices.some(choice => choice.value === value);
  return typeof value === 'number' && Number.isFinite(value) && value === fitNumber(option, value);
}

// {option id: value} of an installed mod: the player's values, or the defaults.
export function optionValues(mod) {
  const spec = cleanOptions(mod?.manifest?.options),
    saved = mod?.options || {};
  return Object.fromEntries(
    spec.map(option => [option.id, validOption(option, saved[option.id]) ? saved[option.id] : option.default])
  );
}

// The Mod Manager's options window (mod-manager.js): one field per option, then Save.
export function optionsMarkup(mod, esc) {
  const spec = cleanOptions(mod?.manifest?.options),
    values = optionValues(mod);
  // One label per option; the input's data-mod-option="<id>" is how readOptionInputs finds it again.
  const field = option => {
    const value = values[option.id],
      attribute = `data-mod-option="${esc(option.id)}"`;
    const input =
      option.type === 'bool'
        ? `<input type="checkbox" ${attribute}${value ? ' checked' : ''}>`
        : option.type === 'choice'
          ? `<select ${attribute}>${option.choices.map(choice => `<option value="${esc(choice.value)}"${choice.value === value ? ' selected' : ''}>${esc(choice.label)}</option>`).join('')}</select>`
          : `<input type="number" ${attribute} value="${esc(value)}"${option.min !== undefined ? ` min="${option.min}"` : ''}${option.max !== undefined ? ` max="${option.max}"` : ''}${option.step !== undefined ? ` step="${option.step}"` : ''}>`;
    return `<label class="mod-option"><span>${esc(option.label)}</span>${input}${option.hint ? `<small class="muted">${esc(option.hint)}</small>` : ''}</label>`;
  };
  return `<div class="mod-options">${spec.map(field).join('')}</div><p class="muted">Changes apply after the game restarts. Online rooms pair only players with the same mod options.</p>`;
}
// Reads the values the player set in the options window; invalid input falls back (numbers are clamped, others use the default).
export function readOptionInputs(root, mod) {
  const out = {};
  for (const option of cleanOptions(mod?.manifest?.options)) {
    const input = root.querySelector(`[data-mod-option="${option.id}"]`);
    if (!input) continue;
    const value = option.type === 'bool' ? input.checked : option.type === 'choice' ? input.value : Number(input.value);
    out[option.id] = validOption(option, value)
      ? value
      : option.type === 'number' && Number.isFinite(value)
        ? Math.min(option.max ?? Infinity, Math.max(option.min ?? -Infinity, value))
        : option.default;
  }
  return out;
}
