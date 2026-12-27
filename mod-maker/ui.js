// In-page questions and short messages (no browser alert/confirm: the Windows and Android versions have none).
// Used by app.js, schemas.js, form.js, card-studio.js, edopro.js, deck-builder.js, blocks-editor.js, pack-pick.js,
// test-duel.js and pages/cosmetics.js, pages/mod-updates.js, pages/starter-decks.js. The CSS classes (modal-back,
// modal, modal-head, modal-buttons, toast, toast-close, #toasts) are styled in style.css.
import { icon } from "./icons.js";
// Tiny DOM builder (a private copy; form.js has the shared one). Props: class, text, onXxx listeners, other attributes.
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === "class") node.className = value;
    else if (name === "text") node.textContent = value;
    else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value !== undefined && value !== null && value !== false)
      node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children.flat()) if (child != null) node.append(child);
  return node;
};

// ask({title, text, buttons: [{label, value, kind: 'primary' | 'danger'}]}) -> the clicked value (null: closed).
export function ask({
  title,
  text,
  icon: name,
  buttons = [{ label: "OK", value: true, kind: "primary" }],
}) {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement; // gets focus back when the dialog closes
    const done = (value) => {
      back.remove();
      removeEventListener("keydown", onKey, true);
      previousFocus?.focus?.();
      resolve(value);
    };
    // Capture phase so Escape closes only the dialog, not whatever page is underneath.
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        done(null);
      }
    };
    const row = el(
      "div",
      { class: "modal-buttons" },
      ...buttons.map((button) =>
        el("button", {
          type: "button",
          class: button.kind || "",
          text: button.label,
          onclick: () => done(button.value),
        }),
      ),
    );
    const box = el(
      "div",
      {
        class: "modal",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": title,
      },
      el(
        "div",
        { class: "modal-head" },
        name ? icon(name, "modal-icon " + name) : null,
        el("h3", { text: title }),
      ),
      ...(Array.isArray(text) ? text : [text])
        .filter(Boolean)
        .map((part) =>
          typeof part === "string" ? el("p", { text: part }) : part,
        ),
      row,
    );
    const back = el(
      "div",
      {
        class: "modal-back",
        onclick: (event) => {
          if (event.target === back) done(null);
        },
      },
      box,
    );
    document.body.append(back);
    addEventListener("keydown", onKey, true);
    // Focus the primary button so Enter confirms; a long dialog still opens at its top.
    (row.querySelector(".primary") || row.querySelector("button"))?.focus({
      preventScroll: true,
    });
  });
}

// Small message in the corner; stays longer (8 s) when it carries an action button such as Undo.
// toast(text, {level: 'ok' | 'error' | '', action: {label, run}, seconds})
export function toast(
  text,
  { level = "", action = null, seconds = action ? 8 : 3.5 } = {},
) {
  const box =
    document.querySelector("#toasts") ||
    document.body.appendChild(
      el("div", { id: "toasts", "aria-live": "polite" }),
    );
  const message = el("div", { class: "toast " + level }, el("span", { text }));
  if (action)
    message.append(
      el(
        "button",
        {
          type: "button",
          text: action.label,
          onclick: () => {
            message.remove();
            action.run();
          },
        },
        action.icon ? icon(action.icon) : null,
      ),
    );
  message.append(
    el(
      "button",
      {
        type: "button",
        class: "toast-close",
        title: "Close",
        onclick: () => message.remove(),
      },
      icon("close"),
    ),
  );
  box.append(message);
  setTimeout(() => message.remove(), seconds * 1000);
}
