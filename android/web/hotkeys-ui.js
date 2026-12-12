// Imported by mobile.js, which shows hotkeysPane() in Settings and passes hotkey-* button actions to hotkeyAction().
// The key map itself (defaults, saved overrides, conflicts) lives in hotkeys.js.
// Settings > Hotkeys (user, 2026-11-24): every action of the keymap (hotkeys.js) with its two keys. Click a key, then
// press the new one: Esc cancels, Delete clears it, and a key another action already uses swaps over to it.
import * as hk from './hotkeys.js';
const esc = text =>
  String(text).replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// DEFAULTS: the built-in map, to tell which actions were changed (and enable "Reset All").
const DEFAULTS = hk.resolve(null);
// True when action `id` still has its default keys.
const isDefault = (map, id) => map[id].every((key, i) => key === DEFAULTS[id][i]);
// Single characters and arrows are never run through the translator (a "P" key is not a word).
const keyText = key => {
  const label = hk.keyLabel(key);
  return [...label].length === 1 || !key ? `<span data-no-i18n>${esc(label)}</span>` : esc(label);
};

// HTML for the Hotkeys page. Each action row has two key buttons (data-do="hotkey-bind", data-action, data-slot 0 or 1);
// an action whose first slot is `fixed` (Back) cannot be rebound there. A key shared by two actions is flagged on both rows.
export function hotkeysPane() {
  const map = hk.current(),
    clashes = hk.conflicts(map);
  // Labels of the actions that share a key with action `id`.
  const clashWith = id =>
    clashes
      .filter(clash => clash.a === id || clash.b === id)
      .map(clash => hk.action(clash.a === id ? clash.b : clash.a).label);
  const row = action => {
    const keys = map[action.id],
      others = clashWith(action.id),
      hint = hk.HINTS[action.id];
    const slot = i => {
      const fixed = action.fixed && i === 0;
      return `<button type="button" class="hotkey-key${keys[i] ? '' : ' empty'}" data-do="hotkey-bind" data-action="${action.id}" data-slot="${i}" ${fixed ? 'disabled title="Always Back"' : 'title="Click, then press a key"'}>${keyText(keys[i])}</button>`;
    };
    return `<div class="set-row hotkey-row${others.length ? ' hotkey-clash' : ''}" data-hotkey="${action.id}"><span class="set-text"><b>${esc(action.label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}${others.map(other => `<small class="hotkey-clash-note">Same key as: ${esc(other)}</small>`).join('')}</span><span class="hotkey-keys">${slot(0)}${slot(1)}<button type="button" class="hotkey-reset" data-do="hotkey-reset" data-action="${action.id}" title="Reset to default" aria-label="Reset to default" ${isDefault(map, action.id) ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg></button></span></div>`;
  };
  const changed = hk.ACTIONS.some(action => !isDefault(map, action.id));
  return `<h2>Hotkeys</h2><p class="muted">Click a key, then press the new one. Esc cancels and Delete clears it. If another action already uses that key, the two swap.</p>${hk.GROUPS.map(
    group =>
      `<section class="set-group hotkey-group"><h3>${esc(group)}</h3>${hk.ACTIONS.filter(
        action => action.group === group
      )
        .map(row)
        .join('')}</section>`
  ).join(
    ''
  )}<div class="settings-actions hotkey-actions"><button type="button" data-do="hotkey-reset-all" ${changed ? '' : 'disabled'}>Reset All Hotkeys</button></div>`;
}

// Settings actions. deps: settings (the live settings object), save(), render(), toast(text).
// Handles the data-do values hotkey-bind, hotkey-reset and hotkey-reset-all. Returns true when the action was one of these.
// Changes are stored as overrides in settings.hotkeys (saved with the settings, keep that name).
export function hotkeyAction(name, button, { settings, save, render, toast }) {
  // Saves the map as overrides of the defaults and redraws the page.
  const apply = map => {
    settings.hotkeys = hk.overrides(map);
    save();
    render();
  };
  if (name === 'hotkey-reset-all') {
    hk.stopCapture();
    apply(hk.resolve(null));
    toast('Hotkeys reset to default');
    return true;
  }
  if (name === 'hotkey-reset') {
    hk.stopCapture();
    apply(hk.reset(hk.current(), button.dataset.action));
    return true;
  }
  if (name !== 'hotkey-bind') return false;
  const id = button.dataset.action,
    slot = Number(button.dataset.slot);
  // A second click on the key that is listening stops listening.
  if (hk.capturing()) {
    const wasListening = button.classList.contains('listening');
    hk.stopCapture();
    render();
    if (wasListening) return true;
    // render() drew the page again: listen on the new button of the same slot.
    button = document.querySelector(`.hotkey-key[data-action="${id}"][data-slot="${slot}"]`);
    if (!button) return true;
  }
  button.classList.add('listening');
  button.textContent = 'Press a key…';
  // Clicking anywhere else cancels, like Esc.
  const away = event => {
    if (!event.target.closest?.('.hotkey-key.listening') && hk.capturing()) {
      hk.stopCapture();
      render();
    }
  };
  document.addEventListener('pointerdown', away, { capture: true, once: true });
  hk.captureKey(
    key => {
      document.removeEventListener('pointerdown', away, { capture: true });
      const result = hk.bind(hk.current(), id, slot, key);
      if (result.error) {
        render();
        toast("That key can't be used: Esc, Tab, Delete and the browser's F keys keep their own jobs.");
        return;
      }
      apply(result.map);
      if (result.swapped.length)
        toast(`Swapped with: ${result.swapped.map(other => hk.action(other.id).label).join(', ')}`);
    },
    () => {
      document.removeEventListener('pointerdown', away, { capture: true });
      render();
    }
  );
  return true;
}
