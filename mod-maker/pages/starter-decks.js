// "Starter decks" page (starter-decks.json; the game's mod-merge.js starterDecks, user 2026-12-09: "make it possible to
// add starter decks"). The shop sometimes offers one of these decks; taking it replaces every card the player owns. They
// are also in the Collection and are the Dueling Engine's starting decks. A new deck: name, ID, box picture
// (assets/decks/<id>.jpg, drawn here when there is none) and 40-60 cards, at most 3 of each. Game decks can be changed
// or taken out.
import { project, CHECKS } from "../store.js";
import { el } from "../form.js";
import { assetURL, moveAsset } from "../assets.js";
import { allCards, cardPicker, addCopy } from "../card-picker.js";
import { readDeckText } from "../deck-rules.js";
import { icon } from "../icons.js";
import { toast } from "../ui.js";
import { gameURL } from "../test-in-game.js";

// Deck size limits and copies of one card; the same limits the export check below enforces.
const MIN = 40,
  MAX = 60,
  COPIES = 3;
// Mod file of a deck's box picture: assets/decks/<id>.jpg.
const picturePath = (id) => `assets/decks/${id}.jpg`;
// Set by starterDeckFields(): the game's own starter decks [{id, name, cards, art}] (game data).
let gameDecks = () => [];
// The drawn box picture is twice the game's 200 × 300, so it stays sharp.
const BOX_WIDTH = 400;
const BOX_HEIGHT = 600;
// At most this many lines of the deck's name on the box.
const MAX_NAME_LINES = 5;

// The box picture the game shows when the deck is offered (200 × 300, like the game's): drawn from the deck's name.
// Pictures made here are flagged `drawn: true` in project.assets (an in-memory flag) so drawMissingBoxes() knows it
// may redraw them; a picture the maker adds replaces it and is left alone. The colours come from a hash of the deck id.
async function drawBox(deck) {
  const canvas = document.createElement("canvas");
  canvas.width = BOX_WIDTH;
  canvas.height = BOX_HEIGHT;
  const ctx = canvas.getContext("2d");
  // A hue (0-359) from the deck id.
  let hue = 0;
  for (const char of String(deck.id))
    hue = (hue * 31 + char.charCodeAt(0)) % 360;
  const gradient = ctx.createLinearGradient(0, 0, BOX_WIDTH, BOX_HEIGHT);
  gradient.addColorStop(0, `hsl(${hue} 55% 38%)`);
  gradient.addColorStop(1, `hsl(${(hue + 40) % 360} 60% 14%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, BOX_WIDTH, BOX_HEIGHT);
  ctx.strokeStyle = "rgba(255,255,255,.75)";
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 364, 564);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.font = "600 30px sans-serif";
  ctx.fillText("STARTER DECK", 200, 90);
  ctx.font = "700 44px sans-serif";
  // The name, wrapped at 320 px and centred around y = 300 (52 px a line).
  const words = String(deck.name || deck.id).split(/\s+/),
    lines = [];
  let line = "";
  for (const word of words) {
    const longer = line ? line + " " + word : word;
    if (ctx.measureText(longer).width > 320 && line) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  if (line) lines.push(line);
  lines
    .slice(0, MAX_NAME_LINES)
    .forEach((text, i) =>
      ctx.fillText(
        text,
        200,
        300 - (Math.min(lines.length, MAX_NAME_LINES) - 1) * 26 + i * 52,
      ),
    );
  ctx.font = "500 26px sans-serif";
  ctx.fillText(`${(deck.cards || []).length} cards`, 200, 540);
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.9),
  );
  project.assets[picturePath(deck.id)] = {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    type: "image/jpeg",
    drawn: true,
  };
}
// A deck without a picture of its own gets a drawn one, and a drawn one follows the name and size.
export async function drawMissingBoxes() {
  for (const deck of project.files["starter-decks.json"]?.add || []) {
    if (!deck.id) continue;
    const asset = project.assets[picturePath(deck.id)];
    if (!asset || asset.drawn) await drawBox(deck);
  }
}

// The deck's cards as a picker (one copy per tap, up to 3 of a card and 60 in all), a paste box and a game deck to copy.
// Edits deck.cards, an array of card ids (a card id repeated once per copy). `rerender` redraws the form, `changed`
// marks the project edited.
function deckCards(deck, rerender, changed) {
  const cards = allCards(),
    name = (id) => cards.get(Number(id))?.name || `card ${id}`;
  const byName = new Map(
    [...cards.values()].map((card) => [
      String(card.name).toLowerCase(),
      Number(card.id),
    ]),
  );
  // The cardPicker group: label/short are the picker's wording; max limits the deck to MAX cards; add/remove keep at most COPIES of one card.
  const group = {
    label: "Cards",
    short: "D",
    max: MAX,
    ids: () => deck.cards || [],
    add: (id) => {
      const copies = (deck.cards || []).filter(
        (cardId) => Number(cardId) === id,
      ).length;
      if (copies >= COPIES) {
        toast(`${name(id)}: a deck holds ${COPIES} copies at most.`, {
          level: "error",
        });
        return;
      }
      deck.cards = addCopy(deck.cards, id);
      changed();
    },
    remove: (id) => {
      const list = [...(deck.cards || [])],
        i = list.map(Number).lastIndexOf(id);
      if (i >= 0) list.splice(i, 1);
      deck.cards = list;
      changed();
    },
  };
  const count = (deck.cards || []).length;
  const paste = el("textarea", {
    rows: 3,
    placeholder:
      'Paste a .ydk file or a card list ("3x Dark Magician [46986414]") to use as the cards',
    "aria-label": "Deck text",
  });
  const usePaste = () => {
    const { deck: pasted, missing } = readDeckText(paste.value, byName);
    const list = [...pasted.main, ...pasted.extra];
    if (!list.length) {
      toast("No cards found in the text.", { level: "error" });
      return;
    }
    deck.cards = list.slice(0, MAX);
    changed();
    rerender();
    if (missing.length)
      toast(
        `Not found: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}.`,
        {
          level: "warning",
          seconds: 8,
        },
      );
  };
  const from = el(
    "select",
    { "aria-label": "Game starter deck" },
    el("option", { value: "", text: "Copy the cards of a game deck…" }),
    ...gameDecks().map((gameDeck) =>
      el("option", { value: gameDeck.id, text: gameDeck.name }),
    ),
  );
  from.onchange = () => {
    const source = gameDecks().find((gameDeck) => gameDeck.id === from.value);
    if (!source) return;
    deck.cards = [...source.cards];
    changed();
    rerender();
  };
  return el(
    "div",
    { class: "field wide" },
    el("label", { text: "Cards" }),
    el("small", {
      class: count >= MIN && count <= MAX ? "hint" : "hint error",
      text: `${count} cards (${MIN}-${MAX}, at most ${COPIES} of a card). Taking the deck replaces every card the player owns.`,
    }),
    cardPicker({
      groups: [group],
      onChange: () => {
        changed();
        rerender();
      },
      empty:
        "No cards yet: add some from All cards, paste a list or copy a game deck.",
    }),
    el(
      "div",
      { class: "row wrap" },
      from,
      el(
        "button",
        { type: "button", class: "add", onclick: usePaste },
        icon("paste"),
        el("span", { text: "Use the pasted list" }),
      ),
    ),
    paste,
  );
}

// Field list for starter-decks.json: { add: [{name, id, cards}], change: {<game deck id>: {name, cards}}, remove: [game
// deck ids] }. `gameStarterDecks` gives the game's decks; the game reads the file in mod-merge.js (starterDecks).
export function starterDeckFields({ gameStarterDecks, changed }) {
  gameDecks = gameStarterDecks;
  // A drawn box follows the deck's name and size: calls changed(), redraws any drawn box picture that is now out of
  // date, then calls changed() again and shows it (rerender).
  const changedSoon = (rerender = null) => {
    changed();
    drawMissingBoxes()
      .then(() => {
        changed();
        rerender?.();
      })
      .catch(() => {});
  };
  // Many .ydk files at once (user, 2026-12-10): one new starter deck each, named after the file (Main and Extra Deck;
  // the Side Deck is left out). EDOPro cards the game lacks join the mod (edopro.js, loaded when used: it imports
  // schemas.js, which imports this page).
  // The generated id is MOD-SD-<NAME>, made unique with -2, -3...
  const importFiles = async (obj, rerender) => {
    const { pickFiles, readDeckFiles, deckImportText } =
      await import("../edopro.js");
    const files = await pickFiles();
    if (!files.length) return;
    const result = await readDeckFiles(files);
    obj.add ??= [];
    const ids = new Set([
        ...obj.add.map((deck) => deck.id),
        ...gameDecks().map((deck) => deck.id),
      ]),
      made = [];
    for (const deck of result.decks) {
      const cards = [...deck.main, ...deck.extra].slice(0, MAX);
      if (!cards.length) continue;
      const stem =
        "MOD-SD-" +
        (deck.name
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 24) || "DECK");
      let id = stem,
        suffix = 2;
      while (ids.has(id)) id = `${stem}-${suffix++}`;
      ids.add(id);
      obj.add.push({ name: deck.name.replace(/[_]+/g, " ").trim(), id, cards });
      made.push(deck);
    }
    const short = made.filter(
      (deck) => deck.main.length + deck.extra.length < MIN,
    ).length;
    changedSoon(rerender);
    toast(
      [
        deckImportText({ ...result, decks: made }, "starter deck"),
        short
          ? `${short} ha${short === 1 ? "s" : "ve"} fewer than ${MIN} cards: add some before the mod is ready.`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      {
        level:
          result.unknown.length ||
          result.missing.length ||
          result.got.failed.length ||
          short
            ? "warning"
            : "ok",
        seconds: 8,
      },
    );
  };
  return [
    {
      key: "_import",
      type: "custom",
      render: (obj, rerender) =>
        el(
          "div",
          { class: "row wrap" },
          el(
            "button",
            {
              type: "button",
              class: "add",
              onclick: () =>
                importFiles(obj, rerender).catch((error) =>
                  toast(error.message, { level: "error" }),
                ),
            },
            icon("open"),
            el("span", {
              text: "Import .ydk files as starter decks (many at once)…",
            }),
          ),
          el("small", {
            class: "hint",
            text: "One deck per file, named after it. Cards the game does not have come from EDOPro, with their pictures.",
          }),
        ),
    },
    {
      key: "add",
      label: "New starter decks",
      icon: "deck",
      type: "list",
      itemLabel: "Starter deck",
      addLabel: "Add a starter deck",
      itemIcon: "deck",
      thumb: (deck) => (deck.id ? assetURL(picturePath(deck.id)) : null),
      title: (deck) =>
        `${deck.name || "New starter deck"} · ${deck.id || "no ID"}`,
      fields: [
        {
          key: "name",
          label: "Name",
          type: "text",
          placeholder: "Starter Deck: Storm",
          after: () => changedSoon(),
        },
        {
          key: "id",
          label: "Deck ID",
          type: "text",
          placeholder: "MOD-SD-STORM",
          after: (deck, old) => {
            if (old && old !== deck.id) {
              moveAsset(picturePath(old), picturePath(deck.id));
              changedSoon();
            }
          },
        },
        {
          // Fixed-path picture field: the file is always assets/decks/<id>.jpg.
          key: "_pic",
          label: "Box picture",
          type: "asset",
          kind: "image",
          own: true,
          fixed: (deck) => picturePath(deck.id || "?"),
          suggest: (deck) => (deck.id ? picturePath(deck.id) : null),
          need: "Give the deck an ID first.",
          hint: "200 × 300 like the game's decks. Without one, the Maker draws a box with the deck's name.",
        },
        {
          key: "_cards",
          label: "Cards",
          type: "custom",
          render: (deck, rerender) =>
            deckCards(deck, rerender, () => changedSoon(rerender)),
        },
      ],
    },
    {
      key: "change",
      label: "Changed game starter decks",
      icon: "rule",
      type: "map",
      keyLabel: "Deck",
      keyOptions: () => gameDecks().map((deck) => [deck.id, deck.name]),
      addLabel: "Change a game starter deck",
      title: () => "",
      fields: (key) => {
        const base = gameDecks().find((deck) => deck.id === key) || {
          cards: [],
        };
        return [
          {
            key: "name",
            label: "Name",
            type: "text",
            placeholder: base.name || "",
          },
          {
            key: "_cards",
            label: "Cards",
            type: "custom",
            render: (change, rerender) => {
              // view: shows the game deck's cards until a card changes; only then does the mod store its own full list
              // (cards) in change.<id>.
              const view = {
                get cards() {
                  return change.cards || base.cards;
                },
                set cards(cards) {
                  if (JSON.stringify(cards) === JSON.stringify(base.cards))
                    delete change.cards;
                  else change.cards = cards;
                },
              };
              return deckCards(view, rerender, changed);
            },
          },
        ];
      },
    },
    {
      key: "remove",
      label: "Game starter decks taken out",
      type: "custom",
      render: (obj, rerender) => {
        const out = new Set(obj.remove || []);
        return el(
          "fieldset",
          { class: "list" },
          el(
            "div",
            { class: "list-head" },
            el("strong", { text: "Game starter decks taken out" }),
          ),
          // Picture tiles (user, Dec 10: "use images here"): each game deck's box art; a ticked deck is greyed out and crossed.
          el(
            "div",
            { class: "deck-tiles" },
            ...gameDecks().map((deck) => {
              const box = el("input", {
                type: "checkbox",
                "aria-label": `Take ${deck.name} out`,
              });
              box.checked = out.has(deck.id);
              const tile = el(
                "label",
                {
                  class: "deck-tile" + (box.checked ? " out" : ""),
                  title: deck.name,
                },
                el("img", {
                  src: new URL(
                    `assets/decks/${deck.art || deck.id}.jpg`,
                    gameURL(),
                  ).href,
                  alt: "",
                  loading: "lazy",
                  onerror: (event) =>
                    event.target.replaceWith(
                      el("span", { class: "deck-tile-blank" }, icon("deck")),
                    ),
                }),
                el(
                  "span",
                  { class: "deck-tile-name" },
                  box,
                  el("span", { text: deck.name }),
                ),
              );
              box.onchange = () => {
                if (box.checked) out.add(deck.id);
                else out.delete(deck.id);
                tile.classList.toggle("out", box.checked);
                if (out.size) obj.remove = [...out];
                else delete obj.remove;
                changed();
              };
              return tile;
            }),
          ),
          el("small", {
            class: "hint",
            text: "The shop stops offering them, and they leave the Collection. Keep at least one deck in the game.",
          }),
        );
      },
    },
  ];
}

// Export checks (store.js CHECKS): names and ids, unique ids, deck size, every card id known.
CHECKS.push((files, err, warn) => {
  const data = project.files["starter-decks.json"];
  if (!data) return;
  const ids = new Set();
  for (const deck of data.add || []) {
    const what = deck.name || deck.id || "A new starter deck";
    if (!deck.id || !deck.name)
      err(`${what}: a starter deck needs a name and an ID.`);
    if (deck.id && ids.has(deck.id))
      err(`Two starter decks have the ID ${deck.id}.`);
    ids.add(deck.id);
    const count = (deck.cards || []).length;
    if (count < MIN || count > MAX)
      err(`${what}: ${count} cards; a starter deck has ${MIN}-${MAX}.`);
    // A card removed from the mod (or typed wrong) is named instead of silently missing from the deck.
    const known = new Set(allCards().keys());
    const gone = [
      ...new Set((deck.cards || []).map(Number).filter((id) => !known.has(id))),
    ];
    if (gone.length)
      err(
        `${what}: ${gone.join(", ")} ${gone.length > 1 ? "are" : "is"} not a card of the game or this mod.`,
      );
  }
  for (const [id, change] of Object.entries(data.change || {}))
    if (
      change.cards &&
      (change.cards.length < MIN || change.cards.length > MAX)
    )
      err(
        `The changed starter deck ${id}: ${change.cards.length} cards; it needs ${MIN}-${MAX}.`,
      );
});
