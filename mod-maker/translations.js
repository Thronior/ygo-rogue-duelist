// A card's or relic's name and text in other languages, kept in i18n/<lang>.json under "cards" (by card ID) or "relics"
// (by key): [name, text]. Drawn on the card or relic itself and on the Translations page (app.js), so a modder needs no
// separate mod per language (Makiki Maki on Discord, Dec 26, for relics).
import { el, markChanged } from "./form.js";
import { icon } from "./icons.js";
import { allLanguages, project } from "./store.js";

const NAME = 0,
  TEXT = 1;
const path = (lang) => `i18n/${lang}.json`;

// The saved [name, text] of a card or relic in a language, empty strings where there is none.
export const savedTexts = (kind, id, lang) =>
  project.files[path(lang)]?.[kind]?.[id] || ["", ""];
function save(kind, id, lang, part, value) {
  const texts = ((project.files[path(lang)] ??= {})[kind] ??= {}),
    row = [...(texts[id] || ["", ""])];
  row[part] = value;
  if (row.some(Boolean)) texts[id] = row;
  else delete texts[id];
  if (!Object.keys(texts).length) delete project.files[path(lang)][kind];
  markChanged();
}

// The two boxes, name and text, of one language. english: [name, text] shown while they are empty.
export function textInputs(kind, id, lang, english = ["", ""]) {
  const saved = savedTexts(kind, id, lang),
    name = el("input", {
      type: "text",
      value: saved[NAME] || "",
      placeholder: english[NAME] || "",
      "aria-label": `Name in ${lang}`,
    }),
    text = el("textarea", {
      rows: 2,
      placeholder: english[TEXT] || "",
      "aria-label": `Text in ${lang}`,
    });
  text.value = saved[TEXT] || "";
  name.oninput = () => save(kind, id, lang, NAME, name.value);
  text.oninput = () => save(kind, id, lang, TEXT, text.value);
  return [name, text];
}

// The "Translations" fold of a card or relic: a row for each language. need: what to say before it has an ID or key.
export function translationFields(kind, id, { need, textLabel, english }) {
  const box = el(
    "details",
    { class: "code-field" },
    el(
      "summary",
      {},
      icon("globe"),
      el("span", { text: "Translations" }),
      el("span", { class: "muted", text: "optional" }),
    ),
  );
  if (!id) {
    box.append(el("p", { class: "hint", text: need }));
    return box;
  }
  const languages = allLanguages();
  box.open = languages.some((lang) => savedTexts(kind, id, lang).some(Boolean));
  box.append(
    el(
      "div",
      { class: "tr-grid" },
      el("span"),
      el("small", { class: "muted", text: "Name" }),
      el("small", { class: "muted", text: textLabel }),
      ...languages.flatMap((lang) => [
        el("strong", { class: "lang", text: lang.toUpperCase() }),
        ...textInputs(kind, id, lang, english),
      ]),
    ),
  );
  return box;
}

// Translations follow a new card ID or relic key.
export function moveTranslations(kind, from, to) {
  for (const lang of allLanguages()) {
    const texts = project.files[path(lang)]?.[kind];
    if (!texts?.[from]) continue;
    texts[to] = texts[from];
    delete texts[from];
  }
}
// Takes a removed relic's translations out; returns what puts them back (Undo).
export function dropTranslations(kind, id) {
  const gone = allLanguages()
    .map((lang) => [lang, project.files[path(lang)]?.[kind]?.[id]])
    .filter(([, row]) => row);
  for (const [lang] of gone) delete project.files[path(lang)][kind][id];
  return () => {
    for (const [lang, row] of gone)
      ((project.files[path(lang)] ??= {})[kind] ??= {})[id] = row;
  };
}
