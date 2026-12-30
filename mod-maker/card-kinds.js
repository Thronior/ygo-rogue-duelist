// Pendulum and Link Monsters in the Mod Maker (user, Dec 29: "Allow them"): their Pendulum Scales, Link Rating and Link
// Arrows, read from EDOPro's database and card lists, set in the card form and written back to EDOPro. The game reads
// them from the card's "data" (lscale, rscale, link_marker: mod-merge.js normalizeCard). Imports nothing but the form.
import { el, markChanged } from "./form.js";

export const TYPE_PENDULUM = 0x1000000;
export const TYPE_LINK = 0x4000000;
export const LINK_MONSTER = "Link Monster";
// EDOPro's database packs a Pendulum Monster's Scales above its Level, and keeps a Link Monster's Arrows as its DEF.
const LEVEL_MASK = 0xff;
const LEFT_SCALE_SHIFT = 24;
const RIGHT_SCALE_SHIFT = 16;
const MAX_SCALE = 13;
// Link Arrows as [EDOPro's bit, name], in the order of a 3 by 3 grid; the middle is the card itself.
export const LINK_ARROWS = [
  [0x40, "Top-Left"],
  [0x80, "Top"],
  [0x100, "Top-Right"],
  [0x8, "Left"],
  [0x20, "Right"],
  [0x1, "Bottom-Left"],
  [0x2, "Bottom"],
  [0x4, "Bottom-Right"],
];

const typeOf = (card) => Number(card?.data?.type) || 0;
export const isLink = (card) =>
  card?.type === LINK_MONSTER || !!(typeOf(card) & TYPE_LINK);
export const isPendulum = (card) =>
  /Pendulum/.test(card?.type || "") || !!(typeOf(card) & TYPE_PENDULUM);

// A database row's Level (or Link Rating), DEF and the extra numbers of its kind.
export function kindNumbers(row) {
  const level = row.level & LEVEL_MASK;
  if (row.type & TYPE_LINK)
    return { level, defense: 0, data: { link_marker: row.def } };
  if (row.type & TYPE_PENDULUM)
    return {
      level,
      defense: row.def,
      data: {
        lscale: (row.level >>> LEFT_SCALE_SHIFT) & LEVEL_MASK,
        rscale: (row.level >>> RIGHT_SCALE_SHIFT) & LEVEL_MASK,
      },
    };
  return { level, defense: row.def, data: {} };
}
// The other way round: the "level" and "def" columns of a card for EDOPro's database.
export function databaseNumbers(card) {
  const level = Number(card.level) || 0,
    data = card.data || {};
  if (isLink(card)) return { level, def: Number(data.link_marker) || 0 };
  const def = Number(card.defense ?? card.def) || 0;
  if (!isPendulum(card)) return { level, def };
  const scales =
    (Number(data.lscale) || 0) * 2 ** LEFT_SCALE_SHIFT +
    (Number(data.rscale) || 0) * 2 ** RIGHT_SCALE_SHIFT;
  return { level: level + scales, def };
}
// The same numbers from a card list in words (YGOPRODeck: "scale", "linkval", "linkmarkers": ["Top", "Bottom-Left"]).
export function kindNumbersInWords(entry, type) {
  if (type === LINK_MONSTER) {
    const named = new Set(
      (entry.linkmarkers || []).map((name) => String(name).toLowerCase()),
    );
    const arrows = LINK_ARROWS.filter(([, name]) =>
      named.has(name.toLowerCase()),
    );
    return {
      level: Number(entry.linkval ?? entry.level) || arrows.length,
      data: { link_marker: arrows.reduce((bits, [bit]) => bits | bit, 0) },
    };
  }
  if (!/Pendulum/i.test(entry.type)) return {};
  const scale = Number(entry.scale) || 0;
  return { data: { lscale: scale, rscale: scale } };
}
// What a modder should know after adding such cards; "" when there are none.
export function kindNote(cards) {
  return cards.some(isPendulum)
    ? "Pendulum Monsters are played as monsters only: the duel field has no Pendulum Zones yet, so no Scales or Pendulum Summons."
    : "";
}

// ---- Card form --------------------------------------------------------------------------------------------------------
const setData = (card, key, value) => {
  card.data = { ...card.data, [key]: value };
  markChanged();
};
const scaleField = (key, label) => ({
  key,
  label,
  type: "custom",
  narrow: true,
  show: isPendulum,
  render: (card) => {
    const input = el("input", {
      type: "number",
      min: 0,
      max: MAX_SCALE,
      "aria-label": label,
    });
    input.value = card.data?.[key] ?? "";
    input.oninput = () => setData(card, key, Number(input.value) || 0);
    return el(
      "div",
      { class: "field field-number" },
      el("label", { text: label }),
      input,
      el("small", {
        class: "hint",
        text: "Kept for card effects and EDOPro: the duel field has no Pendulum Zones yet.",
      }),
    );
  },
});
const arrowsField = {
  key: "link_marker",
  label: "Link Arrows",
  type: "custom",
  show: isLink,
  render: (card) =>
    el(
      "div",
      { class: "field" },
      el("label", { text: "Link Arrows" }),
      el(
        "div",
        { class: "link-arrows" },
        ...LINK_ARROWS.map(([bit, name]) => {
          const box = el("input", { type: "checkbox" });
          box.checked = !!((Number(card.data?.link_marker) || 0) & bit);
          box.onchange = () => {
            const others = (Number(card.data?.link_marker) || 0) & ~bit;
            setData(card, "link_marker", box.checked ? others | bit : others);
          };
          return el("label", {}, box, el("span", { text: name }));
        }),
      ),
      el("small", {
        class: "hint",
        text: "They count in duels, but the duel field does not draw them. The Link Rating is the Level field.",
      }),
    ),
};
export const KIND_FIELDS = [
  scaleField("lscale", "Left Pendulum Scale"),
  scaleField("rscale", "Right Pendulum Scale"),
  arrowsField,
];
// A card changed to or from Pendulum or Link in the form: a type number kept from an import would undo the choice.
export function forgetKind(card) {
  if (!card.data) return;
  const pendulum = /Pendulum/.test(card.type),
    link = card.type === LINK_MONSTER,
    bits = typeOf(card);
  if (!!(bits & TYPE_PENDULUM) !== pendulum || !!(bits & TYPE_LINK) !== link)
    delete card.data.type;
  if (!pendulum) {
    delete card.data.lscale;
    delete card.data.rscale;
  }
  if (!link) delete card.data.link_marker;
}
