// The Cards page's "Archetypes" list: every custom archetype, this mod's and those of the mods it requires, with its set
// code, where the code comes from, its number of cards and any clash (user, Dec 26: a modder saw the code only inside the
// "New archetype…" dialog). Each has a window with its cards; real cards of the game join an archetype there too, on top
// of the ones they are in already. Used by card-studio.js, and by the Archetypes field (schemas.js) as a window.
import {
  addedToCard,
  allChanges,
  cardArchetypes,
  customArchetypes,
  isCode,
  ownArchetypes,
  ownArchetypeCode,
} from "./archetypes.js";
import { cardPicker } from "./card-picker.js";
import { depArchetypeCards } from "./deps.js";
import { el, markChanged } from "./form.js";
import { icon } from "./icons.js";
import { game, newArchetype } from "./schemas.js";
import { file } from "./store.js";
import { ask, toast } from "./ui.js";

const cardsFile = () => file("cards/cards.json");
const hex = (code) => "0x" + code.toString(16);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const modCard = (id) =>
  (cardsFile().add || []).find((card) => Number(card.id) === Number(id));
const gameCardName = (id) =>
  game.cards.find((row) => row[0] === Number(id))?.[1] || `Card ${id}`;
// A card's own list of picked archetypes holds this one (by name, or by its set code).
const picks = (holder, name) =>
  (Array.isArray(holder?.archetypes) ? holder.archetypes : []).filter(
    (picked) =>
      (isCode(picked) ? Number(picked) : ownArchetypeCode(picked)) ===
      ownArchetypeCode(name),
  );
function take(holder, name) {
  const gone = picks(holder, name);
  holder.archetypes = holder.archetypes.filter((x) => !gone.includes(x));
  if (!holder.archetypes.length) delete holder.archetypes;
}

// The cards put in the archetype, the mod's and the game's: [card ID].
export function pickedCards(name) {
  return [
    ...(cardsFile().add || []).filter((card) => picks(card, name).length),
    ...allChanges()
      .filter(([, change]) => picks(change, name).length)
      .map(([id]) => ({ id })),
  ].map((card) => Number(card.id));
}
// The mod's cards that are in it by their name alone.
const namedCards = (name) =>
  (cardsFile().add || []).filter(
    (card) =>
      !picks(card, name).length &&
      cardArchetypes(card).some(
        (entry) => entry.code === ownArchetypeCode(name) && !entry.dropped,
      ),
  );
// Puts a card in the archetype; false when a game card has no room for one more (EDOPro keeps 4 set codes).
export function putIn(name, id) {
  const own = modCard(id);
  if (own) {
    own.archetypes = [...(own.archetypes || []), name];
    return true;
  }
  const change = cardsFile().change?.[id] || {},
    archetypes = [...(change.archetypes || []), name];
  if (addedToCard(id, { ...change, archetypes }).left.length) return false;
  (cardsFile().change ??= {})[id] = { ...change, archetypes };
  return true;
}
export function takeOut(name, id) {
  const own = modCard(id);
  if (own) return take(own, name);
  const changes = cardsFile().change,
    change = changes?.[id];
  if (!change) return;
  take(change, name);
  if (!Object.keys(change).length) delete changes[id]; // nothing else was changed on it
}
// Takes the archetype out of the mod: its name, its set code and every card's pick of it.
export function removeArchetype(name) {
  for (const id of pickedCards(name)) takeOut(name, id);
  const data = cardsFile(),
    key = name.toLowerCase();
  if (Array.isArray(data.archetypes))
    data.archetypes = data.archetypes.filter(
      (entry) =>
        String(typeof entry === "string" ? entry : (entry?.name ?? ""))
          .trim()
          .toLowerCase() !== key,
    );
  if (!data.archetypes?.length) delete data.archetypes;
}
// Keeps an archetype no card has yet: its name goes in the mod's list.
function keep(name) {
  if (ownArchetypes().some(([, own]) => own === name)) return;
  const data = cardsFile();
  data.archetypes = [...(data.archetypes || []), name];
}

async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(hex(code));
    toast(`Copied ${hex(code)}.`, { level: "ok" });
  } catch {
    toast(`The set code is ${hex(code)}.`);
  }
}

const copyButton = (code, label = null) =>
  el(
    "button",
    {
      type: "button",
      class: label ? "" : "icon-button",
      title: "Copy the set code",
      "aria-label": `Copy the set code ${hex(code)}`,
      onclick: () => copyCode(code),
    },
    icon("copy"),
    label && el("span", { text: label }),
  );
const clashText = (clash) =>
  `Same set code as ${clash.map((name) => `"${name}"`).join(", ")}: a duel counts them as one archetype.`;

// One archetype's window: its set code, and its cards to add or take out. A required mod's own cards and set code are
// not this mod's to change.
async function openArchetype({ name, mod, clash }, rerender) {
  const code = ownArchetypeCode(name),
    named = namedCards(name),
    theirs = depArchetypeCards().get(code)?.size || 0;
  const group = {
    label: `Cards in "${name}"`,
    short: "",
    ids: () => pickedCards(name),
    add: (id) => {
      if (!putIn(name, id))
        toast(
          `"${gameCardName(id)}" is in 4 archetypes already, the most a card can have.`,
          { level: "error" },
        );
    },
    remove: (id) => takeOut(name, id),
  };
  const choice = await ask({
    title: `"${name}"`,
    text: [
      el(
        "div",
        { class: "archetype-code" },
        el("span", { text: "Set code" }),
        el("code", { text: hex(code) }),
        copyButton(code, "Copy"),
        el("small", {
          class: "hint",
          text: `In a Lua script: c:IsSetCard(${hex(code)})`,
        }),
      ),
      clash.length ? clashText(clash) : null,
      mod
        ? `An archetype of "${mod}", which has ${plural(theirs, "card")} in it.`
        : null,
      "Add any card, the game's too: a game card keeps the archetypes it has and is in this one as well while your mod is on.",
      named.length
        ? `In it by their name: ${named.map((card) => card.name).join(", ")}.`
        : null,
      cardPicker({
        groups: [group],
        onChange: markChanged,
        empty: "No cards picked yet: add some from All cards.",
      }),
    ],
    buttons: [
      ...(mod
        ? []
        : [
            { label: "Remove it", value: "remove", kind: "danger" },
            { label: "Change its set code…", value: "code" },
          ]),
      { label: "Done", value: "done", kind: "primary" },
    ],
  });
  if (choice === "code" && (await newArchetype(name))) markChanged();
  if (choice === "remove") {
    const sure = await ask({
      title: `Remove "${name}"?`,
      text: "Its cards stay in the mod but are no longer in it. Cards whose name holds it leave it too. Effects and relics that name it are not changed.",
      buttons: [
        { label: "Cancel", value: false },
        { label: "Remove it", value: true, kind: "danger" },
      ],
    });
    if (sure) {
      removeArchetype(name);
      markChanged();
    }
  }
  rerender();
}

async function addArchetype(rerender) {
  const made = await newArchetype();
  if (made == null) return;
  const required = customArchetypes().find(
    (entry) => entry.mod && entry.code === made,
  );
  if (required) {
    await openArchetype(required, rerender);
    return;
  }
  if (typeof made === "number") {
    toast(
      "That is one of EDOPro's archetypes: put a game card in it under Changed game cards → Archetypes.",
    );
    return;
  }
  keep(made);
  markChanged();
  rerender();
  await openArchetype(
    customArchetypes().find((entry) => !entry.mod && entry.name === made),
    rerender,
  );
}

// How many cards each archetype has, this mod's and the required mods': set code -> count.
export function archetypeCounts() {
  const own = ownArchetypes(),
    ids = new Map(
      [...depArchetypeCards()].map(([code, cards]) => [code, new Set(cards)]),
    );
  const add = (code, id) => {
    if (!ids.has(code)) ids.set(code, new Set());
    ids.get(code).add(Number(id));
  };
  for (const card of cardsFile().add || [])
    for (const { code, dropped } of cardArchetypes(card, own))
      if (!dropped) add(code, card.id);
  for (const [id, change] of allChanges())
    for (const { code } of addedToCard(id, change, own).joined) add(code, id);
  return new Map([...ids].map(([code, cards]) => [code, cards.size]));
}

function archetypeRow(entry, count, rerender) {
  const { code, name, mod, given, clash } = entry;
  return el(
    "div",
    { class: "archetype-row" + (clash.length ? " clash" : "") },
    el(
      "button",
      {
        type: "button",
        class: "card-row",
        title: "Its set code and its cards",
        onclick: () => openArchetype(entry, rerender),
      },
      el(
        "span",
        { class: "card-row-text" },
        el("strong", { text: name }),
        el("small", {
          text: `${hex(code)} (${given ? "given" : "made from its name"}) · ${plural(count, "card")}`,
        }),
        mod && el("small", { text: `From ${mod}` }),
        clash.length ? el("small", { text: clashText(clash) }) : null,
      ),
    ),
    copyButton(code),
  );
}

// The list's rows, for the Cards page's left column and the window below.
export function archetypeRows(rerender) {
  const all = customArchetypes(),
    counts = archetypeCounts();
  return [
    el(
      "div",
      { class: "card-list-head" },
      icon("deck"),
      el("strong", { text: "Archetypes" }),
      el("span", { class: "count", text: String(all.length || "") }),
    ),
    ...all.map((entry) =>
      archetypeRow(entry, counts.get(entry.code) || 0, rerender),
    ),
    el(
      "button",
      {
        type: "button",
        class: "add",
        onclick: () => addArchetype(rerender),
      },
      icon("plus"),
      el("span", { text: "New archetype" }),
    ),
  ];
}

// The same list in a window, opened from a card's Archetypes field.
export async function openArchetypeList() {
  const list = el("div", { class: "archetype-window" });
  const draw = () => list.replaceChildren(...archetypeRows(draw));
  draw();
  await ask({
    title: "Archetypes and set codes",
    text: [
      "This mod's own archetypes and those of the mods it requires. Tap one for its cards.",
      list,
    ],
    buttons: [{ label: "Done", value: true, kind: "primary" }],
  });
}
