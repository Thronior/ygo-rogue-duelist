// In-page questions and short messages (no browser alert/confirm: the Windows and Android versions have none).
// Used by app.js, schemas.js, form.js, card-studio.js, edopro.js, deck-builder.js, blocks-editor.js, pack-pick.js,
// test-duel.js and pages/cosmetics.js, pages/mod-updates.js, pages/starter-decks.js. The CSS classes (modal-back,
// modal, modal-head, modal-buttons, toast, toast-close, #toasts) are styled in style.css.
import { icon } from './icons.js';
// Tiny DOM builder (a private copy; form.js has the shared one). Props: class, text, onXxx listeners, other attributes.
const el = (tag, props = {}, ...children) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) e.append(c);
  return e;
};

// ask({title, text, buttons: [{label, value, kind: 'primary' | 'danger'}]}) -> the clicked value (null: closed).
export function ask({ title, text, icon: name, buttons = [{ label: 'OK', value: true, kind: 'primary' }] }) {
  return new Promise(resolve => {
    const last = document.activeElement; // gets focus back when the dialog closes
    const done = value => {
      back.remove();
      removeEventListener('keydown', key, true);
      last?.focus?.();
      resolve(value);
    };
    // Capture phase so Escape closes only the dialog, not whatever page is underneath.
    const key = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(null);
      }
    };
    const row = el(
      'div',
      { class: 'modal-buttons' },
      ...buttons.map(b =>
        el('button', { type: 'button', class: b.kind || '', text: b.label, onclick: () => done(b.value) })
      )
    );
    const box = el(
      'div',
      { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      el('div', { class: 'modal-head' }, name ? icon(name, 'modal-icon ' + name) : null, el('h3', { text: title })),
      ...(Array.isArray(text) ? text : [text])
        .filter(Boolean)
        .map(t => (typeof t === 'string' ? el('p', { text: t }) : t)),
      row
    );
    const back = el(
      'div',
      {
        class: 'modal-back',
        onclick: e => {
          if (e.target === back) done(null);
        }
      },
      box
    );
    document.body.append(back);
    addEventListener('keydown', key, true);
    // Focus the primary button so Enter confirms.
    (row.querySelector('.primary') || row.querySelector('button'))?.focus();
  });
}

// Small message in the corner; stays longer (8 s) when it carries an action button such as Undo.
// toast(text, {level: 'ok' | 'error' | '', action: {label, run}, seconds})
export function toast(text, { level = '', action = null, seconds = action ? 8 : 3.5 } = {}) {
  const box =
    document.querySelector('#toasts') || document.body.appendChild(el('div', { id: 'toasts', 'aria-live': 'polite' }));
  const t = el('div', { class: 'toast ' + level }, el('span', { text }));
  if (action)
    t.append(
      el(
        'button',
        {
          type: 'button',
          text: action.label,
          onclick: () => {
            t.remove();
            action.run();
          }
        },
        action.icon ? icon(action.icon) : null
      )
    );
  t.append(
    el('button', { type: 'button', class: 'toast-close', title: 'Close', onclick: () => t.remove() }, icon('close'))
  );
  box.append(t);
  setTimeout(() => t.remove(), seconds * 1000);
}
